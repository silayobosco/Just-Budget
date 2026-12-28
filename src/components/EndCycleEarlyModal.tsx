import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { BudgetCycle } from '../types';
import { useBudget } from '../context/BudgetContext';
import { lightTheme, darkTheme, M3Shape } from '../theme';
import { formatCycleDateRange, getRegularCycleDates } from '../utils/format';
import { DateRangePickerModal } from './DateRangePickerModal';

interface EndCycleEarlyModalProps {
  visible: boolean;
  cycle: BudgetCycle | null;
  onClose: () => void;
}

type DurationPreset = '1m' | '2w' | '30d' | 'custom';

const toYMD = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const getOrdinal = (n: number) => {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};

const formatShortLabel = (ymd: string) => {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(y, m - 1, d, 12, 0, 0);
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

const computeDefaultEndDate = (startYmd: string, preset: DurationPreset): string => {
  const [y, m, d] = startYmd.split('-').map(Number);
  if (preset === '2w') {
    const dt = new Date(y, m - 1, d + 13, 12, 0, 0);
    return toYMD(dt);
  }
  if (preset === '30d') {
    const dt = new Date(y, m - 1, d + 29, 12, 0, 0);
    return toYMD(dt);
  }
  // Default '1m': same day next month minus 1 day
  const dt = new Date(y, m, d, 12, 0, 0);
  dt.setDate(dt.getDate() - 1);
  return toYMD(dt);
};

export const EndCycleEarlyModal: React.FC<EndCycleEarlyModalProps> = ({
  visible,
  cycle,
  onClose,
}) => {
  const { settings, endCurrentCycleEarly } = useBudget();
  const insets = useSafeAreaInsets();
  const bottomInset = Math.max(insets.bottom, Platform.OS === 'android' ? 20 : 16);
  const isDarkMode = settings.theme_mode === 'dark';
  const theme = isDarkMode ? darkTheme : lightTheme;

  const { todayStr, yesterdayStr, tomorrowStr } = useMemo(() => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0);
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    return {
      todayStr: toYMD(today),
      yesterdayStr: toYMD(yesterday),
      tomorrowStr: toYMD(tomorrow),
    };
  }, []);

  const canEndYesterday = Boolean(cycle && yesterdayStr >= cycle.start_date);

  const [cutoff, setCutoff] = useState<'today' | 'yesterday'>('today');
  const [regularBehavior, setRegularBehavior] = useState<'custom' | 'shift_start_day'>('shift_start_day');
  const [durationPreset, setDurationPreset] = useState<DurationPreset>('30d');
  const [customEndDate, setCustomEndDate] = useState<string>('');
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleClose = () => {
    setCutoff('today');
    setRegularBehavior('shift_start_day');
    setDurationPreset('30d');
    setCustomEndDate('');
    setIsPickerOpen(false);
    setIsSubmitting(false);
    onClose();
  };

  const effectiveCutoff: 'today' | 'yesterday' =
    cutoff === 'yesterday' && canEndYesterday ? 'yesterday' : 'today';

  const closedEndDate = effectiveCutoff === 'today' ? todayStr : yesterdayStr;
  const newStartDate = effectiveCutoff === 'today' ? tomorrowStr : todayStr;
  const newStartDayNum = parseInt(newStartDate.split('-')[2], 10) || 1;

  const resolvedNewEndDate = useMemo(() => {
    if (durationPreset === 'custom' && customEndDate && customEndDate >= newStartDate) {
      return customEndDate;
    }
    return computeDefaultEndDate(newStartDate, durationPreset === 'custom' ? '1m' : durationPreset);
  }, [durationPreset, customEndDate, newStartDate]);

  const isRegularMode = settings.cycle_mode === 'regular' || Boolean(cycle?.id.startsWith('cycle-reg-'));
  const isShiftingRegular = isRegularMode && regularBehavior === 'shift_start_day';

  const regularPreview = useMemo(() => {
    const [cy, cm, cd] = closedEndDate.split('-').map(Number);
    const [ny, nm, nd] = newStartDate.split('-').map(Number);
    return {
      closing: getRegularCycleDates(newStartDayNum, new Date(cy, cm - 1, cd, 12, 0, 0)),
      next: getRegularCycleDates(newStartDayNum, new Date(ny, nm - 1, nd, 12, 0, 0)),
    };
  }, [closedEndDate, newStartDate, newStartDayNum]);

  const handleConfirm = async () => {
    if (!cycle || isSubmitting) return;
    setIsSubmitting(true);
    try {
      await endCurrentCycleEarly({
        cutoff: effectiveCutoff,
        newEndDate: isShiftingRegular ? undefined : resolvedNewEndDate,
        regularBehavior: isRegularMode ? regularBehavior : 'custom',
      });
      handleClose();
    } catch {
      setIsSubmitting(false);
    }
  };

  if (!visible && !isPickerOpen) return null;

  return (
    <>
      <Modal
        visible={visible && !isPickerOpen}
        transparent
        animationType="slide"
        onRequestClose={handleClose}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={handleClose}
        >
          <View
            style={[
              styles.sheet,
              { backgroundColor: theme.surface, paddingBottom: bottomInset + 14 },
            ]}
            onStartShouldSetResponder={() => true}
          >
            {/* Bottom Sheet Handle */}
            <View style={styles.handleWrap}>
              <View style={[styles.handleBar, { backgroundColor: theme.outlineVariant || theme.divider }]} />
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.sheetContent}
              keyboardShouldPersistTaps="handled"
            >
            {/* Header */}
            <View style={styles.header}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <MaterialCommunityIcons name="flag-checkered" size={22} color={theme.primary} />
                <Text style={[styles.title, { color: theme.onSurface }]}>End Cycle Early</Text>
              </View>
              <TouchableOpacity onPress={handleClose} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <MaterialCommunityIcons name="close" size={20} color={theme.onSurfaceVariant} />
              </TouchableOpacity>
            </View>

            <Text style={[styles.subtitle, { color: theme.onSurfaceVariant }]}>
              Choose where today’s transactions should belong before starting the new cycle.
            </Text>

            {/* Option 1: Keep today in this cycle */}
            <TouchableOpacity
              style={[
                styles.optionCard,
                {
                  backgroundColor:
                    effectiveCutoff === 'today'
                      ? (isDarkMode ? 'rgba(99, 102, 241, 0.22)' : theme.primaryContainer)
                      : theme.pillBg,
                  borderColor: effectiveCutoff === 'today' ? theme.primary : 'transparent',
                },
              ]}
              onPress={() => setCutoff('today')}
              activeOpacity={0.75}
            >
              <View style={[styles.iconWrap, { backgroundColor: isDarkMode ? 'rgba(99, 102, 241, 0.2)' : theme.surface }]}>
                <MaterialCommunityIcons
                  name="weather-night"
                  size={20}
                  color={isDarkMode ? '#A5B4FC' : theme.primary}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.optionTitle, { color: theme.onSurface }]}>
                  Keep today in this cycle
                </Text>
                <Text style={[styles.optionDesc, { color: theme.onSurfaceVariant }]}>
                  Ends today ({formatShortLabel(todayStr)}). Finish today’s transactions here; new cycle starts tomorrow ({formatShortLabel(tomorrowStr)}).
                </Text>
              </View>
              <MaterialCommunityIcons
                name={effectiveCutoff === 'today' ? 'radiobox-marked' : 'radiobox-blank'}
                size={21}
                color={effectiveCutoff === 'today' ? theme.primary : theme.outlineVariant}
              />
            </TouchableOpacity>

            {/* Option 2: Start new cycle today */}
            <TouchableOpacity
              style={[
                styles.optionCard,
                {
                  backgroundColor:
                    effectiveCutoff === 'yesterday'
                      ? (isDarkMode ? 'rgba(99, 102, 241, 0.22)' : theme.primaryContainer)
                      : theme.pillBg,
                  borderColor: effectiveCutoff === 'yesterday' ? theme.primary : 'transparent',
                  opacity: canEndYesterday ? 1 : 0.45,
                },
              ]}
              onPress={() => {
                if (canEndYesterday) setCutoff('yesterday');
              }}
              disabled={!canEndYesterday}
              activeOpacity={0.75}
            >
              <View style={[styles.iconWrap, { backgroundColor: isDarkMode ? 'rgba(99, 102, 241, 0.2)' : theme.surface }]}>
                <MaterialCommunityIcons
                  name="calendar-today"
                  size={20}
                  color={isDarkMode ? '#A5B4FC' : theme.primary}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.optionTitle, { color: theme.onSurface }]}>
                  Start new cycle today
                </Text>
                <Text style={[styles.optionDesc, { color: theme.onSurfaceVariant }]}>
                  {canEndYesterday
                    ? `Ends yesterday (${formatShortLabel(yesterdayStr)}). Today’s transactions move into the new cycle right away.`
                    : 'This cycle started today, so it can only end today.'}
                </Text>
              </View>
              <MaterialCommunityIcons
                name={effectiveCutoff === 'yesterday' ? 'radiobox-marked' : 'radiobox-blank'}
                size={21}
                color={effectiveCutoff === 'yesterday' ? theme.primary : theme.outlineVariant}
              />
            </TouchableOpacity>

            {/* Regular mode behavior toggle */}
            {isRegularMode && (
              <View style={{ gap: 6, marginTop: 2 }}>
                <Text style={[styles.sectionLabel, { color: theme.onSurfaceVariant }]}>
                  CYCLE MODE
                </Text>
                <View style={[styles.modeToggleRow, { backgroundColor: theme.pillBg }]}>
                  <TouchableOpacity
                    style={[
                      styles.modeToggleBtn,
                      regularBehavior === 'shift_start_day' && { backgroundColor: theme.primary },
                    ]}
                    onPress={() => setRegularBehavior('shift_start_day')}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.modeToggleText,
                        { color: regularBehavior === 'shift_start_day' ? theme.onPrimary : theme.onSurfaceVariant },
                      ]}
                    >
                      Stay Regular ({getOrdinal(newStartDayNum)})
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.modeToggleBtn,
                      regularBehavior === 'custom' && { backgroundColor: theme.primary },
                    ]}
                    onPress={() => setRegularBehavior('custom')}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.modeToggleText,
                        { color: regularBehavior === 'custom' ? theme.onPrimary : theme.onSurfaceVariant },
                      ]}
                    >
                      Switch to Custom
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {/* New cycle duration chips (only when creating a custom period) */}
            {!isShiftingRegular && (
              <View style={{ gap: 6, marginTop: 2 }}>
                <Text style={[styles.sectionLabel, { color: theme.onSurfaceVariant }]}>
                  NEW CYCLE LENGTH
                </Text>
                <View style={styles.chipRow}>
                  {(
                    [
                      { key: '1m', label: '1 Month' },
                      { key: '2w', label: '2 Weeks' },
                      { key: '30d', label: '30 Days' },
                      { key: 'custom', label: 'Pick Date' },
                    ] as const
                  ).map((item) => {
                    const selected = durationPreset === item.key;
                    return (
                      <TouchableOpacity
                        key={item.key}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: selected ? theme.primary : theme.pillBg,
                          },
                        ]}
                        onPress={() => {
                          if (item.key === 'custom') {
                            setIsPickerOpen(true);
                          } else {
                            setDurationPreset(item.key);
                          }
                        }}
                        activeOpacity={0.75}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            { color: selected ? theme.onPrimary : theme.onSurfaceVariant },
                          ]}
                        >
                          {item.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            )}

            {/* Preview summary */}
            {cycle && (
              <View style={[styles.previewBox, { backgroundColor: theme.pillBg, borderColor: theme.divider }]}>
                <View style={styles.previewRow}>
                  <Text style={[styles.previewLabel, { color: theme.onSurfaceVariant }]}>Closing cycle</Text>
                  <Text style={[styles.previewValue, { color: theme.onSurface }]} numberOfLines={1}>
                    {isShiftingRegular
                      ? regularPreview.closing.name
                      : formatCycleDateRange(cycle.start_date, closedEndDate)}
                  </Text>
                </View>
                <View style={[styles.previewDivider, { backgroundColor: theme.divider }]} />
                <View style={styles.previewRow}>
                  <Text style={[styles.previewLabel, { color: theme.onSurfaceVariant }]}>New cycle</Text>
                  <Text style={[styles.previewValue, { color: theme.primary }]} numberOfLines={1}>
                    {isShiftingRegular
                      ? regularPreview.next.name
                      : formatCycleDateRange(newStartDate, resolvedNewEndDate)}
                  </Text>
                </View>
              </View>
            )}

            {/* Regular mode info note */}
            {isRegularMode && (
              <View
                style={[
                  styles.infoRow,
                  { backgroundColor: isDarkMode ? 'rgba(99, 102, 241, 0.12)' : theme.primaryContainer },
                ]}
              >
                <MaterialCommunityIcons name="information-outline" size={16} color={theme.primary} />
                <Text style={[styles.infoText, { color: isDarkMode ? '#C7D2FE' : theme.onPrimaryContainer }]}>
                  {isShiftingRegular
                    ? `Stays in Regular Calendar, moves your Month Start Day to the ${getOrdinal(newStartDayNum)}, and shifts the end date to keep a full monthly cycle.`
                    : 'Switches to Custom Periods so this cycle can end early without shifting your past months.'}
                </Text>
              </View>
            )}

            {/* Action buttons */}
            <View style={styles.btnRow}>
              <TouchableOpacity
                style={[styles.cancelBtn, { backgroundColor: theme.pillBg }]}
                onPress={handleClose}
                disabled={isSubmitting}
              >
                <Text style={[styles.btnText, { color: theme.onSurface }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.confirmBtn, { backgroundColor: theme.primary }]}
                onPress={handleConfirm}
                disabled={isSubmitting}
                activeOpacity={0.8}
              >
                {isSubmitting ? (
                  <ActivityIndicator size="small" color={theme.onPrimary} />
                ) : (
                  <Text style={[styles.btnText, { color: theme.onPrimary }]}>End & Start New</Text>
                )}
              </TouchableOpacity>
            </View>
            </ScrollView>
          </View>
        </TouchableOpacity>
      </Modal>

      <DateRangePickerModal
        visible={isPickerOpen}
        initialStartDate={newStartDate}
        initialEndDate={resolvedNewEndDate}
        onClose={() => setIsPickerOpen(false)}
        onSave={(_start, end) => {
          if (end >= newStartDate) {
            setCustomEndDate(end);
            setDurationPreset('custom');
          }
          setIsPickerOpen(false);
        }}
      />
    </>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'flex-end',
  },
  sheet: {
    width: '100%',
    maxHeight: '88%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 10,
    paddingHorizontal: 20,
  },
  handleWrap: {
    alignItems: 'center',
    paddingBottom: 10,
  },
  handleBar: {
    width: 40,
    height: 4,
    borderRadius: 2,
  },
  sheetContent: {
    gap: 12,
    paddingBottom: 6,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 12,
    lineHeight: 17,
  },
  optionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: M3Shape.large,
    borderWidth: 1.5,
    gap: 10,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionTitle: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  optionDesc: {
    fontSize: 11,
    marginTop: 2,
    lineHeight: 15,
  },
  sectionLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  modeToggleRow: {
    flexDirection: 'row',
    borderRadius: M3Shape.full,
    padding: 3,
    gap: 4,
  },
  modeToggleBtn: {
    flex: 1,
    paddingVertical: 7,
    paddingHorizontal: 8,
    borderRadius: M3Shape.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeToggleText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  chipRow: {
    flexDirection: 'row',
    gap: 6,
  },
  chip: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: M3Shape.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipText: {
    fontSize: 11,
    fontWeight: '700',
  },
  previewBox: {
    borderRadius: M3Shape.medium,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  previewRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  previewLabel: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  previewValue: {
    fontSize: 12,
    fontWeight: '800',
    flexShrink: 1,
    textAlign: 'right',
  },
  previewDivider: {
    height: 1,
    opacity: 0.6,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: M3Shape.medium,
  },
  infoText: {
    fontSize: 11,
    flex: 1,
    lineHeight: 15,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: M3Shape.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmBtn: {
    flex: 1.4,
    paddingVertical: 12,
    borderRadius: M3Shape.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
});
