import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { useBudget } from '../context/BudgetContext';
import { M3Elevation, M3Shape } from '../theme';
import { FirebaseConfig } from '../services/firebase';

interface AccountSyncModalProps {
  visible: boolean;
  theme: any;
  onClose: () => void;
}

const formatRelativeSync = (iso: string | null): string => {
  if (!iso) return 'Not synced yet';
  try {
    const d = new Date(iso);
    return d.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
};

export const AccountSyncModal: React.FC<AccountSyncModalProps> = ({
  visible,
  theme,
  onClose,
}) => {
  const {
    user,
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
  } = useAuth();
  const { transactions, wallets, debts } = useBudget();

  const insets = useSafeAreaInsets();
  const topInset = Math.max(
    insets.top,
    Platform.OS === 'android' ? Math.max(StatusBar.currentHeight || 0, 28) : 0
  );
  const bottomInset = Math.max(insets.bottom, Platform.OS === 'android' ? 24 : 16);

  const [mode, setMode] = useState<'signin' | 'signup' | 'reset'>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  // Runtime Firebase config paste input (when .env is not set)
  const [configJson, setConfigJson] = useState('');

  const handleSubmitAuth = async () => {
    setFeedback(null);
    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setFeedback({ type: 'error', text: 'Please enter a valid email address.' });
      return;
    }

    if (mode === 'reset') {
      setBusy(true);
      try {
        await resetPassword(cleanEmail);
        setFeedback({ type: 'success', text: 'Password reset link sent! Check your email inbox.' });
      } catch (err: any) {
        setFeedback({ type: 'error', text: err?.message || 'Could not send reset email.' });
      } finally {
        setBusy(false);
      }
      return;
    }

    if (password.length < 6) {
      setFeedback({ type: 'error', text: 'Password must be at least 6 characters.' });
      return;
    }

    setBusy(true);
    try {
      if (mode === 'signin') {
        await signIn(cleanEmail, password);
      } else {
        await signUp(cleanEmail, password, displayName);
      }
      setPassword('');
      setFeedback({ type: 'success', text: 'Signed in! Live multi-device sync is now active.' });
    } catch (err: any) {
      const code = err?.code || '';
      let msg = err?.message || 'Authentication failed.';
      if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
        msg = 'Incorrect email or password.';
      } else if (code === 'auth/user-not-found') {
        msg = 'No account found with this email. Try Create Account.';
      } else if (code === 'auth/email-already-in-use') {
        msg = 'An account already exists with this email. Try Sign In.';
      } else if (code === 'auth/network-request-failed') {
        msg = 'Network error. Check your internet connection and try again.';
      }
      setFeedback({ type: 'error', text: msg });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveConfig = () => {
    setFeedback(null);
    const raw = configJson.trim();
    if (!raw) {
      setFeedback({ type: 'error', text: 'Paste your Firebase Web config JSON or JS object first.' });
      return;
    }
    try {
      // Allow either valid JSON or JS object snippet copied from Firebase Console
      let parsed: Partial<FirebaseConfig>;
      try {
        parsed = JSON.parse(raw);
      } catch {
        const extract = (key: string) => {
          const m = raw.match(new RegExp(`${key}\\s*:\\s*["']([^"']+)["']`));
          return m?.[1]?.trim() || '';
        };
        parsed = {
          apiKey: extract('apiKey'),
          authDomain: extract('authDomain'),
          projectId: extract('projectId'),
          storageBucket: extract('storageBucket'),
          messagingSenderId: extract('messagingSenderId'),
          appId: extract('appId'),
        };
      }
      if (!parsed.apiKey || !parsed.projectId || !parsed.appId) {
        setFeedback({
          type: 'error',
          text: 'Config must include at least apiKey, projectId, and appId.',
        });
        return;
      }
      configureFirebase({
        apiKey: parsed.apiKey,
        authDomain: parsed.authDomain || `${parsed.projectId}.firebaseapp.com`,
        projectId: parsed.projectId,
        storageBucket: parsed.storageBucket || `${parsed.projectId}.firebasestorage.app`,
        messagingSenderId: parsed.messagingSenderId || '',
        appId: parsed.appId,
      });
      setConfigJson('');
      setFeedback({ type: 'success', text: 'Firebase connected! You can now sign in or create an account.' });
    } catch {
      setFeedback({ type: 'error', text: 'Could not read Firebase config. Please paste the full firebaseConfig object.' });
    }
  };

  const handleManualSync = async () => {
    setFeedback(null);
    setBusy(true);
    try {
      const res = await syncNow();
      setFeedback({
        type: 'success',
        text: `Sync complete • Pulled ${res.pulled}, Pushed ${res.pushed}.`,
      });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Sync failed. Check connection.' });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmSignOut = () => {
    Alert.alert(
      'Sign Out?',
      'Your budget data stays safely on this device in local-only mode. Real-time cloud sync will pause until you sign back in.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sign Out',
          style: 'destructive',
          onPress: async () => {
            await signOut();
            setFeedback(null);
          },
        },
      ]
    );
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View
        style={[
          styles.container,
          { backgroundColor: theme.background, paddingTop: topInset, paddingBottom: bottomInset },
        ]}
      >
        {/* Header */}
        <View style={[styles.header, { backgroundColor: theme.surface, borderBottomColor: theme.divider }]}>
          <TouchableOpacity onPress={onClose} style={{ padding: 4 }} accessibilityLabel="Close Account and Sync">
            <MaterialCommunityIcons name="arrow-left" size={22} color={theme.onSurface} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 16, fontWeight: '800', color: theme.onSurface }}>
              Account & Cloud Sync
            </Text>
            <Text style={{ fontSize: 11.5, color: theme.onSurfaceVariant }}>
              Real-time multi-device sync via Firebase
            </Text>
          </View>
        </View>

        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          {feedback && (
            <View
              style={[
                styles.banner,
                {
                  backgroundColor: feedback.type === 'error' ? theme.errorContainer : theme.successContainer,
                  borderColor: feedback.type === 'error' ? theme.error : theme.success,
                },
              ]}
            >
              <MaterialCommunityIcons
                name={feedback.type === 'error' ? 'alert-circle-outline' : 'check-circle-outline'}
                size={16}
                color={feedback.type === 'error' ? theme.onErrorContainer : theme.onSuccessContainer}
              />
              <Text
                style={{
                  flex: 1,
                  fontSize: 12,
                  fontWeight: '700',
                  color: feedback.type === 'error' ? theme.onErrorContainer : theme.onSuccessContainer,
                }}
              >
                {feedback.text}
              </Text>
            </View>
          )}

          {/* CASE 1: Firebase not configured */}
          {!isConfigured ? (
            <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.divider }, M3Elevation.level1]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <MaterialCommunityIcons name="firebase" size={22} color="#F59E0B" />
                <Text style={{ fontSize: 15, fontWeight: '800', color: theme.onSurface }}>
                  Connect Your Firebase Project
                </Text>
              </View>
              <Text style={{ fontSize: 12.5, color: theme.onSurfaceVariant, lineHeight: 18 }}>
                1. Open Firebase Console → Project Settings → Your Apps → Web App (`&lt;/&gt;`).{'\n'}
                2. Enable <Text style={{ fontWeight: '800', color: theme.onSurface }}>Email/Password</Text> in Authentication and create a <Text style={{ fontWeight: '800', color: theme.onSurface }}>Cloud Firestore</Text> database (deploy the included `firestore.rules`).{'\n'}
                3. Either add keys to `.env` (see `.env.example`) or paste the `firebaseConfig` object below:
              </Text>
              <TextInput
                style={[
                  styles.textArea,
                  { backgroundColor: theme.pillBg, color: theme.onSurface, borderColor: theme.divider },
                ]}
                multiline
                placeholder={'{\n  "apiKey": "...",\n  "authDomain": "...",\n  "projectId": "...",\n  "appId": "..."\n}'}
                placeholderTextColor={theme.onSurfaceVariant}
                value={configJson}
                onChangeText={setConfigJson}
                textAlignVertical="top"
                autoCapitalize="none"
                autoCorrect={false}
              />
              <TouchableOpacity
                onPress={handleSaveConfig}
                style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
                activeOpacity={0.8}
              >
                <MaterialCommunityIcons name="cloud-check-outline" size={16} color={theme.onPrimary} />
                <Text style={{ fontSize: 13, fontWeight: '800', color: theme.onPrimary }}>
                  Save & Connect Firebase
                </Text>
              </TouchableOpacity>
            </View>
          ) : user ? (
            /* CASE 2: Signed In Dashboard */
            <>
              <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.divider }, M3Elevation.level1]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <View style={[styles.avatar, { backgroundColor: theme.primaryContainer }]}>
                    <MaterialCommunityIcons name="account-check-outline" size={24} color={theme.onPrimaryContainer} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 15, fontWeight: '800', color: theme.onSurface }}>
                      {user.displayName || 'Just Budget Account'}
                    </Text>
                    <Text style={{ fontSize: 12.5, color: theme.onSurfaceVariant }}>
                      {user.email}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.statusPill,
                      {
                        backgroundColor:
                          syncStatus === 'error'
                            ? theme.errorContainer
                            : syncStatus === 'syncing'
                              ? theme.primaryContainer
                              : theme.successContainer,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 10.5,
                        fontWeight: '800',
                        color:
                          syncStatus === 'error'
                            ? theme.onErrorContainer
                            : syncStatus === 'syncing'
                              ? theme.onPrimaryContainer
                              : theme.onSuccessContainer,
                      }}
                    >
                      {syncStatus === 'syncing'
                        ? 'Syncing...'
                        : syncStatus === 'error'
                          ? 'Sync Error'
                          : 'Live Sync'}
                    </Text>
                  </View>
                </View>

                <View style={[styles.statsRow, { borderTopColor: theme.divider }]}>
                  <View style={styles.statBox}>
                    <Text style={{ fontSize: 15, fontWeight: '800', color: theme.onSurface }}>
                      {transactions.length}
                    </Text>
                    <Text style={{ fontSize: 11, color: theme.onSurfaceVariant }}>Transactions</Text>
                  </View>
                  <View style={styles.statBox}>
                    <Text style={{ fontSize: 15, fontWeight: '800', color: theme.onSurface }}>
                      {wallets.length}
                    </Text>
                    <Text style={{ fontSize: 11, color: theme.onSurfaceVariant }}>Wallets</Text>
                  </View>
                  <View style={styles.statBox}>
                    <Text style={{ fontSize: 15, fontWeight: '800', color: theme.onSurface }}>
                      {debts.length}
                    </Text>
                    <Text style={{ fontSize: 11, color: theme.onSurfaceVariant }}>Loans</Text>
                  </View>
                </View>

                <Text style={{ fontSize: 11.5, color: theme.onSurfaceVariant }}>
                  Last synced: <Text style={{ fontWeight: '700', color: theme.onSurface }}>{formatRelativeSync(lastSyncedAt)}</Text>
                </Text>

                {syncError && (
                  <Text style={{ fontSize: 11.5, color: theme.error, fontWeight: '600' }}>
                    {syncError}
                  </Text>
                )}

                <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
                  <TouchableOpacity
                    onPress={handleManualSync}
                    disabled={busy || syncStatus === 'syncing'}
                    style={[styles.primaryBtn, { flex: 1, backgroundColor: theme.primary }]}
                    activeOpacity={0.8}
                  >
                    {busy || syncStatus === 'syncing' ? (
                      <ActivityIndicator size="small" color={theme.onPrimary} />
                    ) : (
                      <MaterialCommunityIcons name="sync" size={16} color={theme.onPrimary} />
                    )}
                    <Text style={{ fontSize: 13, fontWeight: '800', color: theme.onPrimary }}>
                      {busy || syncStatus === 'syncing' ? 'Syncing...' : 'Sync Now'}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={handleConfirmSignOut}
                    style={[
                      styles.primaryBtn,
                      {
                        backgroundColor: theme.pillBg,
                        borderWidth: 1,
                        borderColor: theme.divider,
                        paddingHorizontal: 16,
                      },
                    ]}
                    activeOpacity={0.8}
                  >
                    <MaterialCommunityIcons name="logout" size={16} color={theme.error} />
                    <Text style={{ fontSize: 13, fontWeight: '800', color: theme.error }}>Sign Out</Text>
                  </TouchableOpacity>
                </View>
              </View>

              <View style={[styles.infoBox, { backgroundColor: theme.cardBg, borderColor: theme.divider }]}>
                <MaterialCommunityIcons name="shield-lock-outline" size={18} color={theme.primary} />
                <Text style={{ flex: 1, fontSize: 12, color: theme.onSurfaceVariant, lineHeight: 17 }}>
                  Row-by-row real-time sync is active. Changes made on this phone sync automatically to your other signed-in devices, while your app stays 100% offline-capable.
                </Text>
              </View>
            </>
          ) : (
            /* CASE 3: Configured, Signed Out -> Sign In / Sign Up Form */
            <>
              <View style={[styles.infoBox, { backgroundColor: theme.primaryContainer + '88', borderColor: theme.primary + '55' }]}>
                <MaterialCommunityIcons name="cloud-sync-outline" size={18} color={theme.onPrimaryContainer} />
                <Text style={{ flex: 1, fontSize: 12, color: theme.onPrimaryContainer, lineHeight: 17 }}>
                  Optional sign-in: your data works offline right now. Sign in to merge your local records and keep multiple devices synced in real time.
                </Text>
              </View>

              <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.divider }, M3Elevation.level1]}>
                {/* Mode Tabs */}
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {(
                    [
                      { key: 'signin', label: 'Sign In' },
                      { key: 'signup', label: 'Create Account' },
                    ] as const
                  ).map((tab) => {
                    const active = mode === tab.key;
                    return (
                      <TouchableOpacity
                        key={tab.key}
                        onPress={() => {
                          setMode(tab.key);
                          setFeedback(null);
                        }}
                        style={[
                          styles.tabPill,
                          {
                            backgroundColor: active ? theme.primaryContainer : theme.pillBg,
                            borderColor: active ? theme.primary : theme.divider,
                          },
                        ]}
                      >
                        <Text
                          style={{
                            fontSize: 12.5,
                            fontWeight: active ? '800' : '600',
                            color: active ? theme.onPrimaryContainer : theme.onSurfaceVariant,
                          }}
                        >
                          {tab.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {mode === 'signup' && (
                  <TextInput
                    style={[
                      styles.input,
                      { backgroundColor: theme.pillBg, color: theme.onSurface, borderColor: theme.divider },
                    ]}
                    placeholder="Display Name (optional)"
                    placeholderTextColor={theme.onSurfaceVariant}
                    value={displayName}
                    onChangeText={setDisplayName}
                    autoCapitalize="words"
                  />
                )}

                <TextInput
                  style={[
                    styles.input,
                    { backgroundColor: theme.pillBg, color: theme.onSurface, borderColor: theme.divider },
                  ]}
                  placeholder="Email address"
                  placeholderTextColor={theme.onSurfaceVariant}
                  value={email}
                  onChangeText={setEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                />

                {mode !== 'reset' && (
                  <View style={{ position: 'relative', justifyContent: 'center' }}>
                    <TextInput
                      style={[
                        styles.input,
                        {
                          backgroundColor: theme.pillBg,
                          color: theme.onSurface,
                          borderColor: theme.divider,
                          paddingRight: 42,
                        },
                      ]}
                      placeholder="Password (min. 6 characters)"
                      placeholderTextColor={theme.onSurfaceVariant}
                      value={password}
                      onChangeText={setPassword}
                      secureTextEntry={!showPassword}
                      autoCapitalize="none"
                    />
                    <TouchableOpacity
                      onPress={() => setShowPassword((v) => !v)}
                      style={{ position: 'absolute', right: 12 }}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <MaterialCommunityIcons
                        name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                        size={18}
                        color={theme.onSurfaceVariant}
                      />
                    </TouchableOpacity>
                  </View>
                )}

                <TouchableOpacity
                  onPress={handleSubmitAuth}
                  disabled={busy}
                  style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
                  activeOpacity={0.8}
                >
                  {busy ? (
                    <ActivityIndicator size="small" color={theme.onPrimary} />
                  ) : (
                    <MaterialCommunityIcons
                      name={mode === 'signup' ? 'account-plus-outline' : mode === 'reset' ? 'email-fast-outline' : 'login'}
                      size={16}
                      color={theme.onPrimary}
                    />
                  )}
                  <Text style={{ fontSize: 13.5, fontWeight: '800', color: theme.onPrimary }}>
                    {busy
                      ? 'Please wait...'
                      : mode === 'signup'
                        ? 'Create Account & Sync'
                        : mode === 'reset'
                          ? 'Send Password Reset Email'
                          : 'Sign In & Sync'}
                  </Text>
                </TouchableOpacity>

                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <TouchableOpacity
                    onPress={() => {
                      setMode(mode === 'reset' ? 'signin' : 'reset');
                      setFeedback(null);
                    }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '700', color: theme.primary }}>
                      {mode === 'reset' ? 'Back to Sign In' : 'Forgot password?'}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => {
                      Alert.alert(
                        'Reset Firebase Config?',
                        'Clear saved runtime Firebase settings so you can enter a different project?',
                        [
                          { text: 'Cancel', style: 'cancel' },
                          { text: 'Reset', style: 'destructive', onPress: resetFirebaseConfig },
                        ]
                      );
                    }}
                  >
                    <Text style={{ fontSize: 11.5, fontWeight: '600', color: theme.onSurfaceVariant }}>
                      Change Project
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            </>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  scrollContent: {
    padding: 14,
    gap: 14,
    paddingBottom: 32,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 11,
    borderRadius: M3Shape.medium,
    borderWidth: 1,
  },
  card: {
    padding: 14,
    borderRadius: M3Shape.large,
    borderWidth: 1,
    gap: 12,
  },
  infoBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 12,
    borderRadius: M3Shape.medium,
    borderWidth: 1,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: M3Shape.full,
  },
  statsRow: {
    flexDirection: 'row',
    borderTopWidth: 1,
    paddingTop: 10,
  },
  statBox: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  tabPill: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: M3Shape.full,
    borderWidth: 1,
  },
  input: {
    borderWidth: 1,
    borderRadius: M3Shape.small,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13.5,
    fontWeight: '600',
  },
  textArea: {
    minHeight: 110,
    borderWidth: 1,
    borderRadius: M3Shape.small,
    padding: 10,
    fontSize: 12,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 11,
    borderRadius: M3Shape.full,
  },
});
