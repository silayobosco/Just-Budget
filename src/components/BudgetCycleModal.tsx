import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  TextInput,
  ScrollView,
  Alert,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { BudgetCycle, CycleMode, CycleBalanceMode, CycleTargetMode } from '../types';
import { useBudget } from '../context/BudgetContext';
import { M3Shape, M3Elevation } from '../theme';
import { getRegularCycleDates, formatCycleDateRange, formatCurrency, formatTypingNumber, parseCleanNumber } from '../utils/format';
import { DateRangePickerModal } from './DateRangePickerModal';
import { CycleStartDayCalendar } from './CycleStartDayCalendar';

interface BudgetCycleModalProps {
  visible: boolean;
  baseCurrency?: string;
  theme: any;
  onClose: () => void;
  onOpenDateRangePicker?: () => void;
}

export const BudgetCycleModal: React.FC<BudgetCycleModalProps> = ({
  visible,
  theme,
  onClose,
  onOpenDateRangePicker,
}) => {
  const {
    currentCycle,
    allCycles,
    settings,
    updateBudgetCycle,
    updateSettings,
    deleteBudgetCycle,
    setActiveBudgetCycle,
    setSelectedCalendarDate,
  } = useBudget();

  const isDarkMode = settings.theme_mode === 'dark';
  const curr = settings.base_currency;

  // Active Tab: 'regular' | 'custom'
  const [activeTab, setActiveTab] = useState<CycleMode>('regular');

  // REGULAR CALENDAR STATE
  const [balanceMode, setBalanceMode] = useState<CycleBalanceMode>('accumulated');
  const [targetMode, setTargetMode] = useState<CycleTargetMode>('inherit');
  const [startDay, setStartDay] = useState<string>('1');
  const [regBudget, setRegBudget] = useState<string>('');
  const [regIncome, setRegIncome] = useState<string>('');
  const [defaultBudget, setDefaultBudget] = useState<string>('');
  const [defaultIncome, setDefaultIncome] = useState<string>('');

  // CUSTOM PERIODS STATE
  const [selectedCycleId, setSelectedCycleId] = useState<string | null>(null);
  const [customName, setCustomName] = useState<string>('');
  const [customStart, setCustomStart] = useState<string>('');
  const [customEnd, setCustomEnd] = useState<string>('');
  const [customTargetMode, setCustomTargetMode] = useState<'inherit' | 'custom'>('inherit');
  const [customBudget, setCustomBudget] = useState<string>('');
  const [customIncome, setCustomIncome] = useState<string>('');
  const [isRangePickerOpen, setIsRangePickerOpen] = useState<boolean>(false);
  const [editingCycleForRange, setEditingCycleForRange] = useState<BudgetCycle | null>(null);

  // Synchronize state when modal opens
  useEffect(() => {
    if (visible) {
      setActiveTab(settings.cycle_mode || 'regular');
      setBalanceMode(settings.cycle_balance_mode || 'accumulated');
      setTargetMode(settings.cycle_target_mode || 'inherit');
      setStartDay(settings.cycle_month_start_day ? settings.cycle_month_start_day.toString() : '1');
      setDefaultBudget(settings.cycle_default_budget ? formatTypingNumber(settings.cycle_default_budget.toString()) : '2,000');
      setDefaultIncome(settings.cycle_default_income ? formatTypingNumber(settings.cycle_default_income.toString()) : '2,500');

      if (currentCycle) {
        setRegBudget(currentCycle.target_budget ? formatTypingNumber(currentCycle.target_budget.toString()) : '');
        setRegIncome(currentCycle.target_income ? formatTypingNumber(currentCycle.target_income.toString()) : '');
        setSelectedCycleId(currentCycle.id);
        setCustomName(currentCycle.name);
        setCustomStart(currentCycle.start_date);
        setCustomEnd(currentCycle.end_date);
        const hasCustomTargets =
          (currentCycle.target_budget !== undefined && currentCycle.target_budget !== settings.cycle_default_budget) ||
          (currentCycle.target_income !== undefined && currentCycle.target_income !== settings.cycle_default_income);
        setCustomTargetMode(hasCustomTargets ? 'custom' : 'inherit');
        setCustomBudget(currentCycle.target_budget ? formatTypingNumber(currentCycle.target_budget.toString()) : '');
        setCustomIncome(currentCycle.target_income ? formatTypingNumber(currentCycle.target_income.toString()) : '');
      }
    }
  }, [visible, settings, currentCycle]);

  // Custom cycles only (filter out regular calendar records)
  const customCycles = useMemo(() => {
    return allCycles.filter((c) => !c.id.startsWith('cycle-reg-'));
  }, [allCycles]);

  // Save Regular Calendar Settings
  const handleSaveRegular = async () => {
    const dayNum = parseInt(startDay, 10);
    const validDay = isNaN(dayNum) ? 1 : Math.min(31, Math.max(1, dayNum));

    const defBudgetNum = parseCleanNumber(defaultBudget);
    const defIncomeNum = parseCleanNumber(defaultIncome);
    const thisBudgetNum = parseCleanNumber(regBudget);
    const thisIncomeNum = parseCleanNumber(regIncome);

    const targetB = targetMode === 'inherit'
      ? (defBudgetNum > 0 ? defBudgetNum : undefined)
      : (thisBudgetNum > 0 ? thisBudgetNum : undefined);

    const targetI = targetMode === 'inherit'
      ? (defIncomeNum > 0 ? defIncomeNum : undefined)
      : (thisIncomeNum > 0 ? thisIncomeNum : undefined);

    // Save app settings
    await updateSettings({
      cycle_mode: 'regular',
      cycle_balance_mode: balanceMode,
      cycle_target_mode: targetMode,
      cycle_month_start_day: validDay,
      cycle_default_budget: !isNaN(defBudgetNum) ? defBudgetNum : undefined,
      cycle_default_income: !isNaN(defIncomeNum) ? defIncomeNum : undefined,
    });

    // Update active cycle to match regular calculated dates preserving active month
    let refD: Date | undefined;
    if (currentCycle?.start_date) {
      const [cy, cm] = currentCycle.start_date.split('-').map(Number);
      refD = new Date(cy, cm - 1, validDay);
    }
    const regDates = getRegularCycleDates(validDay, refD);
    await updateBudgetCycle({
      id: currentCycle?.id,
      name: regDates.name,
      start_date: regDates.startDate,
      end_date: regDates.endDate,
      target_budget: targetB,
      target_income: targetI,
    });

    onClose();
  };

  // Select a custom period to view/edit
  const handleSelectCustomCycle = (cycle: BudgetCycle) => {
    setSelectedCycleId(cycle.id);
    setCustomName(cycle.name);
    setCustomStart(cycle.start_date);
    setCustomEnd(cycle.end_date);
    const hasCustomTargets =
      (cycle.target_budget !== undefined && cycle.target_budget !== settings.cycle_default_budget) ||
      (cycle.target_income !== undefined && cycle.target_income !== settings.cycle_default_income);
    setCustomTargetMode(hasCustomTargets ? 'custom' : 'inherit');
    setCustomBudget(cycle.target_budget ? formatTypingNumber(cycle.target_budget.toString()) : '');
    setCustomIncome(cycle.target_income ? formatTypingNumber(cycle.target_income.toString()) : '');
  };

  // Start creating a new custom period
  const handleStartNewCustomPeriod = () => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const todayStr = `${y}-${m}-${d}`;

    setSelectedCycleId(null);
    setCustomName('New Custom Period');
    setCustomStart(todayStr);
    setCustomEnd(todayStr);
    setCustomTargetMode('inherit');
    setCustomBudget(settings.cycle_default_budget ? formatTypingNumber(settings.cycle_default_budget.toString()) : '2,000');
    setCustomIncome(settings.cycle_default_income ? formatTypingNumber(settings.cycle_default_income.toString()) : '2,500');
    setIsRangePickerOpen(true);
  };

  // Save Custom Period
  const handleSaveCustom = async (setAsActive = true) => {
    if (!customName.trim() || !customStart.trim() || !customEnd.trim()) {
      Alert.alert('Incomplete Fields', 'Please specify a name and valid start & end dates.');
      return;
    }

    const bNum = customTargetMode === 'inherit'
      ? (settings.cycle_default_budget ?? 2000)
      : parseCleanNumber(customBudget);

    const iNum = customTargetMode === 'inherit'
      ? (settings.cycle_default_income ?? 2500)
      : parseCleanNumber(customIncome);

    await updateSettings({
      cycle_mode: 'custom',
    });

    await updateBudgetCycle({
      id: selectedCycleId || undefined,
      name: customName.trim(),
      start_date: customStart.trim(),
      end_date: customEnd.trim(),
      target_budget: !isNaN(bNum) ? bNum : undefined,
      target_income: !isNaN(iNum) ? iNum : undefined,
    });

    if (setAsActive && selectedCycleId) {
      await setActiveBudgetCycle(selectedCycleId);
    }

    onClose();
  };

  // Delete Custom Period
  const handleDeleteCustom = async () => {
    if (!selectedCycleId) return;
    if (allCycles.length <= 1) {
      Alert.alert('Cannot Delete', 'You must have at least one active budget cycle.');
      return;
    }
    Alert.alert(
      'Delete Period',
      `Are you sure you want to delete "${customName}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            await deleteBudgetCycle(selectedCycleId);
            onClose();
          },
        },
      ]
    );
  };

  if (!visible && !isRangePickerOpen) return null;

  return (
    <>
      <Modal visible={visible && !isRangePickerOpen} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <View style={[styles.modalBox, { backgroundColor: theme.surface }]}>
          {/* Header */}
          <View style={styles.modalHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <MaterialCommunityIcons name="calendar-sync" size={22} color={theme.primary} />
              <Text style={[styles.modalTitle, { color: theme.onSurface }]}>Cycle & Budget Manager</Text>
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <MaterialCommunityIcons name="close" size={22} color={theme.onSurface} />
            </TouchableOpacity>
          </View>

          {/* MAIN SEGMENTED MODE SELECTOR */}
          <View style={[styles.tabBar, { backgroundColor: theme.surfaceVariant }]}>
            <TouchableOpacity
              style={[styles.tabBtn, activeTab === 'regular' && { backgroundColor: theme.primaryContainer }]}
              onPress={() => setActiveTab('regular')}
              activeOpacity={0.8}
            >
              <MaterialCommunityIcons
                name="calendar-month"
                size={16}
                color={activeTab === 'regular' ? theme.onPrimaryContainer : theme.onSurfaceVariant}
              />
              <Text
                style={[
                  styles.tabBtnText,
                  { color: activeTab === 'regular' ? theme.onPrimaryContainer : theme.onSurfaceVariant },
                  activeTab === 'regular' && { fontWeight: '700' },
                ]}
              >
                Regular Calendar
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.tabBtn, activeTab === 'custom' && { backgroundColor: theme.primaryContainer }]}
              onPress={() => setActiveTab('custom')}
              activeOpacity={0.8}
            >
              <MaterialCommunityIcons
                name="calendar-range"
                size={16}
                color={activeTab === 'custom' ? theme.onPrimaryContainer : theme.onSurfaceVariant}
              />
              <Text
                style={[
                  styles.tabBtnText,
                  { color: activeTab === 'custom' ? theme.onPrimaryContainer : theme.onSurfaceVariant },
                  activeTab === 'custom' && { fontWeight: '700' },
                ]}
              >
                Custom Periods
              </Text>
            </TouchableOpacity>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.scrollBody}
          >
            {/* OPTION 1: REGULAR CALENDAR FORM */}
            {activeTab === 'regular' && (
              <View style={styles.sectionContainer}>
                {/* 1A. Balance Mode: Accumulated vs Monthly */}
                <View style={styles.groupCard}>
                  <Text style={[styles.groupTitle, { color: theme.onSurface }]}>Balance Mode</Text>
                  <View style={[styles.toggleRow, { backgroundColor: theme.pillBg }]}>
                    <TouchableOpacity
                      style={[styles.toggleBtn, balanceMode === 'accumulated' && { backgroundColor: theme.primary }]}
                      onPress={() => setBalanceMode('accumulated')}
                      activeOpacity={0.8}
                    >
                      <Text
                        style={[
                          styles.toggleBtnText,
                          { color: balanceMode === 'accumulated' ? theme.onPrimary : theme.onSurfaceVariant },
                        ]}
                      >
                        Accumulated (Rollover)
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.toggleBtn, balanceMode === 'monthly' && { backgroundColor: theme.primary }]}
                      onPress={() => setBalanceMode('monthly')}
                      activeOpacity={0.8}
                    >
                      <Text
                        style={[
                          styles.toggleBtnText,
                          { color: balanceMode === 'monthly' ? theme.onPrimary : theme.onSurfaceVariant },
                        ]}
                      >
                        Monthly (Fresh)
                      </Text>
                    </TouchableOpacity>
                  </View>
                  <Text style={[styles.subHint, { color: theme.onSurfaceVariant }]}>
                    {balanceMode === 'accumulated'
                      ? 'Carries forward unspent savings or overspending deficit into this cycle.'
                      : 'Calculates available daily funds strictly within this month’s cycle budget.'}
                  </Text>
                </View>

                {/* 1B. Budget & Target: Inherit vs Monthly */}
                <View style={styles.groupCard}>
                  <Text style={[styles.groupTitle, { color: theme.onSurface }]}>Budget & Income Targets</Text>
                  <View style={[styles.toggleRow, { backgroundColor: theme.pillBg }]}>
                    <TouchableOpacity
                      style={[styles.toggleBtn, targetMode === 'inherit' && { backgroundColor: theme.primary }]}
                      onPress={() => setTargetMode('inherit')}
                      activeOpacity={0.8}
                    >
                      <Text
                        style={[
                          styles.toggleBtnText,
                          { color: targetMode === 'inherit' ? theme.onPrimary : theme.onSurfaceVariant },
                        ]}
                      >
                        Inherit Defaults
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.toggleBtn, targetMode === 'monthly' && { backgroundColor: theme.primary }]}
                      onPress={() => setTargetMode('monthly')}
                      activeOpacity={0.8}
                    >
                      <Text
                        style={[
                          styles.toggleBtnText,
                          { color: targetMode === 'monthly' ? theme.onPrimary : theme.onSurfaceVariant },
                        ]}
                      >
                        Monthly Custom
                      </Text>
                    </TouchableOpacity>
                  </View>

                  {targetMode === 'inherit' ? (
                    <View style={styles.inputsRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.inputLabel, { color: theme.onSurfaceVariant }]}>
                          Default Budget Cap ({curr})
                        </Text>
                        <TextInput
                          style={[styles.input, { backgroundColor: theme.pillBg, color: theme.onSurface }]}
                          placeholder="e.g. 2000"
                          placeholderTextColor={theme.onSurfaceVariant}
                          keyboardType="decimal-pad"
                          value={defaultBudget}
                          onChangeText={(t) => setDefaultBudget(formatTypingNumber(t))}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.inputLabel, { color: theme.onSurfaceVariant }]}>
                          Default Income Goal ({curr})
                        </Text>
                        <TextInput
                          style={[styles.input, { backgroundColor: theme.pillBg, color: theme.onSurface }]}
                          placeholder="e.g. 2,500"
                          placeholderTextColor={theme.onSurfaceVariant}
                          keyboardType="decimal-pad"
                          value={defaultIncome}
                          onChangeText={(t) => setDefaultIncome(formatTypingNumber(t))}
                        />
                      </View>
                    </View>
                  ) : (
                    <View style={styles.inputsRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.inputLabel, { color: theme.onSurfaceVariant }]}>
                          This Month Cap ({curr})
                        </Text>
                        <TextInput
                          style={[styles.input, { backgroundColor: theme.pillBg, color: theme.onSurface }]}
                          placeholder="e.g. 2,000"
                          placeholderTextColor={theme.onSurfaceVariant}
                          keyboardType="decimal-pad"
                          value={regBudget}
                          onChangeText={(t) => setRegBudget(formatTypingNumber(t))}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.inputLabel, { color: theme.onSurfaceVariant }]}>
                          This Month Goal ({curr})
                        </Text>
                        <TextInput
                          style={[styles.input, { backgroundColor: theme.pillBg, color: theme.onSurface }]}
                          placeholder="e.g. 2,500"
                          placeholderTextColor={theme.onSurfaceVariant}
                          keyboardType="decimal-pad"
                          value={regIncome}
                          onChangeText={(t) => setRegIncome(formatTypingNumber(t))}
                        />
                      </View>
                    </View>
                  )}
                  <Text style={[styles.subHint, { color: theme.onSurfaceVariant }]}>
                    {targetMode === 'inherit'
                      ? 'Every regular month automatically inherits these baseline numbers.'
                      : 'Set custom targets specifically for this month.'}
                  </Text>
                </View>

                {/* 1C. Calendar Settings: Month Start Date */}
                <View style={styles.groupCard}>
                  <Text style={[styles.groupTitle, { color: theme.onSurface }]}>Calendar Settings</Text>
                  <Text style={[styles.inputLabel, { color: theme.onSurfaceVariant, marginBottom: 8 }]}>
                    Month Start Day (Select on Calendar)
                  </Text>
                  <CycleStartDayCalendar
                    selectedDay={parseInt(startDay, 10) || 1}
                    onSelectDay={(day) => setStartDay(day.toString())}
                    theme={theme}
                    isDarkMode={isDarkMode}
                  />
                </View>

                {/* 1D. Saved & Past Cycles (Edit start/end dates or delete stale cycles) */}
                {allCycles.length > 0 && (
                  <View style={styles.groupCard}>
                    <Text style={[styles.groupTitle, { color: theme.onSurface }]}>Saved & Past Cycles</Text>
                    <Text style={[styles.subHint, { color: theme.onSurfaceVariant, marginBottom: 8 }]}>
                      Adjust start/end dates of any cycle to fix gaps between periods.
                    </Text>
                    <View style={{ gap: 8 }}>
                      {[...allCycles]
                        .sort((a, b) => b.start_date.localeCompare(a.start_date))
                        .map((c) => {
                          const isCur = c.id === currentCycle?.id;
                          return (
                            <View
                              key={c.id}
                              style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                paddingHorizontal: 12,
                                paddingVertical: 10,
                                borderRadius: M3Shape.medium,
                                backgroundColor: isCur ? theme.primaryContainer : theme.pillBg,
                                borderWidth: 1,
                                borderColor: isCur ? theme.primary : theme.divider,
                                gap: 8,
                              }}
                            >
                              <View style={{ flex: 1, gap: 2 }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                  <Text
                                    style={{
                                      fontSize: 13,
                                      fontWeight: '700',
                                      color: isCur ? theme.onPrimaryContainer : theme.onSurface,
                                    }}
                                    numberOfLines={1}
                                  >
                                    {c.name}
                                  </Text>
                                  {isCur && (
                                    <View style={{ paddingHorizontal: 6, paddingVertical: 1, borderRadius: 8, backgroundColor: theme.primary }}>
                                      <Text style={{ fontSize: 10, fontWeight: '800', color: theme.onPrimary }}>Active</Text>
                                    </View>
                                  )}
                                </View>
                                <Text
                                  style={{
                                    fontSize: 11.5,
                                    color: isCur ? theme.onPrimaryContainer : theme.onSurfaceVariant,
                                  }}
                                >
                                  {c.start_date} → {c.end_date}
                                </Text>
                              </View>
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                <TouchableOpacity
                                  style={{
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    gap: 4,
                                    paddingHorizontal: 10,
                                    paddingVertical: 6,
                                    borderRadius: M3Shape.full,
                                    backgroundColor: theme.surface,
                                    borderWidth: 1,
                                    borderColor: theme.divider,
                                  }}
                                  onPress={() => setEditingCycleForRange(c)}
                                  activeOpacity={0.75}
                                  accessibilityLabel={`Edit dates for ${c.name}`}
                                >
                                  <MaterialCommunityIcons name="calendar-edit" size={14} color={theme.primary} />
                                  <Text style={{ fontSize: 11.5, fontWeight: '700', color: theme.primary }}>Edit</Text>
                                </TouchableOpacity>
                                {!isCur && allCycles.length > 1 && (
                                  <TouchableOpacity
                                    style={{
                                      padding: 6,
                                      borderRadius: M3Shape.full,
                                      backgroundColor: theme.errorContainer,
                                    }}
                                    onPress={() => {
                                      Alert.alert(
                                        'Delete Cycle?',
                                        `Remove "${c.name}" (${c.start_date} → ${c.end_date})? Your transactions will not be deleted.`,
                                        [
                                          { text: 'Cancel', style: 'cancel' },
                                          {
                                            text: 'Delete',
                                            style: 'destructive',
                                            onPress: async () => {
                                              await deleteBudgetCycle(c.id);
                                            },
                                          },
                                        ]
                                      );
                                    }}
                                    activeOpacity={0.75}
                                    accessibilityLabel={`Delete cycle ${c.name}`}
                                  >
                                    <MaterialCommunityIcons name="trash-can-outline" size={14} color={theme.onErrorContainer} />
                                  </TouchableOpacity>
                                )}
                              </View>
                            </View>
                          );
                        })}
                    </View>
                  </View>
                )}
              </View>
            )}

            {/* OPTION 2: CUSTOM ARBITRARY PERIODS */}
            {activeTab === 'custom' && (
              <View style={styles.sectionContainer}>
                {/* List of Periods */}
                <View style={styles.groupCard}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.groupTitle, { color: theme.onSurface }]}>Existing Periods</Text>
                    <TouchableOpacity
                      style={[styles.addPeriodBtn, { backgroundColor: theme.primaryContainer }]}
                      onPress={handleStartNewCustomPeriod}
                    >
                      <MaterialCommunityIcons name="plus" size={16} color={theme.onPrimaryContainer} />
                      <Text style={[styles.addPeriodBtnText, { color: theme.onPrimaryContainer }]}>
                        Add Period
                      </Text>
                    </TouchableOpacity>
                  </View>

                  <View style={styles.periodPillList}>
                    {customCycles.length === 0 ? (
                      <Text style={[styles.subHint, { color: theme.onSurfaceVariant }]}>
                        No custom periods created yet. Tap "+ Add Period" above to create one.
                      </Text>
                    ) : (
                      customCycles.map((c) => {
                        const isSelected = selectedCycleId === c.id;
                        return (
                          <TouchableOpacity
                            key={c.id}
                            style={[
                              styles.periodPill,
                              {
                                backgroundColor: isSelected ? theme.primary : theme.pillBg,
                                borderColor: c.is_active ? theme.primary : 'transparent',
                              },
                            ]}
                            onPress={() => handleSelectCustomCycle(c)}
                          >
                            <Text
                              style={[
                                styles.periodPillText,
                                { color: isSelected ? theme.onPrimary : theme.onSurface },
                                c.is_active && { fontWeight: '800' },
                              ]}
                              numberOfLines={1}
                            >
                              {c.name} {c.is_active ? '★' : ''}
                            </Text>
                          </TouchableOpacity>
                        );
                      })
                    )}
                  </View>
                </View>

                {/* Edit Selected / New Custom Period */}
                <View style={styles.groupCard}>
                  <Text style={[styles.groupTitle, { color: theme.onSurface }]}>
                    {selectedCycleId ? 'Edit Selected Period' : 'New Custom Period'}
                  </Text>

                  <Text style={[styles.inputLabel, { color: theme.onSurfaceVariant }]}>Period Name</Text>
                  <TextInput
                    style={[styles.input, { backgroundColor: theme.pillBg, color: theme.onSurface }]}
                    placeholder="e.g. 27 Oct – 28 Nov 26"
                    placeholderTextColor={theme.onSurfaceVariant}
                    value={customName}
                    onChangeText={setCustomName}
                  />

                  <Text style={[styles.inputLabel, { color: theme.onSurfaceVariant, marginTop: 8 }]}>
                    PERIOD DATES (CALENDAR RANGE)
                  </Text>
                  <TouchableOpacity
                    style={[
                      styles.dateRangeCard,
                      {
                        backgroundColor: theme.pillBg,
                        borderColor: isDarkMode ? 'rgba(255, 255, 255, 0.12)' : theme.divider,
                      },
                    ]}
                    onPress={() => setIsRangePickerOpen(true)}
                    activeOpacity={0.7}
                  >
                    <View style={styles.dateRangeLeft}>
                      <View style={[styles.dateRangeIconWrap, { backgroundColor: theme.primaryContainer }]}>
                        <MaterialCommunityIcons name="calendar-range" size={20} color={theme.primary} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.dateRangeRangeText, { color: theme.onSurface }]}>
                          {customStart && customEnd ? formatCycleDateRange(customStart, customEnd) : 'Tap to select date range'}
                        </Text>
                        <Text style={[styles.dateRangeSubText, { color: theme.onSurfaceVariant }]}>
                          {customStart && customEnd ? `${customStart} to ${customEnd}` : 'Select start and end dates on calendar'}
                        </Text>
                      </View>
                    </View>
                    <View style={[styles.changeDatesBadge, { backgroundColor: theme.primaryContainer }]}>
                      <Text style={[styles.changeDatesBadgeText, { color: theme.onPrimaryContainer }]}>
                        Pick Dates
                      </Text>
                    </View>
                  </TouchableOpacity>

                  {/* Budget & Target: Inherit vs Custom */}
                  <Text style={[styles.groupTitle, { color: theme.onSurface, marginTop: 10 }]}>
                    Budget & Target
                  </Text>
                  <View style={[styles.toggleRow, { backgroundColor: theme.pillBg }]}>
                    <TouchableOpacity
                      style={[styles.toggleBtn, customTargetMode === 'inherit' && { backgroundColor: theme.primary }]}
                      onPress={() => setCustomTargetMode('inherit')}
                      activeOpacity={0.8}
                    >
                      <Text
                        style={[
                          styles.toggleBtnText,
                          { color: customTargetMode === 'inherit' ? theme.onPrimary : theme.onSurfaceVariant },
                        ]}
                      >
                        Inherit Defaults
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.toggleBtn, customTargetMode === 'custom' && { backgroundColor: theme.primary }]}
                      onPress={() => setCustomTargetMode('custom')}
                      activeOpacity={0.8}
                    >
                      <Text
                        style={[
                          styles.toggleBtnText,
                          { color: customTargetMode === 'custom' ? theme.onPrimary : theme.onSurfaceVariant },
                        ]}
                      >
                        Custom Targets
                      </Text>
                    </TouchableOpacity>
                  </View>

                  {customTargetMode === 'inherit' ? (
                    <View style={[styles.inheritInfoCard, { backgroundColor: theme.pillBg }]}>
                      <MaterialCommunityIcons name="shield-sync-outline" size={18} color={theme.primary} />
                      <Text style={[styles.inheritInfoText, { color: theme.onSurfaceVariant }]}>
                        Inherits default budget ({formatCurrency(settings.cycle_default_budget || 2000, curr)}) and income goal ({formatCurrency(settings.cycle_default_income || 2500, curr)}).
                      </Text>
                    </View>
                  ) : (
                    <View style={styles.inputsRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.inputLabel, { color: theme.onSurfaceVariant }]}>
                          Budget Cap ({curr})
                        </Text>
                        <TextInput
                          style={[styles.input, { backgroundColor: theme.pillBg, color: theme.onSurface }]}
                          placeholder="e.g. 2000"
                          placeholderTextColor={theme.onSurfaceVariant}
                          keyboardType="decimal-pad"
                          value={customBudget}
                          onChangeText={(t) => setCustomBudget(formatTypingNumber(t))}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.inputLabel, { color: theme.onSurfaceVariant }]}>
                          Income Goal ({curr})
                        </Text>
                        <TextInput
                          style={[styles.input, { backgroundColor: theme.pillBg, color: theme.onSurface }]}
                          placeholder="e.g. 2,500"
                          placeholderTextColor={theme.onSurfaceVariant}
                          keyboardType="decimal-pad"
                          value={customIncome}
                          onChangeText={(t) => setCustomIncome(formatTypingNumber(t))}
                        />
                      </View>
                    </View>
                  )}

                  {selectedCycleId && allCycles.length > 1 && (
                    <TouchableOpacity
                      style={[styles.deleteBtn, { backgroundColor: isDarkMode ? 'rgba(239, 68, 68, 0.2)' : '#FEE2E2' }]}
                      onPress={handleDeleteCustom}
                    >
                      <MaterialCommunityIcons name="trash-can-outline" size={16} color={theme.error} />
                      <Text style={[styles.deleteBtnText, { color: theme.error }]}>Delete This Period</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            )}
          </ScrollView>

          {/* Footer Action Buttons */}
          <View style={styles.modalBtnRow}>
            <TouchableOpacity style={[styles.cancelBtn, { backgroundColor: theme.pillBg }]} onPress={onClose}>
              <Text style={[styles.btnText, { color: theme.onSurface }]}>Cancel</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.saveBtn, { backgroundColor: theme.primary }]}
              onPress={activeTab === 'regular' ? handleSaveRegular : () => handleSaveCustom(true)}
            >
              <Text style={[styles.btnText, { color: theme.onPrimary }]}>
                {activeTab === 'regular' ? 'Apply Regular Calendar' : 'Save & Set Active'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>

    <DateRangePickerModal
      visible={isRangePickerOpen || Boolean(editingCycleForRange)}
      initialStartDate={editingCycleForRange ? editingCycleForRange.start_date : customStart}
      initialEndDate={editingCycleForRange ? editingCycleForRange.end_date : customEnd}
      onClose={() => {
        setIsRangePickerOpen(false);
        setEditingCycleForRange(null);
      }}
      onSave={async (newStart, newEnd) => {
        if (editingCycleForRange) {
          await updateBudgetCycle({
            id: editingCycleForRange.id,
            name: formatCycleDateRange(newStart, newEnd),
            start_date: newStart,
            end_date: newEnd,
            target_budget: editingCycleForRange.target_budget,
            target_income: editingCycleForRange.target_income,
          });
          setEditingCycleForRange(null);
          return;
        }
        setCustomStart(newStart);
        setCustomEnd(newEnd);
        if (!customName || customName === 'New Custom Period' || customName.includes('–')) {
          setCustomName(formatCycleDateRange(newStart, newEnd));
        }
        setIsRangePickerOpen(false);
      }}
    />
  </>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalBox: {
    width: '100%',
    maxWidth: 440,
    maxHeight: '90%',
    borderRadius: M3Shape.extraLarge,
    padding: 18,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  tabBar: {
    flexDirection: 'row',
    borderRadius: M3Shape.full,
    padding: 3,
    marginBottom: 12,
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: M3Shape.full,
  },
  tabBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
  scrollBody: {
    paddingBottom: 8,
  },
  sectionContainer: {
    gap: 12,
  },
  groupCard: {
    gap: 6,
  },
  groupTitle: {
    fontSize: 13,
    fontWeight: '700',
    marginTop: 2,
  },
  toggleRow: {
    flexDirection: 'row',
    borderRadius: M3Shape.full,
    padding: 2,
    marginTop: 2,
  },
  toggleBtn: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: M3Shape.full,
    alignItems: 'center',
  },
  toggleBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  subHint: {
    fontSize: 11,
    lineHeight: 15,
    marginTop: 2,
    paddingHorizontal: 4,
  },
  inputsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  inputLabel: {
    fontSize: 11,
    fontWeight: '700',
    marginTop: 2,
  },
  input: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: M3Shape.medium,
    fontSize: 13,
    marginTop: 2,
  },
  startDayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 4,
  },
  startDayInput: {
    width: 60,
    textAlign: 'center',
    paddingVertical: 8,
    borderRadius: M3Shape.medium,
    fontSize: 16,
    fontWeight: '800',
  },
  previewContainer: {
    flex: 1,
    justifyContent: 'center',
  },
  previewLabel: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  previewValue: {
    fontSize: 13,
    fontWeight: '800',
    marginTop: 1,
  },
  previewSub: {
    fontSize: 10,
    marginTop: 1,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  addPeriodBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: M3Shape.full,
  },
  addPeriodBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  periodPillList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 6,
  },
  periodPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: M3Shape.full,
    borderWidth: 1.5,
  },
  periodPillText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  rangePickerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: M3Shape.medium,
    marginTop: 4,
  },
  rangePickerBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: M3Shape.medium,
    marginTop: 6,
  },
  deleteBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  modalBtnRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 12,
    paddingTop: 8,
  },
  cancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: M3Shape.full,
  },
  saveBtn: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: M3Shape.full,
  },
  btnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  dateRangeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: M3Shape.medium,
    borderWidth: 1,
    marginTop: 4,
  },
  dateRangeLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  dateRangeIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateRangeRangeText: {
    fontSize: 13,
    fontWeight: '700',
  },
  dateRangeSubText: {
    fontSize: 11,
    marginTop: 1,
  },
  changeDatesBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: M3Shape.full,
    marginLeft: 8,
  },
  changeDatesBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  regularCyclesContainer: {
    gap: 8,
    marginTop: 4,
  },
  regularCycleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: M3Shape.large,
    borderWidth: 1.5,
  },
  regularCycleRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 8,
  },
  regularCycleRowTitle: {
    fontSize: 13,
  },
  regularCycleRowSub: {
    fontSize: 10.5,
    marginTop: 2,
  },
  activeBadgePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: M3Shape.full,
  },
  activeBadgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
  inheritInfoCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: M3Shape.medium,
    marginTop: 8,
  },
  inheritInfoText: {
    fontSize: 12,
    flex: 1,
    lineHeight: 17,
  },
});
