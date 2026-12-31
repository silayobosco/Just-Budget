import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Modal,
  Alert,
  PanResponder,
  NativeSyntheticEvent,
  NativeScrollEvent,
  Animated,
  Pressable,
  Vibration,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useBudget } from '../context/BudgetContext';
import { lightTheme, darkTheme, M3Shape, M3Elevation } from '../theme';
import { formatCurrency, formatCycleDateRange, getRegularCycleDates, formatTypingNumber, parseCleanNumber } from '../utils/format';
import { getProjectedBillOccurrences, BillOccurrence } from '../utils/recurring';
import { DateRangePickerModal } from '../components/DateRangePickerModal';
import { CycleModeSwitcherModal } from '../components/CycleModeSwitcherModal';
import { EndCycleEarlyModal } from '../components/EndCycleEarlyModal';
import { SwipeableRow } from '../components/SwipeableRow';
import { TransactionDetailModal } from '../components/TransactionDetailModal';
import { TransactionDetailsModal } from '../components/TransactionDetailsModal';
import { CategoryManagerModal } from '../components/CategoryManagerModal';
import { DebtsModal } from '../components/DebtsModal';
import { Transaction, BudgetCycle, TransactionType, BillFrequency, RecurrenceEndType, RecurringBill, DebtItem } from '../types';

interface CalendarScreenProps {
  onNavigateTab?: (tab: any) => void;
  onOpenAi?: () => void;
}

export const CalendarScreen: React.FC<CalendarScreenProps> = ({ onNavigateTab, onOpenAi }) => {
  const {
    settings,
    currentCycle,
    allCycles,
    updateBudgetCycle,
    setActiveBudgetCycle,
    updateSettings,
    openCycleModal,
    transactions,
    recurringBills,
    payRecurringBill,
    skipRecurringBill,
    categories,
    wallets,
    debts,
    debtSettlements,
    deleteDebt,
    remainingCycleBalance,
    spentInCycle,
    totalConvertedBalance,
    selectedCalendarDate,
    setSelectedCalendarDate,
    selectedTransactionIdForCalendar,
    setSelectedTransactionIdForCalendar,
    calendarCategoryFilterId,
    setCalendarCategoryFilterId,
    selectedCalendarCycle,
    setSelectedCalendarCycle,
    selectedAnalyticsCycle,
    setSelectedAnalyticsCycle,
    isViewingCurrentCycle,
    dailyAllowanceStats,
    overallBudgetLimit,
    updateTransaction,
    deleteTransaction,
    getEffectiveAmount,
    addTransaction,
    incomeInCycle,
    addSubcategory,
    setAnalyticsFocus,
    updateCurrentCycleTarget,
  } = useBudget();

  const isDarkMode = settings.theme_mode === 'dark';
  const theme = isDarkMode ? darkTheme : lightTheme;
  const todayStr = useMemo(() => new Date().toISOString().slice(0, 10), []);

  // Selected date on calendar (bound to global calendar date)
  const selectedDate = selectedCalendarDate;
  const setSelectedDate = setSelectedCalendarDate;

  // Floating Action Button (FAB) Speed-Dial & Add Transaction Modal states
  const [isFabOpen, setIsFabOpen] = useState(false);
  const [debtsModalVisible, setDebtsModalVisible] = useState(false);
  const [addCategorySheetVisible, setAddCategorySheetVisible] = useState(false);
  const [addPrefilledCategoryId, setAddPrefilledCategoryId] = useState<string | undefined>(undefined);
  const [addPrefilledSubcategoryId, setAddPrefilledSubcategoryId] = useState<string | undefined>(undefined);
  const [addModalVisible, setAddModalVisible] = useState(false);
  const [addModalType, setAddModalType] = useState<TransactionType>('expense');
  const [addIouMode, setAddIouMode] = useState(false);
  const fabAnim = useRef(new Animated.Value(0)).current;

  // Quick Target Dialogue State (Long-press / click when unset on Income Goal / Budget Cap)
  const [quickTargetModalVisible, setQuickTargetModalVisible] = useState<boolean>(false);
  const [quickTargetType, setQuickTargetType] = useState<'budget' | 'income'>('budget');
  const [quickTargetInput, setQuickTargetInput] = useState<string>('');

  // Daily Allowance Breakdown Modal State (Triggered on Tap of Available for Today Amount)
  const [allowanceDetailVisible, setAllowanceDetailVisible] = useState<boolean>(false);

  // End Cycle Early Modal State (Triggered on Long-Press of Current Cycle Summary Banner)
  const [endCycleModalTarget, setEndCycleModalTarget] = useState<BudgetCycle | null>(null);

  // Unified History Search & Filter States
  const [filtersExpanded, setFiltersExpanded] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filterTypes, setFilterTypes] = useState<Array<TransactionType | 'loans'>>([]);
  const [filterPaid, setFilterPaid] = useState<'all' | 'paid' | 'unpaid'>('all');
  const [filterModifiedOnly, setFilterModifiedOnly] = useState<boolean>(false);
  const [filterWalletIds, setFilterWalletIds] = useState<string[]>([]);
  const [filterCategoryIds, setFilterCategoryIds] = useState<string[]>([]);
  const [filterPickerMode, setFilterPickerMode] = useState<'wallet' | 'category' | null>(null);

  useEffect(() => {
    if (calendarCategoryFilterId) {
      setFilterCategoryIds([calendarCategoryFilterId]);
      setFiltersExpanded(true);
      setCalendarCategoryFilterId(null);
    }
  }, [calendarCategoryFilterId, setCalendarCategoryFilterId]);

  useEffect(() => {
    Animated.spring(fabAnim, {
      toValue: isFabOpen ? 1 : 0,
      useNativeDriver: true,
      tension: 65,
      friction: 10,
    }).start();
  }, [isFabOpen]);

  const fabRotate = fabAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '45deg'],
  });

  const speedDialTranslateY = fabAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [20, 0],
  });

  const speedDialScale = fabAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.85, 1],
  });

  const speedDialOpacity = fabAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 1],
  });

  const handleOpenAddFlow = (type: TransactionType) => {
    setIsFabOpen(false);
    setAddIouMode(false);
    setAddModalType(type);
    setAddPrefilledCategoryId(undefined);
    setAddPrefilledSubcategoryId(undefined);
    if (type === 'transfer') {
      setAddModalVisible(true);
      return;
    }
    setAddCategorySheetVisible(true);
  };

  const handleCategorySelectedForAdd = ({
    categoryId,
    subcategoryId,
  }: {
    categoryId?: string;
    subcategoryId?: string;
  }) => {
    setAddPrefilledCategoryId(categoryId);
    setAddPrefilledSubcategoryId(subcategoryId);
    setAddCategorySheetVisible(false);
    setTimeout(() => {
      setAddModalVisible(true);
    }, 280);
  };

  const handleSaveNewTransaction = async (txData: {
    amount: number;
    wallet_id: string;
    to_wallet_id?: string;
    category_id?: string;
    subcategory_id?: string;
    type: TransactionType;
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
    await addTransaction({
      wallet_id: txData.wallet_id || wallets[0]?.id || '',
      to_wallet_id: txData.to_wallet_id,
      category_id: txData.category_id,
      subcategory_id: txData.subcategory_id,
      type: txData.type,
      amount: txData.amount,
      currency: txData.currency,
      date: txData.date,
      time: txData.time,
      is_paid: txData.is_paid,
      tax_amount: txData.tax_amount,
      note: txData.note,
      media_uri: txData.media_uri,
      repeat_frequency: txData.repeat_frequency,
      repeat_due_day: txData.repeat_due_day,
      repeat_end_type: txData.repeat_end_type,
      repeat_end_occurrences: txData.repeat_end_occurrences,
      repeat_end_date: txData.repeat_end_date,
      reminder_enabled: txData.reminder_enabled,
      repeat_paid_by: txData.repeat_paid_by,
      repeat_split_participants: txData.repeat_split_participants,
    });
    setAddModalVisible(false);
  };

  // Transaction Detail & Edit Modal states
  const [viewingTransaction, setViewingTransaction] = useState<Transaction | null>(null);
  const [viewingLoan, setViewingLoan] = useState<DebtItem | null>(null);
  const [editingLoan, setEditingLoan] = useState<DebtItem | null>(null);
  const [settlingLoan, setSettlingLoan] = useState<DebtItem | null>(null);
  const [openSwipeTxId, setOpenSwipeTxId] = useState<string | null>(null);
  const [isSwipingRow, setIsSwipingRow] = useState<boolean>(false);
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);
  const [editModalVisible, setEditModalVisible] = useState(false);

  // Auto-open transaction detail if navigating from home screen history sheet
  useEffect(() => {
    if (selectedTransactionIdForCalendar) {
      const match = transactions.find((t) => t.id === selectedTransactionIdForCalendar);
      if (match) {
        setViewingTransaction(match);
      }
      setSelectedTransactionIdForCalendar(null);
    }
  }, [selectedTransactionIdForCalendar, transactions, setSelectedTransactionIdForCalendar]);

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

    // Keep viewing modal in sync with edited fields
    setViewingTransaction((prev) =>
      prev && prev.id === editingTransaction.id
        ? {
          ...prev,
          amount: txData.amount,
          wallet_id: txData.wallet_id,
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

  // Visual Date Range Picker Modal State (connecting range polyline/band)
  const [dateRangePickerVisible, setDateRangePickerVisible] = useState<boolean>(false);

  const handleSaveDateRange = async (newStart: string, newEnd: string) => {
    await updateBudgetCycle({
      id: currentCycle?.id,
      name: currentCycle?.name || 'Budget Cycle',
      start_date: newStart,
      end_date: newEnd,
      target_budget: currentCycle?.target_budget,
      target_income: currentCycle?.target_income,
    });
  };

  // Shift Mode Switcher Modal (Tap active chip: shift between regular and custom, no editing)
  const [modeSwitcherVisible, setModeSwitcherVisible] = useState<boolean>(false);

  const isRegularMode = settings.cycle_mode === 'regular';
  const startDay = settings.cycle_month_start_day || 1;

  // Horizontal list of cycles based on active mode
  const cycleList = useMemo(() => {
    if (isRegularMode) {
      // REGULAR CALENDAR: Generate timeline of regular months based on startDay
      // Spanning past months through current to future coming months (-6 to +12 months)
      const list: BudgetCycle[] = [];
      const now = new Date();
      const currentYear = now.getFullYear();
      const currentMonth = now.getMonth();

      // Range: from 6 months ago to 12 months ahead
      for (let offset = -6; offset <= 12; offset++) {
        const d = new Date(currentYear, currentMonth + offset, startDay);
        const reg = getRegularCycleDates(startDay, d);
        const regId = `cycle-reg-${reg.startDate}`;

        // Match existing cycle record if available
        const existing = allCycles.find(
          (c) => c.id === regId || (c.start_date === reg.startDate && c.end_date === reg.endDate)
        );

        const isCurrent = now >= new Date(reg.startDate) && now <= new Date(reg.endDate);

        list.push({
          id: existing?.id || regId,
          name: existing?.name || reg.name,
          start_date: reg.startDate,
          end_date: reg.endDate,
          target_budget: existing?.target_budget ?? (settings.cycle_default_budget !== undefined ? Number(settings.cycle_default_budget) : undefined),
          target_income: existing?.target_income ?? (settings.cycle_default_income !== undefined ? Number(settings.cycle_default_income) : undefined),
          is_active: isCurrent,
        });
      }

      return list;
    } else {
      // CUSTOM PERIODS: ONLY show custom-created periods (exclude regular cycle records)
      const customOnly = (allCycles || []).filter((c) => !c.id.startsWith('cycle-reg-'));
      return customOnly.sort((a, b) => a.start_date.localeCompare(b.start_date));
    }
  }, [
    isRegularMode,
    startDay,
    allCycles,
    settings.cycle_default_budget,
    settings.cycle_default_income,
  ]);

  // Today's cycle (the cycle that actually contains today's date)
  const todayCycle = useMemo(() => {
    const match = cycleList.find((c) => todayStr >= c.start_date && todayStr <= c.end_date);
    if (match) return match;
    if (currentCycle && todayStr >= currentCycle.start_date && todayStr <= currentCycle.end_date) {
      return currentCycle;
    }
    const reg = getRegularCycleDates(startDay);
    return {
      id: `cycle-reg-${reg.startDate}`,
      name: reg.name,
      start_date: reg.startDate,
      end_date: reg.endDate,
      target_budget: settings.cycle_default_budget !== undefined ? Number(settings.cycle_default_budget) : undefined,
      target_income: settings.cycle_default_income !== undefined ? Number(settings.cycle_default_income) : undefined,
      is_active: true,
    };
  }, [cycleList, todayStr, currentCycle, startDay, settings.cycle_default_budget, settings.cycle_default_income]);

  // Effective cycle currently being displayed (defaults to today's cycle)
  const effectiveCycle = selectedCalendarCycle || todayCycle;

  // Active cycle date boundaries (for showing the WHOLE displayed cycle in the calendar)
  const activeCycleRange = useMemo(() => {
    if (effectiveCycle?.start_date && effectiveCycle?.end_date) {
      return {
        startDate: effectiveCycle.start_date,
        endDate: effectiveCycle.end_date,
        name: effectiveCycle.name || formatCycleDateRange(effectiveCycle.start_date, effectiveCycle.end_date),
      };
    }
    const reg = getRegularCycleDates(settings.cycle_month_start_day || 1);
    return {
      startDate: reg.startDate,
      endDate: reg.endDate,
      name: reg.name,
    };
  }, [effectiveCycle, settings.cycle_month_start_day]);

  const curr = settings.base_currency;

  // Format short date helper: e.g. "2 Nov"
  const formatShortDate = (dateStr: string) => {
    if (!dateStr) return '';
    const [y, m, d] = dateStr.split('-').map(Number);
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${d} ${monthNames[m - 1]}`;
  };

  // Focused cycle matching selectedDate (or falling back to effectiveCycle/todayCycle)
  const focusedCycle = useMemo(() => {
    const targetDate = selectedDate || todayStr;
    const match = cycleList.find(
      (c) => targetDate >= c.start_date && targetDate <= c.end_date
    );
    if (match) return match;
    const allMatch = allCycles.find(
      (c) => targetDate >= c.start_date && targetDate <= c.end_date
    );
    if (allMatch) return allMatch;
    return effectiveCycle || todayCycle;
  }, [selectedDate, todayStr, cycleList, allCycles, effectiveCycle, todayCycle]);

  const handleOpenQuickTarget = (type: 'budget' | 'income') => {
    setQuickTargetType(type);
    const targetCycle = focusedCycle || currentCycle;
    if (type === 'budget') {
      const val = targetCycle?.target_budget ? formatTypingNumber(targetCycle.target_budget.toString()) : '';
      setQuickTargetInput(val);
    } else {
      const val = targetCycle?.target_income ? formatTypingNumber(targetCycle.target_income.toString()) : '';
      setQuickTargetInput(val);
    }
    setQuickTargetModalVisible(true);
  };

  const handleSaveQuickTarget = async () => {
    const num = parseCleanNumber(quickTargetInput);
    const targetCycle = focusedCycle || currentCycle;
    if (targetCycle?.id && targetCycle.id !== currentCycle?.id) {
      await updateBudgetCycle({
        ...targetCycle,
        target_budget: quickTargetType === 'budget' ? num : targetCycle.target_budget,
        target_income: quickTargetType === 'income' ? num : targetCycle.target_income,
      });
    } else {
      await updateCurrentCycleTarget(quickTargetType, num);
    }
    setQuickTargetModalVisible(false);
  };

  // Target Cards & Balance calculations dynamically filtered to the focused date (at end of that day)
  const focusedValues = useMemo(() => {
    const targetDate = selectedDate || todayStr;
    const isPast = targetDate < todayStr;
    const isToday = targetDate === todayStr;
    const cycle = focusedCycle;

    // 1. Target Budget & Expenses up to targetDate
    const cycleCap =
      cycle?.target_budget ??
      (settings.cycle_default_budget !== undefined
        ? Number(settings.cycle_default_budget)
        : overallBudgetLimit);
    const hasTarget = cycleCap > 0;

    const spentUpToDate = transactions
      .filter(
        (t) =>
          t.type === 'expense' &&
          t.date >= cycle.start_date &&
          t.date <= targetDate
      )
      .reduce((sum, t) => sum + getEffectiveAmount(t), 0);

    const expensePercent = hasTarget ? Math.round((spentUpToDate / cycleCap) * 100) : 0;
    const isOverBudget = hasTarget && spentUpToDate > cycleCap;
    const expenseRemaining = Math.max(0, cycleCap - spentUpToDate);
    const expenseOverBy = Math.max(0, spentUpToDate - cycleCap);

    // 2. Income Goal & Income up to targetDate
    const cycleGoal =
      cycle?.target_income && cycle.target_income > 0
        ? cycle.target_income
        : settings.cycle_default_income !== undefined
          ? Number(settings.cycle_default_income)
          : 0;
    const hasGoal = cycleGoal > 0;

    const incomeUpToDate = transactions
      .filter(
        (t) =>
          t.type === 'income' &&
          t.date >= cycle.start_date &&
          t.date <= targetDate
      )
      .reduce((sum, t) => sum + getEffectiveAmount(t), 0);

    const incomePercent = hasGoal ? Math.round((incomeUpToDate / cycleGoal) * 100) : 0;
    const isIncomeReached = hasGoal && incomeUpToDate >= cycleGoal;
    const incomeRemaining = Math.max(0, cycleGoal - incomeUpToDate);

    // 3. Wallet Balance as of the end of targetDate
    const txsAfterDate = transactions.filter((t) => t.date > targetDate);
    const spentAfter = txsAfterDate
      .filter((t) => t.type === 'expense')
      .reduce((sum, t) => sum + (t.base_amount || t.amount || 0), 0);
    const incomeAfter = txsAfterDate
      .filter((t) => t.type === 'income')
      .reduce((sum, t) => sum + (t.base_amount || t.amount || 0), 0);
    const walletBalanceAtEndOfDate = totalConvertedBalance + spentAfter - incomeAfter;

    // 4. Daily Allowance / Available at end of targetDate
    let availableAmount = dailyAllowanceStats.remainingToday;
    let daysRemaining = dailyAllowanceStats.daysRemaining;
    if (isPast) {
      const [sy, sm, sd] = cycle.start_date.split('-').map(Number);
      const [ey, em, ed] = cycle.end_date.split('-').map(Number);
      const [fy, fm, fd] = targetDate.split('-').map(Number);
      const cycleStart = new Date(sy, sm - 1, sd, 0, 0, 0);
      const cycleEnd = new Date(ey, em - 1, ed, 0, 0, 0);
      const focDateObj = new Date(fy, fm - 1, fd, 0, 0, 0);

      const totalDays = Math.max(1, Math.round((cycleEnd.getTime() - cycleStart.getTime()) / 86400000) + 1);
      const diffDays = Math.round((cycleEnd.getTime() - focDateObj.getTime()) / 86400000);
      const daysForAllowance = Math.max(1, diffDays + 1);
      daysRemaining = Math.max(0, diffDays);
      const dayIndex = Math.min(totalDays, Math.max(1, Math.round((focDateObj.getTime() - cycleStart.getTime()) / 86400000) + 1));

      const spentBefore = transactions
        .filter(
          (t) =>
            t.type === 'expense' &&
            t.date >= cycle.start_date &&
            t.date < targetDate
        )
        .reduce((sum, t) => sum + getEffectiveAmount(t), 0);

      const spentOnDate = transactions
        .filter((t) => t.type === 'expense' && t.date === targetDate)
        .reduce((sum, t) => sum + getEffectiveAmount(t), 0);

      const poolAtStart = hasTarget
        ? Math.max(0, cycleCap - spentBefore)
        : Math.max(0, walletBalanceAtEndOfDate + spentOnDate);

      let dailyAllowance = daysForAllowance > 0 ? poolAtStart / daysForAllowance : 0;
      if (hasTarget) {
        const baseDaily = totalDays > 0 ? cycleCap / totalDays : cycleCap;
        const spreadDaily = dailyAllowance;
        const sustainableDaily = Math.min(baseDaily, spreadDaily);
        const mode = settings.daily_leftover_mode || 'spread';
        if (mode === 'lock_savings') {
          dailyAllowance = sustainableDaily;
        } else if (mode === 'next_day') {
          const yDate = new Date(fy, fm - 1, fd - 1, 12, 0, 0);
          const yStr = `${yDate.getFullYear()}-${String(yDate.getMonth() + 1).padStart(2, '0')}-${String(yDate.getDate()).padStart(2, '0')}`;
          const ySpent = transactions
            .filter((t) => t.type === 'expense' && t.date === yStr)
            .reduce((sum, t) => sum + getEffectiveAmount(t), 0);
          const yLeftover = dayIndex > 1 ? Math.max(0, baseDaily - ySpent) : 0;
          const priorLeftover = Math.max(0, Math.max(0, dayIndex - 1) * baseDaily - spentBefore);
          dailyAllowance = Math.min(poolAtStart, sustainableDaily + Math.min(yLeftover, priorLeftover));
        }
      }
      availableAmount = dailyAllowance - spentOnDate;
    }

    return {
      targetDate,
      isPast,
      isToday,
      cycle,
      availableAmount,
      daysRemaining,
      walletBalance: isToday ? totalConvertedBalance : walletBalanceAtEndOfDate,
      spentUpToDate,
      cycleCap,
      hasTarget,
      expensePercent,
      isOverBudget,
      expenseRemaining,
      expenseOverBy,
      incomeUpToDate,
      cycleGoal,
      hasGoal,
      incomePercent,
      isIncomeReached,
      incomeRemaining,
    };
  }, [
    selectedDate,
    todayStr,
    focusedCycle,
    settings,
    overallBudgetLimit,
    transactions,
    totalConvertedBalance,
    dailyAllowanceStats.remainingToday,
    getEffectiveAmount,
  ]);

  const effectiveSpent = focusedValues.spentUpToDate;
  const effectiveIncome = focusedValues.incomeUpToDate;

  // Target Cards Progress (replacing docked balance breakdown with HomeScreen top header target cards)
  const expenseSwitcherProgress = useMemo(() => {
    return {
      hasTarget: focusedValues.hasTarget,
      percent: focusedValues.expensePercent,
      isOver: focusedValues.isOverBudget,
      remaining: focusedValues.expenseRemaining,
      overBy: focusedValues.expenseOverBy,
      badgeText: focusedValues.hasTarget
        ? focusedValues.isOverBudget
          ? `⚠️ ${focusedValues.expensePercent}%`
          : `${focusedValues.expensePercent}%`
        : '+ Set Cap',
      subText: focusedValues.hasTarget
        ? focusedValues.isOverBudget
          ? `⚠️ ${formatCurrency(focusedValues.expenseOverBy, curr)} over`
          : `Cap: ${formatCurrency(focusedValues.cycleCap, curr)}`
        : 'Tap to set budget cap',
    };
  }, [focusedValues, curr]);

  const incomeSwitcherProgress = useMemo(() => {
    return {
      hasGoal: focusedValues.hasGoal,
      goal: focusedValues.cycleGoal,
      percent: focusedValues.incomePercent,
      isReached: focusedValues.isIncomeReached,
      remaining: focusedValues.incomeRemaining,
      badgeText: focusedValues.hasGoal
        ? focusedValues.isIncomeReached
          ? '🎉 100%'
          : `${focusedValues.incomePercent}%`
        : '+ Set Goal',
      subText: focusedValues.hasGoal
        ? focusedValues.isIncomeReached
          ? '🎉 Goal reached'
          : `Goal: ${formatCurrency(focusedValues.cycleGoal, curr)}`
        : 'Tap to set income goal',
    };
  }, [focusedValues, curr]);

  // References for continuous transactions scrolling
  const transactionsScrollRef = useRef<any>(null);
  const dayLayoutsRef = useRef<Record<string, number>>({});
  const cycleLayoutsRef = useRef<Record<string, number>>({});
  const childYOffsetsRef = useRef<Record<string, number>>({});
  const isProgrammaticScrollRef = useRef<boolean>(false);

  // Scroll transactions list to a specific date card smoothly
  const scrollToDate = (dateStr: string, animated: boolean = true) => {
    setTimeout(() => {
      const targetY = dayLayoutsRef.current[dateStr];
      if (targetY !== undefined && transactionsScrollRef.current) {
        isProgrammaticScrollRef.current = true;
        transactionsScrollRef.current.scrollTo({ y: Math.max(0, targetY - 8), animated });
        setTimeout(() => {
          isProgrammaticScrollRef.current = false;
        }, 450);
      }
    }, 100);
  };

  // Format date header nicely: e.g. "Today • Saturday, 31 Oct"
  const formatSelectedDateHeader = (dateStr: string) => {
    if (!dateStr) return '';
    const todayStr = new Date().toISOString().slice(0, 10);
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayStr = yesterday.toISOString().slice(0, 10);

    const [y, m, d] = dateStr.split('-').map(Number);
    const dateObj = new Date(y, m - 1, d, 12, 0, 0);
    const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    const prefix = dateStr === todayStr ? 'Today • ' : dateStr === yesterdayStr ? 'Yesterday • ' : '';
    return `${prefix}${dayNames[dateObj.getDay()]}, ${d} ${monthNames[m - 1]} ${y}`;
  };

  // Format transaction time nicely: e.g. "2:30 PM"
  const formatTxTime = (timeStr?: string, createdAtStr?: string): string => {
    if (timeStr && timeStr.trim()) {
      const clean = timeStr.trim();
      if (/AM|PM/i.test(clean)) return clean;
      if (clean.includes(':')) {
        const [hStr, mStr] = clean.split(':');
        let h = parseInt(hStr, 10);
        const m = (mStr || '00').slice(0, 2);
        if (!isNaN(h)) {
          const ampm = h >= 12 ? 'PM' : 'AM';
          h = h % 12;
          if (h === 0) h = 12;
          return `${h}:${m} ${ampm}`;
        }
      }
      return clean;
    }
    if (createdAtStr) {
      try {
        const d = new Date(createdAtStr);
        if (!isNaN(d.getTime())) {
          let h = d.getHours();
          const m = String(d.getMinutes()).padStart(2, '0');
          const ampm = h >= 12 ? 'PM' : 'AM';
          h = h % 12;
          if (h === 0) h = 12;
          return `${h}:${m} ${ampm}`;
        }
      } catch {
        // ignore
      }
    }
    return '';
  };

  const loanLinkedTxIds = useMemo(() => {
    const ids = new Set<string>();
    debts.forEach((d) => {
      if (d.origin_transaction_id) ids.add(d.origin_transaction_id);
    });
    debtSettlements.forEach((s) => {
      if (s.transaction_id) ids.add(s.transaction_id);
    });
    return ids;
  }, [debts, debtSettlements]);

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    filterTypes.length > 0 ||
    filterPaid !== 'all' ||
    filterModifiedOnly ||
    filterWalletIds.length > 0 ||
    filterCategoryIds.length > 0;

  const clearAllFilters = () => {
    setSearchQuery('');
    setFilterTypes([]);
    setFilterPaid('all');
    setFilterModifiedOnly(false);
    setFilterWalletIds([]);
    setFilterCategoryIds([]);
  };

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (filterTypes.length > 0) {
        const matchesType = filterTypes.some((ft) =>
          ft === 'loans' ? loanLinkedTxIds.has(tx.id) : tx.type === ft
        );
        if (!matchesType) return false;
      }
      if (filterPaid === 'paid' && tx.is_paid === false) return false;
      if (filterPaid === 'unpaid' && tx.is_paid !== false) return false;
      if (filterModifiedOnly && (!tx.updated_at || tx.updated_at === tx.created_at)) return false;
      if (
        filterWalletIds.length > 0 &&
        !filterWalletIds.includes(tx.wallet_id) &&
        !(tx.to_wallet_id && filterWalletIds.includes(tx.to_wallet_id))
      ) {
        return false;
      }
      if (filterCategoryIds.length > 0 && (!tx.category_id || !filterCategoryIds.includes(tx.category_id))) {
        return false;
      }
      if (q) {
        const cat = categories.find((c) => c.id === tx.category_id);
        const sub = cat?.subcategories?.find((s) => s.id === tx.subcategory_id);
        const wallet = wallets.find((w) => w.id === tx.wallet_id);
        const haystack = [
          tx.note || '',
          cat?.name || '',
          sub?.name || '',
          wallet?.name || '',
          String(tx.amount),
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [
    transactions,
    searchQuery,
    filterTypes,
    loanLinkedTxIds,
    filterPaid,
    filterModifiedOnly,
    filterWalletIds,
    filterCategoryIds,
    categories,
    wallets,
  ]);

  // Standalone loans (debts without an origin transaction, e.g. direct Lend / Borrow)
  const standaloneLoansByDate = useMemo(() => {
    const map: Record<string, typeof debts> = {};
    const showLoans = filterTypes.length === 0 || filterTypes.includes('loans');
    if (!showLoans || filterCategoryIds.length > 0 || filterModifiedOnly) return map;

    const q = searchQuery.trim().toLowerCase();
    debts.forEach((d) => {
      if (d.origin_transaction_id) return;
      if (filterWalletIds.length > 0 && (!d.wallet_id || !filterWalletIds.includes(d.wallet_id))) return;
      if (filterPaid === 'paid' && d.status !== 'settled') return;
      if (filterPaid === 'unpaid' && d.status === 'settled') return;
      if (q) {
        const w = wallets.find((wl) => wl.id === d.wallet_id);
        const hay = [d.person_name, d.note || '', w?.name || '', String(d.amount)].join(' ').toLowerCase();
        if (!hay.includes(q)) return;
      }
      if (!map[d.date]) map[d.date] = [];
      map[d.date].push(d);
    });
    return map;
  }, [debts, filterTypes, filterCategoryIds, filterModifiedOnly, filterWalletIds, filterPaid, searchQuery, wallets]);

  // Group transactions by date, arranged with latest transaction last
  const transactionsByDate = useMemo(() => {
    const map: Record<string, Transaction[]> = {};
    filteredTransactions.forEach((tx) => {
      if (!map[tx.date]) {
        map[tx.date] = [];
      }
      map[tx.date].push(tx);
    });

    Object.keys(map).forEach((d) => {
      map[d].sort((a, b) => {
        // Compare time strings (e.g. "09:00" vs "14:30")
        const timeA = a.time || (a.created_at ? a.created_at.slice(11, 16) : '');
        const timeB = b.time || (b.created_at ? b.created_at.slice(11, 16) : '');

        if (timeA && timeB) {
          const cmp = timeA.localeCompare(timeB);
          if (cmp !== 0) return cmp; // earlier first, latest last
        } else if (timeA) {
          return -1;
        } else if (timeB) {
          return 1;
        }

        // Fall back to created_at (oldest first, latest last)
        if (a.created_at && b.created_at) {
          const createdCmp = a.created_at.localeCompare(b.created_at);
          if (createdCmp !== 0) return createdCmp;
        }

        return (a.id || '').localeCompare(b.id || '');
      });
    });

    return map;
  }, [filteredTransactions]);

  // Aggregate spending per day
  const dailySpendMap = useMemo(() => {
    const map: Record<string, number> = {};
    filteredTransactions
      .filter((t) => t.type === 'expense')
      .forEach((t) => {
        map[t.date] = (map[t.date] || 0) + t.base_amount;
      });
    return map;
  }, [filteredTransactions]);

  // Group continuous feed by cycles (with title before each cycle list)
  // Only shows cycles that have transactions registered (or current cycle if no transactions exist yet)
  const feedCycleGroups = useMemo(() => {
    if (cycleList.length === 0) return [];

    return cycleList
      .map((c) => {
        const cycleTxs = transactions.filter(
          (t) => t.date >= c.start_date && t.date <= c.end_date
        );

        const isCurrent = todayStr >= c.start_date && todayStr <= c.end_date;
        const hasTransactions = cycleTxs.length > 0;
        const hasBillsInCycle = recurringBills.some(
          (b) => b.is_active !== false && b.next_due_date && b.next_due_date >= c.start_date && b.next_due_date <= c.end_date
        );

        // Show if there is a transaction or bill scheduled, or always show the current active cycle
        if (!hasTransactions && !hasBillsInCycle && !isCurrent) {
          return null;
        }

        const [sy, sm, sd] = c.start_date.split('-').map(Number);
        const [ey, em, ed] = c.end_date.split('-').map(Number);
        const cur = new Date(sy, sm - 1, sd, 12, 0, 0);
        const endD = new Date(ey, em - 1, ed, 12, 0, 0);

        const days: string[] = [];
        while (cur <= endD) {
          const y = cur.getFullYear();
          const m = String(cur.getMonth() + 1).padStart(2, '0');
          const d = String(cur.getDate()).padStart(2, '0');
          days.push(`${y}-${m}-${d}`);
          cur.setDate(cur.getDate() + 1);
        }

        days.sort();

        const cycleSpent = cycleTxs
          .filter((t) => t.type === 'expense')
          .reduce((sum, t) => sum + (t.base_amount || t.amount || 0), 0);

        const cycleIncome = cycleTxs
          .filter((t) => t.type === 'income')
          .reduce((sum, t) => sum + (t.base_amount || t.amount || 0), 0);

        const isSelected = focusedCycle ? c.start_date === focusedCycle.start_date : isCurrent;
        const displayName = c.name || formatCycleDateRange(c.start_date, c.end_date);

        return {
          cycle: c,
          displayName,
          startDate: c.start_date,
          endDate: c.end_date,
          isCurrent,
          isSelected,
          cycleSpent,
          cycleIncome,
          hasTransactions,
          days,
        };
      })
      .filter(Boolean) as {
        cycle: BudgetCycle;
        displayName: string;
        startDate: string;
        endDate: string;
        isCurrent: boolean;
        isSelected: boolean;
        cycleSpent: number;
        cycleIncome: number;
        hasTransactions: boolean;
        days: string[];
      }[];
  }, [cycleList, transactions, recurringBills, todayStr, focusedCycle?.start_date]);

  // Projected recurring bill occurrences across all visible calendar cycles
  const billOccurrencesMap = useMemo(() => {
    if (cycleList.length === 0) return new Map<string, BillOccurrence[]>();
    const minStart = cycleList[0]?.start_date || todayStr;
    const maxEnd = cycleList[cycleList.length - 1]?.end_date || todayStr;
    return getProjectedBillOccurrences(recurringBills, minStart, maxEnd, todayStr);
  }, [recurringBills, cycleList, todayStr]);

  const handlePayBillPrompt = (bill: RecurringBill, dateStr: string) => {
    Alert.alert(
      bill.type === 'income' ? 'Record Recurring Income' : 'Record Recurring Bill',
      `Record "${bill.name}" (${formatCurrency(bill.amount, bill.currency || settings.base_currency)}) on ${dateStr}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Record Now',
          onPress: async () => {
            await payRecurringBill(bill, dateStr);
          },
        },
      ]
    );
  };

  const handleSkipBillPrompt = (bill: RecurringBill) => {
    Alert.alert(
      'Skip This Cycle?',
      `Skip "${bill.name}" and move it to the next ${bill.frequency} due date without recording a transaction?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Skip Cycle',
          onPress: async () => {
            await skipRecurringBill(bill);
          },
        },
      ]
    );
  };

  // Flattened feed days for continuous scrolling layout
  const feedDays = useMemo(() => {
    const dates: string[] = [];
    feedCycleGroups.forEach((g) => {
      g.days.forEach((d) => {
        if (!dates.includes(d)) dates.push(d);
      });
    });
    dates.sort();
    return dates;
  }, [feedCycleGroups]);

  // Open Analytics screen focused on a specific cycle
  const handleOpenCycleAnalytics = (cycle: BudgetCycle) => {
    setSelectedAnalyticsCycle(cycle);
    onNavigateTab?.('analytics');
  };

  // Keep refs synchronized for fast scroll event handling without stale closures
  const activeCycleRangeRef = useRef(activeCycleRange);
  activeCycleRangeRef.current = activeCycleRange;

  const effectiveCycleRef = useRef<BudgetCycle | null>(effectiveCycle);
  effectiveCycleRef.current = effectiveCycle;

  const cycleListRef = useRef(cycleList);
  cycleListRef.current = cycleList;

  const feedDaysRef = useRef(feedDays);
  feedDaysRef.current = feedDays;

  const selectedDateRef = useRef(selectedDate);
  selectedDateRef.current = selectedDate;

  const todayStrRef = useRef(todayStr);
  todayStrRef.current = todayStr;

  // Return to today and current cycle
  const handleGoToToday = () => {
    const nowToday = new Date().toISOString().slice(0, 10);
    setSelectedCalendarCycle(null);
    setSelectedDate(nowToday);
    scrollToDate(nowToday);
  };

  // Scrolling transactions updates the selected date smoothly without causing re-render jumps
  const handleTransactionsScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (isProgrammaticScrollRef.current) return;

    const scrollY = e.nativeEvent.contentOffset.y;
    let closestDate = selectedDateRef.current;
    let minDiff = Infinity;

    // Only inspect layout positions for dates currently loaded in feedDays
    for (const dStr of feedDaysRef.current) {
      const yPos = dayLayoutsRef.current[dStr];
      if (yPos === undefined) continue;
      const diff = Math.abs(yPos - (scrollY + 12));
      if (diff < minDiff) {
        minDiff = diff;
        closestDate = dStr;
      }
    }

    if (closestDate && closestDate !== selectedDateRef.current) {
      selectedDateRef.current = closestDate;
      setSelectedDate(closestDate);
    }
  };

  // Initial scroll to selected date or today
  const hasInitiallyScrolledRef = useRef(false);
  useEffect(() => {
    if (hasInitiallyScrolledRef.current) return;
    const targetDate = selectedDate || new Date().toISOString().slice(0, 10);
    let attempts = 0;
    const checkAndScroll = () => {
      attempts++;
      const targetY = dayLayoutsRef.current[targetDate];
      if (targetY !== undefined && transactionsScrollRef.current) {
        isProgrammaticScrollRef.current = true;
        transactionsScrollRef.current.scrollTo({ y: Math.max(0, targetY - 8), animated: false });
        hasInitiallyScrolledRef.current = true;
        setTimeout(() => {
          isProgrammaticScrollRef.current = false;
        }, 300);
      } else if (attempts < 15) {
        setTimeout(checkAndScroll, 80);
      }
    };
    const timer = setTimeout(checkAndScroll, 150);
    return () => clearTimeout(timer);
  }, []);

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      {/* 1. DOCKED TOP BANNER (MERGED WITH TOP BAR) */}
      <View
        style={[
          styles.dockedTopBanner,
          {
            backgroundColor: theme.surface,
            borderBottomColor: theme.divider,
          },
          M3Elevation.level1,
        ]}
      >
        {/* AVAILABLE FOR TODAY BANNER */}
        <View style={styles.currentCycleBannerContent}>
          {/* Available for Today / Focused Date Row */}
          <View style={styles.todayBalanceRow}>
            <TouchableOpacity
              style={{ flex: 1, marginRight: 8 }}
              activeOpacity={0.7}
              onPress={() => setAllowanceDetailVisible(true)}
              accessibilityRole="button"
              accessibilityLabel="View balance breakdown and description"
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                <Text
                  style={[
                    styles.todayBalanceLabel,
                    {
                      color: focusedValues.isPast
                        ? (focusedValues.availableAmount < 0 ? theme.error : theme.onSurfaceVariant)
                        : (dailyAllowanceStats.status === 'budget_over' || dailyAllowanceStats.status === 'wallet_empty'
                          ? theme.error
                          : dailyAllowanceStats.isOverDaily
                            ? (isDarkMode ? '#F87171' : theme.error)
                            : theme.onSurfaceVariant),
                    },
                  ]}
                  maxFontSizeMultiplier={1.2}
                >
                  {focusedValues.isPast
                    ? `AVAILABLE AT END OF ${formatShortDate(focusedValues.targetDate).toUpperCase()}`
                    : dailyAllowanceStats.headlineLabel}
                </Text>
                {focusedValues.isPast ? (
                  <TouchableOpacity
                    onPress={handleGoToToday}
                    activeOpacity={0.7}
                    style={{
                      backgroundColor: isDarkMode ? 'rgba(99, 102, 241, 0.25)' : theme.primaryContainer,
                      paddingHorizontal: 6,
                      paddingVertical: 1,
                      borderRadius: 10,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 9,
                        fontWeight: '700',
                        color: isDarkMode ? '#C7D2FE' : theme.onPrimaryContainer,
                      }}
                    >
                      Today ↩
                    </Text>
                  </TouchableOpacity>
                ) : dailyAllowanceStats.badgeLabel ? (
                  <View
                    style={{
                      backgroundColor:
                        dailyAllowanceStats.status === 'budget_over' || dailyAllowanceStats.status === 'wallet_empty'
                          ? (isDarkMode ? 'rgba(239, 68, 68, 0.25)' : '#FEE2E2')
                          : dailyAllowanceStats.isOverDaily
                            ? (isDarkMode ? 'rgba(239, 68, 68, 0.20)' : '#FEE2E2')
                            : (isDarkMode ? 'rgba(99, 102, 241, 0.22)' : 'rgba(99, 102, 241, 0.12)'),
                      paddingHorizontal: 6,
                      paddingVertical: 1.5,
                      borderRadius: M3Shape.full,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 9,
                        fontWeight: '800',
                        letterSpacing: 0.3,
                        color:
                          dailyAllowanceStats.status === 'budget_over' || dailyAllowanceStats.status === 'wallet_empty'
                            ? (isDarkMode ? '#FCA5A5' : '#DC2626')
                            : dailyAllowanceStats.isOverDaily
                              ? (isDarkMode ? '#FCA5A5' : '#DC2626')
                              : (isDarkMode ? '#C7D2FE' : theme.primary),
                      }}
                    >
                      {dailyAllowanceStats.badgeLabel}
                    </Text>
                  </View>
                ) : null}

                <MaterialCommunityIcons
                  name="information-outline"
                  size={12}
                  color={theme.onSurfaceVariant}
                  style={{ opacity: 0.6 }}
                />
              </View>
              <Text
                style={[
                  styles.todayBalanceAmount,
                  {
                    color: focusedValues.isPast
                      ? (focusedValues.availableAmount >= 0 ? theme.primary : theme.error)
                      : (dailyAllowanceStats.status === 'budget_over' ||
                        dailyAllowanceStats.status === 'wallet_empty' ||
                        dailyAllowanceStats.remainingToday < 0
                        ? theme.error
                        : theme.primary),
                  },
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.7}
                maxFontSizeMultiplier={1.2}
              >
                {wallets.length === 0 && overallBudgetLimit === 0
                  ? formatCurrency(0, curr)
                  : formatCurrency(focusedValues.availableAmount, curr)}
              </Text>
            </TouchableOpacity>

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              {/* Days Left chip - Tap to open Cycle Type picker */}
              <TouchableOpacity
                style={[
                  styles.walletSumPill,
                  {
                    backgroundColor: isDarkMode ? 'rgba(99, 102, 241, 0.16)' : theme.pillBg,
                    borderColor: isDarkMode ? 'rgba(129, 140, 248, 0.32)' : 'rgba(0, 0, 0, 0.08)',
                  },
                ]}
                onPress={() => setModeSwitcherVisible(true)}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel="Switch Cycle Type"
              >
                <MaterialCommunityIcons
                  name="calendar-clock-outline"
                  size={14}
                  color={isDarkMode ? '#A5B4FC' : theme.primary}
                />
                <Text
                  style={[
                    styles.walletSumText,
                    {
                      color: isDarkMode ? '#E0E7FF' : theme.onSurface,
                      fontWeight: '700',
                    },
                  ]}
                >
                  {focusedValues.isPast
                    ? focusedValues.daysRemaining === 0
                      ? 'Ended'
                      : `${focusedValues.daysRemaining} days left`
                    : dailyAllowanceStats.isEnded
                      ? 'Ended'
                      : dailyAllowanceStats.daysRemaining === 0
                        ? 'Ends today'
                        : dailyAllowanceStats.daysRemaining === 1
                          ? '1 day left'
                          : `${dailyAllowanceStats.daysRemaining} days left`}
                </Text>
              </TouchableOpacity>

              {/* Single Filter & Search Toggle Icon */}
              <TouchableOpacity
                style={[
                  styles.walletSumPill,
                  {
                    paddingHorizontal: 9,
                    backgroundColor:
                      filtersExpanded || hasActiveFilters
                        ? theme.primaryContainer
                        : isDarkMode
                          ? 'rgba(99, 102, 241, 0.16)'
                          : theme.pillBg,
                    borderColor:
                      filtersExpanded || hasActiveFilters
                        ? theme.primary
                        : isDarkMode
                          ? 'rgba(129, 140, 248, 0.32)'
                          : 'rgba(0, 0, 0, 0.08)',
                  },
                ]}
                onPress={() => setFiltersExpanded((prev) => !prev)}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel="Toggle search and filters"
              >
                <MaterialCommunityIcons
                  name={hasActiveFilters ? 'filter-check-outline' : 'tune-variant'}
                  size={15}
                  color={
                    filtersExpanded || hasActiveFilters
                      ? theme.onPrimaryContainer
                      : isDarkMode
                        ? '#A5B4FC'
                        : theme.primary
                  }
                />
                {hasActiveFilters && (
                  <View
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: 3,
                      backgroundColor: theme.primary,
                      marginLeft: 2,
                    }}
                  />
                )}
              </TouchableOpacity>
            </View>
          </View>

          {/* Collapsible Search & Filter Bar */}
          {filtersExpanded && (
            <View style={{ gap: 8, marginTop: 8 }}>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  backgroundColor: isDarkMode ? 'rgba(255,255,255,0.08)' : theme.pillBg,
                  borderRadius: M3Shape.full,
                  paddingHorizontal: 12,
                  paddingVertical: 7,
                  borderWidth: 1,
                  borderColor: searchQuery ? theme.primary : theme.divider,
                  gap: 6,
                }}
              >
                <MaterialCommunityIcons name="magnify" size={16} color={theme.onSurfaceVariant} />
                <TextInput
                  style={{
                    flex: 1,
                    fontSize: 13,
                    color: theme.onSurface,
                    paddingVertical: 0,
                  }}
                  placeholder="Search notes, categories, wallets..."
                  placeholderTextColor={theme.onSurfaceVariant}
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  returnKeyType="search"
                />
                {searchQuery.length > 0 && (
                  <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={6}>
                    <MaterialCommunityIcons name="close-circle" size={16} color={theme.onSurfaceVariant} />
                  </TouchableOpacity>
                )}
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 6, paddingRight: 4 }}
              >
                {hasActiveFilters && (
                  <TouchableOpacity
                    onPress={clearAllFilters}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 4,
                      paddingHorizontal: 10,
                      paddingVertical: 5,
                      borderRadius: M3Shape.full,
                      backgroundColor: theme.errorContainer,
                    }}
                  >
                    <MaterialCommunityIcons name="filter-remove-outline" size={13} color={theme.onErrorContainer} />
                    <Text style={{ fontSize: 11.5, fontWeight: '700', color: theme.onErrorContainer }}>
                      Clear ({filteredTransactions.length})
                    </Text>
                  </TouchableOpacity>
                )}

                {(
                  [
                    { key: 'expense', label: 'Out ↗' },
                    { key: 'income', label: 'In ↙' },
                    { key: 'transfer', label: 'Transfer' },
                    { key: 'loans', label: 'Loans' },
                  ] as const
                ).map((t) => {
                  const active = filterTypes.includes(t.key);
                  return (
                    <TouchableOpacity
                      key={t.key}
                      onPress={() =>
                        setFilterTypes((prev) =>
                          prev.includes(t.key) ? prev.filter((k) => k !== t.key) : [...prev, t.key]
                        )
                      }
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
                        {t.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}

                <TouchableOpacity
                  onPress={() => setFilterPickerMode('wallet')}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 4,
                    paddingHorizontal: 10,
                    paddingVertical: 5,
                    borderRadius: M3Shape.full,
                    backgroundColor: filterWalletIds.length > 0 ? theme.primaryContainer : theme.pillBg,
                    borderWidth: 1,
                    borderColor: filterWalletIds.length > 0 ? theme.primary : theme.divider,
                  }}
                >
                  <MaterialCommunityIcons
                    name="wallet-outline"
                    size={13}
                    color={filterWalletIds.length > 0 ? theme.onPrimaryContainer : theme.onSurfaceVariant}
                  />
                  <Text
                    style={{
                      fontSize: 11.5,
                      fontWeight: '700',
                      color: filterWalletIds.length > 0 ? theme.onPrimaryContainer : theme.onSurfaceVariant,
                    }}
                  >
                    {filterWalletIds.length === 0
                      ? 'Wallet'
                      : filterWalletIds.length === 1
                        ? wallets.find((w) => w.id === filterWalletIds[0])?.name || 'Wallet'
                        : `${filterWalletIds.length} Wallets`}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => setFilterPickerMode('category')}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 4,
                    paddingHorizontal: 10,
                    paddingVertical: 5,
                    borderRadius: M3Shape.full,
                    backgroundColor: filterCategoryIds.length > 0 ? theme.primaryContainer : theme.pillBg,
                    borderWidth: 1,
                    borderColor: filterCategoryIds.length > 0 ? theme.primary : theme.divider,
                  }}
                >
                  <MaterialCommunityIcons
                    name="shape-outline"
                    size={13}
                    color={filterCategoryIds.length > 0 ? theme.onPrimaryContainer : theme.onSurfaceVariant}
                  />
                  <Text
                    style={{
                      fontSize: 11.5,
                      fontWeight: '700',
                      color: filterCategoryIds.length > 0 ? theme.onPrimaryContainer : theme.onSurfaceVariant,
                    }}
                  >
                    {filterCategoryIds.length === 0
                      ? 'Category'
                      : filterCategoryIds.length === 1
                        ? categories.find((c) => c.id === filterCategoryIds[0])?.name || 'Category'
                        : `${filterCategoryIds.length} Categories`}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() =>
                    setFilterPaid((prev) =>
                      prev === 'all' ? 'unpaid' : prev === 'unpaid' ? 'paid' : 'all'
                    )
                  }
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 5,
                    borderRadius: M3Shape.full,
                    backgroundColor: filterPaid !== 'all' ? theme.primaryContainer : theme.pillBg,
                    borderWidth: 1,
                    borderColor: filterPaid !== 'all' ? theme.primary : theme.divider,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 11.5,
                      fontWeight: '700',
                      color: filterPaid !== 'all' ? theme.onPrimaryContainer : theme.onSurfaceVariant,
                    }}
                  >
                    {filterPaid === 'unpaid' ? 'Unpaid' : filterPaid === 'paid' ? 'Paid' : 'Paid/Unpaid'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => setFilterModifiedOnly((prev) => !prev)}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 5,
                    borderRadius: M3Shape.full,
                    backgroundColor: filterModifiedOnly ? theme.primaryContainer : theme.pillBg,
                    borderWidth: 1,
                    borderColor: filterModifiedOnly ? theme.primary : theme.divider,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 11.5,
                      fontWeight: '700',
                      color: filterModifiedOnly ? theme.onPrimaryContainer : theme.onSurfaceVariant,
                    }}
                  >
                    Modified
                  </Text>
                </TouchableOpacity>
              </ScrollView>
            </View>
          )}
        </View>

        {/* DUAL DISPLAY TARGET CARDS: INCOME GOAL (LEFT) & BUDGET CAP (RIGHT) FROM HOMESCREEN */}
        <View style={styles.dualCardsRow}>
          {/* Income Goal Card (Left) */}
          <TouchableOpacity
            style={[
              styles.heroDisplayCard,
              {
                backgroundColor: theme.cardBg,
                borderColor: isDarkMode ? 'rgba(255, 255, 255, 0.12)' : theme.divider,
              },
              M3Elevation.level1,
            ]}
            onPress={() => {
              if (!incomeSwitcherProgress.hasGoal) {
                handleOpenQuickTarget('income');
              } else {
                setSelectedAnalyticsCycle(focusedCycle || currentCycle || undefined);
                setAnalyticsFocus('income');
                onNavigateTab?.('analytics');
              }
            }}
            onLongPress={() => handleOpenQuickTarget('income')}
            delayLongPress={350}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Open Income Analysis"
          >
            {/* Background Progress Fill Track */}
            {incomeSwitcherProgress.hasGoal && (
              <View
                style={[
                  styles.cardProgressFillTrack,
                  {
                    width: `${Math.min(100, Math.max(0, incomeSwitcherProgress.percent))}%`,
                    backgroundColor: isDarkMode ? 'rgba(16, 185, 129, 0.20)' : 'rgba(16, 185, 129, 0.12)',
                  },
                ]}
              />
            )}

            {/* Header: Dot + Title + Badge */}
            <View style={styles.switcherHeaderRow}>
              <View style={styles.switcherIconTextRow}>
                <View style={[styles.tabDot, { backgroundColor: theme.success }]} />
                <Text style={[styles.switcherTabTitle, { color: theme.onSurfaceVariant }]}>
                  INCOME GOAL
                </Text>
              </View>

              {incomeSwitcherProgress.badgeText && (
                <View
                  style={[
                    styles.switcherBadgePill,
                    {
                      backgroundColor: incomeSwitcherProgress.isReached
                        ? (isDarkMode ? 'rgba(5, 150, 105, 0.35)' : '#D1FAE5')
                        : (isDarkMode ? 'rgba(255, 255, 255, 0.12)' : theme.pillBg),
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.switcherBadgeText,
                      {
                        color: incomeSwitcherProgress.isReached
                          ? (isDarkMode ? '#6EE7B7' : '#059669')
                          : (isDarkMode ? '#A7F3D0' : theme.success),
                      },
                    ]}
                  >
                    {incomeSwitcherProgress.badgeText}
                  </Text>
                </View>
              )}
            </View>

            {/* Main Headline: Amount Earned */}
            <View style={styles.heroAmountRow}>
              <Text
                style={[styles.switcherTabAmount, { color: isDarkMode ? '#34D399' : theme.success }]}
                numberOfLines={1}
              >
                {incomeSwitcherProgress.hasGoal
                  ? formatCurrency(effectiveIncome, curr)
                  : '+ Set Goal'}
              </Text>
              {incomeSwitcherProgress.hasGoal && (
                <Text style={[styles.heroAmountCaption, { color: theme.onSurfaceVariant }]}>EARNED</Text>
              )}
            </View>

            {/* Subtext: Target or Reached */}
            <Text
              style={[
                styles.switcherProgressSubtext,
                {
                  color: incomeSwitcherProgress.isReached
                    ? (isDarkMode ? '#6EE7B7' : '#059669')
                    : theme.onSurfaceVariant,
                },
              ]}
              numberOfLines={1}
            >
              {incomeSwitcherProgress.subText}
            </Text>

            {/* Bottom Progress Line */}
            {incomeSwitcherProgress.hasGoal && (
              <View style={styles.switcherBottomLineTrack}>
                <View
                  style={[
                    styles.switcherBottomLineFill,
                    {
                      width: `${Math.min(100, Math.max(0, incomeSwitcherProgress.percent))}%`,
                      backgroundColor: theme.success,
                    },
                  ]}
                />
              </View>
            )}
          </TouchableOpacity>

          {/* Budget Cap Card (Right) */}
          <TouchableOpacity
            style={[
              styles.heroDisplayCard,
              {
                backgroundColor: theme.cardBg,
                borderColor: isDarkMode ? 'rgba(255, 255, 255, 0.12)' : theme.divider,
              },
              M3Elevation.level1,
            ]}
            onPress={() => {
              if (!expenseSwitcherProgress.hasTarget) {
                handleOpenQuickTarget('budget');
              } else {
                setSelectedAnalyticsCycle(focusedCycle || currentCycle || undefined);
                setAnalyticsFocus('expense');
                onNavigateTab?.('analytics');
              }
            }}
            onLongPress={() => handleOpenQuickTarget('budget')}
            delayLongPress={350}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Open Budget Cap Analysis"
          >
            {/* Background Progress Fill Track */}
            {expenseSwitcherProgress.hasTarget && (
              <View
                style={[
                  styles.cardProgressFillTrack,
                  {
                    width: `${Math.min(100, Math.max(0, expenseSwitcherProgress.percent))}%`,
                    backgroundColor: expenseSwitcherProgress.isOver
                      ? (isDarkMode ? 'rgba(239, 68, 68, 0.25)' : 'rgba(239, 68, 68, 0.15)')
                      : (isDarkMode ? 'rgba(239, 68, 68, 0.18)' : 'rgba(239, 68, 68, 0.10)'),
                  },
                ]}
              />
            )}

            {/* Header: Dot + Title + Badge */}
            <View style={styles.switcherHeaderRow}>
              <View style={styles.switcherIconTextRow}>
                <View style={[styles.tabDot, { backgroundColor: theme.error }]} />
                <Text style={[styles.switcherTabTitle, { color: theme.onSurfaceVariant }]}>
                  BUDGET CAP
                </Text>
              </View>

              {expenseSwitcherProgress.badgeText && (
                <View
                  style={[
                    styles.switcherBadgePill,
                    {
                      backgroundColor: expenseSwitcherProgress.isOver
                        ? (isDarkMode ? 'rgba(220, 38, 38, 0.35)' : '#FEE2E2')
                        : (isDarkMode ? 'rgba(255, 255, 255, 0.12)' : theme.pillBg),
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.switcherBadgeText,
                      {
                        color: expenseSwitcherProgress.isOver
                          ? (isDarkMode ? '#FCA5A5' : '#DC2626')
                          : (isDarkMode ? '#F87171' : theme.error),
                      },
                    ]}
                  >
                    {expenseSwitcherProgress.badgeText}
                  </Text>
                </View>
              )}
            </View>

            {/* Main Headline: Amount Used */}
            <View style={styles.heroAmountRow}>
              <Text
                style={[
                  styles.switcherTabAmount,
                  { color: expenseSwitcherProgress.isOver ? (isDarkMode ? '#F87171' : '#DC2626') : (isDarkMode ? '#F87171' : theme.error) },
                ]}
                numberOfLines={1}
              >
                {expenseSwitcherProgress.hasTarget
                  ? formatCurrency(effectiveSpent, curr)
                  : '+ Set Cap'}
              </Text>
              {expenseSwitcherProgress.hasTarget && (
                <Text style={[styles.heroAmountCaption, { color: theme.onSurfaceVariant }]}>USED</Text>
              )}
            </View>

            {/* Subtext: Cap or Over status */}
            <Text
              style={[
                styles.switcherProgressSubtext,
                {
                  color: expenseSwitcherProgress.isOver
                    ? (isDarkMode ? '#FCA5A5' : '#DC2626')
                    : theme.onSurfaceVariant,
                },
              ]}
              numberOfLines={1}
            >
              {expenseSwitcherProgress.subText}
            </Text>

            {/* Bottom Progress Line */}
            {expenseSwitcherProgress.hasTarget && (
              <View style={styles.switcherBottomLineTrack}>
                <View
                  style={[
                    styles.switcherBottomLineFill,
                    {
                      width: `${Math.min(100, Math.max(0, expenseSwitcherProgress.percent))}%`,
                      backgroundColor: expenseSwitcherProgress.isOver
                        ? '#EF4444'
                        : theme.error,
                    },
                  ]}
                />
              </View>
            )}
          </TouchableOpacity>
        </View>
      </View>



      {/* 3. CONTINUOUS DAY-BY-DAY TRANSACTIONS SCROLL LIST GROUPED BY CYCLES */}
      <ScrollView
        ref={transactionsScrollRef}
        scrollEnabled={!isSwipingRow}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.transactionsScrollContent}
        onScroll={handleTransactionsScroll}
        scrollEventThrottle={16}
      >
        {feedCycleGroups.map((group) => (
          <View
            key={group.cycle.id || group.startDate}
            style={styles.cycleGroupSection}
            onLayout={(e) => {
              const cY = e.nativeEvent.layout.y;
              const gKey = group.cycle.id || group.startDate;
              cycleLayoutsRef.current[gKey] = cY;
              for (const d of group.days) {
                if (childYOffsetsRef.current[d] !== undefined) {
                  dayLayoutsRef.current[d] = cY + childYOffsetsRef.current[d];
                }
              }
            }}
          >
            {/* Days and Transactions in this Cycle */}
            {group.days.map((dateStr) => {
              const dayTxs = transactionsByDate[dateStr] || [];
              const dayBills = billOccurrencesMap.get(dateStr) || [];
              const dayStandaloneLoans = standaloneLoansByDate[dateStr] || [];
              const spend = dailySpendMap[dateStr] || 0;
              const isSelected = dateStr === selectedDate;
              const isToday = dateStr === new Date().toISOString().slice(0, 10);

              if (hasActiveFilters && dayTxs.length === 0 && dayStandaloneLoans.length === 0) {
                return null;
              }
              if (dayTxs.length === 0 && dayBills.length === 0 && dayStandaloneLoans.length === 0 && !isToday && !isSelected) {
                return null;
              }

              return (
                <View
                  key={dateStr}
                  onLayout={(e) => {
                    const localY = e.nativeEvent.layout.y;
                    childYOffsetsRef.current[dateStr] = localY;
                    const gKey = group.cycle.id || group.startDate;
                    const cY = cycleLayoutsRef.current[gKey] || 0;
                    dayLayoutsRef.current[dateStr] = cY + localY;
                  }}
                  style={[
                    styles.daySectionCard,
                    isSelected && {
                      borderLeftColor: theme.primary,
                      borderLeftWidth: 3,
                      paddingLeft: 8,
                    },
                  ]}
                >
                  {/* Day Header */}
                  <TouchableOpacity
                    style={styles.daySectionHeader}
                    onPress={() => {
                      setSelectedDate(dateStr);
                      scrollToDate(dateStr);
                    }}
                    activeOpacity={0.7}
                  >
                    <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <Text
                        style={[
                          styles.daySectionTitle,
                          {
                            color: isSelected
                              ? theme.primary
                              : isToday
                                ? (isDarkMode ? '#A5B4FC' : theme.primary)
                                : theme.onSurface,
                            fontWeight: isSelected || isToday ? '800' : '600',
                          },
                        ]}
                      >
                        {formatSelectedDateHeader(dateStr)}
                      </Text>

                      {dayBills.length > 0 && (
                        <View
                          style={[
                            styles.dayBillBadgeRow,
                            {
                              backgroundColor: dayBills.some((b) => b.isOverdue)
                                ? (isDarkMode ? 'rgba(239, 68, 68, 0.25)' : '#FEE2E2')
                                : dayBills.some((b) => b.isDueToday)
                                  ? (isDarkMode ? 'rgba(245, 158, 11, 0.25)' : '#FEF3C7')
                                  : (isDarkMode ? 'rgba(99, 102, 241, 0.25)' : theme.primaryContainer),
                            },
                          ]}
                        >
                          <MaterialCommunityIcons
                            name="calendar-clock"
                            size={11}
                            color={
                              dayBills.some((b) => b.isOverdue)
                                ? (isDarkMode ? '#FCA5A5' : '#DC2626')
                                : dayBills.some((b) => b.isDueToday)
                                  ? (isDarkMode ? '#FCD34D' : '#D97706')
                                  : theme.primary
                            }
                          />
                          <Text
                            style={[
                              styles.dayBillBadgeText,
                              {
                                color: dayBills.some((b) => b.isOverdue)
                                  ? (isDarkMode ? '#FCA5A5' : '#DC2626')
                                  : dayBills.some((b) => b.isDueToday)
                                    ? (isDarkMode ? '#FCD34D' : '#D97706')
                                    : theme.primary,
                              },
                            ]}
                          >
                            {dayBills.length} {dayBills.length === 1 ? 'Bill' : 'Bills'}
                          </Text>
                        </View>
                      )}
                    </View>

                    {spend > 0 && (
                      <Text style={[styles.daySectionSpend, { color: theme.error }]}>
                        -{formatCurrency(spend, settings.base_currency)}
                      </Text>
                    )}
                  </TouchableOpacity>

                  {/* Upcoming / Due Recurring Bills on this Day */}
                  {dayBills.map((occ) => {
                    const b = occ.bill;
                    const cat = categories.find((c) => c.id === b.category_id);
                    const sub = cat?.subcategories?.find((s) => s.id === b.subcategory_id);
                    const wallet = wallets.find((w) => w.id === b.wallet_id);
                    const isIncome = b.type === 'income';

                    return (
                      <View
                        key={`bill-${b.id}-${occ.date}`}
                        style={[
                          styles.recurringOccurrenceCard,
                          {
                            backgroundColor: isDarkMode ? 'rgba(255, 255, 255, 0.04)' : theme.surface,
                            borderColor: occ.isOverdue
                              ? (isDarkMode ? 'rgba(239, 68, 68, 0.6)' : '#FCA5A5')
                              : occ.isDueToday
                                ? (isDarkMode ? 'rgba(245, 158, 11, 0.6)' : '#FCD34D')
                                : (isDarkMode ? 'rgba(99, 102, 241, 0.35)' : theme.divider),
                          },
                          M3Elevation.level1,
                        ]}
                      >
                        <View
                          style={[
                            styles.billIconCircle,
                            {
                              backgroundColor: occ.isOverdue
                                ? '#FEE2E2'
                                : occ.isDueToday
                                  ? '#FEF3C7'
                                  : cat?.color || theme.primaryContainer,
                            },
                          ]}
                        >
                          <MaterialCommunityIcons
                            name="calendar-clock"
                            size={17}
                            color={
                              occ.isOverdue
                                ? '#DC2626'
                                : occ.isDueToday
                                  ? '#D97706'
                                  : cat?.color
                                    ? '#FFFFFF'
                                    : theme.primary
                            }
                          />
                        </View>

                        <View style={styles.billContentCol}>
                          <View style={styles.billTitleRow}>
                            <Text style={[styles.billNameText, { color: theme.onSurface }]} numberOfLines={1}>
                              {b.name}
                            </Text>
                            <View
                              style={[
                                styles.billStatusChip,
                                {
                                  backgroundColor: occ.isOverdue
                                    ? (isDarkMode ? 'rgba(239, 68, 68, 0.3)' : '#FEE2E2')
                                    : occ.isDueToday
                                      ? (isDarkMode ? 'rgba(245, 158, 11, 0.3)' : '#FEF3C7')
                                      : (isDarkMode ? 'rgba(99, 102, 241, 0.25)' : theme.pillBg),
                                },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.billStatusChipText,
                                  {
                                    color: occ.isOverdue
                                      ? (isDarkMode ? '#FCA5A5' : '#DC2626')
                                      : occ.isDueToday
                                        ? (isDarkMode ? '#FCD34D' : '#D97706')
                                        : theme.onSurfaceVariant,
                                  },
                                ]}
                              >
                                {occ.isOverdue ? 'OVERDUE' : occ.isDueToday ? 'DUE TODAY' : 'UPCOMING'}
                              </Text>
                            </View>
                          </View>

                          <Text style={[styles.billSubMetaText, { color: theme.onSurfaceVariant }]} numberOfLines={1}>
                            {b.frequency.toUpperCase()} • {wallet?.name || 'Wallet'}
                            {cat ? ` • ${cat.name}${sub ? ` › ${sub.name}` : ''}` : ''}
                          </Text>
                        </View>

                        <View style={styles.billRightCol}>
                          <Text
                            style={[
                              styles.billAmountText,
                              { color: isIncome ? theme.success : theme.error },
                            ]}
                          >
                            {isIncome ? '+' : '-'}{formatCurrency(b.amount, b.currency || settings.base_currency)}
                          </Text>

                          {occ.isOriginalNextDue && (
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                              <TouchableOpacity
                                style={[
                                  styles.payBillSmallBtn,
                                  {
                                    backgroundColor: theme.pillBg,
                                    borderWidth: 1,
                                    borderColor: theme.divider,
                                  },
                                ]}
                                onPress={() => handleSkipBillPrompt(b)}
                                activeOpacity={0.75}
                                accessibilityLabel={`Skip bill ${b.name}`}
                              >
                                <MaterialCommunityIcons name="skip-next-outline" size={12} color={theme.onSurfaceVariant} />
                                <Text style={[styles.payBillSmallBtnText, { color: theme.onSurfaceVariant }]}>
                                  Skip
                                </Text>
                              </TouchableOpacity>
                              <TouchableOpacity
                                style={[
                                  styles.payBillSmallBtn,
                                  { backgroundColor: occ.isOverdue ? theme.error : theme.primary },
                                ]}
                                onPress={() => handlePayBillPrompt(b, occ.date)}
                                activeOpacity={0.75}
                                accessibilityLabel={`Record bill ${b.name}`}
                              >
                                <MaterialCommunityIcons name="check" size={12} color="#FFFFFF" />
                                <Text style={styles.payBillSmallBtnText}>
                                  {isIncome ? 'Receive' : 'Record'}
                                </Text>
                              </TouchableOpacity>
                            </View>
                          )}
                        </View>
                      </View>
                    );
                  })}

                  {/* Transactions for this Day */}
                  {dayTxs.length === 0 && dayBills.length === 0 && dayStandaloneLoans.length === 0 ? (
                    <View style={styles.compactEmptyDayRow}>
                      <View
                        style={[
                          styles.emptyDayDot,
                          { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.18)' : theme.divider },
                        ]}
                      />
                      <Text style={[styles.compactEmptyDayText, { color: theme.onSurfaceVariant }]}>
                        No transactions
                      </Text>
                    </View>
                  ) : (
                    dayTxs.map((tx) => {
                      const cat = categories.find((c) => c.id === tx.category_id);
                      const sub = cat?.subcategories?.find((s) => s.id === tx.subcategory_id);
                      const wallet = wallets.find((w) => w.id === tx.wallet_id);
                      const isExpense = tx.type === 'expense';
                      const isTransfer = tx.type === 'transfer';

                      const mainTitle = isTransfer
                        ? 'Transfer'
                        : sub?.name || cat?.name || (isExpense ? 'Expense' : 'Income');

                      const subMeta = [
                        sub ? cat?.name : null,
                        wallet?.name,
                        tx.note || null,
                      ]
                        .filter(Boolean)
                        .join(' • ');

                      const txTime = formatTxTime(tx.time, tx.created_at);

                      return (
                        <View key={tx.id} style={styles.dayTxWrapper}>
                          {txTime ? (
                            <View style={styles.dayTxTimeHeaderRow}>
                              <MaterialCommunityIcons
                                name="clock-time-four-outline"
                                size={11}
                                color={theme.onSurfaceVariant}
                                style={{ marginRight: 4 }}
                              />
                              <Text style={[styles.dayTxTimeText, { color: theme.onSurfaceVariant }]}>
                                {txTime}
                              </Text>
                            </View>
                          ) : null}

                          <SwipeableRow
                            theme={theme}
                            isOpen={openSwipeTxId === tx.id}
                            onOpen={() => setOpenSwipeTxId(tx.id)}
                            onClose={() => setOpenSwipeTxId((prev) => (prev === tx.id ? null : prev))}
                            onSwipeStart={() => setIsSwipingRow(true)}
                            onSwipeEnd={() => setIsSwipingRow(false)}
                            onEdit={() => handleStartEdit(tx)}
                            onDelete={() => {
                              Alert.alert(
                                'Delete Transaction?',
                                `Delete "${mainTitle}" (${formatCurrency(tx.amount, tx.currency || settings.base_currency)})?`,
                                [
                                  { text: 'Cancel', style: 'cancel' },
                                  {
                                    text: 'Delete',
                                    style: 'destructive',
                                    onPress: () => deleteTransaction(tx.id),
                                  },
                                ]
                              );
                            }}
                          >
                            <TouchableOpacity
                              style={[
                                styles.dayTxItem,
                                { backgroundColor: theme.cardBg, borderColor: theme.divider },
                              ]}
                              onPress={() => {
                                if (openSwipeTxId) {
                                  setOpenSwipeTxId(null);
                                  return;
                                }
                                setViewingTransaction(tx);
                              }}
                              activeOpacity={0.7}
                            >
                            <View
                              style={[
                                styles.catDot,
                                {
                                  backgroundColor: isTransfer
                                    ? theme.tertiary
                                    : cat?.color || (isExpense ? theme.error : theme.success),
                                },
                              ]}
                            />
                            <View style={{ flex: 1, marginLeft: 10 }}>
                              <Text style={[styles.dayTxTitle, { color: theme.onSurface }]}>
                                {mainTitle}
                              </Text>
                              <Text style={[styles.dayTxMeta, { color: theme.onSurfaceVariant }]} numberOfLines={1}>
                                {subMeta}
                              </Text>
                            </View>
                            <View style={{ alignItems: 'flex-end' }}>
                              {(() => {
                                const effectiveAmt = isExpense ? getEffectiveAmount(tx) : tx.amount;
                                const isSplit = isExpense && effectiveAmt < tx.amount - 0.01;
                                const txCurr = tx.currency || settings.base_currency;
                                return (
                                  <>
                                    <Text
                                      style={[
                                        styles.dayTxAmount,
                                        {
                                          color: isExpense
                                            ? theme.error
                                            : isTransfer
                                              ? theme.tertiary
                                              : theme.success,
                                        },
                                      ]}
                                    >
                                      {isExpense ? '-' : isTransfer ? '' : '+'}
                                      {formatCurrency(isSplit ? effectiveAmt : tx.amount, txCurr)}
                                    </Text>
                                    {isSplit && (
                                      <Text style={{ fontSize: 10.5, fontWeight: '600', color: theme.onSurfaceVariant }}>
                                        Total: {formatCurrency(tx.amount, txCurr)}
                                      </Text>
                                    )}
                                  </>
                                );
                              })()}
                            </View>
                              <MaterialCommunityIcons
                                name="chevron-right"
                                size={18}
                                color={theme.onSurfaceVariant}
                                style={{ marginLeft: 6 }}
                              />
                            </TouchableOpacity>
                          </SwipeableRow>
                        </View>
                      );
                    })
                  )}

                  {/* Standalone Loans on this Day */}
                  {dayStandaloneLoans.map((loan) => {
                    const isLent = loan.type === 'lent';
                    const loanWallet = wallets.find((w) => w.id === loan.wallet_id);
                    const loanCurr = loan.currency || settings.base_currency;
                    const loanTitle = isLent ? `Lent to ${loan.person_name}` : `Borrowed from ${loan.person_name}`;
                    return (
                      <View key={loan.id} style={{ marginTop: 6 }}>
                        <SwipeableRow
                          theme={theme}
                          onSwipeStart={() => setIsSwipingRow(true)}
                          onSwipeEnd={() => setIsSwipingRow(false)}
                          onEdit={() => setEditingLoan(loan)}
                          onDelete={() => {
                            Alert.alert(
                              'Delete Loan?',
                              `Delete "${loanTitle}" (${formatCurrency(loan.amount, loanCurr)})?`,
                              [
                                { text: 'Cancel', style: 'cancel' },
                                {
                                  text: 'Delete',
                                  style: 'destructive',
                                  onPress: () => deleteDebt(loan.id),
                                },
                              ]
                            );
                          }}
                        >
                          <TouchableOpacity
                            style={[
                              styles.dayTxItem,
                              {
                                backgroundColor: isDarkMode ? 'rgba(99, 102, 241, 0.10)' : theme.cardBg,
                                borderColor: isDarkMode ? 'rgba(129, 140, 248, 0.35)' : theme.divider,
                              },
                              M3Elevation.level1,
                            ]}
                            onPress={() => setViewingLoan(loan)}
                            activeOpacity={0.75}
                          >
                            <View
                              style={[
                                styles.catDot,
                                {
                                  backgroundColor: isLent ? '#4F46E5' : '#D97706',
                                  width: 28,
                                  height: 28,
                                  borderRadius: 14,
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                },
                              ]}
                            >
                              <MaterialCommunityIcons name="handshake-outline" size={14} color="#FFFFFF" />
                            </View>
                            <View style={{ flex: 1, marginLeft: 10 }}>
                              <Text style={[styles.dayTxTitle, { color: theme.onSurface }]} numberOfLines={1}>
                                {loanTitle}
                              </Text>
                              <Text style={[styles.dayTxMeta, { color: theme.onSurfaceVariant }]} numberOfLines={1}>
                                {[
                                  loanWallet?.name,
                                  loan.status === 'settled' ? 'Settled' : 'Open Loan',
                                  loan.note || null,
                                ]
                                  .filter(Boolean)
                                  .join(' • ')}
                              </Text>
                            </View>
                            <View style={{ alignItems: 'flex-end' }}>
                              <Text
                                style={[
                                  styles.dayTxAmount,
                                  { color: isLent ? '#6366F1' : '#D97706' },
                                ]}
                              >
                                {isLent ? '-' : '+'}
                                {formatCurrency(loan.amount, loanCurr)}
                              </Text>
                            </View>
                            <MaterialCommunityIcons
                              name="chevron-right"
                              size={18}
                              color={theme.onSurfaceVariant}
                              style={{ marginLeft: 6 }}
                            />
                          </TouchableOpacity>
                        </SwipeableRow>
                      </View>
                    );
                  })}

                  {/* Compact Day Report Footer */}
                  {dateStr <= todayStr && (() => {
                    const c = group.cycle;
                    const cap =
                      c.target_budget ??
                      (settings.cycle_default_budget !== undefined ? Number(settings.cycle_default_budget) : 0);
                    const dayNetSpent = dayTxs
                      .filter((t) => t.type === 'expense')
                      .reduce((s, t) => s + getEffectiveAmount(t), 0);
                    const dayNetIncome = dayTxs
                      .filter((t) => t.type === 'income')
                      .reduce((s, t) => s + getEffectiveAmount(t), 0);
                    if (cap <= 0 && dayNetSpent === 0 && dayNetIncome === 0) return null;

                    let dayAllowance = 0;
                    if (cap > 0 && c.start_date && c.end_date) {
                      const [sy, sm, sd] = c.start_date.split('-').map(Number);
                      const [ey, em, ed] = c.end_date.split('-').map(Number);
                      const [dy, dm, dd] = dateStr.split('-').map(Number);
                      const cStart = new Date(sy, sm - 1, sd, 0, 0, 0);
                      const cEnd = new Date(ey, em - 1, ed, 0, 0, 0);
                      const dObj = new Date(dy, dm - 1, dd, 0, 0, 0);
                      const tDays = Math.max(1, Math.round((cEnd.getTime() - cStart.getTime()) / 86400000) + 1);
                      const dRem = Math.max(1, Math.round((cEnd.getTime() - dObj.getTime()) / 86400000) + 1);
                      const dIdx = Math.min(tDays, Math.max(1, Math.round((dObj.getTime() - cStart.getTime()) / 86400000) + 1));
                      const spentPrior = transactions
                        .filter((t) => t.type === 'expense' && t.date >= c.start_date && t.date < dateStr)
                        .reduce((s, t) => s + getEffectiveAmount(t), 0);
                      const poolStart = Math.max(0, cap - spentPrior);
                      const spreadD = poolStart / dRem;
                      const baseD = cap / tDays;
                      const sustainD = Math.min(baseD, spreadD);
                      const mode = settings.daily_leftover_mode || 'spread';
                      if (mode === 'lock_savings') {
                        dayAllowance = sustainD;
                      } else if (mode === 'next_day') {
                        const yD = new Date(dy, dm - 1, dd - 1, 12, 0, 0);
                        const yStr = `${yD.getFullYear()}-${String(yD.getMonth() + 1).padStart(2, '0')}-${String(yD.getDate()).padStart(2, '0')}`;
                        const ySp = transactions
                          .filter((t) => t.type === 'expense' && t.date === yStr)
                          .reduce((s, t) => s + getEffectiveAmount(t), 0);
                        const yLeft = dIdx > 1 ? Math.max(0, baseD - ySp) : 0;
                        const pLeft = Math.max(0, Math.max(0, dIdx - 1) * baseD - spentPrior);
                        dayAllowance = Math.min(poolStart, sustainD + Math.min(yLeft, pLeft));
                      } else {
                        dayAllowance = spreadD;
                      }
                    }

                    const dayLeft = dayAllowance - dayNetSpent;
                    const isPositive = dayLeft >= 0;

                    return (
                      <View
                        style={{
                          marginTop: 8,
                          paddingTop: 7,
                          borderTopWidth: StyleSheet.hairlineWidth,
                          borderTopColor: theme.divider,
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          flexWrap: 'wrap',
                        }}
                      >
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          {cap > 0 && (
                            <Text style={{ fontSize: 11, fontWeight: '600', color: theme.onSurfaceVariant }}>
                              Allowed: <Text style={{ fontWeight: '700', color: theme.onSurface }}>{formatCurrency(dayAllowance, settings.base_currency)}</Text>
                            </Text>
                          )}
                          <Text style={{ fontSize: 11, fontWeight: '600', color: theme.onSurfaceVariant }}>
                            Spent: <Text style={{ fontWeight: '700', color: dayNetSpent > 0 ? theme.error : theme.onSurface }}>{formatCurrency(dayNetSpent, settings.base_currency)}</Text>
                          </Text>
                          {dayNetIncome > 0 && (
                            <Text style={{ fontSize: 11, fontWeight: '700', color: theme.success }}>
                              +{formatCurrency(dayNetIncome, settings.base_currency)}
                            </Text>
                          )}
                        </View>

                        {cap > 0 && (
                          <View
                            style={{
                              paddingHorizontal: 8,
                              paddingVertical: 2,
                              borderRadius: M3Shape.full,
                              backgroundColor: isPositive ? theme.successContainer : theme.errorContainer,
                            }}
                          >
                            <Text
                              style={{
                                fontSize: 10.5,
                                fontWeight: '800',
                                color: isPositive ? theme.onSuccessContainer : theme.onErrorContainer,
                              }}
                            >
                              {isPositive
                                ? `${formatCurrency(dayLeft, settings.base_currency)} left`
                                : `${formatCurrency(Math.abs(dayLeft), settings.base_currency)} over`}
                            </Text>
                          </View>
                        )}
                      </View>
                    );
                  })()}
                </View>
              );
            })}

            {/* Cycle Summary Banner at the end of the cycle */}
            <TouchableOpacity
              style={[
                styles.cycleGroupHeaderCard,
                {
                  backgroundColor: group.isSelected
                    ? (isDarkMode ? 'rgba(99, 102, 241, 0.22)' : '#EEF2FF')
                    : (isDarkMode ? 'rgba(255, 255, 255, 0.05)' : theme.cardBg),
                  borderColor: group.isSelected
                    ? (isDarkMode ? '#818CF8' : theme.primary)
                    : theme.divider,
                  marginTop: 6,
                },
                M3Elevation.level1,
              ]}
              onPress={() => handleOpenCycleAnalytics(group.cycle)}
              onLongPress={
                group.isCurrent
                  ? () => {
                      Vibration.vibrate(25);
                      setEndCycleModalTarget(group.cycle);
                    }
                  : undefined
              }
              delayLongPress={450}
              activeOpacity={0.75}
              accessibilityLabel={`Open Analysis for cycle ${group.displayName}`}
              accessibilityHint={group.isCurrent ? 'Hold to end this cycle early and start a new one' : undefined}
            >
              <View style={styles.cycleGroupHeaderLeft}>
                <View
                  style={[
                    styles.cycleGroupIconWrap,
                    {
                      backgroundColor: group.isSelected
                        ? (isDarkMode ? '#818CF8' : theme.primary)
                        : (isDarkMode ? 'rgba(99, 102, 241, 0.2)' : theme.pillBg),
                    },
                  ]}
                >
                  <MaterialCommunityIcons
                    name="chart-pie"
                    size={18}
                    color={group.isSelected ? (isDarkMode ? '#0F172A' : '#FFFFFF') : theme.primary}
                  />
                </View>
                <View style={styles.cycleGroupTitleCol}>
                  <View style={styles.cycleGroupTitleRow}>
                    <Text
                      style={[
                        styles.cycleGroupTitleText,
                        { color: theme.onSurface },
                        group.isSelected && { fontWeight: '800' },
                      ]}
                      numberOfLines={1}
                    >
                      {group.displayName}
                    </Text>
                    {group.isCurrent && (
                      <View
                        style={[
                          styles.cycleCurrentBadge,
                          { backgroundColor: isDarkMode ? 'rgba(16, 185, 129, 0.25)' : '#D1FAE5' },
                        ]}
                      >
                        <Text
                          style={[
                            styles.cycleCurrentBadgeText,
                            { color: isDarkMode ? '#6EE7B7' : '#047857' },
                          ]}
                        >
                          Current
                        </Text>
                      </View>
                    )}
                  </View>
                  <Text style={[styles.cycleGroupMetaText, { color: theme.onSurfaceVariant }]}>
                    Spent: {formatCurrency(group.cycleSpent, curr)}
                    {group.cycleIncome > 0 && ` • Income: ${formatCurrency(group.cycleIncome, curr)}`}
                    {group.isCurrent && ' • Hold to end early'}
                  </Text>
                </View>
              </View>

              <View
                style={[
                  styles.openAnalyticsActionPill,
                  {
                    backgroundColor: isDarkMode ? 'rgba(99, 102, 241, 0.25)' : theme.primaryContainer,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.openAnalyticsActionText,
                    { color: isDarkMode ? '#C7D2FE' : theme.onPrimaryContainer },
                  ]}
                >
                  Analysis
                </Text>
                <MaterialCommunityIcons
                  name="chevron-right"
                  size={15}
                  color={isDarkMode ? '#C7D2FE' : theme.onPrimaryContainer}
                />
              </View>
            </TouchableOpacity>
          </View>
        ))}
      </ScrollView>

      {/* SHIFT CYCLE MODE MODAL (TAP ACTIVE CHIP: SHIFT BETWEEN REGULAR & CUSTOM, NO EDITING) */}
      <CycleModeSwitcherModal
        visible={modeSwitcherVisible}
        onClose={() => setModeSwitcherVisible(false)}
      />

      {/* END CYCLE EARLY MODAL (HOLD CURRENT CYCLE SUMMARY BANNER) */}
      <EndCycleEarlyModal
        visible={Boolean(endCycleModalTarget)}
        cycle={endCycleModalTarget}
        onClose={() => setEndCycleModalTarget(null)}
      />

      {/* VISUAL DATE RANGE PICKER (CONNECTING POLYLINE / BAND RANGE PICKER) */}
      <DateRangePickerModal
        visible={dateRangePickerVisible}
        initialStartDate={currentCycle?.start_date}
        initialEndDate={currentCycle?.end_date}
        onClose={() => setDateRangePickerVisible(false)}
        onSave={handleSaveDateRange}
      />

      {/* TRANSACTION FULL DETAILS MODAL (OPENED WHEN HISTORY ITEM IS CLICKED) */}
      <TransactionDetailModal
        visible={Boolean(viewingTransaction || viewingLoan)}
        transaction={viewingTransaction}
        debt={viewingLoan}
        categories={categories}
        wallets={wallets}
        recurringBills={recurringBills}
        theme={theme}
        baseCurrency={settings.base_currency}
        onClose={() => {
          setViewingTransaction(null);
          setViewingLoan(null);
        }}
        onEdit={handleStartEdit}
        onDelete={deleteTransaction}
        onEditDebt={(d) => {
          setViewingLoan(null);
          setEditingLoan(d);
        }}
        onSettleDebt={(d) => {
          setViewingLoan(null);
          setSettlingLoan(d);
        }}
        onDeleteDebt={async (id) => {
          await deleteDebt(id);
          setViewingLoan(null);
        }}
      />

      {/* EDIT / SETTLE STANDALONE LOAN MODAL */}
      {Boolean(editingLoan || settlingLoan) && (
        <TransactionDetailsModal
          visible={Boolean(editingLoan || settlingLoan)}
          txType="expense"
          initialIouMode={true}
          initialIouAction={
            settlingLoan
              ? 'settle'
              : editingLoan?.type === 'borrowed'
                ? 'borrowed'
                : 'lent'
          }
          initialDebt={editingLoan}
          initialDebtId={settlingLoan?.id}
          initialAmount={(editingLoan || settlingLoan)?.amount || 0}
          initialWalletId={(editingLoan || settlingLoan)?.wallet_id || wallets[0]?.id || ''}
          wallets={wallets}
          categories={categories}
          theme={theme}
          baseCurrency={settings.base_currency}
          onClose={() => {
            setEditingLoan(null);
            setSettlingLoan(null);
          }}
          onSave={async (tx) => {
            await addTransaction(tx);
          }}
          onAddSubcategory={addSubcategory}
        />
      )}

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

      {/* FAB OVERLAY BACKDROP */}
      {isFabOpen && (
        <Pressable
          style={styles.fabBackdrop}
          onPress={() => setIsFabOpen(false)}
        />
      )}

      {/* FLOATING SPEED DIAL ACTION BUTTONS (FLOATING VERTICAL, EXPENSE ON TOP) */}
      <Animated.View
        pointerEvents={isFabOpen ? 'auto' : 'none'}
        style={[
          styles.fabSpeedDialContainer,
          {
            opacity: speedDialOpacity,
            transform: [{ translateY: speedDialTranslateY }, { scale: speedDialScale }],
          },
        ]}
      >
        {/* Record Expense Button (Top) */}
        <TouchableOpacity
          style={[
            styles.fabRecordBtn,
            {
              backgroundColor: theme.errorContainer,
              borderColor: theme.error,
            },
            M3Elevation.level3,
          ]}
          onPress={() => handleOpenAddFlow('expense')}
          activeOpacity={0.85}
          accessibilityLabel="Record Out"
        >
          <View style={styles.fabRecordBtnContent}>
            <View style={styles.fabRecordHeaderRow}>
              <MaterialCommunityIcons name="minus-circle" size={16} color={theme.error} />
              <Text
                style={[styles.fabRecordBtnTitle, { color: theme.onErrorContainer }]}
                numberOfLines={1}
              >
                Record Out ↗
              </Text>
            </View>
            <View
              style={[
                styles.fabRecordBadge,
                {
                  backgroundColor: isDarkMode ? 'rgba(0, 0, 0, 0.45)' : 'rgba(255, 255, 255, 0.85)',
                  borderColor: isDarkMode ? 'rgba(255, 255, 255, 0.15)' : 'rgba(0, 0, 0, 0.08)',
                },
              ]}
            >
              <Text
                style={[
                  styles.fabRecordBadgeText,
                  { color: isDarkMode ? '#FCA5A5' : '#B91C1C' },
                ]}
                numberOfLines={1}
              >
                {expenseSwitcherProgress.hasTarget
                  ? expenseSwitcherProgress.isOver
                    ? `Over: ${formatCurrency(expenseSwitcherProgress.overBy, curr)}`
                    : `Remain: ${formatCurrency(expenseSwitcherProgress.remaining, curr)}`
                  : `Total: ${formatCurrency(effectiveSpent, curr)}`}
              </Text>
            </View>
          </View>
        </TouchableOpacity>

        {/* Record Income Button */}
        <TouchableOpacity
          style={[
            styles.fabRecordBtn,
            {
              backgroundColor: theme.successContainer,
              borderColor: theme.success,
            },
            M3Elevation.level3,
          ]}
          onPress={() => handleOpenAddFlow('income')}
          activeOpacity={0.85}
          accessibilityLabel="Record In"
        >
          <View style={styles.fabRecordBtnContent}>
            <View style={styles.fabRecordHeaderRow}>
              <MaterialCommunityIcons name="plus-circle" size={16} color={theme.success} />
              <Text
                style={[styles.fabRecordBtnTitle, { color: theme.onSuccessContainer }]}
                numberOfLines={1}
              >
                Record In ↙
              </Text>
            </View>
            <View
              style={[
                styles.fabRecordBadge,
                {
                  backgroundColor: isDarkMode ? 'rgba(0, 0, 0, 0.45)' : 'rgba(255, 255, 255, 0.85)',
                  borderColor: isDarkMode ? 'rgba(255, 255, 255, 0.15)' : 'rgba(0, 0, 0, 0.08)',
                },
              ]}
            >
              <Text
                style={[
                  styles.fabRecordBadgeText,
                  { color: isDarkMode ? '#6EE7B7' : '#047857' },
                ]}
                numberOfLines={1}
              >
                {incomeSwitcherProgress.hasGoal
                  ? incomeSwitcherProgress.isReached
                    ? '🎉 Reached'
                    : `Remain: ${formatCurrency(incomeSwitcherProgress.remaining, curr)}`
                  : `Total: ${formatCurrency(effectiveIncome, curr)}`}
              </Text>
            </View>
          </View>
        </TouchableOpacity>

        {/* Transfer Button */}
        <TouchableOpacity
          style={[
            styles.fabRecordBtn,
            {
              backgroundColor: theme.primaryContainer,
              borderColor: theme.primary,
            },
            M3Elevation.level3,
          ]}
          onPress={() => handleOpenAddFlow('transfer')}
          activeOpacity={0.85}
          accessibilityLabel="Record Transfer"
        >
          <View style={styles.fabRecordBtnContent}>
            <View style={styles.fabRecordHeaderRow}>
              <MaterialCommunityIcons name="swap-horizontal" size={16} color={theme.primary} />
              <Text
                style={[styles.fabRecordBtnTitle, { color: theme.onPrimaryContainer }]}
                numberOfLines={1}
              >
                Transfer
              </Text>
            </View>
            <View
              style={[
                styles.fabRecordBadge,
                {
                  backgroundColor: isDarkMode ? 'rgba(0, 0, 0, 0.45)' : 'rgba(255, 255, 255, 0.85)',
                  borderColor: isDarkMode ? 'rgba(255, 255, 255, 0.15)' : 'rgba(0, 0, 0, 0.08)',
                },
              ]}
            >
              <Text
                style={[
                  styles.fabRecordBadgeText,
                  { color: theme.primary },
                ]}
                numberOfLines={1}
              >
                {wallets.length} wallets
              </Text>
            </View>
          </View>
        </TouchableOpacity>

        {/* IOU / Split Button (Bottom - Above FAB) */}
        <TouchableOpacity
          style={[
            styles.fabRecordBtn,
            {
              backgroundColor: isDarkMode ? '#312E81' : '#E0E7FF',
              borderColor: isDarkMode ? '#818CF8' : '#4338CA',
            },
            M3Elevation.level3,
          ]}
          onPress={() => {
            setIsFabOpen(false);
            setAddIouMode(true);
            setAddModalType('expense');
            setAddPrefilledCategoryId(undefined);
            setAddPrefilledSubcategoryId(undefined);
            setAddModalVisible(true);
          }}
          activeOpacity={0.85}
          accessibilityLabel="Loans and Splits"
        >
          <View style={styles.fabRecordBtnContent}>
            <View style={styles.fabRecordHeaderRow}>
              <MaterialCommunityIcons
                name="handshake-outline"
                size={16}
                color={isDarkMode ? '#A5B4FC' : '#4338CA'}
              />
              <Text
                style={[
                  styles.fabRecordBtnTitle,
                  { color: isDarkMode ? '#E0E7FF' : '#312E81' },
                ]}
                numberOfLines={1}
              >
                Loan / Split
              </Text>
            </View>
            <View
              style={[
                styles.fabRecordBadge,
                {
                  backgroundColor: isDarkMode ? 'rgba(0, 0, 0, 0.45)' : 'rgba(255, 255, 255, 0.85)',
                  borderColor: isDarkMode ? 'rgba(255, 255, 255, 0.15)' : 'rgba(0, 0, 0, 0.08)',
                },
              ]}
            >
              <Text
                style={[
                  styles.fabRecordBadgeText,
                  { color: isDarkMode ? '#C7D2FE' : '#4338CA' },
                ]}
                numberOfLines={1}
              >
                {(() => {
                  const openCount = debts.filter((d) => d.status === 'open').length;
                  return openCount > 0 ? `${openCount} open` : 'Loans & Splits';
                })()}
              </Text>
            </View>
          </View>
        </TouchableOpacity>
      </Animated.View>

      {/* AI ASSISTANT MINI FAB (STACKED ABOVE MAIN FAB AT BOTTOM RIGHT) */}
      {!isFabOpen && onOpenAi && (
        <TouchableOpacity
          style={[
            styles.fabAiBtn,
            {
              backgroundColor: theme.primaryContainer,
              borderColor: theme.primary + '55',
            },
            M3Elevation.level3,
          ]}
          onPress={onOpenAi}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="Open Just Budget AI Assistant"
        >
          <MaterialCommunityIcons name="shimmer" size={22} color={theme.onPrimaryContainer} />
        </TouchableOpacity>
      )}

      {/* FLOATING ACTION BUTTON (BOTTOM RIGHT) */}
      <TouchableOpacity
        style={[
          styles.fabMainBtn,
          {
            backgroundColor: theme.primary,
          },
          M3Elevation.level3,
        ]}
        onPress={() => setIsFabOpen(!isFabOpen)}
        activeOpacity={0.85}
        accessibilityLabel={isFabOpen ? 'Close record menu' : 'Add transaction'}
      >
        <Animated.View style={{ transform: [{ rotate: fabRotate }] }}>
          <MaterialCommunityIcons name="plus" size={28} color={theme.onPrimary} />
        </Animated.View>
      </TouchableOpacity>

      {/* CATEGORY PICKER SHEET (STEP 1: OPENS FIRST ON RECORD) */}
      <CategoryManagerModal
        mode="pick"
        visible={addCategorySheetVisible}
        txType={addModalType}
        amount={0}
        walletId={wallets[0]?.id || ''}
        wallets={wallets}
        categories={categories}
        theme={theme}
        baseCurrency={settings.base_currency}
        selectOnly={true}
        confirmButtonText="Next"
        onClose={() => setAddCategorySheetVisible(false)}
        onSave={handleCategorySelectedForAdd}
        onOpenMoreOptions={handleCategorySelectedForAdd}
        onAddSubcategory={addSubcategory}
      />

      {/* ADD TRANSACTION MODAL (STEP 2: FOCUSED AMOUNT FIELD) */}
      <TransactionDetailsModal
        visible={addModalVisible}
        txType={addModalType}
        initialIouMode={addIouMode}
        initialAmount={0}
        initialWalletId={wallets[0]?.id || ''}
        initialCategoryId={addPrefilledCategoryId}
        initialSubcategoryId={addPrefilledSubcategoryId}
        initialDate={selectedDate || todayStr}
        isEditing={false}
        wallets={wallets}
        categories={categories}
        theme={theme}
        baseCurrency={settings.base_currency}
        onClose={() => setAddModalVisible(false)}
        onSave={handleSaveNewTransaction}
        onAddSubcategory={addSubcategory}
      />

      <DebtsModal
        visible={debtsModalVisible}
        onClose={() => setDebtsModalVisible(false)}
      />

      {/* QUICK TARGET EDIT DIALOGUE (TRIGGERED ON TAP WHEN UNSET OR LONG PRESS OF INCOME GOAL / BUDGET CAP) */}
      <Modal
        visible={quickTargetModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setQuickTargetModalVisible(false)}
      >
        <View style={styles.quickTargetOverlay}>
          <View style={[styles.quickTargetBox, { backgroundColor: theme.surface }, M3Elevation.level3]}>
            <View style={styles.quickTargetHeader}>
              <View
                style={[
                  styles.quickTargetIconCircle,
                  {
                    backgroundColor: quickTargetType === 'income' ? theme.successContainer : theme.errorContainer,
                  },
                ]}
              >
                <MaterialCommunityIcons
                  name={quickTargetType === 'income' ? 'cash-multiple' : 'bullseye-arrow'}
                  size={20}
                  color={quickTargetType === 'income' ? theme.success : theme.error}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.quickTargetTitle, { color: theme.onSurface }]}>
                  {quickTargetType === 'income'
                    ? (incomeSwitcherProgress.hasGoal ? 'Edit Income Goal' : 'Set Income Goal')
                    : (expenseSwitcherProgress.hasTarget ? 'Edit Budget Cap' : 'Set Budget Cap')}
                </Text>
                <Text style={[styles.quickTargetSubtitle, { color: theme.onSurfaceVariant }]}>
                  {focusedCycle?.name || currentCycle?.name || 'Active Cycle'}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setQuickTargetModalVisible(false)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <MaterialCommunityIcons name="close" size={20} color={theme.onSurfaceVariant} />
              </TouchableOpacity>
            </View>

            <View style={[styles.quickTargetInputWrap, { backgroundColor: theme.pillBg }]}>
              <Text style={[styles.quickTargetCurrency, { color: quickTargetType === 'income' ? theme.success : theme.error }]}>
                {curr}
              </Text>
              <TextInput
                style={[styles.quickTargetInput, { color: theme.onSurface }]}
                placeholder="0"
                placeholderTextColor={theme.onSurfaceVariant}
                keyboardType="decimal-pad"
                autoFocus
                value={quickTargetInput}
                onChangeText={(text) => setQuickTargetInput(formatTypingNumber(text))}
                selectTextOnFocus
              />
            </View>

            <View style={styles.quickTargetBtnRow}>
              <TouchableOpacity
                style={[styles.quickTargetCancelBtn, { backgroundColor: theme.pillBg }]}
                onPress={() => setQuickTargetModalVisible(false)}
              >
                <Text style={[styles.quickTargetBtnText, { color: theme.onSurface }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.quickTargetSaveBtn,
                  { backgroundColor: quickTargetType === 'income' ? theme.success : theme.primary },
                ]}
                onPress={handleSaveQuickTarget}
              >
                <Text style={[styles.quickTargetBtnText, { color: theme.onPrimary }]}>Save Target</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* TODAY'S ALLOWANCE BREAKDOWN / DESCRIPTION MODAL (TRIGGERED ON TAP OF TODAY'S AMOUNT) */}
      <Modal
        visible={allowanceDetailVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setAllowanceDetailVisible(false)}
      >
        <View style={styles.quickTargetOverlay}>
          <View style={[styles.quickTargetBox, { backgroundColor: theme.surface }, M3Elevation.level3]}>
            <View style={styles.quickTargetHeader}>
              <View
                style={[
                  styles.quickTargetIconCircle,
                  {
                    backgroundColor:
                      dailyAllowanceStats.status === 'budget_over' || dailyAllowanceStats.status === 'wallet_empty'
                        ? theme.errorContainer
                        : dailyAllowanceStats.isOverDaily
                          ? (isDarkMode ? 'rgba(239, 68, 68, 0.25)' : '#FEE2E2')
                          : theme.primaryContainer,
                  },
                ]}
              >
                <MaterialCommunityIcons
                  name={
                    dailyAllowanceStats.status === 'budget_over' || dailyAllowanceStats.status === 'wallet_empty'
                      ? 'alert-circle-outline'
                      : dailyAllowanceStats.isOverDaily
                        ? 'alert-outline'
                        : 'calendar-clock-outline'
                  }
                  size={20}
                  color={
                    dailyAllowanceStats.status === 'budget_over' ||
                      dailyAllowanceStats.status === 'wallet_empty' ||
                      dailyAllowanceStats.isOverDaily
                      ? theme.error
                      : theme.primary
                  }
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.quickTargetTitle, { color: theme.onSurface }]}>
                  {focusedValues.isPast
                    ? `Available at end of ${formatShortDate(focusedValues.targetDate)}`
                    : dailyAllowanceStats.headlineLabel}
                </Text>
                <Text style={[styles.quickTargetSubtitle, { color: theme.onSurfaceVariant }]}>
                  {focusedCycle?.name || currentCycle?.name || 'Active Cycle'}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setAllowanceDetailVisible(false)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <MaterialCommunityIcons name="close" size={20} color={theme.onSurfaceVariant} />
              </TouchableOpacity>
            </View>

            {/* Big Amount Card with Description */}
            <View
              style={[
                styles.allowanceDescCard,
                {
                  backgroundColor: isDarkMode ? 'rgba(255, 255, 255, 0.04)' : theme.pillBg,
                  borderColor: isDarkMode ? 'rgba(255, 255, 255, 0.08)' : theme.divider,
                },
              ]}
            >
              <Text
                style={[
                  styles.allowanceModalAmount,
                  {
                    color:
                      focusedValues.isPast
                        ? (focusedValues.availableAmount >= 0 ? theme.primary : theme.error)
                        : (dailyAllowanceStats.status === 'budget_over' ||
                          dailyAllowanceStats.status === 'wallet_empty' ||
                          dailyAllowanceStats.remainingToday < 0
                          ? theme.error
                          : theme.primary),
                  },
                ]}
              >
                {wallets.length === 0 && overallBudgetLimit === 0
                  ? formatCurrency(0, curr)
                  : formatCurrency(focusedValues.availableAmount, curr)}
              </Text>
              {focusedValues.isPast ? (
                <Text style={[styles.allowanceModalDescText, { color: theme.onSurface }]}>
                  Historical available balance as of {formatShortDate(focusedValues.targetDate)}.
                </Text>
              ) : dailyAllowanceStats.subText ? (
                <Text style={[styles.allowanceModalDescText, { color: theme.onSurface }]}>
                  {dailyAllowanceStats.subText}
                </Text>
              ) : null}
            </View>

            {/* Breakdown Stats Rows */}
            <View style={styles.allowanceBreakdownWrap}>
              <View style={styles.allowanceBreakdownRow}>
                <Text style={[styles.allowanceBreakdownLabel, { color: theme.onSurfaceVariant }]}>
                  {dailyAllowanceStats.hasBudget ? "Today's Budget Allowance" : "Today's Wallet Pace"}
                </Text>
                <Text style={[styles.allowanceBreakdownVal, { color: theme.onSurface }]}>
                  {formatCurrency(dailyAllowanceStats.availableForDay, curr)}
                </Text>
              </View>

              <View style={styles.allowanceBreakdownRow}>
                <Text style={[styles.allowanceBreakdownLabel, { color: theme.onSurfaceVariant }]}>
                  Spent Today
                </Text>
                <Text style={[styles.allowanceBreakdownVal, { color: theme.error }]}>
                  {formatCurrency(dailyAllowanceStats.spentToday, curr)}
                </Text>
              </View>

              <View style={styles.allowanceBreakdownRow}>
                <Text style={[styles.allowanceBreakdownLabel, { color: theme.onSurfaceVariant }]}>
                  {dailyAllowanceStats.hasBudget ? 'Remaining in Cycle Budget' : 'Total Wallet Funds'}
                </Text>
                <Text style={[styles.allowanceBreakdownVal, { color: theme.primary }]}>
                  {formatCurrency(
                    dailyAllowanceStats.hasBudget
                      ? Math.max(0, (focusedValues.cycleCap ?? 0) - spentInCycle)
                      : totalConvertedBalance,
                    curr
                  )}
                </Text>
              </View>

              {dailyAllowanceStats.hasBudget && (
                <View style={styles.allowanceBreakdownRow}>
                  <Text style={[styles.allowanceBreakdownLabel, { color: theme.onSurfaceVariant }]}>
                    Actual Wallet Balance
                  </Text>
                  <Text style={[styles.allowanceBreakdownVal, { color: theme.onSurface }]}>
                    {formatCurrency(totalConvertedBalance, curr)}
                  </Text>
                </View>
              )}

              <View style={styles.allowanceBreakdownRow}>
                <Text style={[styles.allowanceBreakdownLabel, { color: theme.onSurfaceVariant }]}>
                  Cycle Timeframe
                </Text>
                <Text style={[styles.allowanceBreakdownVal, { color: theme.onSurfaceVariant }]}>
                  {focusedValues.daysRemaining} days remaining
                </Text>
              </View>
            </View>

            <View style={styles.quickTargetBtnRow}>
              <TouchableOpacity
                style={[styles.allowanceCloseBtn, { backgroundColor: theme.primary }]}
                onPress={() => setAllowanceDetailVisible(false)}
              >
                <Text style={[styles.quickTargetBtnText, { color: theme.onPrimary }]}>Got it</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* UNIFIED FILTER PICKER MODAL (WALLET / CATEGORY) */}
      <Modal
        visible={filterPickerMode !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setFilterPickerMode(null)}
      >
        <Pressable
          style={styles.quickTargetOverlay}
          onPress={() => setFilterPickerMode(null)}
        >
          <View
            style={[
              styles.quickTargetBox,
              {
                backgroundColor: theme.surface,
                maxHeight: '65%',
              },
              M3Elevation.level3,
            ]}
            onStartShouldSetResponder={() => true}
          >
            <Text style={[styles.quickTargetTitle, { color: theme.onSurface, marginBottom: 10 }]}>
              {filterPickerMode === 'wallet' ? 'Filter by Wallets' : 'Filter by Categories'}
            </Text>
            <ScrollView showsVerticalScrollIndicator={false}>
              <TouchableOpacity
                style={{
                  paddingVertical: 11,
                  paddingHorizontal: 12,
                  borderRadius: M3Shape.small,
                  backgroundColor:
                    (filterPickerMode === 'wallet' ? filterWalletIds.length === 0 : filterCategoryIds.length === 0)
                      ? theme.primaryContainer
                      : theme.pillBg,
                  marginBottom: 6,
                }}
                onPress={() => {
                  if (filterPickerMode === 'wallet') setFilterWalletIds([]);
                  else setFilterCategoryIds([]);
                }}
              >
                <Text
                  style={{
                    fontSize: 13.5,
                    fontWeight: '700',
                    color:
                      (filterPickerMode === 'wallet' ? filterWalletIds.length === 0 : filterCategoryIds.length === 0)
                        ? theme.onPrimaryContainer
                        : theme.onSurface,
                  }}
                >
                  {filterPickerMode === 'wallet' ? 'All Wallets' : 'All Categories'}
                </Text>
              </TouchableOpacity>

              {filterPickerMode === 'wallet'
                ? wallets.map((w) => {
                    const active = filterWalletIds.includes(w.id);
                    return (
                      <TouchableOpacity
                        key={w.id}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 10,
                          paddingVertical: 10,
                          paddingHorizontal: 12,
                          borderRadius: M3Shape.small,
                          backgroundColor: active ? theme.primaryContainer : theme.pillBg,
                          marginBottom: 6,
                        }}
                        onPress={() => {
                          setFilterWalletIds((prev) =>
                            prev.includes(w.id) ? prev.filter((id) => id !== w.id) : [...prev, w.id]
                          );
                        }}
                      >
                        <MaterialCommunityIcons
                          name={(w.icon as any) || 'wallet-outline'}
                          size={18}
                          color={active ? theme.onPrimaryContainer : w.color || theme.primary}
                        />
                        <Text
                          style={{
                            flex: 1,
                            fontSize: 13.5,
                            fontWeight: active ? '800' : '600',
                            color: active ? theme.onPrimaryContainer : theme.onSurface,
                          }}
                        >
                          {w.name}
                        </Text>
                        {active && (
                          <MaterialCommunityIcons name="check" size={16} color={theme.onPrimaryContainer} />
                        )}
                      </TouchableOpacity>
                    );
                  })
                : categories.map((c) => {
                    const active = filterCategoryIds.includes(c.id);
                    return (
                      <TouchableOpacity
                        key={c.id}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 10,
                          paddingVertical: 10,
                          paddingHorizontal: 12,
                          borderRadius: M3Shape.small,
                          backgroundColor: active ? theme.primaryContainer : theme.pillBg,
                          marginBottom: 6,
                        }}
                        onPress={() => {
                          setFilterCategoryIds((prev) =>
                            prev.includes(c.id) ? prev.filter((id) => id !== c.id) : [...prev, c.id]
                          );
                        }}
                      >
                        <MaterialCommunityIcons
                          name={(c.icon as any) || 'tag-outline'}
                          size={18}
                          color={active ? theme.onPrimaryContainer : c.color || theme.primary}
                        />
                        <Text
                          style={{
                            flex: 1,
                            fontSize: 13.5,
                            fontWeight: active ? '800' : '600',
                            color: active ? theme.onPrimaryContainer : theme.onSurface,
                          }}
                        >
                          {c.name}
                        </Text>
                        <Text style={{ fontSize: 11, color: theme.onSurfaceVariant }}>
                          {c.type}
                        </Text>
                        {active && (
                          <MaterialCommunityIcons name="check" size={16} color={theme.onPrimaryContainer} />
                        )}
                      </TouchableOpacity>
                    );
                  })}
            </ScrollView>
            <TouchableOpacity
              style={{
                marginTop: 10,
                paddingVertical: 10,
                borderRadius: M3Shape.full,
                backgroundColor: theme.primary,
                alignItems: 'center',
              }}
              onPress={() => setFilterPickerMode(null)}
            >
              <Text style={{ fontSize: 13, fontWeight: '800', color: theme.onPrimary }}>Done</Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  dockedTopBanner: {
    borderBottomWidth: 1,
    paddingTop: 6,
    paddingBottom: 8,
  },
  currentCycleBannerContent: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 2,
  },
  todayBalanceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  todayBalanceLabel: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginBottom: 2,
  },
  todayBalanceAmount: {
    fontSize: 22,
    fontWeight: '900',
  },
  walletSumPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: M3Shape.full,
  },
  walletSumText: {
    fontSize: 12,
  },
  nonCurrentHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 6,
  },
  nonCurrentTitleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  nonCurrentBrowsingLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  returnToTodayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: M3Shape.full,
  },
  returnToTodayText: {
    fontSize: 11,
    fontWeight: '800',
  },
  dualCardsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
    marginBottom: 4,
    paddingHorizontal: 16,
  },
  heroDisplayCard: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 11,
    borderRadius: M3Shape.large,
    position: 'relative',
    overflow: 'hidden',
    justifyContent: 'center',
    borderWidth: 1.5,
  },
  cardProgressFillTrack: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    zIndex: 0,
  },
  switcherHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
    zIndex: 2,
  },
  switcherIconTextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  tabDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  switcherTabTitle: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  switcherBadgePill: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: M3Shape.full,
  },
  switcherBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  heroAmountRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
    zIndex: 2,
  },
  switcherTabAmount: {
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  heroAmountCaption: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  switcherProgressSubtext: {
    fontSize: 9,
    fontWeight: '600',
    marginTop: 1,
    zIndex: 2,
  },
  switcherBottomLineTrack: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 3,
    backgroundColor: 'rgba(0, 0, 0, 0.08)',
  },
  switcherBottomLineFill: {
    height: '100%',
  },
  cycleChipsWrapper: {
    paddingVertical: 2,
    marginBottom: 4,
  },
  cycleChipsScroll: {
    paddingHorizontal: 12,
    gap: 8,
    alignItems: 'center',
  },
  cycleChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: M3Shape.full,
    borderWidth: 1.5,
  },
  chipTextCol: {
    justifyContent: 'center',
  },
  cycleChipText: {
    fontSize: 12,
  },
  cycleChipSubText: {
    fontSize: 9.5,
    marginTop: 1,
  },
  activeBadgePill: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: M3Shape.full,
    marginLeft: 2,
  },
  activeBadgeText: {
    fontSize: 9,
    fontWeight: '800',
  },
  dockedCalendarContainer: {
    paddingHorizontal: 16,
    paddingTop: 8,
    borderBottomWidth: 1,
  },
  cycleNavArrowBtn: {
    padding: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  transactionsScrollContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 85,
  },
  cycleGroupSection: {
    marginBottom: 20,
  },
  cycleGroupHeaderCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: M3Shape.large,
    borderWidth: 1.5,
    marginBottom: 12,
    marginTop: 4,
  },
  cycleGroupHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    marginRight: 8,
  },
  cycleGroupIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cycleGroupTitleCol: {
    flex: 1,
  },
  cycleGroupTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  cycleGroupTitleText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  cycleCurrentBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: M3Shape.full,
  },
  cycleCurrentBadgeText: {
    fontSize: 9.5,
    fontWeight: '800',
  },
  cycleGroupMetaText: {
    fontSize: 11,
    marginTop: 2,
    fontWeight: '500',
  },
  openAnalyticsActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 9,
    paddingVertical: 4.5,
    borderRadius: M3Shape.full,
    gap: 2,
  },
  openAnalyticsActionText: {
    fontSize: 11,
    fontWeight: '800',
  },
  daySectionCard: {
    marginBottom: 14,
    borderRadius: M3Shape.medium,
    paddingVertical: 2,
  },
  cycleBoundaryBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: M3Shape.full,
    alignSelf: 'flex-start',
    marginBottom: 8,
    marginTop: 4,
  },
  cycleBoundaryText: {
    fontSize: 11,
    fontWeight: '800',
  },
  daySectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
    paddingHorizontal: 2,
  },
  daySectionTitle: {
    fontSize: 14,
  },
  daySectionSpend: {
    fontSize: 13,
    fontWeight: '700',
  },
  compactEmptyDayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
    paddingHorizontal: 6,
    marginBottom: 4,
  },
  emptyDayDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  compactEmptyDayText: {
    fontSize: 11.5,
  },
  monthHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
    paddingHorizontal: 4,
  },
  monthTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  cycleViewModeSub: {
    fontSize: 11,
    marginTop: 2,
  },
  calendarHeaderRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  todayBtn: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: M3Shape.full,
  },
  todayBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  collapseToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: M3Shape.full,
  },
  collapseToggleText: {
    fontSize: 11,
  },
  weekdaysRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginBottom: 8,
  },
  weekdayText: {
    fontSize: 12,
    fontWeight: '600',
    width: 40,
    textAlign: 'center',
  },
  gridContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: 8,
  },
  calendarCell: {
    width: `${100 / 7}%`,
    height: 48,
    borderWidth: 1,
    borderRadius: M3Shape.medium,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  cellMonthLabel: {
    fontSize: 8,
    fontWeight: '800',
    textTransform: 'uppercase',
    marginBottom: -1,
  },
  emptyCell: {
    width: `${100 / 7}%`,
    height: 48,
  },
  cellDayNum: {
    fontSize: 14,
  },
  spendDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    marginTop: 2,
  },
  collapseHandleBar: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    marginTop: -4,
    marginBottom: 8,
  },
  collapseHandlePill: {
    width: 32,
    height: 3.5,
    borderRadius: 2,
    marginBottom: 4,
  },
  collapseHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  collapseHintText: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  dayDetailsCard: {
    marginTop: 8,
  },
  dayDetailsHeader: {
    marginBottom: 10,
  },
  dayDetailsTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  dayDetailsSub: {
    fontSize: 13,
    marginTop: 2,
  },
  emptyDayBox: {
    padding: 18,
    borderRadius: M3Shape.large,
    alignItems: 'center',
  },
  emptyDayText: {
    fontSize: 13,
  },
  dayTxWrapper: {
    marginBottom: 8,
  },
  dayTxTimeHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 3,
    paddingLeft: 4,
  },
  dayTxTimeText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  dayTxItem: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: M3Shape.large,
    padding: 12,
  },
  catDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  dayTxTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  dayTxMeta: {
    fontSize: 11,
    marginTop: 2,
  },
  dayTxAmount: {
    fontSize: 14,
    fontWeight: '700',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modeSwitcherBox: {
    width: '100%',
    maxWidth: 360,
    borderRadius: M3Shape.extraLarge,
    padding: 20,
    gap: 12,
  },
  modeSwitcherHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  modeSwitcherTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  modeSwitcherSub: {
    fontSize: 12,
    lineHeight: 16,
  },
  modeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: M3Shape.large,
    borderWidth: 1.5,
    gap: 12,
  },
  modeCardIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeCardTitle: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  modeCardDesc: {
    fontSize: 11,
    marginTop: 2,
    lineHeight: 15,
  },
  modeActivePill: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: M3Shape.full,
  },
  modeActivePillText: {
    fontSize: 9.5,
    fontWeight: '800',
  },
  modeHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: M3Shape.medium,
    marginTop: 4,
  },
  modeHintText: {
    fontSize: 11,
    flex: 1,
    lineHeight: 15,
  },
  fabBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    zIndex: 90,
  },
  fabSpeedDialContainer: {
    position: 'absolute',
    right: 18,
    bottom: 84,
    zIndex: 95,
    gap: 10,
    alignItems: 'flex-end',
  },
  fabRecordBtn: {
    borderRadius: M3Shape.large,
    borderWidth: 1.5,
    paddingHorizontal: 14,
    paddingVertical: 8,
    minWidth: 165,
    justifyContent: 'center',
  },
  fabRecordBtnContent: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 3,
  },
  fabRecordHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  fabRecordBtnTitle: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  fabRecordBadge: {
    paddingHorizontal: 8,
    paddingVertical: 1.5,
    borderRadius: M3Shape.full,
    borderWidth: StyleSheet.hairlineWidth,
    marginTop: 1,
  },
  fabRecordBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  fabAiBtn: {
    position: 'absolute',
    right: 23,
    bottom: 84,
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 99,
  },
  fabMainBtn: {
    position: 'absolute',
    right: 18,
    bottom: 18,
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 100,
  },
  quickTargetOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  quickTargetBox: {
    width: '100%',
    maxWidth: 380,
    borderRadius: M3Shape.large,
    padding: 20,
  },
  quickTargetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 16,
  },
  quickTargetIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickTargetTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  quickTargetSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  quickTargetInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: M3Shape.medium,
    paddingHorizontal: 14,
    paddingVertical: 6,
    marginBottom: 18,
    gap: 8,
  },
  quickTargetCurrency: {
    fontSize: 16,
    fontWeight: '800',
  },
  quickTargetInput: {
    flex: 1,
    fontSize: 22,
    fontWeight: '800',
    paddingVertical: 4,
  },
  quickTargetBtnRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 4,
  },
  quickTargetCancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: M3Shape.full,
  },
  quickTargetSaveBtn: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: M3Shape.full,
  },
  quickTargetBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  allowanceDescCard: {
    padding: 14,
    borderRadius: M3Shape.medium,
    borderWidth: 1,
    alignItems: 'center',
    marginVertical: 12,
  },
  allowanceModalAmount: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.5,
    marginBottom: 6,
  },
  allowanceModalDescText: {
    fontSize: 12.5,
    fontWeight: '600',
    textAlign: 'center',
    lineHeight: 18,
  },
  allowanceBreakdownWrap: {
    gap: 8,
    marginBottom: 16,
  },
  allowanceBreakdownRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  allowanceBreakdownLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  allowanceBreakdownVal: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  allowanceCloseBtn: {
    flex: 1,
    height: 44,
    borderRadius: M3Shape.full,
    justifyContent: 'center',
    alignItems: 'center',
  },
  dayBillBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
  },
  dayBillBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  recurringOccurrenceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 8,
    gap: 10,
  },
  billIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    justifyContent: 'center',
    alignItems: 'center',
  },
  billContentCol: {
    flex: 1,
  },
  billTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  billNameText: {
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 1,
  },
  billStatusChip: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 6,
  },
  billStatusChipText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  billSubMetaText: {
    fontSize: 11,
    marginTop: 2,
  },
  billRightCol: {
    alignItems: 'flex-end',
    gap: 4,
  },
  billAmountText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  payBillSmallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 10,
  },
  payBillSmallBtnText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
