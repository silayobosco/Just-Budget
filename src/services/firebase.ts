import { FirebaseApp, getApps, initializeApp } from 'firebase/app';
import { Auth, getAuth } from 'firebase/auth';
import { Firestore, getFirestore } from 'firebase/firestore';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { getDB } from './db';

export interface FirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
}

const RUNTIME_CONFIG_KEY = 'firebase_runtime_config';

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;

export const getEnvFirebaseConfig = (): FirebaseConfig | null => {
  const apiKey = process.env.EXPO_PUBLIC_FIREBASE_API_KEY?.trim() || '';
  const authDomain = process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN?.trim() || '';
  const projectId = process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID?.trim() || '';
  const storageBucket = process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET?.trim() || '';
  const messagingSenderId = process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID?.trim() || '';
  const appId = process.env.EXPO_PUBLIC_FIREBASE_APP_ID?.trim() || '';

  if (!apiKey || !projectId || !appId) return null;
  return {
    apiKey,
    authDomain: authDomain || `${projectId}.firebaseapp.com`,
    projectId,
    storageBucket: storageBucket || `${projectId}.firebasestorage.app`,
    messagingSenderId,
    appId,
  };
};

export const getStoredRuntimeFirebaseConfig = (): FirebaseConfig | null => {
  try {
    const db = getDB();
    const row = db.getFirstSync<{ value: string }>(
      `SELECT value FROM settings WHERE key = ?`,
      [RUNTIME_CONFIG_KEY]
    );
    if (!row?.value) return null;
    const parsed = JSON.parse(row.value) as Partial<FirebaseConfig>;
    if (!parsed.apiKey || !parsed.projectId || !parsed.appId) return null;
    return {
      apiKey: parsed.apiKey.trim(),
      authDomain: parsed.authDomain?.trim() || `${parsed.projectId.trim()}.firebaseapp.com`,
      projectId: parsed.projectId.trim(),
      storageBucket: parsed.storageBucket?.trim() || `${parsed.projectId.trim()}.firebasestorage.app`,
      messagingSenderId: parsed.messagingSenderId?.trim() || '',
      appId: parsed.appId.trim(),
    };
  } catch {
    return null;
  }
};

export const saveRuntimeFirebaseConfig = (config: FirebaseConfig): void => {
  const db = getDB();
  db.runSync(`INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)`, [
    RUNTIME_CONFIG_KEY,
    JSON.stringify(config),
  ]);
};

export const clearRuntimeFirebaseConfig = (): void => {
  try {
    const db = getDB();
    db.runSync(`DELETE FROM settings WHERE key = ?`, [RUNTIME_CONFIG_KEY]);
  } catch {
    // ignore
  }
};

export const getActiveFirebaseConfig = (): FirebaseConfig | null => {
  return getEnvFirebaseConfig() || getStoredRuntimeFirebaseConfig();
};

export const isFirebaseConfigured = (): boolean => {
  return Boolean(getActiveFirebaseConfig());
};

export const getFirebaseServices = (): {
  app: FirebaseApp;
  auth: Auth;
  firestore: Firestore;
} | null => {
  if (cachedApp && cachedAuth && cachedDb) {
    return { app: cachedApp, auth: cachedAuth, firestore: cachedDb };
  }

  const config = getActiveFirebaseConfig();
  if (!config) return null;

  const existing = getApps();
  const app = existing.length > 0 ? existing[0] : initializeApp(config);

  let auth: Auth;
  if (Platform.OS === 'web') {
    auth = getAuth(app);
  } else {
    try {
      // Firebase JS SDK exposes getReactNativePersistence on firebase/auth in RN bundles
      const authMod = require('firebase/auth');
      if (typeof authMod.initializeAuth === 'function' && typeof authMod.getReactNativePersistence === 'function') {
        auth = authMod.initializeAuth(app, {
          persistence: authMod.getReactNativePersistence(AsyncStorage),
        });
      } else {
        auth = getAuth(app);
      }
    } catch {
      // Already initialized (e.g. Fast Refresh)
      auth = getAuth(app);
    }
  }

  const firestore = getFirestore(app);
  cachedApp = app;
  cachedAuth = auth;
  cachedDb = firestore;
  return { app, auth, firestore };
};
