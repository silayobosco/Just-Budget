import React from 'react';
import {
  Alert,
  Keyboard,
  ScrollView,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { formatCurrency, formatTypingNumber, parseCleanNumber } from '../../utils/format';
import { M3Shape } from '../../theme';
import { transactionFormStyles as styles } from './styles';
import { TransactionFormState } from './useTransactionForm';
import { PeopleSplitEditor, SelectedSplitPeopleList } from './PeopleSplitEditor';

interface WhoFieldProps {
  form: TransactionFormState;
  theme: any;
  isEditing?: boolean;
  initialTransactionId?: string;
}

export const WhoField: React.FC<WhoFieldProps> = ({
  form,
  theme,
  isEditing,
  initialTransactionId,
}) => {
  const {
    formKind,
    expenseSource,
    setExpenseSource,
    onBehalfOfPerson,
    setOnBehalfOfPerson,
    peopleYouOwe,
    onBehalfOfSummary,
    knownDebtPeople,
    selectedWallet,
    splitEnabled,
    setSplitEnabled,
    setSplitIncludeMe,
    splitPeople,
    splitPersonInput,
    splitSummary,
    existingLinkedDebts,
    settleIouEnabled,
    setSettleIouEnabled,
    selectedDebtId,
    setSelectedDebtId,
    selectedDebtIds,
    toggleSelectedDebtId,
    selectedDebts,
    selectedDebtsRemainingTotal,
    settlementValidation,
    openLentDebts,
    openBorrowedDebts,
    allOpenDebts,
    existingTxSettlements,
    undoTransactionDebtSettlements,
    amountStr,
    setAmountStr,
    currency,
    iouAction,
    iouPersonName,
    setIouPersonName,
    iouIncludeMyShare,
    activeSheet,
    setActiveSheet,
    animateLayout,
    focusAmountInput,
    handlePickFromContacts,
  } = form;

  const renderSettlementValidator = () => {
    if (!settlementValidation || selectedDebts.length === 0) return null;
    const isError = settlementValidation.status === 'insufficient_multi' || settlementValidation.status === 'empty';
    const isExact = settlementValidation.status === 'exact';
    const isExcess = settlementValidation.status === 'excess';
    const bg = isError
      ? theme.errorContainer
      : isExact
        ? theme.successContainer
        : isExcess
          ? '#FEF3C7'
          : theme.primaryContainer;
    const fg = isError
      ? theme.onErrorContainer
      : isExact
        ? theme.onSuccessContainer
        : isExcess
          ? '#92400E'
          : theme.onPrimaryContainer;
    const iconName = isError
      ? 'alert-circle-outline'
      : isExact
        ? 'check-circle-outline'
        : isExcess
          ? 'information-outline'
          : 'progress-check';

    return (
      <View style={{ marginTop: 10, gap: 6 }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            paddingHorizontal: 10,
            paddingVertical: 8,
            borderRadius: M3Shape.small,
            backgroundColor: bg,
          }}
        >
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <MaterialCommunityIcons name={iconName as any} size={15} color={fg} />
            <Text style={{ flex: 1, fontSize: 11.5, fontWeight: '700', color: fg }}>
              {settlementValidation.message}
            </Text>
          </View>
          {!isExact && selectedDebtsRemainingTotal > 0 && (
            <TouchableOpacity
              onPress={() => setAmountStr(formatTypingNumber(selectedDebtsRemainingTotal.toString()))}
              style={{
                paddingHorizontal: 8,
                paddingVertical: 4,
                borderRadius: 10,
                backgroundColor: theme.surface,
              }}
            >
              <Text style={{ fontSize: 11, fontWeight: '800', color: theme.primary }}>
                Fill {formatCurrency(selectedDebtsRemainingTotal, currency)}
              </Text>
            </TouchableOpacity>
          )}
        </View>
        {settlementValidation.walletShortfall > 0 && (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              paddingHorizontal: 10,
              paddingVertical: 6,
              borderRadius: M3Shape.small,
              backgroundColor: theme.errorContainer,
            }}
          >
            <MaterialCommunityIcons name="wallet-outline" size={14} color={theme.onErrorContainer} />
            <Text style={{ flex: 1, fontSize: 11.5, fontWeight: '700', color: theme.onErrorContainer }}>
              {settlementValidation.walletName || 'Selected wallet'} is short by{' '}
              {formatCurrency(settlementValidation.walletShortfall, currency)} for this payment.
            </Text>
          </View>
        )}
      </View>
    );
  };

  // 1. EXPENSE: Paid by (Me / They paid full / Me + others) + Split
  if (formKind === 'expense') {
    const parsedAmt = parseCleanNumber(amountStr) || 0;
    const otherKnownContacts = knownDebtPeople.filter(
      (n) => !peopleYouOwe.some((p) => p.name.toLowerCase() === n.toLowerCase())
    );
    return (
      <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.divider }]}>
        <Text style={[styles.fieldLabel, { color: theme.onSurfaceVariant }]}>PAID BY</Text>
        <View style={[styles.iouActionRow, { flexWrap: 'wrap' }]}>
          {(
            [
              { key: 'wallet', label: 'Me', icon: 'wallet-outline' },
              { key: 'on_behalf_of', label: 'For someone', icon: 'account-arrow-right-outline' },
              { key: 'borrowed_full', label: 'They paid full', icon: 'account-cash-outline' },
              { key: 'borrowed_partial', label: 'Me + others', icon: 'call-split' },
            ] as const
          ).map((opt) => {
            const active = expenseSource === opt.key;
            return (
              <TouchableOpacity
                key={opt.key}
                style={[
                  styles.iouActionPill,
                  {
                    minWidth: '46%',
                    backgroundColor: active ? theme.primaryContainer : theme.pillBg,
                    borderColor: active ? theme.primary : theme.divider,
                  },
                ]}
                onPress={() => {
                  animateLayout();
                  setExpenseSource(opt.key);
                  if (opt.key === 'wallet') {
                    setSplitIncludeMe(true);
                  } else if (opt.key === 'on_behalf_of') {
                    setSplitEnabled(false);
                    setSettleIouEnabled(false);
                    setActiveSheet('iou');
                  } else {
                    setSplitEnabled(false);
                    setSplitIncludeMe(opt.key === 'borrowed_partial');
                    setActiveSheet('iou');
                  }
                }}
                activeOpacity={0.75}
              >
                <MaterialCommunityIcons
                  name={opt.icon as any}
                  size={14}
                  color={active ? theme.primary : theme.onSurfaceVariant}
                />
                <Text
                  style={[
                    styles.iouActionPillText,
                    {
                      color: active ? theme.onPrimaryContainer : theme.onSurfaceVariant,
                      fontWeight: active ? '800' : '600',
                    },
                  ]}
                  numberOfLines={1}
                >
                  {opt.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {expenseSource === 'on_behalf_of' && (
          <View style={{ marginTop: 6, paddingTop: 10, borderTopWidth: 1, borderTopColor: theme.divider, gap: 8 }}>
            <Text style={[styles.fieldLabel, { color: theme.onSurfaceVariant }]}>
              ON BEHALF OF (PASS-THROUGH)
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <TextInput
                style={{
                  flex: 1,
                  borderWidth: 1,
                  borderColor: onBehalfOfPerson.trim() ? theme.primary : theme.divider,
                  backgroundColor: theme.pillBg,
                  color: theme.onSurface,
                  borderRadius: M3Shape.small,
                  paddingHorizontal: 10,
                  paddingVertical: 8,
                  fontSize: 13.5,
                  fontWeight: '700',
                }}
                placeholder="Who are you buying this for? (e.g. James)"
                placeholderTextColor={theme.onSurfaceVariant}
                value={onBehalfOfPerson}
                onChangeText={setOnBehalfOfPerson}
              />
              <TouchableOpacity
                onPress={() => handlePickFromContacts((name: string) => setOnBehalfOfPerson(name))}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel="Pick person from phone contacts"
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: M3Shape.small,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: theme.primaryContainer,
                  borderWidth: 1,
                  borderColor: theme.primary + '55',
                }}
              >
                <MaterialCommunityIcons
                  name="account-box-outline"
                  size={20}
                  color={theme.onPrimaryContainer}
                />
              </TouchableOpacity>
            </View>

            {(peopleYouOwe.length > 0 || otherKnownContacts.length > 0) && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {peopleYouOwe.map((p) => {
                  const selected = onBehalfOfPerson.trim().toLowerCase() === p.name.toLowerCase();
                  return (
                    <TouchableOpacity
                      key={`owe-${p.name}`}
                      onPress={() => setOnBehalfOfPerson(p.name)}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 4,
                        paddingHorizontal: 10,
                        paddingVertical: 5,
                        borderRadius: M3Shape.full,
                        backgroundColor: selected ? theme.primary : theme.primaryContainer,
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 11.5,
                          fontWeight: '800',
                          color: selected ? theme.onPrimary : theme.onPrimaryContainer,
                        }}
                      >
                        {p.name} • Credit {formatCurrency(p.totalOwe, currency)}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
                {otherKnownContacts.slice(0, 6).map((name) => {
                  const selected = onBehalfOfPerson.trim().toLowerCase() === name.toLowerCase();
                  return (
                    <TouchableOpacity
                      key={`known-${name}`}
                      onPress={() => setOnBehalfOfPerson(name)}
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 5,
                        borderRadius: M3Shape.full,
                        backgroundColor: selected ? theme.primary : theme.pillBg,
                        borderWidth: 1,
                        borderColor: selected ? theme.primary : theme.divider,
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 11.5,
                          fontWeight: '700',
                          color: selected ? theme.onPrimary : theme.onSurface,
                        }}
                      >
                        {name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            )}

            {onBehalfOfPerson.trim().length > 0 && (
              <View
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 8,
                  borderRadius: M3Shape.small,
                  backgroundColor: theme.successContainer,
                  gap: 2,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <MaterialCommunityIcons
                    name="shield-check-outline"
                    size={15}
                    color={theme.onSuccessContainer}
                  />
                  <Text style={{ fontSize: 11.5, fontWeight: '800', color: theme.onSuccessContainer }}>
                    {formatCurrency(0, currency)} personal spending (excluded from Analytics)
                  </Text>
                </View>
                <Text style={{ fontSize: 11, color: theme.onSuccessContainer, opacity: 0.9 }}>
                  {parsedAmt <= 0
                    ? `Enter an amount to deduct from ${selectedWallet?.name || 'wallet'} and adjust ${onBehalfOfPerson.trim()}'s balance.`
                    : onBehalfOfSummary.totalYouOwe > 0 && onBehalfOfSummary.newLentAmount <= 0.009
                      ? `Deducts ${formatCurrency(parsedAmt, currency)} from ${selectedWallet?.name || 'wallet'} • Reduces what you owe ${onBehalfOfPerson.trim()} to ${formatCurrency(onBehalfOfSummary.remainingYouOwe, currency)}.`
                      : onBehalfOfSummary.offsetAmount > 0.009
                        ? `Deducts ${formatCurrency(parsedAmt, currency)} from ${selectedWallet?.name || 'wallet'} • Clears ${formatCurrency(onBehalfOfSummary.offsetAmount, currency)} owed to ${onBehalfOfPerson.trim()} + they'll owe you ${formatCurrency(onBehalfOfSummary.newLentAmount, currency)}.`
                        : `Deducts ${formatCurrency(parsedAmt, currency)} from ${selectedWallet?.name || 'wallet'} • Records ${formatCurrency(parsedAmt, currency)} loan owed by ${onBehalfOfPerson.trim()}.`}
                </Text>
              </View>
            )}
          </View>
        )}

        {expenseSource !== 'wallet' && expenseSource !== 'on_behalf_of' && (
          <View style={{ marginTop: 4, paddingTop: 10, borderTopWidth: 1, borderTopColor: theme.divider, gap: 8 }}>
            <TouchableOpacity
              style={styles.accordionHeader}
              onPress={() => {
                animateLayout();
                const next = activeSheet === 'iou' ? null : 'iou';
                if (next) Keyboard.dismiss();
                setActiveSheet(next);
              }}
              activeOpacity={0.7}
            >
              <View style={styles.accordionTitleCol}>
                <Text style={[styles.fieldLabel, { color: theme.onSurfaceVariant }]}>
                  WHO DO YOU OWE?
                </Text>
                <Text style={{ fontSize: 13, fontWeight: '700', color: splitPeople.length > 0 ? theme.onSurface : theme.onSurfaceVariant }} numberOfLines={1}>
                  {splitPeople.length > 0
                    ? `${splitPeople.map((p) => p.name).join(', ')}${splitSummary.totalOwedByOthers > 0 ? `  •  ${formatCurrency(splitSummary.totalOwedByOthers, currency)}` : ''}`
                    : 'Tap to add person(s)'}
                </Text>
              </View>
              <MaterialCommunityIcons
                name={activeSheet === 'iou' ? 'chevron-up' : 'chevron-down'}
                size={20}
                color={theme.onSurfaceVariant}
              />
            </TouchableOpacity>
            {activeSheet !== 'iou' && splitPeople.length > 0 && (
              <SelectedSplitPeopleList form={form} theme={theme} forExpense={true} />
            )}
            {activeSheet === 'iou' && (
              <PeopleSplitEditor form={form} theme={theme} forExpense={true} />
            )}
          </View>
        )}
      </View>
    );
  }

  // 2. LOAN: Person(s) and shares (Settle: pick open loan)
  if (formKind === 'loan') {
    const iouAccent = theme.primary;
    const iouContainer = theme.primaryContainer;
    const onIouContainer = theme.onPrimaryContainer;
    const selectedOpenNames = Array.from(new Set(selectedDebts.map((d) => d.person_name)));

    return (
      <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.divider }]}>
        <TouchableOpacity
          style={styles.accordionHeader}
          onPress={() => {
            animateLayout();
            const next = activeSheet === 'iou' ? null : 'iou';
            if (next) Keyboard.dismiss();
            setActiveSheet(next);
          }}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Toggle people sheet"
        >
          <View style={styles.accordionHeaderLeft}>
            <View style={[styles.catIconWrap, { backgroundColor: iouContainer }]}>
              <MaterialCommunityIcons
                name={iouAction === 'settle' ? 'handshake-outline' : 'account-group-outline'}
                size={18}
                color={iouAccent}
              />
            </View>
            <View style={styles.accordionTitleCol}>
              <Text style={[styles.fieldLabel, { color: theme.onSurfaceVariant }]}>
                {iouAction === 'settle' ? 'SELECT OPEN LOAN(S)' : 'PEOPLE / SPLIT'}
              </Text>
              {iouAction === 'settle' ? (
                selectedDebts.length > 0 ? (
                  <Text style={[styles.categoryBreadcrumbText, { color: theme.onSurface }]} numberOfLines={1}>
                    <Text style={{ fontWeight: '700' }}>
                      {selectedDebts.length === 1
                        ? selectedOpenNames[0]
                        : `${selectedDebts.length} loans (${selectedOpenNames.join(', ')})`}
                    </Text>
                    <Text style={{ color: iouAccent, fontWeight: '600' }}>
                      {`  •  ${formatCurrency(selectedDebtsRemainingTotal, currency)} left`}
                    </Text>
                  </Text>
                ) : (
                  <Text style={[styles.categoryPlaceholderText, { color: theme.onSurfaceVariant }]}>
                    Tap to choose one or more open loans
                  </Text>
                )
              ) : splitPeople.length > 0 || iouPersonName.trim() ? (
                <Text style={[styles.categoryBreadcrumbText, { color: theme.onSurface }]} numberOfLines={1}>
                  <Text style={{ fontWeight: '700' }}>
                    {splitPeople.length > 0
                      ? splitPeople.map((p) => p.name).join(', ')
                      : iouPersonName.trim()}
                  </Text>
                  {splitPeople.length > 0 && splitSummary.totalOwedByOthers > 0 && (
                    <Text style={{ color: iouAccent, fontWeight: '600' }}>
                      {`  •  ${formatCurrency(splitSummary.totalOwedByOthers, currency)}`}
                    </Text>
                  )}
                </Text>
              ) : (
                <Text style={[styles.categoryPlaceholderText, { color: theme.onSurfaceVariant }]}>
                  Tap to add person(s)
                </Text>
              )}
            </View>
          </View>

          <MaterialCommunityIcons
            name={activeSheet === 'iou' ? 'chevron-up' : 'chevron-down'}
            size={22}
            color={theme.onSurfaceVariant}
          />
        </TouchableOpacity>

        {/* Collapsed vertical list: reveal selected people/loans in the exact same style */}
        {activeSheet !== 'iou' && iouAction !== 'settle' && splitPeople.length > 0 && (
          <SelectedSplitPeopleList form={form} theme={theme} forExpense={false} />
        )}
        {activeSheet !== 'iou' && iouAction === 'settle' && selectedDebts.length > 0 && (
          <View style={{ gap: 6, marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: theme.divider }}>
            {selectedDebts.map((debt) => {
              const rem = Math.max(0, debt.amount - (debt.paid_amount || 0));
              return (
                <View
                  key={`collapsed-settle-${debt.id}`}
                  style={[
                    styles.walletSheetRow,
                    {
                      backgroundColor: iouContainer,
                      borderColor: iouAccent,
                      paddingVertical: 7,
                    },
                  ]}
                >
                  <View style={styles.walletSheetLeft}>
                    <MaterialCommunityIcons name="account-check-outline" size={16} color={iouAccent} />
                    <Text
                      style={[styles.walletSheetName, { color: onIouContainer, fontWeight: '700' }]}
                      numberOfLines={1}
                    >
                      {debt.person_name}
                    </Text>
                  </View>
                  <View style={styles.walletSheetRight}>
                    <Text style={[styles.walletSheetBal, { color: iouAccent, fontWeight: '800' }]}>
                      {formatCurrency(rem, debt.currency || currency)}
                    </Text>
                    <TouchableOpacity
                      onPress={() => {
                        animateLayout();
                        toggleSelectedDebtId(debt.id);
                      }}
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                      accessibilityLabel={`Deselect ${debt.person_name}`}
                    >
                      <MaterialCommunityIcons name="close-circle" size={18} color={theme.error} />
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })}
          </View>
        )}

        {activeSheet === 'iou' && (
          <View style={[styles.sheetListWrap, { borderTopColor: theme.divider }]}>
            {iouAction === 'settle' ? (
              allOpenDebts.length === 0 ? (
                <Text style={[styles.emptySheetText, { color: theme.onSurfaceVariant }]}>
                  No open loans to settle yet.
                </Text>
              ) : (
                allOpenDebts.map((debt) => {
                  const rem = Math.max(0, debt.amount - (debt.paid_amount || 0));
                  const isSel = selectedDebtIds.includes(debt.id);
                  return (
                    <TouchableOpacity
                      key={debt.id}
                      style={[
                        styles.walletSheetRow,
                        {
                          backgroundColor: isSel ? iouContainer : theme.pillBg,
                          borderColor: isSel ? iouAccent : 'transparent',
                        },
                      ]}
                      onPress={() => {
                        animateLayout();
                        toggleSelectedDebtId(debt.id);
                        setIouPersonName(debt.person_name);
                      }}
                    >
                      <View style={styles.walletSheetLeft}>
                        <MaterialCommunityIcons
                          name={debt.type === 'lent' ? 'arrow-top-right' : 'arrow-bottom-left'}
                          size={18}
                          color={debt.type === 'lent' ? theme.success : theme.error}
                        />
                        <View style={{ flex: 1 }}>
                          <Text
                            style={[
                              styles.walletSheetName,
                              {
                                color: isSel ? onIouContainer : theme.onSurface,
                                fontWeight: isSel ? '800' : '600',
                              },
                            ]}
                          >
                            {debt.person_name}
                          </Text>
                          {!!debt.note && (
                            <Text
                              style={{ fontSize: 11, color: theme.onSurfaceVariant }}
                              numberOfLines={1}
                            >
                              {debt.note}
                            </Text>
                          )}
                        </View>
                      </View>
                      <View style={styles.walletSheetRight}>
                        <Text
                          style={[
                            styles.walletSheetBal,
                            { color: isSel ? iouAccent : theme.onSurfaceVariant },
                          ]}
                        >
                          {formatCurrency(rem, debt.currency || currency)}
                        </Text>
                        {isSel && (
                          <MaterialCommunityIcons name="check-circle" size={17} color={iouAccent} />
                        )}
                      </View>
                    </TouchableOpacity>
                  );
                })
              )
            ) : (
              <PeopleSplitEditor form={form} theme={theme} forExpense={false} />
            )}
          </View>
        )}
        {iouAction === 'settle' && renderSettlementValidator()}
      </View>
    );
  }

  return null;
};

export const SplitSettleField: React.FC<WhoFieldProps> = ({
  form,
  theme,
  isEditing,
  initialTransactionId,
}) => {
  const {
    formKind,
    expenseSource,
    splitEnabled,
    setSplitEnabled,
    splitPeople,
    existingLinkedDebts,
    settleIouEnabled,
    setSettleIouEnabled,
    selectedDebtId,
    setSelectedDebtId,
    selectedDebtIds,
    toggleSelectedDebtId,
    selectedDebts,
    selectedDebtsRemainingTotal,
    settlementValidation,
    openLentDebts,
    openBorrowedDebts,
    existingTxSettlements,
    undoTransactionDebtSettlements,
    amountStr,
    setAmountStr,
    currency,
    activeSheet,
    setActiveSheet,
    animateLayout,
  } = form;

  if (formKind === 'expense') {
    if (expenseSource !== 'wallet') return null;

    return (
      <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.divider }]}>
        <View style={styles.toggleRow}>
          <View style={styles.toggleTextCol}>
            <View style={styles.labelWithIcon}>
              <MaterialCommunityIcons name="account-group-outline" size={18} color={theme.primary} />
              <Text style={[styles.toggleTitle, { color: theme.onSurface }]}>Split Expense</Text>
            </View>
            <Text style={[styles.toggleSubtitle, { color: theme.onSurfaceVariant }]}>
              Automatically create loans for other people's shares
            </Text>
          </View>
          <Switch
            value={splitEnabled}
            onValueChange={(val) => {
              animateLayout();
              setSplitEnabled(val);
              if (val) setActiveSheet('iou');
              else if (activeSheet === 'iou') setActiveSheet(null);
            }}
            trackColor={{ false: theme.outlineVariant, true: theme.primaryContainer }}
            thumbColor={splitEnabled ? theme.primary : '#f4f3f4'}
          />
        </View>

        {isEditing && existingLinkedDebts.length > 0 && (
          <View
            style={{
              marginTop: 10,
              padding: 10,
              borderRadius: M3Shape.small,
              backgroundColor: theme.pillBg,
              gap: 4,
            }}
          >
            <Text style={{ fontSize: 11.5, fontWeight: '800', color: theme.onSurfaceVariant }}>
              EXISTING LOANS FROM THIS EXPENSE
            </Text>
            {existingLinkedDebts.map((d) => (
              <Text key={d.id} style={{ fontSize: 12.5, fontWeight: '700', color: theme.onSurface }}>
                • {d.person_name}: {formatCurrency(d.amount, d.currency || currency)} ({d.status})
              </Text>
            ))}
          </View>
        )}

        {splitEnabled && (
          <View style={{ marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: theme.divider, gap: 8 }}>
            <TouchableOpacity
              style={styles.accordionHeader}
              onPress={() => {
                animateLayout();
                const next = activeSheet === 'iou' ? null : 'iou';
                if (next) Keyboard.dismiss();
                setActiveSheet(next);
              }}
              activeOpacity={0.7}
            >
              <Text style={[styles.fieldLabel, { color: theme.onSurfaceVariant }]}>
                {splitPeople.length > 0
                  ? `SPLIT WITH: ${splitPeople.map((p) => p.name).join(', ')}`
                  : 'PEOPLE / SPLIT'}
              </Text>
              <MaterialCommunityIcons
                name={activeSheet === 'iou' ? 'chevron-up' : 'chevron-down'}
                size={20}
                color={theme.onSurfaceVariant}
              />
            </TouchableOpacity>
            {activeSheet !== 'iou' && splitPeople.length > 0 && (
              <SelectedSplitPeopleList form={form} theme={theme} forExpense={true} />
            )}
            {activeSheet === 'iou' && (
              <PeopleSplitEditor form={form} theme={theme} forExpense={true} />
            )}
          </View>
        )}

        {/* Settle Borrowed Loan (when paying back someone you owe in cash) */}
        {!splitEnabled && openBorrowedDebts.length > 0 && (
          <View style={{ marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: theme.divider }}>
            <View style={styles.toggleRow}>
              <View style={styles.toggleTextCol}>
                <View style={styles.labelWithIcon}>
                  <MaterialCommunityIcons name="handshake-outline" size={18} color={theme.error} />
                  <Text style={[styles.toggleTitle, { color: theme.onSurface }]}>Settle Borrowed Loan</Text>
                </View>
                <Text style={[styles.toggleSubtitle, { color: theme.onSurfaceVariant }]}>
                  Apply this expense to repay an open loan you owe
                </Text>
              </View>
              <Switch
                value={settleIouEnabled}
                onValueChange={(val) => {
                  setSettleIouEnabled(val);
                  if (val && !selectedDebtId && openBorrowedDebts.length === 1) {
                    const only = openBorrowedDebts[0];
                    setSelectedDebtId(only.id);
                    const cur = parseCleanNumber(amountStr);
                    if (isNaN(cur) || cur <= 0) {
                      const rem = Math.max(0, only.amount - (only.paid_amount || 0));
                      setAmountStr(formatTypingNumber(rem.toString()));
                    }
                  }
                }}
                trackColor={{ false: theme.outlineVariant, true: theme.errorContainer }}
                thumbColor={settleIouEnabled ? theme.error : '#f4f3f4'}
              />
            </View>

            {settleIouEnabled && (
              <>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 8, marginTop: 10 }}
                >
                  {openBorrowedDebts.map((d) => {
                    const rem = Math.max(0, d.amount - (d.paid_amount || 0));
                    const selected = selectedDebtIds.includes(d.id);
                    return (
                      <TouchableOpacity
                        key={d.id}
                        style={{
                          paddingHorizontal: 12,
                          paddingVertical: 8,
                          borderRadius: M3Shape.medium,
                          borderWidth: 1,
                          backgroundColor: selected ? theme.errorContainer : theme.pillBg,
                          borderColor: selected ? theme.error : theme.divider,
                        }}
                        onPress={() => toggleSelectedDebtId(d.id)}
                      >
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                          {selected && (
                            <MaterialCommunityIcons name="check-circle" size={14} color={theme.error} />
                          )}
                          <Text style={{ fontSize: 12.5, fontWeight: '800', color: selected ? theme.onErrorContainer : theme.onSurface }}>
                            {d.person_name}
                          </Text>
                        </View>
                        <Text style={{ fontSize: 11, fontWeight: '600', color: selected ? theme.onErrorContainer : theme.onSurfaceVariant }}>
                          {formatCurrency(rem, d.currency || currency)} • {d.date}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
                {settlementValidation && selectedDebts.length > 0 && (
                  <View style={{ marginTop: 10, gap: 6 }}>
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        paddingHorizontal: 10,
                        paddingVertical: 8,
                        borderRadius: M3Shape.small,
                        backgroundColor:
                          settlementValidation.status === 'insufficient_multi' || settlementValidation.status === 'empty'
                            ? theme.errorContainer
                            : settlementValidation.status === 'exact'
                              ? theme.successContainer
                              : settlementValidation.status === 'excess'
                                ? '#FEF3C7'
                                : theme.primaryContainer,
                      }}
                    >
                      <Text
                        style={{
                          flex: 1,
                          fontSize: 11.5,
                          fontWeight: '700',
                          color:
                            settlementValidation.status === 'insufficient_multi' || settlementValidation.status === 'empty'
                              ? theme.onErrorContainer
                              : settlementValidation.status === 'exact'
                                ? theme.onSuccessContainer
                                : settlementValidation.status === 'excess'
                                  ? '#92400E'
                                  : theme.onPrimaryContainer,
                        }}
                      >
                        {settlementValidation.message}
                      </Text>
                      {settlementValidation.status !== 'exact' && selectedDebtsRemainingTotal > 0 && (
                        <TouchableOpacity
                          onPress={() => setAmountStr(formatTypingNumber(selectedDebtsRemainingTotal.toString()))}
                          style={{
                            paddingHorizontal: 8,
                            paddingVertical: 4,
                            borderRadius: 10,
                            backgroundColor: theme.surface,
                          }}
                        >
                          <Text style={{ fontSize: 11, fontWeight: '800', color: theme.primary }}>
                            Fill {formatCurrency(selectedDebtsRemainingTotal, currency)}
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>
                    {settlementValidation.walletShortfall > 0 && (
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 6,
                          paddingHorizontal: 10,
                          paddingVertical: 6,
                          borderRadius: M3Shape.small,
                          backgroundColor: theme.errorContainer,
                        }}
                      >
                        <MaterialCommunityIcons name="wallet-outline" size={14} color={theme.onErrorContainer} />
                        <Text style={{ flex: 1, fontSize: 11.5, fontWeight: '700', color: theme.onErrorContainer }}>
                          {settlementValidation.walletName || 'Selected wallet'} is short by{' '}
                          {formatCurrency(settlementValidation.walletShortfall, currency)} for this payment.
                        </Text>
                      </View>
                    )}
                  </View>
                )}
              </>
            )}
          </View>
        )}
      </View>
    );
  }

  if (formKind === 'income') {
    return (
      <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.divider }]}>
        <View style={styles.toggleRow}>
          <View style={styles.toggleTextCol}>
            <View style={styles.labelWithIcon}>
              <MaterialCommunityIcons name="handshake-outline" size={18} color={theme.success} />
              <Text style={[styles.toggleTitle, { color: theme.onSurface }]}>Settle Open Loan</Text>
            </View>
            <Text style={[styles.toggleSubtitle, { color: theme.onSurfaceVariant }]}>
              Apply this income to an open loan someone owes you
            </Text>
          </View>
          <Switch
            value={settleIouEnabled}
            onValueChange={(val) => {
              setSettleIouEnabled(val);
              if (val && !selectedDebtId && openLentDebts.length === 1) {
                const only = openLentDebts[0];
                setSelectedDebtId(only.id);
                const cur = parseCleanNumber(amountStr);
                if (isNaN(cur) || cur <= 0) {
                  const rem = Math.max(0, only.amount - (only.paid_amount || 0));
                  setAmountStr(formatTypingNumber(rem.toString()));
                }
              }
            }}
            trackColor={{ false: theme.outlineVariant, true: theme.successContainer }}
            thumbColor={settleIouEnabled ? theme.success : '#f4f3f4'}
          />
        </View>

        {isEditing && existingTxSettlements.length > 0 && (
          <View
            style={{
              marginTop: 10,
              padding: 10,
              borderRadius: M3Shape.small,
              backgroundColor: theme.successContainer,
              gap: 6,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={{ fontSize: 11.5, fontWeight: '800', color: theme.onSuccessContainer }}>
                SETTLED LOAN(S) LINKED TO THIS TRANSACTION
              </Text>
              <TouchableOpacity
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 4,
                  borderRadius: 12,
                  backgroundColor: theme.errorContainer,
                }}
                onPress={() => {
                  if (!initialTransactionId) return;
                  Alert.alert(
                    'Undo Loan Settlement?',
                    'This will restore the settled debt balance back to open and remove any overpayment credit created from this transaction.',
                    [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Undo',
                        style: 'destructive',
                        onPress: () => undoTransactionDebtSettlements(initialTransactionId),
                      },
                    ]
                  );
                }}
              >
                <Text style={{ fontSize: 11.5, fontWeight: '800', color: theme.onErrorContainer }}>
                  Undo
                </Text>
              </TouchableOpacity>
            </View>
            {existingTxSettlements.map((s) => (
              <Text key={s.id} style={{ fontSize: 12.5, fontWeight: '700', color: theme.onSuccessContainer }}>
                • Settled {s.person_name}'s {formatCurrency(s.applied_amount, s.currency || currency)} debt
                {s.excess_amount > 0.009
                  ? ` (exceeded ${formatCurrency(s.excess_amount, s.currency || currency)} • ${
                      s.excess_mode === 'credit' ? 'Credit' : 'Tip'
                    })`
                  : ''}
              </Text>
            ))}
          </View>
        )}

        {settleIouEnabled &&
          (openLentDebts.length === 0 ? (
            <Text style={{ fontSize: 12.5, color: theme.onSurfaceVariant, marginTop: 10 }}>
              No open loans owed to you yet.
            </Text>
          ) : (
            <>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{
                  gap: 8,
                  marginTop: 12,
                  paddingTop: 10,
                  borderTopWidth: 1,
                  borderTopColor: theme.divider,
                }}
              >
                {openLentDebts.map((d) => {
                  const rem = Math.max(0, d.amount - (d.paid_amount || 0));
                  const selected = selectedDebtIds.includes(d.id);
                  return (
                    <TouchableOpacity
                      key={d.id}
                      style={{
                        paddingHorizontal: 12,
                        paddingVertical: 8,
                        borderRadius: M3Shape.medium,
                        borderWidth: 1,
                        backgroundColor: selected ? theme.successContainer : theme.pillBg,
                        borderColor: selected ? theme.success : theme.divider,
                      }}
                      onPress={() => toggleSelectedDebtId(d.id)}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                        {selected && (
                          <MaterialCommunityIcons name="check-circle" size={14} color={theme.success} />
                        )}
                        <Text
                          style={{
                            fontSize: 12.5,
                            fontWeight: '700',
                            color: selected ? theme.onSuccessContainer : theme.onSurface,
                          }}
                        >
                          {d.person_name}
                        </Text>
                      </View>
                      <Text
                        style={{
                          fontSize: 11,
                          color: selected ? theme.onSuccessContainer : theme.onSurfaceVariant,
                        }}
                      >
                        {formatCurrency(rem, d.currency || currency)} left
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
              {settlementValidation && selectedDebts.length > 0 && (
                <View
                  style={{
                    marginTop: 10,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    paddingHorizontal: 10,
                    paddingVertical: 8,
                    borderRadius: M3Shape.small,
                    backgroundColor:
                      settlementValidation.status === 'insufficient_multi' || settlementValidation.status === 'empty'
                        ? theme.errorContainer
                        : settlementValidation.status === 'exact'
                          ? theme.successContainer
                          : settlementValidation.status === 'excess'
                            ? '#FEF3C7'
                            : theme.primaryContainer,
                  }}
                >
                  <Text
                    style={{
                      flex: 1,
                      fontSize: 11.5,
                      fontWeight: '700',
                      color:
                        settlementValidation.status === 'insufficient_multi' || settlementValidation.status === 'empty'
                          ? theme.onErrorContainer
                          : settlementValidation.status === 'exact'
                            ? theme.onSuccessContainer
                            : settlementValidation.status === 'excess'
                              ? '#92400E'
                              : theme.onPrimaryContainer,
                    }}
                  >
                    {settlementValidation.message}
                  </Text>
                  {settlementValidation.status !== 'exact' && selectedDebtsRemainingTotal > 0 && (
                    <TouchableOpacity
                      onPress={() => setAmountStr(formatTypingNumber(selectedDebtsRemainingTotal.toString()))}
                      style={{
                        paddingHorizontal: 8,
                        paddingVertical: 4,
                        borderRadius: 10,
                        backgroundColor: theme.surface,
                      }}
                    >
                      <Text style={{ fontSize: 11, fontWeight: '800', color: theme.primary }}>
                        Fill {formatCurrency(selectedDebtsRemainingTotal, currency)}
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              )}
            </>
          ))}
      </View>
    );
  }

  return null;
};
