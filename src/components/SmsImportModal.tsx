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
import { useBudget } from '../context/BudgetContext';
import {
  ParsedMnoTransaction,
  isMnoAlreadyLogged,
  matchMnoContact,
  parseMnoMessages,
} from '../services/mnoParser';
import {
  MnoCategoryRule,
  extractMerchantKeyword,
  resolveMnoCategorization,
} from '../services/mnoCategorizer';
import { loadMnoCategoryRules } from '../services/mnoRulesStorage';
import { SmsRulesModal } from './SmsRulesModal';
import {
  CapturedMnoItem,
  clearAllCapturedNotifications,
  dismissCapturedNotifications,
  getCapturedMnoTransactions,
  isNativeNotificationCaptureAvailable,
  isNotificationAccessGranted,
  openNotificationAccessSettings,
  subscribeToMnoNotifications,
} from '../services/mnoNotifications';

export interface SmsEditOptions {
  nativeIds?: string[];
  presetAction?: 'settle_loan' | 'on_behalf_of';
  matchedPersonName?: string;
  matchedDebtIds?: string[];
}

interface SmsImportModalProps {
  visible: boolean;
  wallets: Wallet[];
  categories: Category[];
  theme: any;
  baseCurrency: string;
  onClose: () => void;
  onQuickLog: (tx: ParsedMnoTransaction) => Promise<void>;
  onEditParsed: (tx: ParsedMnoTransaction, options?: SmsEditOptions) => void;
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
  const { transactions, debts, updateWallet } = useBudget();
  const insets = useSafeAreaInsets();
  const topInset = Math.max(
    insets.top,
    Platform.OS === 'android' ? Math.max(StatusBar.currentHeight || 0, 28) : 0
  );
  const bottomInset = Math.max(insets.bottom, Platform.OS === 'android' ? 24 : 16);

  const [rawText, setRawText] = useState('');
  const [loggedIds, setLoggedIds] = useState<Set<string>>(new Set());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [syncingWalletId, setSyncingWalletId] = useState<string | null>(null);
  const [balanceSyncBanner, setBalanceSyncBanner] = useState<{
    walletId: string;
    walletName: string;
    appBalance: number;
    smsBalance: number;
    currency: string;
  } | null>(null);
  const [hasNotifAccess, setHasNotifAccess] = useState<boolean>(false);
  const [capturedItems, setCapturedItems] = useState<CapturedMnoItem[]>([]);
  const [rules, setRules] = useState<MnoCategoryRule[]>([]);
  const [rulesModalVisible, setRulesModalVisible] = useState<boolean>(false);
  const [rulePrefill, setRulePrefill] = useState<{
    keyword?: string;
    txType?: 'any' | 'expense' | 'income';
    categoryId?: string;
    subcategoryId?: string;
  }>({});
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
    setBalanceSyncBanner(null);
    setRules(loadMnoCategoryRules());
    refreshCapturedQueue();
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

  const enrichItem = useCallback(
    (item: ParsedMnoTransaction): ParsedMnoTransaction => {
      if (item.type === 'transfer') return item;
      const resolved = resolveMnoCategorization(item, categories, rules, transactions);
      return {
        ...item,
        suggestedCategoryId: resolved.categoryId ?? item.suggestedCategoryId,
        suggestedSubcategoryId: resolved.subcategoryId ?? item.suggestedSubcategoryId,
        suggestedWalletId: resolved.walletId ?? item.suggestedWalletId,
        categoryMatchSource: resolved.matchSource,
      };
    },
    [categories, rules, transactions]
  );

  const enrichedCapturedItems = useMemo(
    () => capturedItems.map((c) => ({ ...c, parsed: enrichItem(c.parsed) })),
    [capturedItems, enrichItem]
  );

  const parsedList = useMemo(
    () => parseMnoMessages(rawText, wallets, categories).map(enrichItem),
    [rawText, wallets, categories, enrichItem]
  );

  const handlePasteClipboard = async () => {
    try {
      const clip = await Clipboard.getStringAsync();
      if (clip) setRawText(clip);
    } catch {
      // ignore
    }
  };

  const handleSyncWalletBalance = async (walletId: string, targetBalance: number) => {
    const w = wallets.find((x) => x.id === walletId);
    if (!w) return;
    setSyncingWalletId(walletId);
    try {
      await updateWallet({ ...w, current_balance: targetBalance });
      setBalanceSyncBanner((prev) => (prev?.walletId === walletId ? null : prev));
    } finally {
      setSyncingWalletId(null);
    }
  };

  const handleLog = async (item: ParsedMnoTransaction, nativeIds?: string[]) => {
    setBusyId(item.id);
    try {
      const wallet = wallets.find((w) => w.id === item.suggestedWalletId);
      const prevBal = wallet?.current_balance ?? 0;
      const expectedAfter =
        item.type === 'income'
          ? prevBal + item.amount
          : item.type === 'transfer'
            ? prevBal - item.amount - (item.tax_amount || 0)
            : prevBal - item.amount;

      await onQuickLog(item);

      if (wallet && item.updatedBalance !== undefined && Math.abs(expectedAfter - item.updatedBalance) >= 1) {
        setBalanceSyncBanner({
          walletId: wallet.id,
          walletName: wallet.name,
          appBalance: Math.round(expectedAfter * 100) / 100,
          smsBalance: item.updatedBalance,
          currency: item.currency || wallet.currency || baseCurrency,
        });
      }

      if (nativeIds && nativeIds.length > 0) {
        await dismissCapturedNotifications(nativeIds);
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

  const renderParsedCard = (
    item: ParsedMnoTransaction,
    opts: { key: string; nativeIds?: string[]; isCaptured?: boolean }
  ) => {
    const isTransfer = item.type === 'transfer';
    const isExp = item.type === 'expense';
    const wallet = wallets.find((w) => w.id === item.suggestedWalletId);
    const toWallet = item.suggestedToWalletId
      ? wallets.find((w) => w.id === item.suggestedToWalletId)
      : undefined;
    const cat = categories.find((c) => c.id === item.suggestedCategoryId);
    const sub = cat?.subcategories?.find((s) => s.id === item.suggestedSubcategoryId);
    const alreadyInDb = isMnoAlreadyLogged(item, transactions);
    const isLogged = loggedIds.has(item.id);
    const isBusy = busyId === item.id;
    const contactMatch = matchMnoContact(item, debts);
    const curr = item.currency || baseCurrency;

    const showInlineBalanceDrift =
      Boolean(wallet) &&
      item.updatedBalance !== undefined &&
      (alreadyInDb || isLogged) &&
      Math.abs((wallet?.current_balance ?? 0) - item.updatedBalance) >= 1;

    const amountColor = isTransfer ? theme.primary : isExp ? theme.error : theme.success;
    const amountPrefix = isTransfer ? '⇄ ' : isExp ? '-' : '+';

    return (
      <View
        key={opts.key}
        style={[
          styles.resultCard,
          {
            backgroundColor: theme.cardBg,
            borderColor:
              isLogged || alreadyInDb
                ? theme.success + '88'
                : isTransfer
                  ? theme.primary + '88'
                  : opts.isCaptured
                    ? theme.primary + '66'
                    : theme.divider,
            opacity: alreadyInDb && !isLogged ? 0.88 : 1,
          },
          M3Elevation.level1,
        ]}
      >
        {/* Top Row: Provider badge, date/time, amount, dismiss */}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, flexWrap: 'wrap' }}>
            <View
              style={[
                styles.providerBadge,
                { backgroundColor: isTransfer ? theme.secondaryContainer || theme.primaryContainer : theme.primaryContainer },
              ]}
            >
              <Text style={{ fontSize: 10.5, fontWeight: '800', color: theme.onPrimaryContainer }}>
                {isTransfer ? `${item.provider} → ${item.toProvider || ''}` : item.provider}
              </Text>
            </View>
            {isTransfer && (
              <View style={[styles.providerBadge, { backgroundColor: theme.primary }]}>
                <Text style={{ fontSize: 10, fontWeight: '800', color: theme.onPrimary }}>
                  TRANSFER
                </Text>
              </View>
            )}
            {(alreadyInDb || isLogged) && (
              <View style={[styles.providerBadge, { backgroundColor: theme.successContainer }]}>
                <Text style={{ fontSize: 10, fontWeight: '800', color: theme.onSuccessContainer }}>
                  Already Logged
                </Text>
              </View>
            )}
            <Text style={{ fontSize: 11.5, fontWeight: '600', color: theme.onSurfaceVariant }} numberOfLines={1}>
              {item.date}{item.time ? ` • ${item.time}` : ''}
            </Text>
          </View>
          <Text style={{ fontSize: 15, fontWeight: '800', color: amountColor }}>
            {amountPrefix}{formatCurrency(item.amount, curr)}
          </Text>
          {opts.isCaptured && opts.nativeIds && (
            <TouchableOpacity
              onPress={async () => {
                await dismissCapturedNotifications(opts.nativeIds!);
                await refreshCapturedQueue();
              }}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityLabel="Dismiss notification"
            >
              <MaterialCommunityIcons name="close" size={16} color={theme.onSurfaceVariant} />
            </TouchableOpacity>
          )}
        </View>

        <Text style={{ fontSize: 13, fontWeight: '700', color: theme.onSurface }} numberOfLines={2}>
          {item.note}
        </Text>

        {/* Metadata Chips */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {isTransfer ? (
            <View style={[styles.metaChip, { backgroundColor: theme.pillBg }]}>
              <Text style={{ fontSize: 11, fontWeight: '700', color: theme.onSurface }}>
                {wallet?.name || item.provider} → {toWallet?.name || item.toProvider}
              </Text>
            </View>
          ) : (
            wallet && (
              <View style={[styles.metaChip, { backgroundColor: theme.pillBg }]}>
                <Text style={{ fontSize: 11, fontWeight: '700', color: theme.onSurface }}>
                  Wallet: {wallet.name}
                </Text>
              </View>
            )
          )}
          {!isTransfer && cat && (
            <View
              style={[
                styles.metaChip,
                {
                  backgroundColor:
                    item.categoryMatchSource === 'user_rule'
                      ? theme.primaryContainer
                      : theme.pillBg,
                },
              ]}
            >
              <Text
                style={{
                  fontSize: 11,
                  fontWeight: '700',
                  color:
                    item.categoryMatchSource === 'user_rule'
                      ? theme.onPrimaryContainer
                      : theme.onSurface,
                }}
              >
                {cat.name}
                {sub ? ` › ${sub.name}` : ''}
                {item.categoryMatchSource === 'user_rule'
                  ? ' (Rule)'
                  : item.categoryMatchSource === 'learned_rule'
                    ? ' (Learned)'
                    : ''}
              </Text>
            </View>
          )}
          {!isTransfer && (
            <TouchableOpacity
              onPress={() => {
                setRulePrefill({
                  keyword: extractMerchantKeyword(item),
                  txType: item.type === 'income' ? 'income' : 'expense',
                  categoryId: item.suggestedCategoryId,
                  subcategoryId: item.suggestedSubcategoryId,
                });
                setRulesModalVisible(true);
              }}
              style={[
                styles.metaChip,
                {
                  backgroundColor: theme.surface,
                  borderWidth: 1,
                  borderColor: theme.primary + '55',
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 3,
                },
              ]}
            >
              <MaterialCommunityIcons name="tag-plus-outline" size={11} color={theme.primary} />
              <Text style={{ fontSize: 10.5, fontWeight: '800', color: theme.primary }}>
                {item.categoryMatchSource === 'user_rule' ? 'Edit Rule' : '+ Rule'}
              </Text>
            </TouchableOpacity>
          )}
          {item.tax_amount > 0 && (
            <View style={[styles.metaChip, { backgroundColor: theme.errorContainer }]}>
              <Text style={{ fontSize: 11, fontWeight: '700', color: theme.onErrorContainer }}>
                Fee: {formatCurrency(item.tax_amount, curr)}
              </Text>
            </View>
          )}
          {item.updatedBalance !== undefined && (
            <View style={[styles.metaChip, { backgroundColor: theme.pillBg }]}>
              <Text style={{ fontSize: 11, fontWeight: '600', color: theme.onSurfaceVariant }}>
                SMS Bal: {formatCurrency(item.updatedBalance, curr)}
              </Text>
            </View>
          )}
        </View>

        {/* Contact / Open Loan Match Chip */}
        {contactMatch && (contactMatch.owedToMe > 0 || contactMatch.iOwe > 0) && (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              paddingHorizontal: 10,
              paddingVertical: 7,
              borderRadius: M3Shape.small,
              backgroundColor: theme.primaryContainer + 'AA',
            }}
          >
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <MaterialCommunityIcons name="account-cash-outline" size={15} color={theme.onPrimaryContainer} />
              <Text style={{ flex: 1, fontSize: 11.5, fontWeight: '700', color: theme.onPrimaryContainer }}>
                Matches {contactMatch.personName}
                {item.type === 'income' && contactMatch.owedToMe > 0
                  ? ` • Owes you ${formatCurrency(contactMatch.owedToMe, curr)}`
                  : item.type === 'expense' && contactMatch.iOwe > 0
                    ? ` • You owe ${formatCurrency(contactMatch.iOwe, curr)}`
                    : contactMatch.owedToMe > 0
                      ? ` • Owes you ${formatCurrency(contactMatch.owedToMe, curr)}`
                      : ` • You owe ${formatCurrency(contactMatch.iOwe, curr)}`}
              </Text>
            </View>
            {item.type === 'income' && contactMatch.owedToMe > 0 && (
              <TouchableOpacity
                onPress={() =>
                  onEditParsed(item, {
                    nativeIds: opts.nativeIds,
                    presetAction: 'settle_loan',
                    matchedPersonName: contactMatch.personName,
                    matchedDebtIds: contactMatch.openDebts
                      .filter((d) => d.type === 'lent')
                      .map((d) => d.id),
                  })
                }
                style={{
                  paddingHorizontal: 9,
                  paddingVertical: 4,
                  borderRadius: M3Shape.full,
                  backgroundColor: theme.surface,
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: '800', color: theme.primary }}>
                  Settle Loan
                </Text>
              </TouchableOpacity>
            )}
            {item.type === 'expense' && contactMatch.iOwe > 0 && (
              <TouchableOpacity
                onPress={() =>
                  onEditParsed(item, {
                    nativeIds: opts.nativeIds,
                    presetAction: 'on_behalf_of',
                    matchedPersonName: contactMatch.personName,
                  })
                }
                style={{
                  paddingHorizontal: 9,
                  paddingVertical: 4,
                  borderRadius: M3Shape.full,
                  backgroundColor: theme.surface,
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: '800', color: theme.primary }}>
                  On Behalf Of
                </Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {/* Inline Wallet Balance Sync */}
        {showInlineBalanceDrift && wallet && item.updatedBalance !== undefined && (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              paddingHorizontal: 10,
              paddingVertical: 7,
              borderRadius: M3Shape.small,
              backgroundColor: '#FEF3C7',
            }}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 11, fontWeight: '800', color: '#92400E' }}>
                {wallet.name} balance differs from SMS
              </Text>
              <Text style={{ fontSize: 10.5, color: '#92400E' }}>
                App: {formatCurrency(wallet.current_balance, curr)} • SMS: {formatCurrency(item.updatedBalance, curr)}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => handleSyncWalletBalance(wallet.id, item.updatedBalance!)}
              disabled={syncingWalletId === wallet.id}
              style={{
                paddingHorizontal: 9,
                paddingVertical: 5,
                borderRadius: M3Shape.full,
                backgroundColor: '#92400E',
              }}
            >
              <Text style={{ fontSize: 11, fontWeight: '800', color: '#FFF' }}>
                {syncingWalletId === wallet.id ? 'Syncing...' : 'Sync'}
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Action Buttons */}
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 2 }}>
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
            onPress={() => onEditParsed(item, { nativeIds: opts.nativeIds })}
            disabled={isBusy}
          >
            <MaterialCommunityIcons name="pencil-outline" size={14} color={theme.onSurface} />
            <Text style={{ fontSize: 12, fontWeight: '700', color: theme.onSurface }}>
              {isTransfer ? 'Edit Transfer' : 'Edit & Categorize'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.cardBtn,
              {
                flex: 1,
                backgroundColor: isLogged
                  ? theme.successContainer
                  : alreadyInDb
                    ? theme.pillBg
                    : theme.primary,
                borderWidth: alreadyInDb && !isLogged ? 1 : 0,
                borderColor: theme.divider,
              },
            ]}
            onPress={() => !isLogged && handleLog(item, opts.nativeIds)}
            disabled={isLogged || isBusy}
          >
            <MaterialCommunityIcons
              name={isLogged ? 'check-circle' : isTransfer ? 'swap-horizontal' : 'check'}
              size={14}
              color={
                isLogged
                  ? theme.onSuccessContainer
                  : alreadyInDb
                    ? theme.onSurface
                    : theme.onPrimary
              }
            />
            <Text
              style={{
                fontSize: 12,
                fontWeight: '800',
                color: isLogged
                  ? theme.onSuccessContainer
                  : alreadyInDb
                    ? theme.onSurface
                    : theme.onPrimary,
              }}
            >
              {isLogged
                ? 'Logged'
                : isBusy
                  ? 'Saving...'
                  : alreadyInDb
                    ? 'Log Again'
                    : isTransfer
                      ? '1-Tap Transfer'
                      : '1-Tap Log'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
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
            onPress={() => {
              setRulePrefill({});
              setRulesModalVisible(true);
            }}
            style={[
              styles.pastePill,
              { backgroundColor: theme.pillBg, borderWidth: 1, borderColor: theme.divider },
            ]}
            activeOpacity={0.75}
          >
            <MaterialCommunityIcons name="tune-variant" size={14} color={theme.onSurface} />
            <Text style={{ fontSize: 11.5, fontWeight: '800', color: theme.onSurface }}>
              Rules{rules.length > 0 ? ` (${rules.length})` : ''}
            </Text>
          </TouchableOpacity>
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
          {/* Post-Log Wallet Balance Drift Banner */}
          {balanceSyncBanner && (
            <View
              style={[
                styles.inputCard,
                {
                  backgroundColor: '#FEF3C7',
                  borderColor: '#D97706',
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                },
              ]}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#92400E' }}>
                  Sync {balanceSyncBanner.walletName} Balance?
                </Text>
                <Text style={{ fontSize: 11, color: '#92400E' }}>
                  App: {formatCurrency(balanceSyncBanner.appBalance, balanceSyncBanner.currency)} • SMS:{' '}
                  {formatCurrency(balanceSyncBanner.smsBalance, balanceSyncBanner.currency)}
                </Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <TouchableOpacity
                  onPress={() =>
                    handleSyncWalletBalance(balanceSyncBanner.walletId, balanceSyncBanner.smsBalance)
                  }
                  disabled={syncingWalletId === balanceSyncBanner.walletId}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                    borderRadius: M3Shape.full,
                    backgroundColor: '#92400E',
                  }}
                >
                  <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#FFF' }}>
                    {syncingWalletId === balanceSyncBanner.walletId ? 'Syncing...' : 'Sync'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setBalanceSyncBanner(null)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                  <MaterialCommunityIcons name="close" size={16} color="#92400E" />
                </TouchableOpacity>
              </View>
            </View>
          )}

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
          {enrichedCapturedItems.length > 0 && (
            <View style={{ gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text style={{ fontSize: 12, fontWeight: '800', color: theme.primary }}>
                  CAPTURED NOTIFICATIONS ({enrichedCapturedItems.length})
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

              {enrichedCapturedItems.map(({ nativeId, pairedNativeIds, parsed: item }) =>
                renderParsedCard(item, {
                  key: nativeId,
                  nativeIds: pairedNativeIds && pairedNativeIds.length > 0 ? pairedNativeIds : [nativeId],
                  isCaptured: true,
                })
              )}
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
              parsedList.map((item) => renderParsedCard(item, { key: item.id }))
            )}
          </View>
        </ScrollView>
      </View>

      <SmsRulesModal
        visible={rulesModalVisible}
        rules={rules}
        categories={categories}
        wallets={wallets}
        theme={theme}
        prefillKeyword={rulePrefill.keyword}
        prefillTxType={rulePrefill.txType}
        prefillCategoryId={rulePrefill.categoryId}
        prefillSubcategoryId={rulePrefill.subcategoryId}
        onRulesChange={setRules}
        onClose={() => setRulesModalVisible(false)}
      />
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
