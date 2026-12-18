import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AppState,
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
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { M3Elevation, M3Shape } from '../theme';
import { Category, Wallet } from '../types';
import { formatCurrency } from '../utils/format';
import { ParsedMnoTransaction, parseMnoMessages } from '../services/mnoParser';
import {
  CapturedMnoItem,
  clearAllCapturedNotifications,
  dismissCapturedNotification,
  getCapturedMnoTransactions,
  isNativeNotificationCaptureAvailable,
  isNotificationAccessGranted,
  openNotificationAccessSettings,
  subscribeToMnoNotifications,
} from '../services/mnoNotifications';

interface SmsImportModalProps {
  visible: boolean;
  wallets: Wallet[];
  categories: Category[];
  theme: any;
  baseCurrency: string;
  onClose: () => void;
  onQuickLog: (tx: ParsedMnoTransaction) => Promise<void>;
  onEditParsed: (tx: ParsedMnoTransaction, nativeId?: string) => void;
  onPendingCountChange?: (count: number) => void;
}

export const SmsImportModal: React.FC<SmsImportModalProps> = ({
  visible,
  wallets,
  categories,
  theme,
  baseCurrency,
  onClose,
  onQuickLog,
  onEditParsed,
  onPendingCountChange,
}) => {
  const insets = useSafeAreaInsets();
  const topInset = Math.max(
    insets.top,
    Platform.OS === 'android' ? Math.max(StatusBar.currentHeight || 0, 28) : 0
  );
  const bottomInset = Math.max(insets.bottom, Platform.OS === 'android' ? 24 : 16);

  const [rawText, setRawText] = useState('');
  const [loggedIds, setLoggedIds] = useState<Set<string>>(new Set());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [hasNotifAccess, setHasNotifAccess] = useState<boolean>(false);
  const [capturedItems, setCapturedItems] = useState<CapturedMnoItem[]>([]);
  const nativeSupported = isNativeNotificationCaptureAvailable();

  const refreshCapturedQueue = useCallback(async () => {
    if (!nativeSupported) return;
    const granted = await isNotificationAccessGranted();
    setHasNotifAccess(granted);
    if (granted) {
      const items = await getCapturedMnoTransactions(wallets, categories);
      setCapturedItems(items);
      onPendingCountChange?.(items.length);
    } else {
      setCapturedItems([]);
      onPendingCountChange?.(0);
    }
  }, [nativeSupported, wallets, categories, onPendingCountChange]);

  useEffect(() => {
    if (!visible) return;
    setLoggedIds(new Set());
    refreshCapturedQueue();
    // Auto-read clipboard on open if it contains recognizable MNO/bank SMS
    Clipboard.getStringAsync()
      .then((clip) => {
        if (!clip || !clip.trim()) return;
        const found = parseMnoMessages(clip, wallets, categories);
        if (found.length > 0) {
          setRawText(clip);
        }
      })
      .catch(() => {});

    const unsub = subscribeToMnoNotifications(() => {
      refreshCapturedQueue();
    });
    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        refreshCapturedQueue();
      }
    });
    return () => {
      unsub();
      appSub.remove();
    };
  }, [visible, refreshCapturedQueue]);

  const parsedList = useMemo(
    () => parseMnoMessages(rawText, wallets, categories),
    [rawText, wallets, categories]
  );

  const handlePasteClipboard = async () => {
    try {
      const clip = await Clipboard.getStringAsync();
      if (clip) setRawText(clip);
    } catch {
      // ignore
    }
  };

  const handleLog = async (item: ParsedMnoTransaction, nativeId?: string) => {
    setBusyId(item.id);
    try {
      await onQuickLog(item);
      if (nativeId) {
        await dismissCapturedNotification(nativeId);
        await refreshCapturedQueue();
      } else {
        setLoggedIds((prev) => {
          const next = new Set(prev);
          next.add(item.id);
          return next;
        });
      }
    } finally {
      setBusyId(null);
    }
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
        <View style={[styles.header, { borderBottomColor: theme.divider, backgroundColor: theme.surface }]}>
          <TouchableOpacity onPress={onClose} style={styles.iconBtn} accessibilityLabel="Close SMS import">
            <MaterialCommunityIcons name="arrow-left" size={22} color={theme.onSurface} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: theme.onSurface }]}>Import from MNO / Bank SMS</Text>
            <Text style={{ fontSize: 11.5, color: theme.onSurfaceVariant }}>
              Selcom • HaloPesa • Mixx by Yas • CRDB
            </Text>
          </View>
          <TouchableOpacity
            onPress={handlePasteClipboard}
            style={[styles.pastePill, { backgroundColor: theme.primaryContainer }]}
            activeOpacity={0.75}
          >
            <MaterialCommunityIcons name="content-paste" size={14} color={theme.onPrimaryContainer} />
            <Text style={{ fontSize: 12, fontWeight: '800', color: theme.onPrimaryContainer }}>Paste</Text>
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          {/* Android Auto-Capture Notification Access Banner */}
          {nativeSupported && (
            <View
              style={[
                styles.inputCard,
                {
                  backgroundColor: hasNotifAccess ? theme.successContainer : theme.primaryContainer,
                  borderColor: hasNotifAccess ? theme.success : theme.primary,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                },
              ]}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <MaterialCommunityIcons
                    name={hasNotifAccess ? 'bell-check-outline' : 'bell-ring-outline'}
                    size={16}
                    color={hasNotifAccess ? theme.onSuccessContainer : theme.onPrimaryContainer}
                  />
                  <Text
                    style={{
                      fontSize: 12.5,
                      fontWeight: '800',
                      color: hasNotifAccess ? theme.onSuccessContainer : theme.onPrimaryContainer,
                    }}
                  >
                    {hasNotifAccess ? 'Auto-Capture Active' : 'Enable Background Auto-Capture'}
                  </Text>
                </View>
                <Text
                  style={{
                    fontSize: 11,
                    color: hasNotifAccess ? theme.onSuccessContainer : theme.onPrimaryContainer,
                    opacity: 0.9,
                  }}
                >
                  {hasNotifAccess
                    ? 'Selcom, HaloPesa, Mixx & CRDB notifications are captured automatically.'
                    : 'Grant Android Notification Access to capture MNO & bank alerts automatically.'}
                </Text>
              </View>
              <TouchableOpacity
                onPress={openNotificationAccessSettings}
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  borderRadius: M3Shape.full,
                  backgroundColor: theme.surface,
                }}
              >
                <Text style={{ fontSize: 11.5, fontWeight: '800', color: theme.primary }}>
                  {hasNotifAccess ? 'Settings' : 'Enable'}
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Captured Notifications Inbox */}
          {capturedItems.length > 0 && (
            <View style={{ gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text style={{ fontSize: 12, fontWeight: '800', color: theme.primary }}>
                  CAPTURED NOTIFICATIONS ({capturedItems.length})
                </Text>
                <TouchableOpacity
                  onPress={async () => {
                    await clearAllCapturedNotifications();
                    await refreshCapturedQueue();
                  }}
                >
                  <Text style={{ fontSize: 11.5, fontWeight: '700', color: theme.error }}>Clear All</Text>
                </TouchableOpacity>
              </View>

              {capturedItems.map(({ nativeId, parsed: item }) => {
                const isExp = item.type === 'expense';
                const wallet = wallets.find((w) => w.id === item.suggestedWalletId);
                const cat = categories.find((c) => c.id === item.suggestedCategoryId);
                const isBusy = busyId === item.id;

                return (
                  <View
                    key={nativeId}
                    style={[
                      styles.resultCard,
                      { backgroundColor: theme.cardBg, borderColor: theme.primary + '66' },
                      M3Elevation.level1,
                    ]}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                        <View style={[styles.providerBadge, { backgroundColor: theme.primaryContainer }]}>
                          <Text style={{ fontSize: 10.5, fontWeight: '800', color: theme.onPrimaryContainer }}>
                            {item.provider}
                          </Text>
                        </View>
                        <Text style={{ fontSize: 11.5, fontWeight: '600', color: theme.onSurfaceVariant }} numberOfLines={1}>
                          {item.date}{item.time ? ` • ${item.time}` : ''}
                        </Text>
                      </View>
                      <Text style={{ fontSize: 15, fontWeight: '800', color: isExp ? theme.error : theme.success }}>
                        {isExp ? '-' : '+'}{formatCurrency(item.amount, item.currency || baseCurrency)}
                      </Text>
                      <TouchableOpacity
                        onPress={async () => {
                          await dismissCapturedNotification(nativeId);
                          await refreshCapturedQueue();
                        }}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        accessibilityLabel="Dismiss notification"
                      >
                        <MaterialCommunityIcons name="close" size={16} color={theme.onSurfaceVariant} />
                      </TouchableOpacity>
                    </View>

                    <Text style={{ fontSize: 13, fontWeight: '700', color: theme.onSurface }} numberOfLines={2}>
                      {item.note}
                    </Text>

                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                      {wallet && (
                        <View style={[styles.metaChip, { backgroundColor: theme.pillBg }]}>
                          <Text style={{ fontSize: 11, fontWeight: '700', color: theme.onSurface }}>
                            Wallet: {wallet.name}
                          </Text>
                        </View>
                      )}
                      {cat && (
                        <View style={[styles.metaChip, { backgroundColor: theme.pillBg }]}>
                          <Text style={{ fontSize: 11, fontWeight: '700', color: theme.onSurface }}>
                            Category: {cat.name}
                          </Text>
                        </View>
                      )}
                      {item.tax_amount > 0 && (
                        <View style={[styles.metaChip, { backgroundColor: theme.errorContainer }]}>
                          <Text style={{ fontSize: 11, fontWeight: '700', color: theme.onErrorContainer }}>
                            Fee: {formatCurrency(item.tax_amount, item.currency || baseCurrency)}
                          </Text>
                        </View>
                      )}
                    </View>

                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                      <TouchableOpacity
                        style={[
                          styles.cardBtn,
                          {
                            flex: 1,
                            backgroundColor: theme.pillBg,
                            borderWidth: 1,
                            borderColor: theme.divider,
                          },
                        ]}
                        onPress={() => onEditParsed(item, nativeId)}
                        disabled={isBusy}
                      >
                        <MaterialCommunityIcons name="pencil-outline" size={14} color={theme.onSurface} />
                        <Text style={{ fontSize: 12, fontWeight: '700', color: theme.onSurface }}>
                          Edit & Categorize
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.cardBtn, { flex: 1, backgroundColor: theme.primary }]}
                        onPress={() => handleLog(item, nativeId)}
                        disabled={isBusy}
                      >
                        <MaterialCommunityIcons name="check" size={14} color={theme.onPrimary} />
                        <Text style={{ fontSize: 12, fontWeight: '800', color: theme.onPrimary }}>
                          {isBusy ? 'Saving...' : '1-Tap Log'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })}
            </View>
          )}

          {/* Input box */}
          <View style={[styles.inputCard, { backgroundColor: theme.surface, borderColor: theme.divider }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <Text style={{ fontSize: 11, fontWeight: '800', color: theme.onSurfaceVariant, letterSpacing: 0.5 }}>
                PASTE ONE OR MORE CONFIRMATION SMS
              </Text>
              {rawText.length > 0 && (
                <TouchableOpacity onPress={() => setRawText('')}>
                  <Text style={{ fontSize: 11.5, fontWeight: '700', color: theme.error }}>Clear</Text>
                </TouchableOpacity>
              )}
            </View>
            <TextInput
              style={[
                styles.textArea,
                {
                  backgroundColor: theme.pillBg,
                  color: theme.onSurface,
                  borderColor: theme.divider,
                },
              ]}
              multiline
              placeholder="Paste Selcom, HaloPesa, Mixx by Yas, or CRDB SMS messages here..."
              placeholderTextColor={theme.onSurfaceVariant}
              value={rawText}
              onChangeText={setRawText}
              textAlignVertical="top"
            />
          </View>

          {/* Detected transactions */}
          <View style={{ gap: 8 }}>
            <Text style={{ fontSize: 12, fontWeight: '800', color: theme.onSurfaceVariant }}>
              DETECTED TRANSACTIONS ({parsedList.length})
            </Text>

            {parsedList.length === 0 ? (
              <View style={[styles.emptyBox, { backgroundColor: theme.cardBg, borderColor: theme.divider }]}>
                <MaterialCommunityIcons name="message-text-outline" size={28} color={theme.onSurfaceVariant} />
                <Text style={{ fontSize: 13, fontWeight: '700', color: theme.onSurface }}>
                  No transactions detected yet
                </Text>
                <Text style={{ fontSize: 11.5, color: theme.onSurfaceVariant, textAlign: 'center' }}>
                  Copy an SMS from Selcom, HaloPesa, Mixx by Yas, or CRDB and tap Paste above. OTP codes & duplicates are ignored automatically.
                </Text>
              </View>
            ) : (
              parsedList.map((item) => {
                const isExp = item.type === 'expense';
                const wallet = wallets.find((w) => w.id === item.suggestedWalletId);
                const cat = categories.find((c) => c.id === item.suggestedCategoryId);
                const isLogged = loggedIds.has(item.id);
                const isBusy = busyId === item.id;

                return (
                  <View
                    key={item.id}
                    style={[
                      styles.resultCard,
                      {
                        backgroundColor: theme.cardBg,
                        borderColor: isLogged ? theme.success : theme.divider,
                      },
                      M3Elevation.level1,
                    ]}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                        <View style={[styles.providerBadge, { backgroundColor: theme.primaryContainer }]}>
                          <Text style={{ fontSize: 10.5, fontWeight: '800', color: theme.onPrimaryContainer }}>
                            {item.provider}
                          </Text>
                        </View>
                        <Text style={{ fontSize: 11.5, fontWeight: '600', color: theme.onSurfaceVariant }} numberOfLines={1}>
                          {item.date}{item.time ? ` • ${item.time}` : ''}
                        </Text>
                      </View>
                      <Text style={{ fontSize: 15, fontWeight: '800', color: isExp ? theme.error : theme.success }}>
                        {isExp ? '-' : '+'}{formatCurrency(item.amount, item.currency || baseCurrency)}
                      </Text>
                    </View>

                    <Text style={{ fontSize: 13, fontWeight: '700', color: theme.onSurface }} numberOfLines={2}>
                      {item.note}
                    </Text>

                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                      {wallet && (
                        <View style={[styles.metaChip, { backgroundColor: theme.pillBg }]}>
                          <Text style={{ fontSize: 11, fontWeight: '700', color: theme.onSurface }}>
                            Wallet: {wallet.name}
                          </Text>
                        </View>
                      )}
                      {cat && (
                        <View style={[styles.metaChip, { backgroundColor: theme.pillBg }]}>
                          <Text style={{ fontSize: 11, fontWeight: '700', color: theme.onSurface }}>
                            Category: {cat.name}
                          </Text>
                        </View>
                      )}
                      {item.tax_amount > 0 && (
                        <View style={[styles.metaChip, { backgroundColor: theme.errorContainer }]}>
                          <Text style={{ fontSize: 11, fontWeight: '700', color: theme.onErrorContainer }}>
                            Fee: {formatCurrency(item.tax_amount, item.currency || baseCurrency)}
                          </Text>
                        </View>
                      )}
                    </View>

                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                      <TouchableOpacity
                        style={[
                          styles.cardBtn,
                          {
                            flex: 1,
                            backgroundColor: theme.pillBg,
                            borderWidth: 1,
                            borderColor: theme.divider,
                          },
                        ]}
                        onPress={() => onEditParsed(item)}
                        disabled={isBusy}
                      >
                        <MaterialCommunityIcons name="pencil-outline" size={14} color={theme.onSurface} />
                        <Text style={{ fontSize: 12, fontWeight: '700', color: theme.onSurface }}>
                          Edit & Categorize
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[
                          styles.cardBtn,
                          {
                            flex: 1,
                            backgroundColor: isLogged ? theme.successContainer : theme.primary,
                          },
                        ]}
                        onPress={() => !isLogged && handleLog(item)}
                        disabled={isLogged || isBusy}
                      >
                        <MaterialCommunityIcons
                          name={isLogged ? 'check-circle' : 'check'}
                          size={14}
                          color={isLogged ? theme.onSuccessContainer : theme.onPrimary}
                        />
                        <Text
                          style={{
                            fontSize: 12,
                            fontWeight: '800',
                            color: isLogged ? theme.onSuccessContainer : theme.onPrimary,
                          }}
                        >
                          {isLogged ? 'Logged' : isBusy ? 'Saving...' : '1-Tap Log'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })
            )}
          </View>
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
  iconBtn: { padding: 4 },
  title: { fontSize: 16, fontWeight: '800' },
  pastePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: M3Shape.full,
  },
  scrollContent: {
    padding: 14,
    gap: 14,
    paddingBottom: 32,
  },
  inputCard: {
    padding: 12,
    borderRadius: M3Shape.medium,
    borderWidth: 1,
  },
  textArea: {
    minHeight: 92,
    maxHeight: 160,
    borderRadius: M3Shape.small,
    borderWidth: 1,
    padding: 10,
    fontSize: 12.5,
  },
  emptyBox: {
    padding: 20,
    borderRadius: M3Shape.medium,
    borderWidth: 1,
    alignItems: 'center',
    gap: 6,
  },
  resultCard: {
    padding: 12,
    borderRadius: M3Shape.medium,
    borderWidth: 1,
    gap: 8,
  },
  providerBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: M3Shape.full,
  },
  metaChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  cardBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 8,
    borderRadius: M3Shape.full,
  },
});
