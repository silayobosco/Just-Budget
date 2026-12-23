import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  User,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  updateProfile,
} from 'firebase/auth';
import {
  FirebaseConfig,
  clearRuntimeFirebaseConfig,
  getFirebaseServices,
  isFirebaseConfigured,
  saveRuntimeFirebaseConfig,
} from '../services/firebase';
import {
  getLastCloudSyncAt,
  performFullBidirectionalSync,
  startRealtimeCloudSync,
  stopRealtimeCloudSync,
} from '../services/cloudSync';
import { useBudget } from './BudgetContext';

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'error';

interface AuthContextValue {
  user: User | null;
  authLoading: boolean;
  isConfigured: boolean;
  syncStatus: SyncStatus;
  lastSyncedAt: string | null;
  syncError: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, displayName?: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  signOut: () => Promise<void>;
  syncNow: () => Promise<{ pulled: number; pushed: number }>;
  configureFirebase: (config: FirebaseConfig) => void;
  resetFirebaseConfig: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { refreshData, isLoading: budgetLoading } = useBudget();

  const [configVersion, setConfigVersion] = useState(0);
  const [isConfigured, setIsConfigured] = useState<boolean>(false);
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  // Initialize Firebase auth listener once local SQLite DB is ready
  useEffect(() => {
    if (budgetLoading) return;
    setLastSyncedAt(getLastCloudSyncAt());

    const configured = isFirebaseConfigured();
    setIsConfigured(configured);
    if (!configured) {
      setUser(null);
      setAuthLoading(false);
      return;
    }

    const services = getFirebaseServices();
    if (!services) {
      setUser(null);
      setAuthLoading(false);
      return;
    }

    const unsub = onAuthStateChanged(services.auth, (nextUser) => {
      setUser(nextUser);
      setAuthLoading(false);
    });

    return () => {
      unsub();
    };
  }, [budgetLoading, configVersion]);

  // Start / stop real-time Firestore row-by-row sync whenever authenticated user changes
  useEffect(() => {
    if (budgetLoading || !user) {
      stopRealtimeCloudSync();
      setSyncStatus('idle');
      setSyncError(null);
      return;
    }

    let cancelled = false;
    startRealtimeCloudSync(user.uid, {
      onRemoteDataApplied: () => {
        if (!cancelled) {
          refreshData().catch(() => {});
        }
      },
      onSyncStateChange: (state) => {
        if (cancelled) return;
        setSyncStatus(state.status);
        if (state.lastSyncedAt) setLastSyncedAt(state.lastSyncedAt);
        setSyncError(state.error || null);
      },
    }).catch((err: any) => {
      if (!cancelled) {
        setSyncStatus('error');
        setSyncError(err?.message || 'Sync error');
      }
    });

    return () => {
      cancelled = true;
      stopRealtimeCloudSync();
    };
  }, [user?.uid, budgetLoading, refreshData]);

  const signIn = useCallback(async (email: string, password: string) => {
    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase is not configured yet.');
    setSyncError(null);
    await signInWithEmailAndPassword(services.auth, email.trim(), password);
  }, []);

  const signUp = useCallback(async (email: string, password: string, displayName?: string) => {
    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase is not configured yet.');
    setSyncError(null);
    const cred = await createUserWithEmailAndPassword(services.auth, email.trim(), password);
    if (displayName?.trim()) {
      await updateProfile(cred.user, { displayName: displayName.trim() });
    }
  }, []);

  const resetPassword = useCallback(async (email: string) => {
    const services = getFirebaseServices();
    if (!services) throw new Error('Firebase is not configured yet.');
    await sendPasswordResetEmail(services.auth, email.trim());
  }, []);

  const signOut = useCallback(async () => {
    stopRealtimeCloudSync();
    const services = getFirebaseServices();
    if (services) {
      await firebaseSignOut(services.auth);
    }
    setUser(null);
    setSyncStatus('idle');
    setSyncError(null);
  }, []);

  const syncNow = useCallback(async () => {
    if (!user) return { pulled: 0, pushed: 0 };
    setSyncError(null);
    const res = await performFullBidirectionalSync(user.uid);
    if (res.pulled > 0) {
      await refreshData();
    }
    return res;
  }, [user, refreshData]);

  const configureFirebase = useCallback((config: FirebaseConfig) => {
    saveRuntimeFirebaseConfig(config);
    setConfigVersion((v) => v + 1);
  }, []);

  const resetFirebaseConfig = useCallback(() => {
    stopRealtimeCloudSync();
    clearRuntimeFirebaseConfig();
    setConfigVersion((v) => v + 1);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        authLoading,
        isConfigured,
        syncStatus,
        lastSyncedAt,
        syncError,
        signIn,
        signUp,
        resetPassword,
        signOut,
        syncNow,
        configureFirebase,
        resetFirebaseConfig,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextValue => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};
