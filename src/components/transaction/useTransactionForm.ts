import { useState, useEffect, useRef, useMemo } from 'react';
import {
  Alert,
  Keyboard,
  LayoutAnimation,
  Linking,
  Platform,
  UIManager,
} from 'react-native';
import { CameraView } from 'expo-camera';
import * as Contacts from 'expo-contacts';
import * as ImagePicker from 'expo-image-picker';
import {
  BillFrequency,
  Category,
  DebtItem,
  RecurrenceEndType,
  Subcategory,
  TransactionType,
  Wallet,
} from '../../types';
import { formatCurrency, formatTypingNumber, parseCleanNumber } from '../../utils/format';
import { addLocalDays, addLocalYears, formatLocalDate } from '../../utils/date';
import { useBudget } from '../../context/BudgetContext';
import {
  ActiveSheet,
  ExpensePaidBy,
  FormKind,
  IouAction,
  validateForm,
} from './formConfig';
import type { SimplePhoneContact } from './ContactPickerModal';

let cachedPhoneContacts: SimplePhoneContact[] | null = null;

export interface SaveTransactionPayload {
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
}

export interface UseTransactionFormParams {
  visible: boolean;
  defaultTxType: TransactionType;
  initialIouMode?: boolean;
  initialIouAction?: IouAction;
  initialDebt?: DebtItem | null;
  initialDebtId?: string;
  initialIouPersonName?: string;
  initialExpenseSource?: ExpensePaidBy;
  initialOnBehalfOfPerson?: string;
  initialSettleDebtIds?: string[];
  initialAmount: number;
  initialWalletId: string;
  initialToWalletId?: string;
  initialCategoryId?: string;
  initialSubcategoryId?: string;
  initialDate?: string;
  initialTime?: string;
  initialNote?: string;
  initialMediaUri?: string | null;
  initialIsPaid?: boolean;
  initialTaxAmount?: number;
  initialCurrency?: string;
  initialTransactionId?: string;
  isEditing?: boolean;
  initialRepeatEnabled?: boolean;
  initialRepeatFrequency?: BillFrequency;
  initialRepeatDueDay?: number;
  initialRepeatEndType?: RecurrenceEndType;
  initialRepeatEndOccurrences?: number;
  initialRepeatEndDate?: string;
  initialReminderEnabled?: boolean;
  wallets: Wallet[];
  categories: Category[];
  baseCurrency: string;
  onClose: () => void;
  onSave: (tx: SaveTransactionPayload) => Promise<void>;
  onAddSubcategory?: (categoryId: string, name: string) => Promise<string>;
}

export function useTransactionForm({
  visible,
  defaultTxType,
  initialIouMode = false,
  initialIouAction,
  initialDebt,
  initialDebtId,
  initialIouPersonName,
  initialExpenseSource,
  initialOnBehalfOfPerson,
  initialSettleDebtIds,
  initialAmount,
  initialWalletId,
  initialToWalletId,
  initialCategoryId,
  initialSubcategoryId,
  initialDate,
  initialTime,
  initialNote,
  initialMediaUri,
  initialIsPaid,
  initialTaxAmount,
  initialCurrency,
  initialTransactionId,
  isEditing,
  initialRepeatEnabled,
  initialRepeatFrequency,
  initialRepeatDueDay,
  initialRepeatEndType,
  initialRepeatEndOccurrences,
  initialRepeatEndDate,
  initialReminderEnabled,
  wallets,
  categories,
  baseCurrency,
  onClose,
  onSave,
  onAddSubcategory,
}: UseTransactionFormParams) {
  const {
    debts,
    addDebt,
    updateDebt,
    recordDebtPayment,
    offsetMutualDebts,
    debtSettlements,
    undoTransactionDebtSettlements,
    getLastCreatedTransactionId,
    addTransaction,
  } = useBudget();

  const [currentType, setCurrentType] = useState<TransactionType>(defaultTxType);
  const [isIouMode, setIsIouMode] = useState<boolean>(initialIouMode);
  const formKind: FormKind = isIouMode ? 'loan' : currentType;

  const [iouAction, setIouAction] = useState<IouAction>('lent');
  const [iouPersonName, setIouPersonName] = useState<string>('');
  const [iouUseWallet, setIouUseWallet] = useState<boolean>(true);
  const [iouIncludeMyShare, setIouIncludeMyShare] = useState<boolean>(false);
  const [iouMyShareStr, setIouMyShareStr] = useState<string>('');
  const [iouDueDate, setIouDueDate] = useState<string>('');
  const [iouDueCalendarVisible, setIouDueCalendarVisible] = useState<boolean>(false);

  const [amountStr, setAmountStr] = useState<string>('');
  const [taxAmountStr, setTaxAmountStr] = useState<string>('');
  const amountInputRef = useRef<any>(null);
  const taxInputRef = useRef<any>(null);
  const noteInputRef = useRef<any>(null);

  const [categorySheetVisible, setCategorySheetVisible] = useState<boolean>(false);
  const [typeDropdownVisible, setTypeDropdownVisible] = useState<boolean>(false);
  const [activeSheet, setActiveSheet] = useState<ActiveSheet>(null);
  const [expandedCategoryId, setExpandedCategoryId] = useState<string | null>(null);
  const [moreExpanded, setMoreExpanded] = useState<boolean>(false);

  const [selectedWalletId, setSelectedWalletId] = useState<string>(initialWalletId);
  const [selectedToWalletId, setSelectedToWalletId] = useState<string>(initialToWalletId || '');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>(initialCategoryId || '');
  const [selectedSubcategoryId, setSelectedSubcategoryId] = useState<string>(initialSubcategoryId || '');
  const [lastExpenseCatId, setLastExpenseCatId] = useState<string>(
    defaultTxType === 'expense' ? initialCategoryId || '' : ''
  );
  const [lastExpenseSubId, setLastExpenseSubId] = useState<string>(
    defaultTxType === 'expense' ? initialSubcategoryId || '' : ''
  );
  const [lastIncomeCatId, setLastIncomeCatId] = useState<string>(
    defaultTxType === 'income' ? initialCategoryId || '' : ''
  );
  const [lastIncomeSubId, setLastIncomeSubId] = useState<string>(
    defaultTxType === 'income' ? initialSubcategoryId || '' : ''
  );

  const [quickSubModalVisible, setQuickSubModalVisible] = useState(false);
  const [newSubName, setNewSubName] = useState('');
  const [note, setNote] = useState<string>('');
  const [currency, setCurrency] = useState<string>(baseCurrency);
  const [dateStr, setDateStr] = useState<string>('');
  const [timeStr, setTimeStr] = useState<string>('');
  const [isPaid, setIsPaid] = useState<boolean>(true);
  const [mediaUri, setMediaUri] = useState<string | null>(null);
  const [cameraVisible, setCameraVisible] = useState(false);
  const cameraRef = useRef<CameraView>(null);

  const [splitEnabled, setSplitEnabled] = useState(false);
  const [expenseSource, setExpenseSource] = useState<ExpensePaidBy>('wallet');
  const [onBehalfOfPerson, setOnBehalfOfPerson] = useState<string>('');
  const [splitIncludeMe, setSplitIncludeMe] = useState(true);
  const [splitPeople, setSplitPeople] = useState<{ name: string; customAmount?: string }[]>([]);
  const [splitPersonInput, setSplitPersonInput] = useState('');
  const [settleIouEnabled, setSettleIouEnabled] = useState(false);
  const [selectedDebtIds, setSelectedDebtIds] = useState<string[]>([]);
  const selectedDebtId = selectedDebtIds[0] || '';
  const setSelectedDebtId = (id: string) => setSelectedDebtIds(id ? [id] : []);

  const todayStr = useMemo(() => formatLocalDate(new Date()), []);
  const yesterdayStr = useMemo(() => addLocalDays(todayStr, -1), [todayStr]);

  const displayDate = useMemo(() => {
    if (!dateStr) return '';
    const parts = dateStr.split('-');
    if (parts.length === 3) {
      const currentYear = new Date().getFullYear().toString();
      if (parts[0] !== currentYear) {
        return `${parts[2]}-${parts[1]}-${parts[0]}`;
      }
      return `${parts[2]}-${parts[1]}`;
    }
    return dateStr;
  }, [dateStr]);

  const [repeatEnabled, setRepeatEnabled] = useState<boolean>(false);
  const [repeatFrequency, setRepeatFrequency] = useState<BillFrequency>('monthly');
  const [repeatDueDay, setRepeatDueDay] = useState<number>(() => new Date().getDate());
  const [repeatEndType, setRepeatEndType] = useState<RecurrenceEndType>('never');
  const [repeatEndOccurrences, setRepeatEndOccurrences] = useState<string>('12');
  const [repeatEndDate, setRepeatEndDate] = useState<string>(() =>
    addLocalYears(formatLocalDate(new Date()), 1)
  );
  const [endCalendarVisible, setEndCalendarVisible] = useState<boolean>(false);
  const [reminderEnabled, setReminderEnabled] = useState<boolean>(true);

  const [calendarVisible, setCalendarVisible] = useState<boolean>(false);
  const [clockVisible, setClockVisible] = useState<boolean>(false);
  const [currencyPickerVisible, setCurrencyPickerVisible] = useState<boolean>(false);
  const [contactPickerVisible, setContactPickerVisible] = useState<boolean>(false);
  const [phoneContacts, setPhoneContacts] = useState<SimplePhoneContact[]>(cachedPhoneContacts || []);
  const [loadingContacts, setLoadingContacts] = useState<boolean>(false);
  const contactPickCallbackRef = useRef<((name: string) => void) | null>(null);
  const [autoOffsetOnSave, setAutoOffsetOnSave] = useState<boolean>(false);
  const [offsetTargetDebtIds, setOffsetTargetDebtIds] = useState<string[]>([]);
  const offsetTargetDebtId = offsetTargetDebtIds[0] || null;
  const setOffsetTargetDebtId = (id: string | null) => setOffsetTargetDebtIds(id ? [id] : []);
  const toggleOffsetTargetDebtId = (id: string) => {
    setOffsetTargetDebtIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  // Auto-set Loans category & subcategory based on Loan Type (never auto-expanding category sheet)
  useEffect(() => {
    if (!visible || formKind !== 'loan') return;
    const firstSelectedDebt = selectedDebtIds[0]
      ? debts.find((d) => d.id === selectedDebtIds[0])
      : undefined;
    const isSettlingBorrowed = iouAction === 'settle' && firstSelectedDebt?.type === 'borrowed';
    const isIncomeLoan =
      iouAction === 'borrowed' || (iouAction === 'settle' && !isSettlingBorrowed);
    const targetCatId = isIncomeLoan ? 'cat-loans-in' : 'cat-loans-out';
    const targetSubName =
      iouAction === 'lent'
        ? 'lent out'
        : iouAction === 'borrowed'
          ? 'borrowed'
          : isSettlingBorrowed
            ? 'debt repaid'
            : 'loan collected';

    const loanCat = categories.find((c) => c.id === targetCatId);
    if (loanCat) {
      setSelectedCategoryId(loanCat.id);
      const matchedSub = loanCat.subcategories?.find(
        (s) => s.name.toLowerCase() === targetSubName
      );
      setSelectedSubcategoryId(matchedSub?.id || '');
    }
  }, [visible, formKind, iouAction, selectedDebtIds, debts, categories]);

  const animateLayout = () => {
    try {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
      UIManager.setLayoutAnimationEnabledExperimental(true);
    }
  }, []);

  const focusAmountInput = () => {
    if (amountInputRef.current && !amountInputRef.current.isFocused()) {
      amountInputRef.current.focus();
    }
  };

  useEffect(() => {
    if (!visible) return;
    setAutoOffsetOnSave(false);
    setOffsetTargetDebtIds([]);
    setCurrentType(defaultTxType);
    setAmountStr(initialAmount > 0 ? formatTypingNumber(initialAmount.toString()) : '');
    setTaxAmountStr(
      initialTaxAmount && initialTaxAmount > 0
        ? formatTypingNumber(initialTaxAmount.toString())
        : ''
    );
    const initFrom = !isEditing && initialIouMode ? '' : initialWalletId || '';
    setSelectedWalletId(initFrom);
    const initTo =
      initialToWalletId ||
      (wallets.length > 1 ? wallets.find((w) => w.id !== initFrom)?.id || '' : '');
    setSelectedToWalletId(initTo);
    setSelectedCategoryId(initialCategoryId || '');
    setSelectedSubcategoryId(initialSubcategoryId || '');
    const initCat = categories.find((c) => c.id === initialCategoryId);
    if (initCat?.type === 'income' || defaultTxType === 'income') {
      setLastIncomeCatId(initialCategoryId || '');
      setLastIncomeSubId(initialSubcategoryId || '');
      setLastExpenseCatId('');
      setLastExpenseSubId('');
    } else {
      setLastExpenseCatId(initialCategoryId || '');
      setLastExpenseSubId(initialSubcategoryId || '');
      setLastIncomeCatId('');
      setLastIncomeSubId('');
    }
    setNote(initialNote || '');
    setCurrency(initialCurrency || baseCurrency);
    const initD = initialDate || formatLocalDate(new Date());
    setDateStr(initD);
    const parsedDay = parseInt(initD.slice(8, 10), 10);
    setRepeatDueDay(!isNaN(parsedDay) ? parsedDay : new Date().getDate());
    setTimeStr(
      initialTime ||
        `${String(new Date().getHours()).padStart(2, '0')}:${String(new Date().getMinutes()).padStart(2, '0')}`
    );
    setIsPaid(initialIsPaid !== undefined ? initialIsPaid : true);
    setMediaUri(initialMediaUri || null);
    setRepeatEnabled(initialRepeatEnabled !== undefined ? initialRepeatEnabled : false);
    setRepeatFrequency(initialRepeatFrequency || 'monthly');
    if (initialRepeatDueDay !== undefined) {
      setRepeatDueDay(initialRepeatDueDay);
    }
    setRepeatEndType(initialRepeatEndType || 'never');
    setRepeatEndOccurrences(
      initialRepeatEndOccurrences !== undefined ? String(initialRepeatEndOccurrences) : '12'
    );
    setRepeatEndDate(initialRepeatEndDate || addLocalYears(formatLocalDate(new Date()), 1));
    setReminderEnabled(initialReminderEnabled !== undefined ? initialReminderEnabled : true);
    setSplitEnabled(false);
    setExpenseSource(initialExpenseSource || 'wallet');
    setOnBehalfOfPerson(initialOnBehalfOfPerson || '');
    setSplitIncludeMe(!initialIouMode && initialExpenseSource !== 'on_behalf_of');
    setSplitPeople(
      initialExpenseSource === 'on_behalf_of' && initialOnBehalfOfPerson?.trim()
        ? [{ name: initialOnBehalfOfPerson.trim() }]
        : []
    );
    setSplitPersonInput('');
    if (initialSettleDebtIds && initialSettleDebtIds.length > 0) {
      setSettleIouEnabled(true);
      setSelectedDebtIds(initialSettleDebtIds);
    } else {
      setSettleIouEnabled(false);
      setSelectedDebtIds([]);
    }
    setIsIouMode(Boolean(initialIouMode || initialDebt));
    setIouAction(initialDebt ? initialDebt.type : initialIouAction || 'lent');
    setIouPersonName('');
    setIouUseWallet(true);
    setIouIncludeMyShare(false);
    setIouMyShareStr('');
    setIouDueDate('');
    setIouDueCalendarVisible(false);
    setTypeDropdownVisible(false);
    setMoreExpanded(false);
    setExpandedCategoryId(initialCategoryId || null);

    // Pre-fill when editing an existing Loan (DebtItem)
    if (initialDebt) {
      setIsIouMode(true);
      setIouAction(initialDebt.type);
      setAmountStr(formatTypingNumber(initialDebt.amount.toString()));
      setCurrency(initialDebt.currency || baseCurrency);
      setDateStr(initialDebt.date || formatLocalDate(new Date()));
      setIouDueDate(initialDebt.due_date || '');
      setNote(initialDebt.note || '');
      setSelectedWalletId(initialDebt.wallet_id || '');
      setIouUseWallet(Boolean(initialDebt.wallet_id));
      setIouIncludeMyShare(false);
      setSplitIncludeMe(false);
      setSplitPeople([{ name: initialDebt.person_name }]);
      setIouPersonName(initialDebt.person_name);
      setActiveSheet(null);
      const timer = setTimeout(focusAmountInput, 150);
      return () => clearTimeout(timer);
    }

    // Pre-fill when opening Loan in Settle mode for a specific open debt
    if (initialIouMode && initialIouAction === 'settle' && initialDebtId) {
      const targetDebt = debts.find((d) => d.id === initialDebtId);
      setSelectedDebtIds([initialDebtId]);
      setIouIncludeMyShare(false);
      setSplitIncludeMe(false);
      if (targetDebt) {
        const rem = Math.max(0, targetDebt.amount - (targetDebt.paid_amount || 0));
        setAmountStr(rem > 0 ? formatTypingNumber(rem.toString()) : '');
        setIouPersonName(targetDebt.person_name);
        setCurrency(targetDebt.currency || baseCurrency);
        if (targetDebt.wallet_id) {
          setSelectedWalletId(targetDebt.wallet_id);
          setIouUseWallet(true);
        }
      }
      setActiveSheet(null);
      const timer = setTimeout(focusAmountInput, 150);
      return () => clearTimeout(timer);
    }

    // Pre-fill person name when adding a new Loan for a specific person
    if (initialIouMode && initialIouPersonName?.trim()) {
      const cleanName = initialIouPersonName.trim();
      setSplitPeople([{ name: cleanName }]);
      setIouPersonName(cleanName);
    }

    // Focus flow on open:
    // - Editing: keep sheets collapsed and focus Amount
    // - New Loan / Transfer: open Wallet
    // - New Expense / Income: if Category is already picked (from step 1), expand Wallet immediately;
    //   otherwise expand Category first.
    if (isEditing) {
      setActiveSheet(null);
      const timer = setTimeout(focusAmountInput, 150);
      return () => clearTimeout(timer);
    } else if (initialIouMode || defaultTxType === 'transfer') {
      setActiveSheet('wallet');
    } else if (!initialCategoryId) {
      setActiveSheet('category');
    } else {
      setActiveSheet('wallet');
    }
  }, [
    visible,
    defaultTxType,
    initialIouMode,
    initialIouAction,
    initialDebt,
    initialDebtId,
    initialIouPersonName,
    initialAmount,
    initialWalletId,
    initialToWalletId,
    initialCategoryId,
    initialSubcategoryId,
    initialDate,
    initialTime,
    initialNote,
    initialMediaUri,
    initialIsPaid,
    initialTaxAmount,
    initialCurrency,
    initialRepeatEnabled,
    initialRepeatFrequency,
    initialRepeatDueDay,
    initialRepeatEndType,
    initialRepeatEndOccurrences,
    initialRepeatEndDate,
    initialReminderEnabled,
    baseCurrency,
    wallets,
    isEditing,
  ]);

  const activeCategories = categories.filter((c) => c.type === currentType);
  const selectedCategory = categories.find((c) => c.id === selectedCategoryId);
  const selectedSubcategory = selectedCategory?.subcategories?.find(
    (s: Subcategory) => s.id === selectedSubcategoryId
  );
  const selectedWallet = wallets.find((w) => w.id === selectedWalletId);
  const selectedToWallet = wallets.find((w) => w.id === selectedToWalletId);

  const handleSelectCategory = (cat: Category) => {
    if (selectedCategoryId === cat.id) {
      setSelectedCategoryId('');
      setSelectedSubcategoryId('');
      if (currentType === 'expense') {
        setLastExpenseCatId('');
        setLastExpenseSubId('');
      } else if (currentType === 'income') {
        setLastIncomeCatId('');
        setLastIncomeSubId('');
      }
    } else {
      setSelectedCategoryId(cat.id);
      setSelectedSubcategoryId('');
      if (currentType === 'expense') {
        setLastExpenseCatId(cat.id);
        setLastExpenseSubId('');
      } else if (currentType === 'income') {
        setLastIncomeCatId(cat.id);
        setLastIncomeSubId('');
      }
    }
  };

  const handleSaveQuickSub = async () => {
    if (!newSubName.trim() || !selectedCategoryId) return;
    if (onAddSubcategory) {
      const newId = await onAddSubcategory(selectedCategoryId, newSubName.trim());
      setSelectedSubcategoryId(newId);
    }
    setNewSubName('');
    setQuickSubModalVisible(false);
  };

  const handlePickFromGallery = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Permission Denied', 'Gallery permission is required to select receipt photos.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.8,
      });
      if (!result.canceled && result.assets && result.assets.length > 0) {
        setMediaUri(result.assets[0].uri);
      }
    } catch (err: any) {
      Alert.alert('Error', `Unable to pick image: ${err?.message || 'Unknown error'}`);
    }
  };

  const handleTakePhoto = async () => {
    try {
      const current = await ImagePicker.getCameraPermissionsAsync();
      let granted = current.granted;
      if (!granted) {
        const req = await ImagePicker.requestCameraPermissionsAsync();
        granted = req.granted;
      }
      if (!granted) {
        Alert.alert(
          'Camera Permission',
          'Camera permission is required to capture photo receipts. Please enable camera permission in device settings.',
          [{ text: 'OK' }]
        );
        return;
      }
      setCameraVisible(true);
    } catch (err: any) {
      console.warn('Camera capture error:', err);
      Alert.alert(
        'Camera Unavailable',
        'Unable to open the camera on this device. Would you like to choose a receipt photo from your gallery instead?',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Open Gallery', onPress: () => handlePickFromGallery() },
        ]
      );
    }
  };

  const handleCapturePhoto = async () => {
    try {
      const photo = await cameraRef.current?.takePictureAsync({ quality: 0.8 });
      if (photo?.uri) {
        setMediaUri(photo.uri);
        setCameraVisible(false);
      }
    } catch (err: any) {
      Alert.alert('Camera Error', err?.message || 'Unable to take the photo. Please try again.');
    }
  };

  const knownDebtPeople = useMemo(() => {
    const map = new Map<string, string>();
    debts.forEach((d) => {
      const clean = d.person_name.trim();
      if (clean) {
        const key = clean.toLowerCase();
        if (!map.has(key)) map.set(key, clean);
      }
    });
    const addedKeys = new Set(splitPeople.map((p) => p.name.trim().toLowerCase()));
    return Array.from(map.values()).filter((n) => !addedKeys.has(n.toLowerCase()));
  }, [debts, splitPeople]);

  const splitSummary = useMemo(() => {
    const total = parseCleanNumber(amountStr) || 0;
    const parsedCustoms = splitPeople.map((p) => {
      const custom = p.customAmount?.trim() ? parseCleanNumber(p.customAmount) : NaN;
      return !isNaN(custom) && custom >= 0 ? custom : null;
    });
    const customSum = parsedCustoms.reduce<number>((sum, val) => sum + (val ?? 0), 0);
    const autoOthersCount = parsedCustoms.filter((val) => val === null).length;
    const autoDivisor = splitIncludeMe ? autoOthersCount + 1 : Math.max(1, autoOthersCount);
    const remaining = Math.max(0, total - customSum);
    const equalShare =
      autoOthersCount > 0 && autoDivisor > 0
        ? Math.round((remaining / autoDivisor) * 100) / 100
        : 0;
    const resolved = splitPeople.map((p, idx) => {
      const custom = parsedCustoms[idx];
      const share = custom !== null ? custom : equalShare;
      return { name: p.name.trim(), share };
    });
    const totalOwedByOthers = resolved.reduce((s, r) => s + r.share, 0);
    const yourShare = Math.max(0, Math.round((total - totalOwedByOthers) * 100) / 100);
    return { total, equalShare, resolved, totalOwedByOthers, yourShare };
  }, [amountStr, splitPeople, splitIncludeMe]);

  const openLentDebts = useMemo(
    () => debts.filter((d) => d.status === 'open' && d.type === 'lent'),
    [debts]
  );

  const openBorrowedDebts = useMemo(
    () => debts.filter((d) => d.status === 'open' && d.type === 'borrowed'),
    [debts]
  );

  const allOpenDebts = useMemo(
    () => debts.filter((d) => d.status === 'open'),
    [debts]
  );

  const selectedDebts = useMemo(
    () =>
      selectedDebtIds
        .map((id) => debts.find((d) => d.id === id))
        .filter((d): d is DebtItem => Boolean(d && d.status === 'open')),
    [selectedDebtIds, debts]
  );

  const selectedDebtsRemainingTotal = useMemo(
    () =>
      Math.round(
        selectedDebts.reduce((sum, d) => sum + Math.max(0, d.amount - (d.paid_amount || 0)), 0) * 100
      ) / 100,
    [selectedDebts]
  );

  const selectedDebtsMinToReachAll = useMemo(() => {
    if (selectedDebts.length <= 1) return 0;
    const withoutLast = selectedDebts.slice(0, -1);
    return (
      Math.round(
        withoutLast.reduce((sum, d) => sum + Math.max(0, d.amount - (d.paid_amount || 0)), 0) * 100
      ) / 100
    );
  }, [selectedDebts]);

  const toggleSelectedDebtId = (debtId: string) => {
    const clicked = debts.find((d) => d.id === debtId);
    if (!clicked) return;

    const prevTotal = selectedDebtsRemainingTotal;
    const curParsed = parseCleanNumber(amountStr);
    const shouldAutoSyncAmount =
      isNaN(curParsed) || curParsed <= 0 || Math.abs(curParsed - prevTotal) < 0.01;

    let nextIds: string[];
    if (selectedDebtIds.includes(debtId)) {
      nextIds = selectedDebtIds.filter((id) => id !== debtId);
    } else {
      const firstSelected = selectedDebts[0];
      if (firstSelected && firstSelected.type !== clicked.type) {
        nextIds = [debtId];
      } else {
        nextIds = [...selectedDebtIds, debtId];
      }
    }

    setSelectedDebtIds(nextIds);

    const nextTotal =
      Math.round(
        nextIds.reduce((sum, id) => {
          const d = debts.find((item) => item.id === id);
          return sum + (d ? Math.max(0, d.amount - (d.paid_amount || 0)) : 0);
        }, 0) * 100
      ) / 100;

    if (shouldAutoSyncAmount) {
      setAmountStr(nextTotal > 0 ? formatTypingNumber(nextTotal.toString()) : '');
    }
  };

  const settlementValidation = useMemo(() => {
    if (selectedDebts.length === 0) return null;
    const parsedAmt = parseCleanNumber(amountStr);
    const safeAmt = !isNaN(parsedAmt) && parsedAmt > 0 ? parsedAmt : 0;
    const isOutgoing =
      formKind === 'expense' || (formKind === 'loan' && selectedDebts[0]?.type === 'borrowed');
    const activeWallet = wallets.find((w) => w.id === selectedWalletId);
    const walletShortfall =
      isOutgoing &&
      activeWallet &&
      (formKind !== 'loan' || iouUseWallet) &&
      safeAmt > activeWallet.current_balance + 0.009
        ? Math.round((safeAmt - activeWallet.current_balance) * 100) / 100
        : 0;

    if (safeAmt <= 0) {
      return {
        status: 'empty' as const,
        walletShortfall: 0,
        walletName: activeWallet?.name,
        message: `Enter an amount to settle (${selectedDebts.length} selected • ${formatCurrency(selectedDebtsRemainingTotal, currency)} total)`,
      };
    }
    if (selectedDebts.length > 1 && safeAmt <= selectedDebtsMinToReachAll + 0.001) {
      return {
        status: 'insufficient_multi' as const,
        walletShortfall,
        walletName: activeWallet?.name,
        message: `Too low to reach all ${selectedDebts.length} loans (need > ${formatCurrency(selectedDebtsMinToReachAll, currency)}, or ${formatCurrency(selectedDebtsRemainingTotal, currency)} for full)`,
      };
    }
    if (Math.abs(safeAmt - selectedDebtsRemainingTotal) < 0.01) {
      return {
        status: 'exact' as const,
        walletShortfall,
        walletName: activeWallet?.name,
        message: `Exact full settlement (${selectedDebts.length} ${selectedDebts.length === 1 ? 'loan' : 'loans'} • ${formatCurrency(selectedDebtsRemainingTotal, currency)})`,
      };
    }
    if (safeAmt < selectedDebtsRemainingTotal) {
      const remAfter = Math.round((selectedDebtsRemainingTotal - safeAmt) * 100) / 100;
      return {
        status: 'partial' as const,
        walletShortfall,
        walletName: activeWallet?.name,
        message: `Partial settlement: ${formatCurrency(safeAmt, currency)} of ${formatCurrency(selectedDebtsRemainingTotal, currency)} (${formatCurrency(remAfter, currency)} remains open)`,
      };
    }
    const excess = Math.round((safeAmt - selectedDebtsRemainingTotal) * 100) / 100;
    return {
      status: 'excess' as const,
      walletShortfall,
      walletName: activeWallet?.name,
      message: `Exceeds selected loans by ${formatCurrency(excess, currency)} — you'll choose Credit or Tip on save`,
    };
  }, [
    selectedDebts,
    amountStr,
    formKind,
    wallets,
    selectedWalletId,
    iouUseWallet,
    selectedDebtsRemainingTotal,
    selectedDebtsMinToReachAll,
    currency,
  ]);

  const existingTxSettlements = useMemo(() => {
    if (!isEditing || !initialTransactionId) return [];
    return debtSettlements.filter((s) => s.transaction_id === initialTransactionId);
  }, [isEditing, initialTransactionId, debtSettlements]);

  const existingLinkedDebts = useMemo(() => {
    if (!isEditing) return [];
    return debts.filter((d) => {
      if (d.date !== dateStr) return false;
      if (d.wallet_id && d.wallet_id !== selectedWalletId) return false;
      const dNote = d.note || '';
      const isSplit = dNote.includes('(Split)') || dNote === 'Split expense';
      if (!isSplit) return false;
      if (initialNote && dNote !== 'Split expense') {
        return dNote.startsWith(initialNote);
      }
      return true;
    });
  }, [isEditing, debts, dateStr, selectedWalletId, initialNote]);

  const handleAddSplitPerson = (rawName?: string) => {
    const clean = (rawName ?? splitPersonInput).trim();
    if (!clean) return;
    if (splitPeople.some((p) => p.name.toLowerCase() === clean.toLowerCase())) {
      if (!rawName) setSplitPersonInput('');
      return;
    }
    setSplitPeople((prev) => [...prev, { name: clean }]);
    if (!rawName) setSplitPersonInput('');
  };

  const loadPhoneContactsInApp = async (forceRefresh = false) => {
    if (!forceRefresh && cachedPhoneContacts && cachedPhoneContacts.length > 0) {
      setPhoneContacts(cachedPhoneContacts);
      return;
    }
    setLoadingContacts(true);
    try {
      const raw = await Contacts.Contact.getAllDetails(
        [
          Contacts.ContactField.FULL_NAME,
          Contacts.ContactField.GIVEN_NAME,
          Contacts.ContactField.FAMILY_NAME,
          Contacts.ContactField.COMPANY,
          Contacts.ContactField.PHONES,
        ],
        { sortOrder: Contacts.ContactsSortOrder.GivenName }
      );
      const seen = new Set<string>();
      const list: SimplePhoneContact[] = [];
      for (let i = 0; i < raw.length; i++) {
        const c = raw[i] as any;
        const name = (
          c.fullName?.trim() ||
          [c.givenName, c.familyName].filter(Boolean).join(' ').trim() ||
          c.company?.trim() ||
          ''
        ).trim();
        if (!name) continue;
        const phone = Array.isArray(c.phones) && c.phones[0]?.number ? String(c.phones[0].number).trim() : undefined;
        const dedupeKey = `${name.toLowerCase()}|${phone || ''}`;
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);
        list.push({
          id: String(c.id || `c-${i}`),
          name,
          phone,
        });
      }
      list.sort((a, b) => a.name.localeCompare(b.name));
      cachedPhoneContacts = list;
      setPhoneContacts(list);
    } catch (err: any) {
      Alert.alert('Contacts Unavailable', err?.message || 'Could not load contacts.');
    } finally {
      setLoadingContacts(false);
    }
  };

  const handlePickFromContacts = async (onPicked?: ((name: string) => void) | unknown) => {
    try {
      const { status, canAskAgain } = await Contacts.requestPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert(
          'Contacts Permission',
          'Contacts permission is optional — you can still type names or tap known people.',
          !canAskAgain
            ? [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Open Settings', onPress: () => Linking.openSettings() },
              ]
            : [{ text: 'OK' }]
        );
        return;
      }
      Keyboard.dismiss();
      contactPickCallbackRef.current = typeof onPicked === 'function' ? (onPicked as (name: string) => void) : null;
      setContactPickerVisible(true);
      await loadPhoneContactsInApp(false);
    } catch (err: any) {
      Alert.alert('Contacts Unavailable', err?.message || 'Could not open contacts picker.');
    }
  };

  const handleSelectPhoneContact = (displayName: string) => {
    setContactPickerVisible(false);
    const cb = contactPickCallbackRef.current;
    contactPickCallbackRef.current = null;
    if (displayName) {
      animateLayout();
      if (cb) {
        cb(displayName);
      } else {
        handleAddSplitPerson(displayName);
        setIouPersonName(displayName);
      }
    }
  };

  const handleSave = async () => {
    const parsed = parseCleanNumber(amountStr);
    const parsedTax = taxAmountStr.trim() ? parseCleanNumber(taxAmountStr) : 0;

    // 1. Unified form validation table keyed by formKind
    const validationErr = validateForm(formKind, {
      parsedAmount: parsed,
      expenseSource,
      onBehalfOfPerson,
      splitEnabled,
      splitPeopleCount: splitPeople.length,
      splitPersonInput,
      splitTotalOwedByOthers: splitSummary.totalOwedByOthers,
      settleIouEnabled,
      selectedDebtId,
      selectedDebtIds,
      selectedDebtsRemainingTotal,
      selectedDebtsMinToReachAll,
      selectedWalletId,
      selectedToWalletId,
      selectedCategoryId,
      iouAction,
      iouUseWallet,
      iouPersonName,
    });
    if (validationErr) {
      Alert.alert(validationErr.title, validationErr.message);
      if (validationErr.focusSheet) {
        animateLayout();
        setActiveSheet(validationErr.focusSheet);
      } else if (validationErr.focusAmount) {
        setTimeout(focusAmountInput, 120);
      }
      return;
    }

    if (isNaN(parsedTax) || parsedTax < 0) {
      Alert.alert('Invalid Tax / Fee', 'Please enter a valid tax or fee amount (0 or greater).');
      return;
    }
    if (parsedTax > parsed) {
      Alert.alert(
        'Tax / Fee Exceeds Total',
        'The included tax or fee cannot be greater than the total transaction amount.'
      );
      return;
    }

    if (formKind === 'loan' && iouAction !== 'settle' && iouIncludeMyShare && splitPeople.length <= 1) {
      const defaultShare =
        iouAction === 'borrowed' ? parsed : Math.round((parsed / 2) * 100) / 100;
      const parsedMyShare = iouMyShareStr.trim()
        ? parseCleanNumber(iouMyShareStr)
        : defaultShare;
      const isValidShare =
        iouAction === 'borrowed'
          ? !isNaN(parsedMyShare) && parsedMyShare > 0 && parsedMyShare <= parsed
          : !isNaN(parsedMyShare) && parsedMyShare >= 0 && parsedMyShare < parsed;
      if (!isValidShare) {
        Alert.alert(
          'Invalid Share',
          iouAction === 'borrowed'
            ? 'Your share must be greater than 0 and not exceed the total amount.'
            : 'Your share must be between 0 and less than the total amount.'
        );
        return;
      }
    }

    const performSave = async (recordExcessAsCredit: boolean, tipSplitAmount = 0) => {
      const hasTipSplit = !recordExcessAsCredit && tipSplitAmount > 0.009;
      const settlePortion = hasTipSplit
        ? Math.max(0, Math.round((parsed - tipSplitAmount) * 100) / 100)
        : parsed;

      if (formKind === 'loan') {
        const walletIdForIou =
          iouUseWallet && selectedWalletId ? selectedWalletId : undefined;

        if (initialDebt && iouAction !== 'settle') {
          const updatedPerson =
            splitPeople[0]?.name?.trim() ||
            splitPersonInput.trim() ||
            iouPersonName.trim() ||
            initialDebt.person_name;
          await updateDebt({
            ...initialDebt,
            type: iouAction === 'borrowed' ? 'borrowed' : 'lent',
            person_name: updatedPerson,
            amount: parsed,
            currency,
            date: dateStr,
            due_date: iouDueDate || null,
            note: note.trim() || null,
            wallet_id: walletIdForIou || null,
          });
          onClose();
          return;
        }

        if (iouAction === 'settle' && selectedDebts.length > 0) {
          const primaryDebt = selectedDebts[0];
          const uniquePeople = Array.from(new Set(selectedDebts.map((d) => d.person_name.trim())));
          let createdTxId: string | undefined;
          if (walletIdForIou && primaryDebt) {
            const settleTxType: TransactionType =
              primaryDebt.type === 'lent' ? 'income' : 'expense';
            if (settlePortion > 0.009) {
              await onSave({
                amount: settlePortion,
                wallet_id: walletIdForIou,
                type: settleTxType,
                category_id: primaryDebt.type === 'lent' ? 'cat-loans-in' : 'cat-loans-out',
                currency,
                date: dateStr,
                time: timeStr,
                is_paid: true,
                tax_amount: 0,
                note:
                  note.trim() ||
                  `Loan settlement (${uniquePeople.join(', ')})`,
                media_uri: mediaUri || undefined,
              });
              createdTxId = getLastCreatedTransactionId() || undefined;
            }
            if (hasTipSplit) {
              const tipCatId =
                settleTxType === 'income'
                  ? categories.some((c) => c.id === 'cat-rewards')
                    ? 'cat-rewards'
                    : undefined
                  : categories.some((c) => c.id === 'cat-gifts-expense')
                    ? 'cat-gifts-expense'
                    : undefined;
              await addTransaction({
                amount: tipSplitAmount,
                wallet_id: walletIdForIou,
                type: settleTxType,
                category_id: tipCatId,
                currency,
                date: dateStr,
                time: timeStr,
                is_paid: true,
                tax_amount: 0,
                note: `Tip / Extra (${uniquePeople.join(', ')})`,
              });
            }
          }
          let remPayment = settlePortion;
          for (let i = 0; i < selectedDebts.length; i++) {
            const d = selectedDebts[i];
            const isLast = i === selectedDebts.length - 1;
            const dRem = Math.max(0, d.amount - (d.paid_amount || 0));
            const applyAmt = isLast ? remPayment : Math.min(remPayment, dRem);
            if (applyAmt > 0.009) {
              await recordDebtPayment(d.id, applyAmt, {
                recordExcessAsCredit: isLast ? recordExcessAsCredit : false,
                transactionId: createdTxId,
                disableSpillover: true,
              });
              remPayment = Math.max(0, Math.round((remPayment - applyAmt) * 100) / 100);
            }
          }
          onClose();
          return;
        }

        const fallbackName = (splitPersonInput.trim() || iouPersonName.trim());
        const resolvedParticipants =
          splitPeople.length > 0
            ? splitSummary.resolved
            : fallbackName
              ? [
                  {
                    name: fallbackName,
                    share:
                      iouAction === 'lent' && iouIncludeMyShare
                        ? Math.max(
                            0,
                            Math.round(
                              (parsed -
                                (iouMyShareStr.trim()
                                  ? parseCleanNumber(iouMyShareStr)
                                  : Math.round((parsed / 2) * 100) / 100)) *
                                100
                            ) / 100
                          )
                        : parsed,
                  },
                ]
              : [];

        const namesLabel = resolvedParticipants.map((p) => p.name).join(', ');

        if (iouAction === 'lent' && iouIncludeMyShare) {
          const parsedMyShare =
            splitPeople.length > 1
              ? splitSummary.yourShare
              : iouMyShareStr.trim()
                ? parseCleanNumber(iouMyShareStr)
                : Math.round((parsed / 2) * 100) / 100;
          const totalOutOfPocket =
            splitPeople.length > 1
              ? parsed
              : Math.round(
                  (parsedMyShare +
                    resolvedParticipants.reduce((s, p) => s + p.share, 0)) *
                    100
                ) / 100;
          let originTxId: string | undefined;
          if (walletIdForIou && totalOutOfPocket > 0) {
            await onSave({
              amount: totalOutOfPocket,
              wallet_id: walletIdForIou,
              category_id: selectedCategoryId || undefined,
              subcategory_id: selectedSubcategoryId || undefined,
              type: 'expense',
              currency,
              date: dateStr,
              time: timeStr,
              is_paid: isPaid,
              tax_amount: parsedTax > 0 ? parsedTax : 0,
              note: note.trim()
                ? `${note.trim()} (Split with ${namesLabel})`
                : `Split with ${namesLabel}`,
              media_uri: mediaUri || undefined,
              repeat_frequency: repeatEnabled ? repeatFrequency : undefined,
              repeat_due_day: repeatEnabled ? repeatDueDay : undefined,
              repeat_end_type: repeatEnabled ? repeatEndType : undefined,
              repeat_end_occurrences:
                repeatEnabled && repeatEndType === 'after_occurrences'
                  ? parseInt(repeatEndOccurrences, 10) || 12
                  : undefined,
              repeat_end_date:
                repeatEnabled && repeatEndType === 'on_date' ? repeatEndDate : undefined,
              reminder_enabled: repeatEnabled ? reminderEnabled : undefined,
            });
            originTxId = getLastCreatedTransactionId() || undefined;
          }
          for (const participant of resolvedParticipants) {
            if (participant.share > 0) {
              await addDebt({
                type: 'lent',
                person_name: participant.name,
                amount: participant.share,
                currency,
                date: dateStr,
                due_date: iouDueDate || undefined,
                wallet_id: walletIdForIou,
                origin_transaction_id: originTxId,
                note: note.trim() ? `${note.trim()} (Split)` : 'Split bill',
              });
              if (autoOffsetOnSave) {
                await offsetMutualDebts(participant.name, undefined, offsetTargetDebtIds.length > 0 ? offsetTargetDebtIds : undefined);
              }
            }
          }
          onClose();
          return;
        }

        if (iouAction === 'borrowed' && iouIncludeMyShare) {
          const parsedMyShare =
            splitPeople.length > 1
              ? splitSummary.yourShare
              : iouMyShareStr.trim()
                ? parseCleanNumber(iouMyShareStr)
                : parsed;
          const expenseWalletId = walletIdForIou || wallets[0]?.id || '';
          if (expenseWalletId && parsedMyShare > 0) {
            await onSave({
              amount: parsedMyShare,
              wallet_id: expenseWalletId,
              category_id: selectedCategoryId || undefined,
              subcategory_id: selectedSubcategoryId || undefined,
              type: 'expense',
              currency,
              date: dateStr,
              time: timeStr,
              is_paid: walletIdForIou ? isPaid : false,
              tax_amount: parsedTax > 0 ? parsedTax : 0,
              note: note.trim()
                ? `${note.trim()} (Paid by ${namesLabel})`
                : `Paid by ${namesLabel}`,
              media_uri: mediaUri || undefined,
              repeat_frequency: repeatEnabled ? repeatFrequency : undefined,
              repeat_due_day: repeatEnabled ? repeatDueDay : undefined,
              repeat_end_type: repeatEnabled ? repeatEndType : undefined,
              repeat_end_occurrences:
                repeatEnabled && repeatEndType === 'after_occurrences'
                  ? parseInt(repeatEndOccurrences, 10) || 12
                  : undefined,
              repeat_end_date:
                repeatEnabled && repeatEndType === 'on_date' ? repeatEndDate : undefined,
              reminder_enabled: repeatEnabled ? reminderEnabled : undefined,
            });
          }
          for (const participant of resolvedParticipants) {
            if (participant.share > 0) {
              await addDebt({
                type: 'borrowed',
                person_name: participant.name,
                amount: participant.share,
                currency,
                date: dateStr,
                due_date: iouDueDate || undefined,
                wallet_id: walletIdForIou,
                note: note.trim() || undefined,
              });
              if (autoOffsetOnSave) {
                await offsetMutualDebts(participant.name, undefined, offsetTargetDebtIds.length > 0 ? offsetTargetDebtIds : undefined);
              }
            }
          }
          onClose();
          return;
        }

        for (const participant of resolvedParticipants) {
          if (participant.share > 0) {
            await addDebt({
              type: iouAction === 'borrowed' ? 'borrowed' : 'lent',
              person_name: participant.name,
              amount: participant.share,
              currency,
              date: dateStr,
              due_date: iouDueDate || undefined,
              wallet_id: walletIdForIou,
              note: note.trim() || undefined,
            });
            if (autoOffsetOnSave) {
              await offsetMutualDebts(participant.name, undefined, offsetTargetDebtIds.length > 0 ? offsetTargetDebtIds : undefined);
            }
          }
        }
        onClose();
        return;
      }

      // Expense On Behalf Of (Pass-Through Spending)
      if (formKind === 'expense' && expenseSource === 'on_behalf_of') {
        const fallbackName = splitPersonInput.trim() || onBehalfOfPerson.trim();
        const resolvedParticipants =
          splitPeople.length > 0
            ? splitSummary.resolved
            : fallbackName
              ? [{ name: fallbackName, share: parsed }]
              : [];
        const namesLabel = resolvedParticipants.map((p) => p.name).join(', ');
        const existingNote = note.trim();
        const taggedNote = existingNote
          ? namesLabel && existingNote.toLowerCase().includes(namesLabel.toLowerCase())
            ? existingNote
            : `${existingNote} (On behalf of ${namesLabel})`
          : `On behalf of ${namesLabel}`;
        const fallbackCatId =
          selectedCategoryId ||
          (categories.some((c) => c.id === 'cat-loans-out') ? 'cat-loans-out' : undefined);

        await onSave({
          amount: parsed,
          wallet_id: selectedWalletId,
          category_id: fallbackCatId,
          subcategory_id: selectedSubcategoryId || undefined,
          type: 'expense',
          currency,
          date: dateStr,
          time: timeStr,
          is_paid: isPaid,
          tax_amount: parsedTax > 0 ? parsedTax : 0,
          note: taggedNote,
          media_uri: mediaUri || undefined,
        });

        const originTxId =
          isEditing && initialTransactionId
            ? initialTransactionId
            : getLastCreatedTransactionId() || undefined;

        for (const participant of resolvedParticipants) {
          if (participant.share <= 0.009) continue;
          const cleanPerson = participant.name.trim();
          const lowerPerson = cleanPerson.toLowerCase();
          const matchingBorrowed = debts
            .filter(
              (d) =>
                d.type === 'borrowed' &&
                d.status !== 'settled' &&
                d.person_name.trim().toLowerCase() === lowerPerson
            )
            .sort((a, b) => (a.date || '').localeCompare(b.date || ''));

          let remainingToApply = participant.share;
          for (const d of matchingBorrowed) {
            if (remainingToApply <= 0.009) break;
            const dRem = Math.max(0, (d.amount || 0) - (d.paid_amount || 0));
            const applyAmt = Math.min(remainingToApply, dRem);
            if (applyAmt > 0.009) {
              await recordDebtPayment(d.id, applyAmt, {
                recordExcessAsCredit: false,
                transactionId: originTxId,
                disableSpillover: true,
              });
              remainingToApply = Math.max(0, Math.round((remainingToApply - applyAmt) * 100) / 100);
            }
          }

          if (remainingToApply > 0.009) {
            await addDebt({
              type: 'lent',
              person_name: cleanPerson,
              amount: remainingToApply,
              currency,
              date: dateStr,
              wallet_id: selectedWalletId,
              origin_transaction_id: originTxId,
              note: existingNote || `Bought on behalf of ${cleanPerson}`,
            });
          }
        }

        onClose();
        return;
      }

      // Expense with Paid by = They Paid Full or Wallet + Loan
      if (formKind === 'expense' && expenseSource !== 'wallet') {
        const fallbackName = splitPersonInput.trim();
        const resolvedParticipants =
          splitPeople.length > 0
            ? splitSummary.resolved
            : fallbackName
              ? [
                  {
                    name: fallbackName,
                    share:
                      expenseSource === 'borrowed_partial' && splitIncludeMe
                        ? Math.round((parsed / 2) * 100) / 100
                        : parsed,
                  },
                ]
              : [];
        const totalOwed = resolvedParticipants.reduce((s, p) => s + p.share, 0);
        const namesLabel = resolvedParticipants.map((p) => p.name).join(', ');

        if (expenseSource === 'borrowed_partial') {
          const walletIdForPart = selectedWalletId;
          const walletPart = Math.max(0, Math.round((parsed - totalOwed) * 100) / 100);
          if (walletPart > 0) {
            await onSave({
              amount: walletPart,
              wallet_id: walletIdForPart,
              category_id: selectedCategoryId || undefined,
              subcategory_id: selectedSubcategoryId || undefined,
              type: 'expense',
              currency,
              date: dateStr,
              time: timeStr,
              is_paid: true,
              tax_amount: parsedTax > 0 ? parsedTax : 0,
              note: note.trim()
                ? `${note.trim()} (My part; ${namesLabel} paid ${formatCurrency(totalOwed, currency)})`
                : `My part (${namesLabel} paid ${formatCurrency(totalOwed, currency)})`,
              media_uri: mediaUri || undefined,
            });
          }

          let loanTxId: string | undefined;
          if (totalOwed > 0) {
            await onSave({
              amount: totalOwed,
              wallet_id: walletIdForPart,
              category_id: selectedCategoryId || undefined,
              subcategory_id: selectedSubcategoryId || undefined,
              type: 'expense',
              currency,
              date: dateStr,
              time: timeStr,
              is_paid: false,
              tax_amount: 0,
              note: note.trim()
                ? `${note.trim()} (Paid by ${namesLabel})`
                : `Paid by ${namesLabel}`,
            });
            loanTxId =
              isEditing && initialTransactionId
                ? initialTransactionId
                : getLastCreatedTransactionId() || undefined;
          }

          for (const participant of resolvedParticipants) {
            if (participant.share > 0) {
              await addDebt({
                type: 'borrowed',
                person_name: participant.name,
                amount: participant.share,
                currency,
                date: dateStr,
                wallet_id: walletIdForPart,
                origin_transaction_id: loanTxId,
                note: note.trim() || `Paid by ${participant.name}`,
              });
            }
          }
          onClose();
          return;
        }

        // Requirement 9: They Paid Full -> no selectedWalletId required; reuse Loan iouUseWallet pattern
        // Note: transactions.wallet_id is NOT NULL in schema, so pass wallets[0]?.id || '' with is_paid: false
        // (addTransaction only updates wallet balance when is_paid is true); debts.wallet_id stays undefined.
        const schemaBoundaryWalletId = wallets[0]?.id || '';
        let loanTxId: string | undefined;
        if (schemaBoundaryWalletId) {
          await onSave({
            amount: parsed,
            wallet_id: schemaBoundaryWalletId,
            category_id: selectedCategoryId || undefined,
            subcategory_id: selectedSubcategoryId || undefined,
            type: 'expense',
            currency,
            date: dateStr,
            time: timeStr,
            is_paid: false,
            tax_amount: parsedTax > 0 ? parsedTax : 0,
            note: note.trim()
              ? `${note.trim()} (Paid by ${namesLabel})`
              : `Paid by ${namesLabel}`,
            media_uri: mediaUri || undefined,
            repeat_frequency: repeatEnabled ? repeatFrequency : undefined,
            repeat_due_day: repeatEnabled ? repeatDueDay : undefined,
            repeat_end_type: repeatEnabled ? repeatEndType : undefined,
            repeat_end_occurrences:
              repeatEnabled && repeatEndType === 'after_occurrences'
                ? parseInt(repeatEndOccurrences, 10) || 12
                : undefined,
            repeat_end_date: repeatEnabled && repeatEndType === 'on_date' ? repeatEndDate : undefined,
            reminder_enabled: repeatEnabled ? reminderEnabled : undefined,
            repeat_paid_by: repeatEnabled ? 'borrowed_full' : undefined,
            repeat_split_participants:
              repeatEnabled && resolvedParticipants.length > 0
                ? JSON.stringify(resolvedParticipants.filter((p) => p.share > 0))
                : undefined,
          });
          loanTxId =
            isEditing && initialTransactionId
              ? initialTransactionId
              : getLastCreatedTransactionId() || undefined;
        }

        for (const participant of resolvedParticipants) {
          if (participant.share > 0) {
            await addDebt({
              type: 'borrowed',
              person_name: participant.name,
              amount: participant.share,
              currency,
              date: dateStr,
              wallet_id: undefined,
              origin_transaction_id: loanTxId,
              note: note.trim() || `Paid by ${participant.name}`,
            });
          }
        }
        onClose();
        return;
      }

      // Standard Expense / Income / Transfer
      const isStandardSettleWithTip =
        (formKind === 'income' || formKind === 'expense') &&
        settleIouEnabled &&
        selectedDebts.length > 0 &&
        hasTipSplit;

      await onSave({
        amount: isStandardSettleWithTip ? settlePortion : parsed,
        wallet_id: selectedWalletId,
        to_wallet_id: formKind === 'transfer' ? selectedToWalletId : undefined,
        category_id: formKind === 'transfer' ? undefined : selectedCategoryId || undefined,
        subcategory_id: formKind === 'transfer' ? undefined : selectedSubcategoryId || undefined,
        type: currentType,
        currency,
        date: dateStr,
        time: timeStr,
        is_paid: isPaid,
        tax_amount: parsedTax > 0 ? parsedTax : 0,
        note: note.trim() || undefined,
        media_uri: mediaUri || undefined,
        repeat_frequency: repeatEnabled ? repeatFrequency : undefined,
        repeat_due_day: repeatEnabled ? repeatDueDay : undefined,
        repeat_end_type: repeatEnabled ? repeatEndType : undefined,
        repeat_end_occurrences:
          repeatEnabled && repeatEndType === 'after_occurrences'
            ? parseInt(repeatEndOccurrences, 10) || 12
            : undefined,
        repeat_end_date: repeatEnabled && repeatEndType === 'on_date' ? repeatEndDate : undefined,
        reminder_enabled: repeatEnabled ? reminderEnabled : undefined,
        repeat_paid_by:
          repeatEnabled && formKind === 'expense' && expenseSource !== 'on_behalf_of'
            ? expenseSource
            : undefined,
        repeat_split_participants:
          repeatEnabled && formKind === 'expense' && splitEnabled && splitSummary.resolved.length > 0
            ? JSON.stringify(splitSummary.resolved.filter((p) => p.share > 0))
            : undefined,
      });

      if (formKind === 'expense' && splitEnabled && splitSummary.resolved.length > 0) {
        const originTxId =
          isEditing && initialTransactionId
            ? initialTransactionId
            : getLastCreatedTransactionId() || undefined;
        const splitNote = note.trim() ? `${note.trim()} (Split)` : 'Split expense';
        for (const participant of splitSummary.resolved) {
          if (participant.share > 0) {
            await addDebt({
              type: 'lent',
              person_name: participant.name,
              amount: participant.share,
              currency,
              date: dateStr,
              wallet_id: selectedWalletId,
              origin_transaction_id: originTxId,
              note: splitNote,
            });
            if (autoOffsetOnSave) {
              await offsetMutualDebts(participant.name, undefined, offsetTargetDebtIds.length > 0 ? offsetTargetDebtIds : undefined);
            }
          }
        }
      }

      if ((formKind === 'income' || formKind === 'expense') && settleIouEnabled && selectedDebts.length > 0) {
        const txId =
          isEditing && initialTransactionId
            ? initialTransactionId
            : getLastCreatedTransactionId() || undefined;
        let remPayment = isStandardSettleWithTip ? settlePortion : parsed;
        for (let i = 0; i < selectedDebts.length; i++) {
          const d = selectedDebts[i];
          const isLast = i === selectedDebts.length - 1;
          const dRem = Math.max(0, d.amount - (d.paid_amount || 0));
          const applyAmt = isLast ? remPayment : Math.min(remPayment, dRem);
          if (applyAmt > 0.009) {
            await recordDebtPayment(d.id, applyAmt, {
              recordExcessAsCredit: isLast ? recordExcessAsCredit : false,
              transactionId: txId,
              disableSpillover: true,
            });
            remPayment = Math.max(0, Math.round((remPayment - applyAmt) * 100) / 100);
          }
        }
        if (isStandardSettleWithTip && selectedWalletId) {
          const uniquePeople = Array.from(new Set(selectedDebts.map((d) => d.person_name.trim())));
          const tipCatId =
            currentType === 'income'
              ? categories.some((c) => c.id === 'cat-rewards')
                ? 'cat-rewards'
                : undefined
              : categories.some((c) => c.id === 'cat-gifts-expense')
                ? 'cat-gifts-expense'
                : undefined;
          await addTransaction({
            amount: tipSplitAmount,
            wallet_id: selectedWalletId,
            type: currentType,
            category_id: tipCatId,
            currency,
            date: dateStr,
            time: timeStr,
            is_paid: isPaid,
            tax_amount: 0,
            note: `Tip / Extra (${uniquePeople.join(', ')})`,
          });
        }
      }
      onClose();
    };

    const activeSettleDebts =
      formKind === 'loan' && iouAction === 'settle'
        ? selectedDebts
        : (formKind === 'income' || formKind === 'expense') && settleIouEnabled
          ? selectedDebts
          : [];

    if (activeSettleDebts.length > 0) {
      const lastDebt = activeSettleDebts[activeSettleDebts.length - 1];
      const unabsorbedExcess = Math.round((parsed - selectedDebtsRemainingTotal) * 100) / 100;
      if (unabsorbedExcess > 0.009) {
        const excessLabel = formatCurrency(unabsorbedExcess, lastDebt.currency || currency);
        const absorbedLabel = `This payment exceeds the selected loan(s) by ${excessLabel}.`;
        Alert.alert(
          'Payment Exceeds Loan',
          `${absorbedLabel} How should we record the extra ${excessLabel}?`,
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Tip / Extra (No Loan)',
              onPress: () => {
                performSave(false, unabsorbedExcess);
              },
            },
            {
              text:
                lastDebt.type === 'lent'
                  ? `Credit (I Owe ${lastDebt.person_name})`
                  : `Credit (${lastDebt.person_name} Owes Me)`,
              onPress: () => {
                performSave(true);
              },
            },
          ]
        );
        return;
      }
    }

    await performSave(false);
  };

  return {
    // Derived mode & state
    formKind,
    currentType,
    setCurrentType,
    isIouMode,
    setIsIouMode,
    iouAction,
    setIouAction,
    iouPersonName,
    setIouPersonName,
    iouUseWallet,
    setIouUseWallet,
    iouIncludeMyShare,
    setIouIncludeMyShare,
    iouMyShareStr,
    setIouMyShareStr,
    iouDueDate,
    setIouDueDate,
    iouDueCalendarVisible,
    setIouDueCalendarVisible,
    amountStr,
    setAmountStr,
    taxAmountStr,
    setTaxAmountStr,
    amountInputRef,
    taxInputRef,
    noteInputRef,
    categorySheetVisible,
    setCategorySheetVisible,
    typeDropdownVisible,
    setTypeDropdownVisible,
    activeSheet,
    setActiveSheet,
    expandedCategoryId,
    setExpandedCategoryId,
    moreExpanded,
    setMoreExpanded,
    selectedWalletId,
    setSelectedWalletId,
    selectedToWalletId,
    setSelectedToWalletId,
    selectedCategoryId,
    setSelectedCategoryId,
    selectedSubcategoryId,
    setSelectedSubcategoryId,
    lastExpenseCatId,
    setLastExpenseCatId,
    lastExpenseSubId,
    setLastExpenseSubId,
    lastIncomeCatId,
    setLastIncomeCatId,
    lastIncomeSubId,
    setLastIncomeSubId,
    quickSubModalVisible,
    setQuickSubModalVisible,
    newSubName,
    setNewSubName,
    note,
    setNote,
    currency,
    setCurrency,
    dateStr,
    setDateStr,
    timeStr,
    setTimeStr,
    isPaid,
    setIsPaid,
    mediaUri,
    setMediaUri,
    cameraVisible,
    setCameraVisible,
    cameraRef,
    splitEnabled,
    setSplitEnabled,
    expenseSource,
    setExpenseSource,
    onBehalfOfPerson,
    setOnBehalfOfPerson,
    peopleYouOwe: (() => {
      const map = new Map<string, { name: string; totalOwe: number }>();
      for (const d of openBorrowedDebts) {
        const name = (d.person_name || '').trim();
        if (!name) continue;
        const key = name.toLowerCase();
        const rem = Math.max(0, (d.amount || 0) - (d.paid_amount || 0));
        if (rem <= 0.009) continue;
        const cur = map.get(key);
        if (cur) {
          cur.totalOwe = Math.round((cur.totalOwe + rem) * 100) / 100;
        } else {
          map.set(key, { name, totalOwe: Math.round(rem * 100) / 100 });
        }
      }
      return Array.from(map.values()).sort((a, b) => b.totalOwe - a.totalOwe);
    })(),
    onBehalfOfSummary: (() => {
      const clean = onBehalfOfPerson.trim().toLowerCase();
      const parsed = parseCleanNumber(amountStr) || 0;
      const totalYouOwe = clean
        ? Math.round(
            openBorrowedDebts
              .filter((d) => d.person_name.trim().toLowerCase() === clean)
              .reduce((s, d) => s + Math.max(0, (d.amount || 0) - (d.paid_amount || 0)), 0) * 100
          ) / 100
        : 0;
      const offsetAmount = Math.min(parsed, totalYouOwe);
      const newLentAmount = Math.max(0, Math.round((parsed - offsetAmount) * 100) / 100);
      const remainingYouOwe = Math.max(0, Math.round((totalYouOwe - offsetAmount) * 100) / 100);
      return { totalYouOwe, offsetAmount, newLentAmount, remainingYouOwe };
    })(),
    splitIncludeMe,
    setSplitIncludeMe,
    splitPeople,
    setSplitPeople,
    splitPersonInput,
    setSplitPersonInput,
    settleIouEnabled,
    setSettleIouEnabled,
    selectedDebtId,
    setSelectedDebtId,
    selectedDebtIds,
    setSelectedDebtIds,
    toggleSelectedDebtId,
    selectedDebts,
    selectedDebtsRemainingTotal,
    settlementValidation,
    todayStr,
    yesterdayStr,
    displayDate,
    repeatEnabled,
    setRepeatEnabled,
    repeatFrequency,
    setRepeatFrequency,
    repeatDueDay,
    setRepeatDueDay,
    repeatEndType,
    setRepeatEndType,
    repeatEndOccurrences,
    setRepeatEndOccurrences,
    repeatEndDate,
    setRepeatEndDate,
    endCalendarVisible,
    setEndCalendarVisible,
    reminderEnabled,
    setReminderEnabled,
    calendarVisible,
    setCalendarVisible,
    clockVisible,
    setClockVisible,
    currencyPickerVisible,
    setCurrencyPickerVisible,
    contactPickerVisible,
    setContactPickerVisible,
    phoneContacts,
    loadingContacts,
    loadPhoneContactsInApp,
    handleSelectPhoneContact,
    autoOffsetOnSave,
    setAutoOffsetOnSave,
    offsetTargetDebtId,
    setOffsetTargetDebtId,
    offsetTargetDebtIds,
    setOffsetTargetDebtIds,
    toggleOffsetTargetDebtId,
    // Derived helpers
    activeCategories,
    selectedCategory,
    selectedSubcategory,
    selectedWallet,
    selectedToWallet,
    knownDebtPeople,
    splitSummary,
    openLentDebts,
    openBorrowedDebts,
    allOpenDebts,
    existingTxSettlements,
    existingLinkedDebts,
    // Handlers
    animateLayout,
    focusAmountInput,
    handleSelectCategory,
    handleSaveQuickSub,
    handlePickFromGallery,
    handleTakePhoto,
    handleCapturePhoto,
    handleAddSplitPerson,
    handlePickFromContacts,
    handleSave,
    undoTransactionDebtSettlements,
  };
}

export type TransactionFormState = ReturnType<typeof useTransactionForm>;
