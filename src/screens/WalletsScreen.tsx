import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Modal,
  Alert,
  Platform,
  StatusBar,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useBudget, getWalletSpendableBalance } from '../context/BudgetContext';
import { lightTheme, darkTheme, M3Shape, M3Elevation } from '../theme';
import { Wallet, Transaction, BillFrequency, RecurrenceEndType, DebtItem } from '../types';
import { formatCurrency, formatTypingNumber, parseCleanNumber } from '../utils/format';
import { TransactionDetailModal } from '../components/TransactionDetailModal';
import { TransactionDetailsModal } from '../components/TransactionDetailsModal';
import { DebtsModal } from '../components/DebtsModal';
import { RecurringBillsModal } from '../components/RecurringBillsModal';

export const WalletsScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const topInset = Math.max(insets.top, Platform.OS === 'android' ? Math.max(StatusBar.currentHeight || 0, 28) : 0);
  const bottomInset = Math.max(insets.bottom, Platform.OS === 'android' ? 48 : 20);
  const {
    wallets,
    totalConvertedBalance,
    settings,
    addWallet,
    updateWallet,
    deleteWallet,
    transferBetweenWallets,
    transactions,
    recurringBills,
    categories,
    budgets,
    debts,
    deleteDebt,
    allCycles,
    currentCycle,
    addTransaction,
    deleteTransaction,
    updateTransaction,
    addSubcategory,
  } = useBudget();

  const theme = settings.theme_mode === 'dark' ? darkTheme : lightTheme;

  // Sub-tab
  const [moneyTab, setMoneyTab] = useState<'wallets' | 'loans' | 'bills'>('wallets');

  // Modals
  const [walletModalVisible, setWalletModalVisible] = useState(false);
  const [transferModalVisible, setTransferModalVisible] = useState(false);
  const [recurringBillsModalVisible, setRecurringBillsModalVisible] = useState(false);
  const [editingWallet, setEditingWallet] = useState<Wallet | null>(null);

  // Selected Wallet Detail & Transaction Viewer States
  const [selectedWallet, setSelectedWallet] = useState<Wallet | null>(null);
  const [viewingTransaction, setViewingTransaction] = useState<Transaction | null>(null);
  const [viewingDebt, setViewingDebt] = useState<DebtItem | null>(null);
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);
  const [editModalVisible, setEditModalVisible] = useState(false);

  // Wallet History Cycle, Type Filter, Search & Reconcile States
  const [walletCycleId, setWalletCycleId] = useState<string>('current'); // 'current' | 'all' | cycle.id
  const [walletTypeFilter, setWalletTypeFilter] = useState<'all' | 'expense' | 'income' | 'transfer'>('all');
  const [walletSearch, setWalletSearch] = useState<string>('');
  const [reconcileModalVisible, setReconcileModalVisible] = useState<boolean>(false);
  const [reconcileInputStr, setReconcileInputStr] = useState<string>('');

  const handleStartEdit = (tx: Transaction) => {
    setEditingTransaction(tx);
    setEditModalVisible(true);
  };

  const editingLinkedBill = useMemo(() => {
    if (!editingTransaction) return undefined;
    if (editingTransaction.recurring_bill_id) {
      const found = recurringBills.find((b) => b.id === editingTransaction.recurring_bill_id);
      if (found) return found;
    }
    return recurringBills.find(
      (b) =>
        b.wallet_id === editingTransaction.wallet_id &&
        Math.abs(b.amount - editingTransaction.amount) < 0.01 &&
        (b.name === editingTransaction.note || (editingTransaction.note && b.name.includes(editingTransaction.note)))
    );
  }, [editingTransaction, recurringBills]);

  const handleSaveEditedTransaction = async (txData: {
    amount: number;
    wallet_id: string;
    to_wallet_id?: string;
    category_id?: string;
    subcategory_id?: string;
    type: any;
    currency: string;
    date: string;
    time?: string;
    is_paid: boolean;
    tax_amount?: number;
    note?: string;
    media_uri?: string;
    repeat_frequency?: BillFrequency;
    repeat_due_day?: number;
    repeat_end_type?: RecurrenceEndType;
    repeat_end_occurrences?: number;
    repeat_end_date?: string;
    reminder_enabled?: boolean;
    repeat_paid_by?: 'wallet' | 'borrowed_full' | 'borrowed_partial';
    repeat_split_participants?: string;
  }) => {
    if (!editingTransaction) return;

    await updateTransaction({
      id: editingTransaction.id,
      amount: txData.amount,
      wallet_id: txData.wallet_id,
      to_wallet_id: txData.to_wallet_id,
      category_id: txData.category_id,
      subcategory_id: txData.subcategory_id,
      type: txData.type,
      currency: txData.currency,
      date: txData.date,
      time: txData.time,
      is_paid: txData.is_paid,
      tax_amount: txData.tax_amount,
      note: txData.note,
      media_uri: txData.media_uri,
      recurring_bill_id: txData.repeat_frequency ? editingTransaction.recurring_bill_id : null,
      repeat_frequency: txData.repeat_frequency,
      repeat_due_day: txData.repeat_due_day,
      repeat_end_type: txData.repeat_end_type,
      repeat_end_occurrences: txData.repeat_end_occurrences,
      repeat_end_date: txData.repeat_end_date,
      reminder_enabled: txData.reminder_enabled,
      repeat_paid_by: txData.repeat_paid_by,
      repeat_split_participants: txData.repeat_split_participants,
    });

    setViewingTransaction((prev) =>
      prev && prev.id === editingTransaction.id
        ? {
            ...prev,
            amount: txData.amount,
            wallet_id: txData.wallet_id,
            to_wallet_id: txData.to_wallet_id,
            category_id: txData.category_id,
            subcategory_id: txData.subcategory_id,
            type: txData.type,
            currency: txData.currency,
            date: txData.date,
            time: txData.time,
            is_paid: txData.is_paid,
            tax_amount: txData.tax_amount,
            note: txData.note,
            media_uri: txData.media_uri,
            recurring_bill_id: txData.repeat_frequency ? prev.recurring_bill_id : null,
          }
        : prev
    );

    setEditModalVisible(false);
    setEditingTransaction(null);
  };

  const currentSelectedWallet = wallets.find((w) => w.id === selectedWallet?.id) || selectedWallet;

  const sortedCyclesDesc = useMemo(
    () => [...allCycles].sort((a, b) => b.start_date.localeCompare(a.start_date)),
    [allCycles]
  );

  const activeWalletCycle = useMemo(() => {
    if (walletCycleId === 'all') return null;
    if (walletCycleId === 'current') return currentCycle || sortedCyclesDesc[0] || null;
    return allCycles.find((c) => c.id === walletCycleId) || currentCycle || null;
  }, [walletCycleId, currentCycle, allCycles, sortedCyclesDesc]);

  const getWalletTxDelta = (t: Transaction, walletId: string): number => {
    if (t.is_paid === false) return 0;
    const amt = t.amount || t.base_amount || 0;
    if (t.type === 'income' && t.wallet_id === walletId) return amt;
    if (t.type === 'expense' && t.wallet_id === walletId) return -amt;
    if (t.type === 'transfer') {
      if (t.wallet_id === walletId) return -amt;
      if (t.to_wallet_id === walletId) return Math.max(0, amt - (t.tax_amount || 0));
    }
    return 0;
  };

  // All paid transactions (plus standalone wallet loans) belonging to the currently viewed wallet
  const allWalletPaidTransactions = useMemo(() => {
    if (!currentSelectedWallet) return [];
    const walletTxs = transactions.filter(
      (t) =>
        t.is_paid !== false &&
        (t.wallet_id === currentSelectedWallet.id || t.to_wallet_id === currentSelectedWallet.id)
    );

    const loansOutCat = categories.find((c) => c.id === 'cat-loans-out');
    const loansInCat = categories.find((c) => c.id === 'cat-loans-in');
    const lentSubId = loansOutCat?.subcategories?.find((s) => s.name.toLowerCase() === 'lent out')?.id;
    const borrowedSubId = loansInCat?.subcategories?.find((s) => s.name.toLowerCase() === 'borrowed')?.id;

    const standaloneLoanTxs: Transaction[] = debts
      .filter(
        (d) =>
          d.wallet_id === currentSelectedWallet.id &&
          !d.origin_transaction_id &&
          (d.amount || 0) > 0
      )
      .map((d) => {
        const isLent = d.type === 'lent';
        const prefix = isLent ? `Lent to ${d.person_name}` : `Borrowed from ${d.person_name}`;
        return {
          id: `__debt__:${d.id}`,
          wallet_id: currentSelectedWallet.id,
          category_id: isLent ? 'cat-loans-out' : 'cat-loans-in',
          subcategory_id: isLent ? lentSubId : borrowedSubId,
          type: isLent ? 'expense' : 'income',
          amount: d.amount,
          base_amount: d.amount,
          currency: d.currency || currentSelectedWallet.currency || settings.base_currency,
          date: d.date,
          is_paid: true,
          note: d.note ? `${prefix} • ${d.note}` : prefix,
          created_at: d.created_at,
        };
      });

    return [...walletTxs, ...standaloneLoanTxs].sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      const timeA = a.time || '';
      const timeB = b.time || '';
      return timeB.localeCompare(timeA);
    });
  }, [transactions, debts, categories, currentSelectedWallet, settings.base_currency]);

  // Period-scoped transactions (for Opening / Inflow / Outflow / Closing balance stats)
  const periodWalletTransactions = useMemo(() => {
    if (!activeWalletCycle) return allWalletPaidTransactions;
    return allWalletPaidTransactions.filter(
      (t) => t.date >= activeWalletCycle.start_date && t.date <= activeWalletCycle.end_date
    );
  }, [allWalletPaidTransactions, activeWalletCycle]);

  // Filtered transactions for display (cycle + type chip + search)
  const walletTransactions = useMemo(() => {
    const q = walletSearch.trim().toLowerCase();
    return periodWalletTransactions.filter((t) => {
      if (walletTypeFilter !== 'all' && t.type !== walletTypeFilter) return false;
      if (q) {
        const cat = categories.find((c) => c.id === t.category_id);
        const sub = cat?.subcategories?.find((s) => s.id === t.subcategory_id);
        const fromW = wallets.find((w) => w.id === t.wallet_id);
        const toW = t.to_wallet_id ? wallets.find((w) => w.id === t.to_wallet_id) : undefined;
        const hay = [cat?.name, sub?.name, t.note, fromW?.name, toW?.name, t.date, String(t.amount)]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [periodWalletTransactions, walletTypeFilter, walletSearch, categories, wallets]);

  // Wallet stats: opening, inflow, outflow, net, closing
  const walletStats = useMemo(() => {
    if (!currentSelectedWallet) {
      return { opening: 0, inflow: 0, outflow: 0, net: 0, closing: 0 };
    }
    let inflow = 0;
    let outflow = 0;
    for (const t of periodWalletTransactions) {
      const delta = getWalletTxDelta(t, currentSelectedWallet.id);
      if (delta > 0) inflow += delta;
      else if (delta < 0) outflow += -delta;
    }
    const net = Math.round((inflow - outflow) * 100) / 100;
    let closing = currentSelectedWallet.current_balance;
    if (activeWalletCycle) {
      const deltaAfterEnd = allWalletPaidTransactions
        .filter((t) => t.date > activeWalletCycle.end_date)
        .reduce((sum, t) => sum + getWalletTxDelta(t, currentSelectedWallet.id), 0);
      closing = Math.round((currentSelectedWallet.current_balance - deltaAfterEnd) * 100) / 100;
    }
    const opening = Math.round((closing - net) * 100) / 100;
    return { opening, inflow, outflow, net, closing };
  }, [periodWalletTransactions, allWalletPaidTransactions, activeWalletCycle, currentSelectedWallet]);

  const handleOpenReconcile = () => {
    if (!currentSelectedWallet) return;
    setReconcileInputStr(formatTypingNumber(currentSelectedWallet.current_balance.toString()));
    setReconcileModalVisible(true);
  };

  const handleReconcileAdjustDirect = async () => {
    if (!currentSelectedWallet) return;
    const actualVal = parseCleanNumber(reconcileInputStr);
    if (isNaN(actualVal)) {
      Alert.alert('Invalid Amount', 'Please enter a valid actual balance.');
      return;
    }
    await updateWallet({
      ...currentSelectedWallet,
      current_balance: actualVal,
    });
    setReconcileModalVisible(false);
  };

  const handleReconcileRecordTx = async () => {
    if (!currentSelectedWallet) return;
    const actualVal = parseCleanNumber(reconcileInputStr);
    if (isNaN(actualVal)) {
      Alert.alert('Invalid Amount', 'Please enter a valid actual balance.');
      return;
    }
    const diff = Math.round((actualVal - currentSelectedWallet.current_balance) * 100) / 100;
    if (Math.abs(diff) < 0.01) {
      setReconcileModalVisible(false);
      return;
    }
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const txType: 'expense' | 'income' = diff < 0 ? 'expense' : 'income';
    const miscCat =
      categories.find((c) => c.id === (txType === 'expense' ? 'cat-misc-out' : 'cat-misc-in')) ||
      categories.find((c) => c.type === txType && c.name.toLowerCase() === 'miscellaneous');
    const resolutionSub = miscCat?.subcategories?.find(
      (s) => s.name.toLowerCase() === 'wallet resolution'
    );
    await addTransaction({
      wallet_id: currentSelectedWallet.id,
      type: txType,
      category_id: miscCat?.id,
      subcategory_id: resolutionSub?.id,
      amount: Math.abs(diff),
      currency: currentSelectedWallet.currency || settings.base_currency,
      date: todayStr,
      is_paid: true,
      note: 'Wallet resolution adjustment',
    });
    setReconcileModalVisible(false);
  };

  // Grouped wallet transactions by date
  const groupedWalletTransactions = useMemo(() => {
    const map = new Map<string, Transaction[]>();
    walletTransactions.forEach((tx) => {
      const d = tx.date;
      if (!map.has(d)) {
        map.set(d, []);
      }
      map.get(d)!.push(tx);
    });

    const groups: {
      date: string;
      displayDate: string;
      totalSpent: number;
      totalIncome: number;
      items: Transaction[];
    }[] = [];

    const todayStr = new Date().toISOString().slice(0, 10);
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayStr = yesterday.toISOString().slice(0, 10);

    Array.from(map.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .forEach(([d, items]) => {
        let displayDate = d;
        if (d === todayStr) displayDate = 'Today';
        else if (d === yesterdayStr) displayDate = 'Yesterday';

        const daySpent = items
          .filter(
            (t) =>
              t.type === 'expense' ||
              (t.type === 'transfer' && t.wallet_id === currentSelectedWallet?.id)
          )
          .reduce((sum, t) => sum + (t.amount || t.base_amount || 0), 0);
        const dayIncome = items
          .filter(
            (t) =>
              t.type === 'income' ||
              (t.type === 'transfer' && t.to_wallet_id === currentSelectedWallet?.id)
          )
          .reduce((sum, t) => {
            const amt = t.amount || t.base_amount || 0;
            if (t.type === 'transfer') {
              return sum + Math.max(0, amt - (t.tax_amount || 0));
            }
            return sum + amt;
          }, 0);

        groups.push({
          date: d,
          displayDate,
          totalSpent: daySpent,
          totalIncome: dayIncome,
          items,
        });
      });

    return groups;
  }, [walletTransactions, currentSelectedWallet]);

  // New / Edit Wallet form states
  const [walletName, setWalletName] = useState('');
  const [walletCurrency, setWalletCurrency] = useState(settings.base_currency || 'TZS');
  const [walletStartingBalance, setWalletStartingBalance] = useState('');
  const [walletCurrentBalance, setWalletCurrentBalance] = useState('');
  const [walletColor, setWalletColor] = useState('#10B981');
  const [walletIcon, setWalletIcon] = useState('wallet');
  const [walletGoalAmount, setWalletGoalAmount] = useState('');
  const [walletGoalDeadline, setWalletGoalDeadline] = useState('');
  const [walletSpendableAmount, setWalletSpendableAmount] = useState('');

  const getDeadlineInfo = (deadline?: string | null, remainingToGoal: number = 0) => {
    if (!deadline || !/^\d{4}-\d{2}-\d{2}$/.test(deadline)) return null;
    const [y, m, d] = deadline.split('-').map(Number);
    const target = new Date(y, m - 1, d, 0, 0, 0);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
    const daysLeft = Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    const dailyPace = daysLeft > 0 && remainingToGoal > 0 ? remainingToGoal / daysLeft : remainingToGoal;
    return { daysLeft, dailyPace };
  };

  const addMonthsToTodayStr = (months: number) => {
    const d = new Date();
    d.setMonth(d.getMonth() + months);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  // Transfer form states
  const [fromWalletId, setFromWalletId] = useState('');
  const [toWalletId, setToWalletId] = useState('');
  const [transferAmount, setTransferAmount] = useState('');
  const [transferNote, setTransferNote] = useState('');

  const colors = ['#10B981', '#3B82F6', '#8B5CF6', '#F59E0B', '#EC4899', '#06B6D4', '#6366F1'];
  const icons: (keyof typeof MaterialCommunityIcons.glyphMap)[] = [
    'wallet', 'bank', 'cash', 'piggy-bank', 'credit-card-outline', 'cellphone', 'safe',
  ];

  const handleOpenAddWallet = () => {
    setEditingWallet(null);
    setWalletName('');
    setWalletCurrency(settings.base_currency);
    setWalletStartingBalance('0');
    setWalletCurrentBalance('0');
    setWalletColor(colors[Math.floor(Math.random() * colors.length)]);
    setWalletIcon('wallet');
    setWalletGoalAmount('');
    setWalletGoalDeadline('');
    setWalletSpendableAmount('');
    setWalletModalVisible(true);
  };

  const handleOpenEditWallet = (w: Wallet) => {
    setEditingWallet(w);
    setWalletName(w.name);
    setWalletCurrency(w.currency);
    setWalletStartingBalance(formatTypingNumber(w.starting_balance.toString()));
    setWalletCurrentBalance(formatTypingNumber(w.current_balance.toString()));
    setWalletColor(w.color);
    setWalletIcon(w.icon as any);
    setWalletGoalAmount(w.goal_amount && w.goal_amount > 0 ? formatTypingNumber(w.goal_amount.toString()) : '');
    setWalletGoalDeadline(w.goal_deadline || '');
    setWalletSpendableAmount(
      w.spendable_amount !== undefined && w.spendable_amount !== null
        ? formatTypingNumber(w.spendable_amount.toString())
        : ''
    );
    setWalletModalVisible(true);
  };

  const handleSaveWallet = async () => {
    if (!walletName.trim()) return;
    const startBal = parseCleanNumber(walletStartingBalance);
    const currBal = parseCleanNumber(walletCurrentBalance);
    const parsedGoal = parseCleanNumber(walletGoalAmount);
    const goalAmount = parsedGoal > 0 ? parsedGoal : null;
    const goalDeadline = walletGoalDeadline.trim() && /^\d{4}-\d{2}-\d{2}$/.test(walletGoalDeadline.trim())
      ? walletGoalDeadline.trim()
      : null;
    const hasSpendableInput = walletSpendableAmount.trim().length > 0;
    let spendableAmount = hasSpendableInput ? Math.max(0, parseCleanNumber(walletSpendableAmount)) : null;
    if (goalAmount && spendableAmount !== null && spendableAmount >= goalAmount) {
      spendableAmount = Math.max(0, goalAmount - 1);
    }

    if (editingWallet) {
      await updateWallet({
        ...editingWallet,
        name: walletName.trim(),
        currency: walletCurrency,
        current_balance: currBal,
        color: walletColor,
        icon: walletIcon,
        goal_amount: goalAmount,
        goal_deadline: goalDeadline,
        spendable_amount: spendableAmount,
      });
    } else {
      await addWallet({
        name: walletName.trim(),
        currency: walletCurrency,
        starting_balance: startBal,
        color: walletColor,
        icon: walletIcon,
        goal_amount: goalAmount,
        goal_deadline: goalDeadline,
        spendable_amount: spendableAmount,
      });
    }
    setWalletModalVisible(false);
  };

  const handleDeleteWalletPrompt = (walletToDelete?: Wallet | null) => {
    const target = walletToDelete || currentSelectedWallet;
    if (!target) return;
    if (wallets.length <= 1) {
      Alert.alert('Cannot Delete Wallet', 'You must have at least one active wallet in your portfolio.');
      return;
    }
    Alert.alert(
      'Delete Wallet',
      `Are you sure you want to delete "${target.name}"? Transactions associated with this wallet will be removed.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            await deleteWallet(target.id);
            if (selectedWallet?.id === target.id) {
              setSelectedWallet(null);
            }
          },
        },
      ]
    );
  };

  const handleOpenTransfer = (defaultFromId?: string) => {
    if (wallets.length < 2) {
      Alert.alert('Transfer requires at least 2 wallets', 'Please add another wallet first.');
      return;
    }
    const from = defaultFromId || wallets[0].id;
    const to = wallets.find((w) => w.id !== from)?.id || wallets[1].id;
    setFromWalletId(from);
    setToWalletId(to);
    setTransferAmount('');
    setTransferNote('');
    setTransferModalVisible(true);
  };

  const handleExecuteTransfer = async () => {
    const amt = parseCleanNumber(transferAmount);
    if (amt <= 0) return;
    if (fromWalletId === toWalletId) return;

    await transferBetweenWallets({
      from_wallet_id: fromWalletId,
      to_wallet_id: toWalletId,
      amount: amt,
      date: new Date().toISOString().slice(0, 10),
      note: transferNote || undefined,
    });

    setTransferModalVisible(false);
  };

  // Calculate transfer preview
  const calculateTransferPreview = () => {
    const amt = parseCleanNumber(transferAmount);
    if (amt <= 0) return null;
    return formatCurrency(amt, settings.base_currency);
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      {/* MONEY SEGMENTED TABS */}
      <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
        <View style={[styles.segmentedBar, { backgroundColor: theme.surfaceVariant || theme.cardBg, borderColor: theme.divider, marginBottom: 4 }]}>
          {([
            { key: 'wallets', label: 'Wallets', icon: 'wallet-outline' },
            { key: 'loans', label: 'Loans & Splits', icon: 'handshake-outline' },
            { key: 'bills', label: 'Bills', icon: 'calendar-clock' },
          ] as const).map((tab) => {
            const active = moneyTab === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                style={[
                  styles.segmentedPill,
                  active && { backgroundColor: theme.primary },
                ]}
                onPress={() => setMoneyTab(tab.key)}
                activeOpacity={0.8}
              >
                <MaterialCommunityIcons
                  name={tab.icon}
                  size={15}
                  color={active ? theme.onPrimary : theme.onSurfaceVariant}
                />
                <Text
                  style={[
                    styles.segmentedLabel,
                    { color: active ? theme.onPrimary : theme.onSurfaceVariant },
                  ]}
                  numberOfLines={1}
                >
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {moneyTab === 'loans' ? (
        <DebtsModal visible embedded />
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>

        {moneyTab === 'wallets' && (
          <>
            {/* TOTAL NET WORTH HERO CARD */}
            <View style={[styles.totalCard, { backgroundColor: theme.primaryContainer }, M3Elevation.level2]}>
              <Text style={[styles.totalLabel, { color: theme.onPrimaryContainer }]}>TOTAL NET WORTH</Text>
              <Text style={[styles.totalAmount, { color: theme.onPrimaryContainer }]}>
                {formatCurrency(totalConvertedBalance, settings.base_currency)}
              </Text>
              <Text style={[styles.totalSub, { color: theme.onPrimaryContainer }]}>
                Combined balance across {wallets.length} active wallets
              </Text>
            </View>

            {/* WALLET ACTIONS BAR */}
            <View style={styles.actionRow}>
              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: theme.primary }]}
                onPress={handleOpenAddWallet}
              >
                <MaterialCommunityIcons name="wallet-plus" size={18} color={theme.onPrimary} />
                <Text style={[styles.actionBtnText, { color: theme.onPrimary }]}>New Wallet</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: theme.cardBg, borderColor: theme.primary, borderWidth: 1 }]}
                onPress={() => handleOpenTransfer()}
              >
                <MaterialCommunityIcons name="swap-horizontal" size={18} color={theme.primary} />
                <Text style={[styles.actionBtnText, { color: theme.primary }]}>Transfer Funds</Text>
              </TouchableOpacity>
            </View>

            {/* WALLETS LIST */}
            <Text style={[styles.sectionTitle, { color: theme.onSurface }]}>My Wallets & Accounts</Text>

            {wallets.length === 0 ? (
              <View style={[styles.emptyWalletCard, { backgroundColor: theme.cardBg, borderColor: theme.divider }, M3Elevation.level1]}>
                <View style={[styles.emptyWalletIconCircle, { backgroundColor: theme.primaryContainer }]}>
                  <MaterialCommunityIcons name="wallet-plus" size={32} color={theme.primary} />
                </View>
                <Text style={[styles.emptyWalletTitle, { color: theme.onSurface }]}>No Wallets Registered Yet</Text>
                <Text style={[styles.emptyWalletSub, { color: theme.onSurfaceVariant }]}>
                  Register your first wallet (like Cash, Bank Account, or Mobile Money) to start tracking balances and recording transactions.
                </Text>
                <TouchableOpacity
                  style={[styles.emptyAddBtn, { backgroundColor: theme.primary }]}
                  onPress={handleOpenAddWallet}
                  activeOpacity={0.8}
                >
                  <MaterialCommunityIcons name="plus" size={18} color={theme.onPrimary} />
                  <Text style={[styles.emptyAddBtnText, { color: theme.onPrimary }]}>Register Your First Wallet</Text>
                </TouchableOpacity>
              </View>
            ) : (
              wallets.map((w) => {
                return (
                  <TouchableOpacity
                    key={w.id}
                    style={[styles.walletCard, { backgroundColor: theme.cardBg, borderColor: theme.divider }, M3Elevation.level1]}
                    onPress={() => setSelectedWallet(w)}
                    activeOpacity={0.7}
                  >
                    <View style={styles.walletCardTop}>
                      <View style={[styles.walletIconCircle, { backgroundColor: w.color }]}>
                        <MaterialCommunityIcons name={w.icon as any} size={22} color="#FFFFFF" />
                      </View>

                      <View style={styles.walletDetails}>
                        <Text style={[styles.walletName, { color: theme.onSurface }]}>{w.name}</Text>
                        <Text style={[styles.walletCurrencyBadge, { color: theme.onSurfaceVariant }]}>
                          {settings.base_currency} Account
                        </Text>
                      </View>

                      <View style={styles.cardChevronWrap}>
                        <MaterialCommunityIcons name="chevron-right" size={24} color={theme.onSurfaceVariant} />
                      </View>
                    </View>

                    <View style={[styles.dividerLine, { backgroundColor: theme.divider }]} />

                    <View style={styles.balanceGrid}>
                      <View style={styles.balCol}>
                        <Text style={[styles.balLabel, { color: theme.onSurfaceVariant }]}>STARTING</Text>
                        <Text style={[styles.balValue, { color: theme.onSurfaceVariant }]}>
                          {formatCurrency(w.starting_balance, w.currency)}
                        </Text>
                      </View>

                      <View style={styles.balCol}>
                        <Text style={[styles.balLabel, { color: theme.primary }]}>REMAINING BALANCE</Text>
                        <Text
                          style={[
                            styles.balCurrent,
                            { color: w.current_balance < 0 ? theme.error : theme.onSurface },
                          ]}
                        >
                          {formatCurrency(w.current_balance, settings.base_currency)}
                        </Text>
                      </View>
                    </View>

                    {(() => {
                      const goal = w.goal_amount && w.goal_amount > 0 ? w.goal_amount : 0;
                      const spendable = getWalletSpendableBalance(w);
                      if (goal <= 0 && (w.spendable_amount === undefined || w.spendable_amount === null)) {
                        return null;
                      }
                      const pct = goal > 0 ? Math.min(100, Math.max(0, Math.round((w.current_balance / goal) * 100))) : 0;
                      const remGoal = goal > 0 ? Math.max(0, goal - w.current_balance) : 0;
                      const dlInfo = goal > 0 ? getDeadlineInfo(w.goal_deadline, remGoal) : null;
                      return (
                        <View style={{ marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: theme.divider, gap: 6 }}>
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                            <Text style={{ fontSize: 11.5, fontWeight: '700', color: theme.onSurfaceVariant }}>
                              Spendable: <Text style={{ color: theme.onSurface }}>{formatCurrency(spendable, settings.base_currency)}</Text>
                            </Text>
                            {goal > 0 && (
                              <Text style={{ fontSize: 11.5, fontWeight: '800', color: remGoal <= 0 ? theme.success : theme.primary }}>
                                {remGoal <= 0 ? '🎉 Goal Reached' : `Goal: ${formatCurrency(goal, settings.base_currency)} (${pct}%)`}
                              </Text>
                            )}
                          </View>
                          {goal > 0 && (
                            <>
                              <View style={{ height: 6, borderRadius: 3, backgroundColor: theme.pillBg, overflow: 'hidden' }}>
                                <View style={{ width: `${pct}%`, height: '100%', backgroundColor: remGoal <= 0 ? theme.success : w.color }} />
                              </View>
                              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 4 }}>
                                <Text style={{ fontSize: 11, fontWeight: '600', color: theme.onSurfaceVariant }}>
                                  {remGoal > 0 ? `${formatCurrency(remGoal, settings.base_currency)} left to goal` : 'Target achieved'}
                                </Text>
                                {w.goal_deadline && (
                                  <Text style={{ fontSize: 11, fontWeight: '700', color: dlInfo && dlInfo.daysLeft < 0 ? theme.error : theme.onSurfaceVariant }}>
                                    {dlInfo
                                      ? dlInfo.daysLeft > 0 && remGoal > 0
                                        ? `Due ${w.goal_deadline} (${dlInfo.daysLeft}d • ${formatCurrency(dlInfo.dailyPace, settings.base_currency)}/day)`
                                        : dlInfo.daysLeft === 0
                                          ? `Due today (${w.goal_deadline})`
                                          : dlInfo.daysLeft < 0
                                            ? `Past due (${w.goal_deadline})`
                                            : `Due ${w.goal_deadline}`
                                      : `Due ${w.goal_deadline}`}
                                  </Text>
                                )}
                              </View>
                            </>
                          )}
                        </View>
                      );
                    })()}
                  </TouchableOpacity>
                );
              })
            )}

            {/* PEOPLE (IOUs) — DERIVED OPEN BALANCES */}
            {(() => {
              const byPerson = new Map<
                string,
                { name: string; owedToMe: number; iOwe: number; openCount: number; currency: string }
              >();
              for (const d of debts) {
                if (d.status === 'settled') continue;
                const rem = Math.max(0, (d.amount || 0) - (d.paid_amount || 0));
                if (rem <= 0.009) continue;
                const cleanName = (d.person_name || '').trim();
                if (!cleanName) continue;
                const key = cleanName.toLowerCase();
                const cur = byPerson.get(key) || {
                  name: cleanName,
                  owedToMe: 0,
                  iOwe: 0,
                  openCount: 0,
                  currency: d.currency || settings.base_currency,
                };
                if (d.type === 'lent') cur.owedToMe += rem;
                else cur.iOwe += rem;
                cur.openCount += 1;
                byPerson.set(key, cur);
              }
              const peopleList = Array.from(byPerson.values())
                .map((p) => ({
                  ...p,
                  net: Math.round((p.owedToMe - p.iOwe) * 100) / 100,
                }))
                .filter((p) => Math.abs(p.net) >= 0.01)
                .sort((a, b) => Math.abs(b.net) - Math.abs(a.net));

              if (peopleList.length === 0) return null;
              const totalNet = Math.round(peopleList.reduce((s, p) => s + p.net, 0) * 100) / 100;

              return (
                <View style={{ marginTop: 10 }}>
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: 8,
                    }}
                  >
                    <Text style={[styles.sectionTitle, { color: theme.onSurface, marginBottom: 0 }]}>
                      People (IOUs)
                    </Text>
                    <TouchableOpacity
                      onPress={() => setMoneyTab('loans')}
                      activeOpacity={0.7}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
                    >
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: '800',
                          color: totalNet >= 0 ? theme.success : theme.error,
                        }}
                      >
                        Net {totalNet >= 0 ? '+' : ''}
                        {formatCurrency(totalNet, settings.base_currency)}
                      </Text>
                      <MaterialCommunityIcons name="chevron-right" size={16} color={theme.onSurfaceVariant} />
                    </TouchableOpacity>
                  </View>

                  {peopleList.map((person) => {
                    const isOwedToMe = person.net >= 0;
                    const initials = person.name
                      .split(/\s+/)
                      .filter(Boolean)
                      .slice(0, 2)
                      .map((part) => part[0]?.toUpperCase() || '')
                      .join('');
                    return (
                      <TouchableOpacity
                        key={person.name.toLowerCase()}
                        onPress={() => setMoneyTab('loans')}
                        activeOpacity={0.75}
                        style={[
                          styles.walletCard,
                          { backgroundColor: theme.cardBg, borderColor: theme.divider },
                          M3Elevation.level1,
                        ]}
                      >
                        <View style={styles.walletCardTop}>
                          <View
                            style={[
                              styles.walletIconCircle,
                              {
                                backgroundColor: isOwedToMe
                                  ? theme.successContainer
                                  : theme.errorContainer,
                              },
                            ]}
                          >
                            <Text
                              style={{
                                fontSize: 14,
                                fontWeight: '800',
                                color: isOwedToMe
                                  ? theme.onSuccessContainer
                                  : theme.onErrorContainer,
                              }}
                            >
                              {initials || '?'}
                            </Text>
                          </View>
                          <View style={styles.walletDetails}>
                            <Text style={[styles.walletName, { color: theme.onSurface }]}>
                              {person.name}
                            </Text>
                            <Text style={[styles.walletCurrencyBadge, { color: theme.onSurfaceVariant }]}>
                              {isOwedToMe ? 'Owes you' : 'You owe'} • {person.openCount}{' '}
                              {person.openCount === 1 ? 'open loan' : 'open loans'}
                            </Text>
                          </View>
                          <View style={{ alignItems: 'flex-end' }}>
                            <Text
                              style={{
                                fontSize: 15,
                                fontWeight: '800',
                                color: isOwedToMe ? theme.success : theme.error,
                              }}
                            >
                              {isOwedToMe ? '+' : '-'}
                              {formatCurrency(Math.abs(person.net), person.currency)}
                            </Text>
                            <Text style={{ fontSize: 10.5, color: theme.onSurfaceVariant }}>
                              Tap to settle
                            </Text>
                          </View>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              );
            })()}

            {/* PERSONAL FUNDRAISING & UNTRACKED CATEGORY GOALS */}
            {(() => {
              const untrackedCats = categories.filter(
                (c) => c.exclude_from_analytics && c.id !== 'cat-loans-out' && c.id !== 'cat-loans-in'
              );
              if (untrackedCats.length === 0) return null;
              return (
                <View style={{ marginTop: 10 }}>
                  <Text style={[styles.sectionTitle, { color: theme.onSurface }]}>
                    Personal Fundraising & Goals
                  </Text>
                  {untrackedCats.map((cat) => {
                    const catLimit = budgets.find(
                      (b) => b.scope === 'category' && b.category_id === cat.id && b.amount > 0
                    );
                    const target = catLimit?.amount || 0;
                    const raised = transactions
                      .filter((t) => t.category_id === cat.id && t.type === cat.type)
                      .reduce((sum, t) => sum + t.amount, 0);
                    const pct = target > 0 ? Math.min(100, Math.round((raised / target) * 100)) : 0;
                    const remaining = target > 0 ? Math.max(0, target - raised) : 0;

                    return (
                      <View
                        key={cat.id}
                        style={[
                          styles.walletCard,
                          { backgroundColor: theme.cardBg, borderColor: theme.divider },
                          M3Elevation.level1,
                        ]}
                      >
                        <View style={styles.walletCardTop}>
                          <View style={[styles.walletIconCircle, { backgroundColor: cat.color || theme.primary }]}>
                            <MaterialCommunityIcons name={(cat.icon as any) || 'bullseye-arrow'} size={20} color="#FFFFFF" />
                          </View>
                          <View style={styles.walletDetails}>
                            <Text style={[styles.walletName, { color: theme.onSurface }]}>{cat.name}</Text>
                            <Text style={[styles.walletCurrencyBadge, { color: theme.onSurfaceVariant }]}>
                              {target > 0
                                ? `${pct}% of ${formatCurrency(target, settings.base_currency)} goal`
                                : 'Untracked category • Set a target in Category Manager'}
                            </Text>
                          </View>
                          <View style={{ alignItems: 'flex-end' }}>
                            <Text style={{ fontSize: 15, fontWeight: '800', color: theme.primary }}>
                              {formatCurrency(raised, settings.base_currency)}
                            </Text>
                            {target > 0 && (
                              <Text style={{ fontSize: 11, color: theme.onSurfaceVariant }}>
                                {remaining > 0 ? `${formatCurrency(remaining, settings.base_currency)} left` : 'Goal reached'}
                              </Text>
                            )}
                          </View>
                        </View>
                        {target > 0 && (
                          <View style={{ marginTop: 10, height: 5, borderRadius: 3, backgroundColor: theme.divider, overflow: 'hidden' }}>
                            <View style={{ width: `${pct}%`, height: '100%', backgroundColor: cat.color || theme.primary }} />
                          </View>
                        )}
                      </View>
                    );
                  })}
                </View>
              );
            })()}
          </>
        )}

        {moneyTab === 'bills' && (() => {
          const activeBills = recurringBills.filter((b) => b.is_active);
          const monthlyTotal = activeBills
            .filter((b) => (b.type || 'expense') === 'expense')
            .reduce((sum, b) => {
              if (b.frequency === 'weekly') return sum + b.amount * 4.33;
              if (b.frequency === 'yearly') return sum + b.amount / 12;
              return sum + b.amount;
            }, 0);

          return (
            <>
              <View style={[styles.totalCard, { backgroundColor: theme.primaryContainer }, M3Elevation.level2]}>
                <Text style={[styles.totalLabel, { color: theme.onPrimaryContainer }]}>ESTIMATED MONTHLY BILLS</Text>
                <Text style={[styles.totalAmount, { color: theme.onPrimaryContainer }]}>
                  {formatCurrency(monthlyTotal, settings.base_currency)}
                </Text>
                <Text style={[styles.totalSub, { color: theme.onPrimaryContainer }]}>
                  {activeBills.length} active recurring {activeBills.length === 1 ? 'bill' : 'bills'} • {recurringBills.length - activeBills.length} paused
                </Text>
              </View>

              <View style={styles.actionRow}>
                <TouchableOpacity
                  style={[styles.actionBtn, { backgroundColor: theme.primary }]}
                  onPress={() => setRecurringBillsModalVisible(true)}
                >
                  <MaterialCommunityIcons name="calendar-clock" size={18} color={theme.onPrimary} />
                  <Text style={[styles.actionBtnText, { color: theme.onPrimary }]}>Manage Bills & Reminders</Text>
                </TouchableOpacity>
              </View>

              <Text style={[styles.sectionTitle, { color: theme.onSurface }]}>
                Recurring Bills ({recurringBills.length})
              </Text>

              {recurringBills.length === 0 ? (
                <View style={[styles.emptyWalletCard, { backgroundColor: theme.cardBg, borderColor: theme.divider }, M3Elevation.level1]}>
                  <View style={[styles.emptyWalletIconCircle, { backgroundColor: theme.primaryContainer }]}>
                    <MaterialCommunityIcons name="calendar-clock" size={32} color={theme.primary} />
                  </View>
                  <Text style={[styles.emptyWalletTitle, { color: theme.onSurface }]}>No Recurring Bills</Text>
                  <Text style={[styles.emptyWalletSub, { color: theme.onSurfaceVariant }]}>
                    Add subscriptions, rent, utilities, or recurring income to get reminders before due dates.
                  </Text>
                  <TouchableOpacity
                    style={[styles.emptyAddBtn, { backgroundColor: theme.primary }]}
                    onPress={() => setRecurringBillsModalVisible(true)}
                    activeOpacity={0.8}
                  >
                    <MaterialCommunityIcons name="plus" size={18} color={theme.onPrimary} />
                    <Text style={[styles.emptyAddBtnText, { color: theme.onPrimary }]}>Add Recurring Bill</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                recurringBills.map((bill) => {
                  const billWallet = wallets.find((w) => w.id === bill.wallet_id);
                  const isIncomeBill = bill.type === 'income';
                  return (
                    <TouchableOpacity
                      key={bill.id}
                      style={[
                        styles.walletCard,
                        {
                          backgroundColor: theme.cardBg,
                          borderColor: theme.divider,
                          opacity: bill.is_active ? 1 : 0.65,
                        },
                        M3Elevation.level1,
                      ]}
                      onPress={() => setRecurringBillsModalVisible(true)}
                      activeOpacity={0.75}
                    >
                      <View style={styles.walletCardTop}>
                        <View
                          style={[
                            styles.walletIconCircle,
                            { backgroundColor: isIncomeBill ? '#DCFCE7' : theme.primaryContainer },
                          ]}
                        >
                          <MaterialCommunityIcons
                            name={isIncomeBill ? 'cash-plus' : 'calendar-clock'}
                            size={20}
                            color={isIncomeBill ? '#15803D' : theme.primary}
                          />
                        </View>
                        <View style={styles.walletDetails}>
                          <Text style={[styles.walletName, { color: theme.onSurface }]}>{bill.name}</Text>
                          <Text style={[styles.walletCurrencyBadge, { color: theme.onSurfaceVariant }]}>
                            {bill.frequency.charAt(0).toUpperCase() + bill.frequency.slice(1)} • Next: {bill.next_due_date}
                            {billWallet ? ` • ${billWallet.name}` : ''}
                          </Text>
                        </View>
                        <View style={{ alignItems: 'flex-end' }}>
                          <Text
                            style={{
                              fontSize: 15,
                              fontWeight: '800',
                              color: isIncomeBill ? '#15803D' : theme.onSurface,
                            }}
                          >
                            {isIncomeBill ? '+' : ''}{formatCurrency(bill.amount, bill.currency || settings.base_currency)}
                          </Text>
                          <Text
                            style={{
                              fontSize: 11,
                              fontWeight: '700',
                              color: bill.is_active ? theme.primary : theme.onSurfaceVariant,
                            }}
                          >
                            {bill.is_active ? 'Active' : 'Paused'}
                          </Text>
                        </View>
                      </View>
                    </TouchableOpacity>
                  );
                })
              )}
            </>
          );
        })()}
        </ScrollView>
      )}

      {/* ADD / EDIT WALLET MODAL */}
      <Modal visible={walletModalVisible} transparent animationType="slide" onRequestClose={() => setWalletModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalBox, { backgroundColor: theme.surface }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: theme.onSurface }]}>
                {editingWallet ? 'Edit Wallet' : 'New Wallet'}
              </Text>
              <TouchableOpacity onPress={() => setWalletModalVisible(false)}>
                <MaterialCommunityIcons name="close" size={22} color={theme.onSurface} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={[styles.inputLabel, { color: theme.onSurfaceVariant }]}>Wallet Name</Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.pillBg, color: theme.onSurface }]}
                placeholder="e.g. Cash, M-Pesa, Barclay's Bank"
                placeholderTextColor={theme.onSurfaceVariant}
                value={walletName}
                onChangeText={setWalletName}
              />

              {!editingWallet && (
                <>
                  <Text style={[styles.inputLabel, { color: theme.onSurfaceVariant }]}>
                    Starting Balance ({settings.base_currency})
                  </Text>
                  <TextInput
                    style={[styles.input, { backgroundColor: theme.pillBg, color: theme.onSurface }]}
                    keyboardType="decimal-pad"
                    value={walletStartingBalance}
                    onChangeText={(t) => setWalletStartingBalance(formatTypingNumber(t))}
                  />
                </>
              )}

              {editingWallet && (
                <>
                  <Text style={[styles.inputLabel, { color: theme.onSurfaceVariant }]}>
                    Adjust Current Balance ({settings.base_currency})
                  </Text>
                  <TextInput
                    style={[styles.input, { backgroundColor: theme.pillBg, color: theme.onSurface }]}
                    keyboardType="decimal-pad"
                    value={walletCurrentBalance}
                    onChangeText={(t) => setWalletCurrentBalance(formatTypingNumber(t))}
                  />
                </>
              )}

              <Text style={[styles.inputLabel, { color: theme.onSurfaceVariant }]}>
                Savings Goal ({settings.base_currency}, Optional)
              </Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.pillBg, color: theme.onSurface }]}
                keyboardType="decimal-pad"
                placeholder="e.g. 500,000"
                placeholderTextColor={theme.onSurfaceVariant}
                value={walletGoalAmount}
                onChangeText={(t) => setWalletGoalAmount(formatTypingNumber(t))}
              />

              <Text style={[styles.inputLabel, { color: theme.onSurfaceVariant }]}>
                Spendable Limit ({settings.base_currency}, Optional)
              </Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.pillBg, color: theme.onSurface }]}
                keyboardType="decimal-pad"
                placeholder={walletGoalAmount ? 'Auto: 0 until goal is reached' : 'Full balance spendable'}
                placeholderTextColor={theme.onSurfaceVariant}
                value={walletSpendableAmount}
                onChangeText={(t) => setWalletSpendableAmount(formatTypingNumber(t))}
              />
              {parseCleanNumber(walletGoalAmount) > 0 && (
                <Text style={{ fontSize: 11, color: theme.onSurfaceVariant, marginTop: -6, marginBottom: 10 }}>
                  Leave blank to protect money below your goal (default: less than goal is locked).
                </Text>
              )}

              <Text style={[styles.inputLabel, { color: theme.onSurfaceVariant }]}>
                Goal Deadline (YYYY-MM-DD, Optional)
              </Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.pillBg, color: theme.onSurface }]}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={theme.onSurfaceVariant}
                value={walletGoalDeadline}
                onChangeText={setWalletGoalDeadline}
              />
              <View style={{ flexDirection: 'row', gap: 6, marginTop: -4, marginBottom: 12, flexWrap: 'wrap' }}>
                {[
                  { label: '+1 Mo', months: 1 },
                  { label: '+3 Mo', months: 3 },
                  { label: '+6 Mo', months: 6 },
                  { label: '+1 Yr', months: 12 },
                ].map((preset) => (
                  <TouchableOpacity
                    key={preset.label}
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 5,
                      borderRadius: M3Shape.full,
                      backgroundColor: theme.pillBg,
                    }}
                    onPress={() => setWalletGoalDeadline(addMonthsToTodayStr(preset.months))}
                  >
                    <Text style={{ fontSize: 11, fontWeight: '700', color: theme.primary }}>{preset.label}</Text>
                  </TouchableOpacity>
                ))}
                {Boolean(walletGoalDeadline) && (
                  <TouchableOpacity
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 5,
                      borderRadius: M3Shape.full,
                      backgroundColor: theme.errorContainer,
                    }}
                    onPress={() => setWalletGoalDeadline('')}
                  >
                    <Text style={{ fontSize: 11, fontWeight: '700', color: theme.error }}>Clear</Text>
                  </TouchableOpacity>
                )}
              </View>

              <Text style={[styles.inputLabel, { color: theme.onSurfaceVariant }]}>Color</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.horizontalScroll}>
                {colors.map((c) => (
                  <TouchableOpacity
                    key={c}
                    style={[
                      styles.colorDot,
                      { backgroundColor: c },
                      walletColor === c && { borderWidth: 3, borderColor: theme.onSurface },
                    ]}
                    onPress={() => setWalletColor(c)}
                  />
                ))}
              </ScrollView>

              <Text style={[styles.inputLabel, { color: theme.onSurfaceVariant }]}>Icon</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.horizontalScroll}>
                {icons.map((ic) => (
                  <TouchableOpacity
                    key={ic}
                    style={[
                      styles.iconCircle,
                      { backgroundColor: walletIcon === ic ? walletColor : theme.pillBg },
                    ]}
                    onPress={() => setWalletIcon(ic)}
                  >
                    <MaterialCommunityIcons
                      name={ic}
                      size={20}
                      color={walletIcon === ic ? '#FFFFFF' : theme.onSurface}
                    />
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </ScrollView>

            <View style={styles.modalBtnRow}>
              <TouchableOpacity
                style={[styles.cancelBtn, { backgroundColor: theme.pillBg }]}
                onPress={() => setWalletModalVisible(false)}
              >
                <Text style={[styles.btnText, { color: theme.onSurface }]}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.saveBtn, { backgroundColor: theme.primary }]}
                onPress={handleSaveWallet}
              >
                <Text style={[styles.btnText, { color: theme.onPrimary }]}>
                  {editingWallet ? 'Save Changes' : 'Create Wallet'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* TRANSFER MODAL */}
      <Modal visible={transferModalVisible} transparent animationType="slide" onRequestClose={() => setTransferModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalBox, { backgroundColor: theme.surface }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: theme.onSurface }]}>Transfer Between Wallets</Text>
              <TouchableOpacity onPress={() => setTransferModalVisible(false)}>
                <MaterialCommunityIcons name="close" size={22} color={theme.onSurface} />
              </TouchableOpacity>
            </View>

            <Text style={[styles.inputLabel, { color: theme.onSurfaceVariant }]}>From Wallet</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.horizontalScroll}>
              {wallets.map((w) => (
                <TouchableOpacity
                  key={w.id}
                  style={[
                    styles.pillChoice,
                    { backgroundColor: fromWalletId === w.id ? theme.primary : theme.pillBg },
                  ]}
                  onPress={() => setFromWalletId(w.id)}
                >
                  <Text
                    style={[
                      styles.pillChoiceText,
                      { color: fromWalletId === w.id ? theme.onPrimary : theme.onSurface },
                    ]}
                  >
                    {w.name} ({w.currency})
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <Text style={[styles.inputLabel, { color: theme.onSurfaceVariant }]}>To Wallet</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.horizontalScroll}>
              {wallets
                .filter((w) => w.id !== fromWalletId)
                .map((w) => (
                  <TouchableOpacity
                    key={w.id}
                    style={[
                      styles.pillChoice,
                      { backgroundColor: toWalletId === w.id ? theme.primary : theme.pillBg },
                    ]}
                    onPress={() => setToWalletId(w.id)}
                  >
                    <Text
                      style={[
                        styles.pillChoiceText,
                        { color: toWalletId === w.id ? theme.onPrimary : theme.onSurface },
                      ]}
                    >
                      {w.name} ({w.currency})
                    </Text>
                  </TouchableOpacity>
                ))}
            </ScrollView>

            <Text style={[styles.inputLabel, { color: theme.onSurfaceVariant }]}>
              Amount to Transfer ({wallets.find((w) => w.id === fromWalletId)?.currency})
            </Text>
            <TextInput
              style={[styles.input, { backgroundColor: theme.pillBg, color: theme.onSurface }]}
              keyboardType="decimal-pad"
              placeholder="0.00"
              placeholderTextColor={theme.onSurfaceVariant}
              value={transferAmount}
              onChangeText={(t) => setTransferAmount(formatTypingNumber(t))}
            />

            {calculateTransferPreview() && (
              <View style={[styles.previewBox, { backgroundColor: theme.secondaryContainer }]}>
                <MaterialCommunityIcons name="calculator" size={18} color={theme.onSecondaryContainer} />
                <Text style={[styles.previewText, { color: theme.onSecondaryContainer }]}>
                  Destination receives: {calculateTransferPreview()}
                </Text>
              </View>
            )}

            <Text style={[styles.inputLabel, { color: theme.onSurfaceVariant }]}>Note (Optional)</Text>
            <TextInput
              style={[styles.input, { backgroundColor: theme.pillBg, color: theme.onSurface }]}
              placeholder="e.g. ATM withdrawal, mobile top-up"
              placeholderTextColor={theme.onSurfaceVariant}
              value={transferNote}
              onChangeText={setTransferNote}
            />

            <View style={styles.modalBtnRow}>
              <TouchableOpacity
                style={[styles.cancelBtn, { backgroundColor: theme.pillBg }]}
                onPress={() => setTransferModalVisible(false)}
              >
                <Text style={[styles.btnText, { color: theme.onSurface }]}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.saveBtn, { backgroundColor: theme.primary }]}
                onPress={handleExecuteTransfer}
              >
                <Text style={[styles.btnText, { color: theme.onPrimary }]}>Execute Transfer</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* WALLET DETAIL MODAL */}
      <Modal
        visible={Boolean(selectedWallet)}
        animationType="slide"
        statusBarTranslucent={true}
        onRequestClose={() => setSelectedWallet(null)}
      >
        <View style={[styles.detailContainer, { backgroundColor: theme.background }]}>
          {/* TOP NAV BAR */}
          <View
            style={[
              styles.detailNavBarWrapper,
              {
                backgroundColor: theme.surface,
                borderBottomColor: theme.divider,
                paddingTop: topInset,
              },
            ]}
          >
            <View style={styles.detailNavBar}>
            <TouchableOpacity
              style={styles.detailNavBackBtn}
              onPress={() => setSelectedWallet(null)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <MaterialCommunityIcons name="arrow-left" size={24} color={theme.onSurface} />
            </TouchableOpacity>

            <View style={styles.detailNavTitleWrap}>
              <Text style={[styles.detailNavTitle, { color: theme.onSurface }]} numberOfLines={1}>
                {currentSelectedWallet?.name || 'Wallet Details'}
              </Text>
              <Text style={[styles.detailNavSubtitle, { color: theme.onSurfaceVariant }]}>
                {settings.base_currency} Account
              </Text>
            </View>

            <View style={styles.detailNavActions}>
              {/* DELETE BUTTON (LEFT OF EDIT) */}
              <TouchableOpacity
                style={[styles.detailActionBtn, { backgroundColor: theme.errorContainer }]}
                onPress={() => handleDeleteWalletPrompt(currentSelectedWallet)}
                accessibilityLabel="Delete Wallet"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <MaterialCommunityIcons name="trash-can-outline" size={18} color={theme.onErrorContainer} />
              </TouchableOpacity>

              {/* EDIT BUTTON (RIGHT OF DELETE) */}
              <TouchableOpacity
                style={[styles.detailActionBtn, { backgroundColor: theme.pillBg }]}
                onPress={() => {
                  if (currentSelectedWallet) {
                    handleOpenEditWallet(currentSelectedWallet);
                  }
                }}
                accessibilityLabel="Edit Wallet"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <MaterialCommunityIcons name="pencil-outline" size={18} color={theme.onSurface} />
              </TouchableOpacity>
            </View>
          </View>
        </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.detailScrollContent}>
            {/* HERO WALLET CARD */}
            {currentSelectedWallet && (
              <View style={[styles.detailHeroCard, { backgroundColor: theme.cardBg, borderColor: theme.divider }, M3Elevation.level2]}>
                <View style={styles.detailHeroTop}>
                  <View style={[styles.detailIconCircle, { backgroundColor: currentSelectedWallet.color }]}>
                    <MaterialCommunityIcons name={currentSelectedWallet.icon as any} size={28} color="#FFFFFF" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.detailHeroName, { color: theme.onSurface }]}>
                      {currentSelectedWallet.name}
                    </Text>
                    <Text style={[styles.detailHeroCurrency, { color: theme.onSurfaceVariant }]}>
                      Starting: {formatCurrency(currentSelectedWallet.starting_balance, settings.base_currency)}
                    </Text>
                  </View>
                </View>

                {/* CURRENT BALANCE */}
                <View style={styles.detailBalanceWrap}>
                  <Text style={[styles.detailBalanceLabel, { color: theme.onSurfaceVariant }]}>
                    CURRENT BALANCE
                  </Text>
                  <Text
                    style={[
                      styles.detailBalanceAmount,
                      { color: currentSelectedWallet.current_balance < 0 ? theme.error : theme.primary },
                    ]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                  >
                    {formatCurrency(currentSelectedWallet.current_balance, settings.base_currency)}
                  </Text>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: theme.onSurfaceVariant, marginTop: 4 }}>
                    Spendable: {formatCurrency(getWalletSpendableBalance(currentSelectedWallet), settings.base_currency)}
                  </Text>
                </View>

                {currentSelectedWallet.goal_amount && currentSelectedWallet.goal_amount > 0 ? (() => {
                  const goal = currentSelectedWallet.goal_amount!;
                  const rem = Math.max(0, goal - currentSelectedWallet.current_balance);
                  const pct = Math.min(100, Math.max(0, Math.round((currentSelectedWallet.current_balance / goal) * 100)));
                  const dlInfo = getDeadlineInfo(currentSelectedWallet.goal_deadline, rem);
                  return (
                    <View style={{ paddingTop: 10, borderTopWidth: 1, borderTopColor: theme.divider, gap: 6, marginBottom: 8 }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text style={{ fontSize: 12, fontWeight: '800', color: theme.onSurface }}>
                          Goal: {formatCurrency(goal, settings.base_currency)}
                        </Text>
                        <Text style={{ fontSize: 12, fontWeight: '800', color: rem <= 0 ? theme.success : theme.primary }}>
                          {rem <= 0 ? '🎉 Reached' : `${pct}%`}
                        </Text>
                      </View>
                      <View style={{ height: 7, borderRadius: 4, backgroundColor: theme.pillBg, overflow: 'hidden' }}>
                        <View style={{ width: `${pct}%`, height: '100%', backgroundColor: rem <= 0 ? theme.success : currentSelectedWallet.color }} />
                      </View>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 4 }}>
                        <Text style={{ fontSize: 11.5, fontWeight: '600', color: theme.onSurfaceVariant }}>
                          {rem > 0 ? `Remaining: ${formatCurrency(rem, settings.base_currency)}` : 'Goal achieved'}
                        </Text>
                        {currentSelectedWallet.goal_deadline && (
                          <Text style={{ fontSize: 11.5, fontWeight: '700', color: dlInfo && dlInfo.daysLeft < 0 ? theme.error : theme.onSurfaceVariant }}>
                            {dlInfo && dlInfo.daysLeft > 0 && rem > 0
                              ? `Due ${currentSelectedWallet.goal_deadline} (${dlInfo.daysLeft}d • ${formatCurrency(dlInfo.dailyPace, settings.base_currency)}/day)`
                              : `Due ${currentSelectedWallet.goal_deadline}`}
                          </Text>
                        )}
                      </View>
                    </View>
                  );
                })() : null}

                {/* CYCLE SELECTOR STRIP */}
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 6, paddingVertical: 8 }}
                >
                  <TouchableOpacity
                    onPress={() => setWalletCycleId('current')}
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 5,
                      borderRadius: M3Shape.full,
                      backgroundColor: walletCycleId === 'current' ? theme.primaryContainer : theme.pillBg,
                      borderWidth: 1,
                      borderColor: walletCycleId === 'current' ? theme.primary : theme.divider,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 11.5,
                        fontWeight: '700',
                        color: walletCycleId === 'current' ? theme.onPrimaryContainer : theme.onSurfaceVariant,
                      }}
                    >
                      {currentCycle ? currentCycle.name : 'Current Cycle'}
                    </Text>
                  </TouchableOpacity>

                  {sortedCyclesDesc
                    .filter((c) => c.id !== currentCycle?.id)
                    .map((c) => {
                      const active = walletCycleId === c.id;
                      return (
                        <TouchableOpacity
                          key={c.id}
                          onPress={() => setWalletCycleId(c.id)}
                          style={{
                            paddingHorizontal: 10,
                            paddingVertical: 5,
                            borderRadius: M3Shape.full,
                            backgroundColor: active ? theme.primaryContainer : theme.pillBg,
                            borderWidth: 1,
                            borderColor: active ? theme.primary : theme.divider,
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 11.5,
                              fontWeight: '700',
                              color: active ? theme.onPrimaryContainer : theme.onSurfaceVariant,
                            }}
                          >
                            {c.name}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}

                  <TouchableOpacity
                    onPress={() => setWalletCycleId('all')}
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 5,
                      borderRadius: M3Shape.full,
                      backgroundColor: walletCycleId === 'all' ? theme.primaryContainer : theme.pillBg,
                      borderWidth: 1,
                      borderColor: walletCycleId === 'all' ? theme.primary : theme.divider,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 11.5,
                        fontWeight: '700',
                        color: walletCycleId === 'all' ? theme.onPrimaryContainer : theme.onSurfaceVariant,
                      }}
                    >
                      All Time
                    </Text>
                  </TouchableOpacity>
                </ScrollView>

                {/* OPENING -> CLOSING RECONCILIATION STRIP (FOR SELECTED CYCLE) */}
                {activeWalletCycle && (
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      paddingHorizontal: 10,
                      paddingVertical: 7,
                      borderRadius: M3Shape.small,
                      backgroundColor: theme.pillBg,
                      marginBottom: 8,
                    }}
                  >
                    <View>
                      <Text style={{ fontSize: 10, fontWeight: '700', color: theme.onSurfaceVariant }}>
                        OPENING (CARRY-OVER)
                      </Text>
                      <Text style={{ fontSize: 12.5, fontWeight: '800', color: theme.onSurface }}>
                        {formatCurrency(walletStats.opening, settings.base_currency)}
                      </Text>
                    </View>
                    <MaterialCommunityIcons name="arrow-right" size={16} color={theme.onSurfaceVariant} />
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={{ fontSize: 10, fontWeight: '700', color: theme.onSurfaceVariant }}>
                        CLOSING BALANCE
                      </Text>
                      <Text style={{ fontSize: 12.5, fontWeight: '800', color: theme.primary }}>
                        {formatCurrency(walletStats.closing, settings.base_currency)}
                      </Text>
                    </View>
                  </View>
                )}

                {/* STATS TILES (INFLOW, OUTFLOW, NET) */}
                <View style={[styles.detailStatsGrid, { borderTopColor: theme.divider }]}>
                  <View style={styles.detailStatTile}>
                    <View style={styles.detailStatHeader}>
                      <MaterialCommunityIcons name="arrow-bottom-left" size={14} color={theme.success} />
                      <Text style={[styles.detailStatLabel, { color: theme.onSurfaceVariant }]}>INFLOW</Text>
                    </View>
                    <Text style={[styles.detailStatValue, { color: theme.success }]} numberOfLines={1}>
                      +{formatCurrency(walletStats.inflow, settings.base_currency)}
                    </Text>
                  </View>

                  <View style={[styles.detailStatDivider, { backgroundColor: theme.divider }]} />

                  <View style={styles.detailStatTile}>
                    <View style={styles.detailStatHeader}>
                      <MaterialCommunityIcons name="arrow-top-right" size={14} color={theme.error} />
                      <Text style={[styles.detailStatLabel, { color: theme.onSurfaceVariant }]}>OUTFLOW</Text>
                    </View>
                    <Text style={[styles.detailStatValue, { color: theme.error }]} numberOfLines={1}>
                      -{formatCurrency(walletStats.outflow, settings.base_currency)}
                    </Text>
                  </View>

                  <View style={[styles.detailStatDivider, { backgroundColor: theme.divider }]} />

                  <View style={styles.detailStatTile}>
                    <View style={styles.detailStatHeader}>
                      <MaterialCommunityIcons
                        name={walletStats.net >= 0 ? 'trending-up' : 'trending-down'}
                        size={14}
                        color={walletStats.net >= 0 ? theme.success : theme.error}
                      />
                      <Text style={[styles.detailStatLabel, { color: theme.onSurfaceVariant }]}>NET</Text>
                    </View>
                    <Text
                      style={[
                        styles.detailStatValue,
                        { color: walletStats.net >= 0 ? theme.success : theme.error },
                      ]}
                      numberOfLines={1}
                    >
                      {walletStats.net >= 0 ? '+' : ''}{formatCurrency(walletStats.net, settings.base_currency)}
                    </Text>
                  </View>
                </View>

                {/* TRANSFER & RECONCILE ACTION PILLS */}
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TouchableOpacity
                    style={[styles.detailTransferBtn, { flex: 1, backgroundColor: theme.pillBg }]}
                    onPress={() => handleOpenTransfer(currentSelectedWallet.id)}
                    activeOpacity={0.7}
                  >
                    <MaterialCommunityIcons name="swap-horizontal" size={16} color={theme.primary} />
                    <Text style={[styles.detailTransferBtnText, { color: theme.primary }]}>
                      Transfer
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.detailTransferBtn, { flex: 1, backgroundColor: theme.primaryContainer }]}
                    onPress={handleOpenReconcile}
                    activeOpacity={0.7}
                  >
                    <MaterialCommunityIcons name="scale-balance" size={16} color={theme.onPrimaryContainer} />
                    <Text style={[styles.detailTransferBtnText, { color: theme.onPrimaryContainer }]}>
                      Reconcile
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {/* TRANSACTIONS SECTION */}
            <View style={styles.detailTxHeaderRow}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <MaterialCommunityIcons name="history" size={18} color={theme.primary} />
                <Text style={[styles.detailTxSectionTitle, { color: theme.onSurface }]}>
                  Transactions ({walletTransactions.length})
                </Text>
              </View>
            </View>

            {/* TYPE FILTER CHIPS + SEARCH */}
            <View style={{ gap: 8, marginBottom: 10 }}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {(
                  [
                    { key: 'all', label: 'All' },
                    { key: 'expense', label: 'Out ↗' },
                    { key: 'income', label: 'In ↙' },
                    { key: 'transfer', label: 'Transfers' },
                  ] as const
                ).map((chip) => {
                  const active = walletTypeFilter === chip.key;
                  return (
                    <TouchableOpacity
                      key={chip.key}
                      onPress={() => setWalletTypeFilter(chip.key)}
                      style={{
                        paddingHorizontal: 11,
                        paddingVertical: 5,
                        borderRadius: M3Shape.full,
                        backgroundColor: active ? theme.primaryContainer : theme.cardBg,
                        borderWidth: 1,
                        borderColor: active ? theme.primary : theme.divider,
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: '700',
                          color: active ? theme.onPrimaryContainer : theme.onSurfaceVariant,
                        }}
                      >
                        {chip.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 8,
                  paddingHorizontal: 10,
                  paddingVertical: 7,
                  borderRadius: M3Shape.medium,
                  backgroundColor: theme.cardBg,
                  borderWidth: 1,
                  borderColor: theme.divider,
                }}
              >
                <MaterialCommunityIcons name="magnify" size={16} color={theme.onSurfaceVariant} />
                <TextInput
                  style={{ flex: 1, fontSize: 13, color: theme.onSurface, padding: 0 }}
                  placeholder="Search note, category, amount..."
                  placeholderTextColor={theme.onSurfaceVariant}
                  value={walletSearch}
                  onChangeText={setWalletSearch}
                />
                {walletSearch.length > 0 && (
                  <TouchableOpacity onPress={() => setWalletSearch('')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                    <MaterialCommunityIcons name="close-circle" size={16} color={theme.onSurfaceVariant} />
                  </TouchableOpacity>
                )}
              </View>
            </View>

            {walletTransactions.length === 0 ? (
              <View style={[styles.detailEmptyBox, { backgroundColor: theme.cardBg, borderColor: theme.divider }, M3Elevation.level1]}>
                <MaterialCommunityIcons name="receipt-text-outline" size={36} color={theme.onSurfaceVariant} style={{ opacity: 0.5, marginBottom: 8 }} />
                <Text style={[styles.detailEmptyTitle, { color: theme.onSurface }]}>
                  No Transactions Found
                </Text>
                <Text style={[styles.detailEmptySub, { color: theme.onSurfaceVariant }]}>
                  Transactions recorded with this wallet will appear here.
                </Text>
              </View>
            ) : (
              groupedWalletTransactions.map((group) => (
                <View key={group.date} style={styles.detailDateGroup}>
                  <View style={[styles.detailDateHeaderRow, { borderBottomColor: theme.divider }]}>
                    <Text style={[styles.detailDateTitle, { color: theme.onSurfaceVariant }]}>
                      {group.displayDate.toUpperCase()}
                    </Text>
                    <View style={styles.detailDateTotalsRow}>
                      {group.totalSpent > 0 && (
                        <Text style={[styles.detailDateSpent, { color: theme.error }]}>
                          -{formatCurrency(group.totalSpent, settings.base_currency)}
                        </Text>
                      )}
                      {group.totalIncome > 0 && (
                        <Text style={[styles.detailDateIncome, { color: theme.success }]}>
                          +{formatCurrency(group.totalIncome, settings.base_currency)}
                        </Text>
                      )}
                    </View>
                  </View>

                  {group.items.map((tx) => {
                    const cat = categories.find((c) => c.id === tx.category_id);
                    const sub = cat?.subcategories?.find((s) => s.id === tx.subcategory_id);
                    const isExp = tx.type === 'expense';
                    const isTransfer = tx.type === 'transfer';
                    const isIncomingTransfer = isTransfer && tx.to_wallet_id === currentSelectedWallet?.id;
                    const isOutgoingTransfer = isTransfer && tx.wallet_id === currentSelectedWallet?.id;

                    const otherWallet = isIncomingTransfer
                      ? wallets.find((w) => w.id === tx.wallet_id)
                      : isOutgoingTransfer
                      ? wallets.find((w) => w.id === tx.to_wallet_id)
                      : null;

                    const mainTitle = isIncomingTransfer
                      ? `Transfer from ${otherWallet?.name || 'Wallet'}`
                      : isOutgoingTransfer
                      ? `Transfer to ${otherWallet?.name || 'Wallet'}`
                      : isTransfer
                      ? 'Transfer'
                      : sub?.name || cat?.name || 'Activity';

                    const subtitle = [
                      sub ? cat?.name : null,
                      isOutgoingTransfer && (tx.tax_amount || 0) > 0
                        ? `Fee: ${formatCurrency(tx.tax_amount || 0, settings.base_currency)}`
                        : null,
                      tx.time || null,
                      tx.note || null,
                    ]
                      .filter(Boolean)
                      .join(' • ');

                    const isPositive = tx.type === 'income' || isIncomingTransfer;
                    const amountColor = isPositive ? theme.success : theme.error;
                    const rawTxAmt = tx.amount || tx.base_amount || 0;
                    const displayTxAmt = isIncomingTransfer
                      ? Math.max(0, rawTxAmt - (tx.tax_amount || 0))
                      : rawTxAmt;

                    return (
                      <TouchableOpacity
                        key={tx.id}
                        style={[styles.detailTxItem, { backgroundColor: theme.cardBg, borderColor: theme.divider }]}
                        onPress={() => {
                          if (tx.id.startsWith('__debt__:')) {
                            const debtId = tx.id.slice('__debt__:'.length);
                            const matched = debts.find((d) => d.id === debtId);
                            if (matched) {
                              setViewingTransaction(null);
                              setViewingDebt(matched);
                            }
                            return;
                          }
                          setViewingDebt(null);
                          setViewingTransaction(tx);
                        }}
                        activeOpacity={0.7}
                      >
                        <View
                          style={[
                            styles.detailTxIconCircle,
                            {
                              backgroundColor: isTransfer
                                ? (isIncomingTransfer ? theme.success : theme.primary)
                                : (cat?.color || (isExp ? '#EF4444' : '#10B981')),
                            },
                          ]}
                        >
                          <MaterialCommunityIcons
                            name={
                              isIncomingTransfer
                                ? 'tray-arrow-down'
                                : isOutgoingTransfer
                                ? 'tray-arrow-up'
                                : isTransfer
                                ? 'swap-horizontal'
                                : ((cat?.icon as any) || 'tag-outline')
                            }
                            size={18}
                            color="#FFFFFF"
                          />
                        </View>

                        <View style={styles.detailTxInfo}>
                          <Text style={[styles.detailTxMainTitle, { color: theme.onSurface }]} numberOfLines={1}>
                            {mainTitle}
                          </Text>
                          {subtitle ? (
                            <Text style={[styles.detailTxSubtitle, { color: theme.onSurfaceVariant }]}>
                              {subtitle}
                            </Text>
                          ) : null}
                        </View>

                        <Text
                          style={[
                            styles.detailTxAmount,
                            { color: amountColor },
                          ]}
                        >
                          {isPositive ? '+' : '-'}{formatCurrency(displayTxAmt, settings.base_currency)}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ))
            )}
          </ScrollView>

          {/* Action Buttons Footer */}
          <View
            style={[
              styles.detailFooterBar,
              {
                backgroundColor: theme.surface,
                borderTopColor: theme.divider,
                paddingBottom: bottomInset + 12,
              },
            ]}
          >
            <TouchableOpacity
              style={[styles.detailDeleteActionBtn, { borderColor: theme.error, backgroundColor: theme.pillBg }]}
              onPress={() => handleDeleteWalletPrompt(currentSelectedWallet)}
              activeOpacity={0.7}
              accessibilityLabel="Delete Wallet"
            >
              <MaterialCommunityIcons name="trash-can-outline" size={18} color={theme.error} />
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.detailDoneActionBtn, { backgroundColor: theme.primary }, M3Elevation.level2]}
              onPress={() => setSelectedWallet(null)}
              activeOpacity={0.85}
              accessibilityLabel="Done"
            >
              <MaterialCommunityIcons name="check" size={18} color={theme.onPrimary} />
              <Text style={[styles.detailDoneActionBtnText, { color: theme.onPrimary }]}>Done</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.detailEditActionBtn, { borderColor: theme.outlineVariant, backgroundColor: theme.pillBg }]}
              onPress={() => {
                if (currentSelectedWallet) {
                  handleOpenEditWallet(currentSelectedWallet);
                }
              }}
              activeOpacity={0.7}
              accessibilityLabel="Edit Wallet"
            >
              <MaterialCommunityIcons name="pencil-outline" size={20} color={theme.primary} />
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* RECONCILE WALLET BALANCE MODAL */}
      <Modal
        visible={reconcileModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setReconcileModalVisible(false)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(0,0,0,0.55)',
            justifyContent: 'center',
            alignItems: 'center',
            padding: 20,
          }}
        >
          <View
            style={[
              {
                width: '100%',
                maxWidth: 380,
                borderRadius: M3Shape.large,
                backgroundColor: theme.surface,
                padding: 18,
                gap: 12,
              },
              M3Elevation.level3,
            ]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <MaterialCommunityIcons name="scale-balance" size={20} color={theme.primary} />
                <Text style={{ fontSize: 16, fontWeight: '800', color: theme.onSurface }}>
                  Reconcile {currentSelectedWallet?.name || 'Wallet'}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setReconcileModalVisible(false)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <MaterialCommunityIcons name="close" size={20} color={theme.onSurfaceVariant} />
              </TouchableOpacity>
            </View>

            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                padding: 10,
                borderRadius: M3Shape.small,
                backgroundColor: theme.pillBg,
              }}
            >
              <Text style={{ fontSize: 12.5, fontWeight: '600', color: theme.onSurfaceVariant }}>App Balance</Text>
              <Text style={{ fontSize: 13.5, fontWeight: '800', color: theme.onSurface }}>
                {formatCurrency(currentSelectedWallet?.current_balance || 0, settings.base_currency)}
              </Text>
            </View>

            <View style={{ gap: 6 }}>
              <Text style={{ fontSize: 11.5, fontWeight: '700', color: theme.onSurfaceVariant }}>
                ACTUAL / REAL BALANCE ({settings.base_currency})
              </Text>
              <TextInput
                style={{
                  borderWidth: 1,
                  borderColor: theme.divider,
                  borderRadius: M3Shape.medium,
                  backgroundColor: theme.pillBg,
                  color: theme.onSurface,
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                  fontSize: 16,
                  fontWeight: '700',
                }}
                keyboardType={Platform.OS === 'android' ? 'numeric' : 'decimal-pad'}
                value={reconcileInputStr}
                onChangeText={(t) => setReconcileInputStr(formatTypingNumber(t))}
                placeholder="0"
                placeholderTextColor={theme.onSurfaceVariant}
              />
            </View>

            {(() => {
              const actual = reconcileInputStr.trim() ? parseCleanNumber(reconcileInputStr) : NaN;
              const curBal = currentSelectedWallet?.current_balance || 0;
              if (isNaN(actual)) return null;
              const diff = Math.round((actual - curBal) * 100) / 100;
              return (
                <View
                  style={{
                    padding: 10,
                    borderRadius: M3Shape.small,
                    backgroundColor:
                      Math.abs(diff) < 0.01
                        ? theme.successContainer
                        : diff < 0
                          ? theme.errorContainer
                          : theme.primaryContainer,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 12.5,
                      fontWeight: '800',
                      color:
                        Math.abs(diff) < 0.01
                          ? theme.onSuccessContainer
                          : diff < 0
                            ? theme.onErrorContainer
                            : theme.onPrimaryContainer,
                    }}
                  >
                    {Math.abs(diff) < 0.01
                      ? 'Balances match!'
                      : `Difference: ${diff > 0 ? '+' : '-'}${formatCurrency(Math.abs(diff), settings.base_currency)} (${
                          diff < 0 ? 'unrecorded outflow' : 'unrecorded inflow'
                        })`}
                  </Text>
                </View>
              );
            })()}

            <View style={{ gap: 8, marginTop: 4 }}>
              <TouchableOpacity
                style={{
                  paddingVertical: 11,
                  borderRadius: M3Shape.full,
                  backgroundColor: theme.primary,
                  alignItems: 'center',
                }}
                onPress={handleReconcileAdjustDirect}
              >
                <Text style={{ fontSize: 13.5, fontWeight: '800', color: theme.onPrimary }}>
                  Adjust Balance Only
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={{
                  paddingVertical: 11,
                  borderRadius: M3Shape.full,
                  backgroundColor: theme.pillBg,
                  borderWidth: 1,
                  borderColor: theme.divider,
                  alignItems: 'center',
                }}
                onPress={handleReconcileRecordTx}
              >
                <Text style={{ fontSize: 13.5, fontWeight: '700', color: theme.onSurface }}>
                  Record Adjustment Transaction
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* TRANSACTION FULL DETAILS MODAL */}
      <TransactionDetailModal
        visible={Boolean(viewingTransaction || viewingDebt)}
        transaction={viewingTransaction}
        debt={viewingDebt}
        categories={categories}
        wallets={wallets}
        recurringBills={recurringBills}
        theme={theme}
        baseCurrency={settings.base_currency}
        onClose={() => {
          setViewingTransaction(null);
          setViewingDebt(null);
        }}
        onEdit={handleStartEdit}
        onDelete={async (id) => {
          await deleteTransaction(id);
          setViewingTransaction(null);
        }}
        onDeleteDebt={async (id) => {
          await deleteDebt(id);
          setViewingDebt(null);
        }}
      />

      {/* EDIT TRANSACTION MODAL */}
      {Boolean(editingTransaction) && (
        <TransactionDetailsModal
          visible={editModalVisible}
          txType={editingTransaction?.type || 'expense'}
          initialAmount={editingTransaction?.amount || 0}
          initialWalletId={editingTransaction?.wallet_id || ''}
          initialToWalletId={editingTransaction?.to_wallet_id || undefined}
          initialCategoryId={editingTransaction?.category_id || undefined}
          initialSubcategoryId={editingTransaction?.subcategory_id || undefined}
          initialDate={editingTransaction?.date}
          initialTime={editingTransaction?.time}
          initialNote={editingTransaction?.note}
          initialMediaUri={editingTransaction?.media_uri}
          initialIsPaid={editingTransaction?.is_paid}
          initialTaxAmount={editingTransaction?.tax_amount || 0}
          initialCurrency={editingTransaction?.currency}
          initialTransactionId={editingTransaction?.id}
          isEditing={true}
          initialRepeatEnabled={Boolean(editingLinkedBill)}
          initialRepeatFrequency={editingLinkedBill?.frequency || 'monthly'}
          initialRepeatDueDay={
            editingLinkedBill?.due_day ||
            (parseInt(editingTransaction?.date.slice(8, 10) || '1', 10) || 1)
          }
          initialRepeatEndType={editingLinkedBill?.end_type || 'never'}
          initialRepeatEndOccurrences={editingLinkedBill?.end_occurrences || 12}
          initialRepeatEndDate={editingLinkedBill?.end_date}
          initialReminderEnabled={editingLinkedBill ? editingLinkedBill.reminder_enabled : true}
          wallets={wallets}
          categories={categories}
          theme={theme}
          baseCurrency={settings.base_currency}
          onClose={() => {
            setEditModalVisible(false);
            setEditingTransaction(null);
          }}
          onSave={handleSaveEditedTransaction}
          onAddSubcategory={addSubcategory}
        />
      )}

      <RecurringBillsModal
        visible={recurringBillsModalVisible}
        onClose={() => setRecurringBillsModalVisible(false)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  segmentedBar: {
    flexDirection: 'row',
    borderRadius: M3Shape.full,
    borderWidth: 1,
    padding: 4,
    marginBottom: 16,
    gap: 4,
  },
  segmentedPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 9,
    paddingHorizontal: 8,
    borderRadius: M3Shape.full,
  },
  segmentedLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  summarySplitRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
    gap: 12,
  },
  summarySplitText: {
    fontSize: 12,
    fontWeight: '600',
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  totalCard: {
    borderRadius: M3Shape.extraLarge,
    padding: 22,
    marginBottom: 16,
  },
  totalLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginBottom: 4,
  },
  totalAmount: {
    fontSize: 32,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  totalSub: {
    fontSize: 12,
    marginTop: 4,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 20,
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    height: 46,
    borderRadius: M3Shape.full,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  actionBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 12,
  },
  walletCard: {
    borderWidth: 1,
    borderRadius: M3Shape.extraLarge,
    padding: 16,
    marginBottom: 12,
  },
  walletCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  walletIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  walletDetails: {
    flex: 1,
    marginLeft: 12,
  },
  walletName: {
    fontSize: 16,
    fontWeight: '700',
  },
  walletCurrencyBadge: {
    fontSize: 12,
    marginTop: 2,
  },
  cardActions: {
    flexDirection: 'row',
    gap: 6,
  },
  cardActionIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dividerLine: {
    height: 1,
    marginVertical: 12,
  },
  balanceGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  balCol: {
    flex: 1,
  },
  balLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginBottom: 2,
  },
  balValue: {
    fontSize: 13,
  },
  balCurrent: {
    fontSize: 18,
    fontWeight: '800',
  },
  convertedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: M3Shape.medium,
    marginTop: 10,
    gap: 6,
  },
  convertedText: {
    fontSize: 11,
    fontWeight: '500',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  modalBox: {
    borderRadius: M3Shape.extraLarge,
    padding: 20,
    maxHeight: '85%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  inputLabel: {
    fontSize: 11,
    fontWeight: '700',
    marginTop: 10,
    marginBottom: 6,
  },
  input: {
    height: 42,
    borderRadius: M3Shape.medium,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  horizontalScroll: {
    marginBottom: 6,
  },
  pillChoice: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: M3Shape.full,
    marginRight: 8,
  },
  pillChoiceText: {
    fontSize: 12,
  },
  colorDot: {
    width: 32,
    height: 32,
    borderRadius: 16,
    marginRight: 8,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  previewBox: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: M3Shape.medium,
    marginTop: 8,
    gap: 8,
  },
  previewText: {
    fontSize: 13,
    fontWeight: '600',
  },
  modalBtnRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 18,
  },
  cancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: M3Shape.full,
  },
  saveBtn: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: M3Shape.full,
  },
  btnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  emptyWalletCard: {
    borderWidth: 1,
    borderRadius: M3Shape.extraLarge,
    padding: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 12,
    gap: 10,
  },
  emptyWalletIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyWalletTitle: {
    fontSize: 17,
    fontWeight: '800',
    textAlign: 'center',
  },
  emptyWalletSub: {
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 17,
    paddingHorizontal: 12,
  },
  emptyAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: M3Shape.full,
    marginTop: 6,
  },
  emptyAddBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  cardChevronWrap: {
    justifyContent: 'center',
    alignItems: 'center',
    paddingLeft: 4,
  },
  detailContainer: {
    flex: 1,
  },
  detailNavBarWrapper: {
    borderBottomWidth: 1,
  },
  detailNavBar: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    gap: 12,
  },
  detailNavBackBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailNavTitleWrap: {
    flex: 1,
  },
  detailNavTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  detailNavSubtitle: {
    fontSize: 12,
    marginTop: 1,
  },
  detailNavActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  detailActionBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailScrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  detailHeroCard: {
    borderWidth: 1,
    borderRadius: M3Shape.extraLarge,
    padding: 20,
    marginBottom: 20,
  },
  detailHeroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  detailIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailHeroName: {
    fontSize: 18,
    fontWeight: '800',
  },
  detailHeroCurrency: {
    fontSize: 12,
    marginTop: 2,
  },
  detailBalanceWrap: {
    marginVertical: 16,
  },
  detailBalanceLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
    marginBottom: 4,
  },
  detailBalanceAmount: {
    fontSize: 32,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  detailStatsGrid: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: 1,
    paddingTop: 14,
    marginBottom: 16,
  },
  detailStatTile: {
    flex: 1,
  },
  detailStatHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 4,
  },
  detailStatLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  detailStatValue: {
    fontSize: 13,
    fontWeight: '700',
  },
  detailStatDivider: {
    width: 1,
    height: 28,
    marginHorizontal: 8,
  },
  detailTransferBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 11,
    borderRadius: M3Shape.full,
  },
  detailTransferBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  detailTxHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  detailTxSectionTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  detailEmptyBox: {
    borderWidth: 1,
    borderRadius: M3Shape.extraLarge,
    padding: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailEmptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 4,
  },
  detailEmptySub: {
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
  },
  detailDateGroup: {
    marginBottom: 16,
  },
  detailDateHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 6,
    marginBottom: 8,
    borderBottomWidth: 1,
  },
  detailDateTitle: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  detailDateTotalsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  detailDateSpent: {
    fontSize: 11,
    fontWeight: '700',
  },
  detailDateIncome: {
    fontSize: 11,
    fontWeight: '700',
  },
  detailTxItem: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: M3Shape.large,
    padding: 12,
    marginBottom: 8,
    gap: 12,
  },
  detailTxIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailTxInfo: {
    flex: 1,
  },
  detailTxMainTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  detailTxSubtitle: {
    fontSize: 11,
    marginTop: 2,
  },
  detailTxAmount: {
    fontSize: 14,
    fontWeight: '800',
  },
  detailFooterBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    gap: 12,
  },
  detailDeleteActionBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailDoneActionBtn: {
    flex: 1,
    flexDirection: 'row',
    height: 48,
    borderRadius: M3Shape.full,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  detailDoneActionBtnText: {
    fontSize: 15,
    fontWeight: '800',
  },
  detailEditActionBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
