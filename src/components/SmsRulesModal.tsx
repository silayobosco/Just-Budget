import React, { useEffect, useMemo, useState } from 'react';
import {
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
import { M3Elevation, M3Shape } from '../theme';
import { Category, Wallet } from '../types';
import { MnoCategoryRule } from '../services/mnoCategorizer';
import {
  deleteMnoCategoryRule,
  upsertMnoCategoryRule,
} from '../services/mnoRulesStorage';

interface SmsRulesModalProps {
  visible: boolean;
  rules: MnoCategoryRule[];
  categories: Category[];
  wallets: Wallet[];
  theme: any;
  prefillKeyword?: string;
  prefillTxType?: 'any' | 'expense' | 'income';
  prefillCategoryId?: string;
  prefillSubcategoryId?: string;
  onRulesChange: (rules: MnoCategoryRule[]) => void;
  onClose: () => void;
}

export const SmsRulesModal: React.FC<SmsRulesModalProps> = ({
  visible,
  rules,
  categories,
  wallets,
  theme,
  prefillKeyword,
  prefillTxType,
  prefillCategoryId,
  prefillSubcategoryId,
  onRulesChange,
  onClose,
}) => {
  const insets = useSafeAreaInsets();
  const topInset = Math.max(
    insets.top,
    Platform.OS === 'android' ? Math.max(StatusBar.currentHeight || 0, 28) : 0
  );
  const bottomInset = Math.max(insets.bottom, Platform.OS === 'android' ? 24 : 16);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [keyword, setKeyword] = useState('');
  const [txType, setTxType] = useState<'any' | 'expense' | 'income'>('expense');
  const [selectedCatId, setSelectedCatId] = useState('');
  const [selectedSubId, setSelectedSubId] = useState('');
  const [selectedWalletId, setSelectedWalletId] = useState('');

  useEffect(() => {
    if (!visible) return;
    setEditingId(null);
    setKeyword(prefillKeyword || '');
    setTxType(prefillTxType || 'expense');
    setSelectedCatId(prefillCategoryId || '');
    setSelectedSubId(prefillSubcategoryId || '');
    setSelectedWalletId('');
  }, [visible, prefillKeyword, prefillTxType, prefillCategoryId, prefillSubcategoryId]);

  const filteredCategories = useMemo(() => {
    if (txType === 'any') return categories;
    return categories.filter((c) => c.type === txType);
  }, [categories, txType]);

  const selectedCategory = useMemo(
    () => categories.find((c) => c.id === selectedCatId),
    [categories, selectedCatId]
  );

  const resetForm = () => {
    setEditingId(null);
    setKeyword('');
    setTxType('expense');
    setSelectedCatId('');
    setSelectedSubId('');
    setSelectedWalletId('');
  };

  const handleSaveRule = () => {
    const cleanKw = keyword.trim();
    if (cleanKw.length < 2) {
      Alert.alert('Enter Keyword', 'Type a merchant name or SMS phrase (at least 2 characters), e.g. TUKUZA, YouTube, Buy Bundle.');
      return;
    }
    if (!selectedCatId) {
      Alert.alert('Select Category', 'Choose the default category for matching SMS messages.');
      return;
    }
    const updated = upsertMnoCategoryRule({
      id: editingId || undefined,
      keyword: cleanKw,
      txType,
      category_id: selectedCatId,
      subcategory_id: selectedSubId || undefined,
      wallet_id: selectedWalletId || undefined,
      source: 'user',
    });
    onRulesChange(updated);
    resetForm();
  };

  const handleStartEdit = (rule: MnoCategoryRule) => {
    setEditingId(rule.id);
    setKeyword(rule.keyword);
    setTxType(rule.txType);
    setSelectedCatId(rule.category_id);
    setSelectedSubId(rule.subcategory_id || '');
    setSelectedWalletId(rule.wallet_id || '');
  };

  const handleDelete = (rule: MnoCategoryRule) => {
    const updated = deleteMnoCategoryRule(rule.id);
    onRulesChange(updated);
    if (editingId === rule.id) resetForm();
  };

  const userRules = rules.filter((r) => r.source === 'user');
  const learnedRules = rules.filter((r) => r.source === 'learned');

  const renderRuleRow = (rule: MnoCategoryRule) => {
    const cat = categories.find((c) => c.id === rule.category_id);
    const sub = cat?.subcategories?.find((s) => s.id === rule.subcategory_id);
    const wallet = rule.wallet_id ? wallets.find((w) => w.id === rule.wallet_id) : undefined;
    const isLearned = rule.source === 'learned';

    return (
      <View
        key={rule.id}
        style={[
          styles.ruleRow,
          { backgroundColor: theme.cardBg, borderColor: theme.divider },
          M3Elevation.level1,
        ]}
      >
        <View style={{ flex: 1, gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <Text style={{ fontSize: 13.5, fontWeight: '800', color: theme.onSurface }}>
              “{rule.keyword}”
            </Text>
            <View
              style={[
                styles.smallBadge,
                { backgroundColor: isLearned ? theme.pillBg : theme.primaryContainer },
              ]}
            >
              <Text
                style={{
                  fontSize: 10,
                  fontWeight: '800',
                  color: isLearned ? theme.onSurfaceVariant : theme.onPrimaryContainer,
                }}
              >
                {isLearned ? 'Auto-Learned' : 'Custom'}
              </Text>
            </View>
            <View style={[styles.smallBadge, { backgroundColor: theme.pillBg }]}>
              <Text style={{ fontSize: 10, fontWeight: '700', color: theme.onSurfaceVariant }}>
                {rule.txType === 'any' ? 'Any' : rule.txType === 'income' ? 'Inflow' : 'Outflow'}
              </Text>
            </View>
          </View>
          <Text style={{ fontSize: 12, fontWeight: '700', color: theme.primary }}>
            {cat ? cat.name : 'Unknown category'}
            {sub ? ` › ${sub.name}` : ''}
            {wallet ? `  •  Wallet: ${wallet.name}` : ''}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <TouchableOpacity
            onPress={() => handleStartEdit(rule)}
            style={[styles.iconPill, { backgroundColor: theme.pillBg }]}
            accessibilityLabel="Edit rule"
          >
            <MaterialCommunityIcons name="pencil-outline" size={15} color={theme.onSurface} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => handleDelete(rule)}
            style={[styles.iconPill, { backgroundColor: theme.errorContainer }]}
            accessibilityLabel="Delete rule"
          >
            <MaterialCommunityIcons name="trash-can-outline" size={15} color={theme.onErrorContainer} />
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
        <View style={[styles.header, { borderBottomColor: theme.divider, backgroundColor: theme.surface }]}>
          <TouchableOpacity onPress={onClose} style={{ padding: 4 }}>
            <MaterialCommunityIcons name="arrow-left" size={22} color={theme.onSurface} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 16, fontWeight: '800', color: theme.onSurface }}>
              SMS Category Rules
            </Text>
            <Text style={{ fontSize: 11.5, color: theme.onSurfaceVariant }}>
              Auto-assign Category & Subcategory by SMS keyword
            </Text>
          </View>
        </View>

        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          {/* Add / Edit Rule Form */}
          <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.divider }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={[styles.sectionLabel, { color: theme.onSurfaceVariant }]}>
                {editingId ? 'EDIT RULE' : 'ADD NEW RULE'}
              </Text>
              {editingId && (
                <TouchableOpacity onPress={resetForm}>
                  <Text style={{ fontSize: 11.5, fontWeight: '700', color: theme.error }}>Cancel Edit</Text>
                </TouchableOpacity>
              )}
            </View>

            <TextInput
              style={[
                styles.input,
                { backgroundColor: theme.pillBg, color: theme.onSurface, borderColor: theme.divider },
              ]}
              placeholder="Keyword in SMS (e.g. TUKUZA, Buy Bundle, YouTube, aliexpress)"
              placeholderTextColor={theme.onSurfaceVariant}
              value={keyword}
              onChangeText={setKeyword}
            />

            {/* Type filter */}
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {(
                [
                  { key: 'expense', label: 'Outflow' },
                  { key: 'income', label: 'Inflow' },
                  { key: 'any', label: 'Any' },
                ] as const
              ).map((opt) => {
                const active = txType === opt.key;
                return (
                  <TouchableOpacity
                    key={opt.key}
                    onPress={() => {
                      setTxType(opt.key);
                      if (
                        selectedCategory &&
                        opt.key !== 'any' &&
                        selectedCategory.type !== opt.key
                      ) {
                        setSelectedCatId('');
                        setSelectedSubId('');
                      }
                    }}
                    style={[
                      styles.chip,
                      {
                        flex: 1,
                        justifyContent: 'center',
                        backgroundColor: active ? theme.primaryContainer : theme.pillBg,
                        borderColor: active ? theme.primary : theme.divider,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: active ? '800' : '600',
                        color: active ? theme.onPrimaryContainer : theme.onSurfaceVariant,
                      }}
                    >
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Category Picker */}
            <Text style={[styles.sectionLabel, { color: theme.onSurfaceVariant, marginTop: 2 }]}>
              DEFAULT CATEGORY
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {filteredCategories.map((cat) => {
                const active = selectedCatId === cat.id;
                return (
                  <TouchableOpacity
                    key={cat.id}
                    onPress={() => {
                      setSelectedCatId(cat.id);
                      setSelectedSubId('');
                    }}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? theme.primary : theme.pillBg,
                        borderColor: active ? theme.primary : theme.divider,
                      },
                    ]}
                  >
                    <MaterialCommunityIcons
                      name={(cat.icon || 'tag-outline') as any}
                      size={14}
                      color={active ? theme.onPrimary : cat.color || theme.primary}
                    />
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: active ? '800' : '600',
                        color: active ? theme.onPrimary : theme.onSurface,
                      }}
                    >
                      {cat.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {/* Subcategory Picker */}
            {selectedCategory && selectedCategory.subcategories && selectedCategory.subcategories.length > 0 && (
              <>
                <Text style={[styles.sectionLabel, { color: theme.onSurfaceVariant, marginTop: 2 }]}>
                  DEFAULT SUBCATEGORY (OPTIONAL)
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                  <TouchableOpacity
                    onPress={() => setSelectedSubId('')}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: !selectedSubId ? theme.primaryContainer : theme.pillBg,
                        borderColor: !selectedSubId ? theme.primary : theme.divider,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 11.5,
                        fontWeight: !selectedSubId ? '800' : '600',
                        color: !selectedSubId ? theme.onPrimaryContainer : theme.onSurfaceVariant,
                      }}
                    >
                      None
                    </Text>
                  </TouchableOpacity>
                  {selectedCategory.subcategories.map((sub) => {
                    const active = selectedSubId === sub.id;
                    return (
                      <TouchableOpacity
                        key={sub.id}
                        onPress={() => setSelectedSubId(sub.id)}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active ? theme.primary : theme.pillBg,
                            borderColor: active ? theme.primary : theme.divider,
                          },
                        ]}
                      >
                        <Text
                          style={{
                            fontSize: 11.5,
                            fontWeight: active ? '800' : '600',
                            color: active ? theme.onPrimary : theme.onSurface,
                          }}
                        >
                          {sub.name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </>
            )}

            {/* Optional Wallet Override */}
            <Text style={[styles.sectionLabel, { color: theme.onSurfaceVariant, marginTop: 2 }]}>
              WALLET OVERRIDE (OPTIONAL)
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              <TouchableOpacity
                onPress={() => setSelectedWalletId('')}
                style={[
                  styles.chip,
                  {
                    backgroundColor: !selectedWalletId ? theme.primaryContainer : theme.pillBg,
                    borderColor: !selectedWalletId ? theme.primary : theme.divider,
                  },
                ]}
              >
                <Text
                  style={{
                    fontSize: 11.5,
                    fontWeight: !selectedWalletId ? '800' : '600',
                    color: !selectedWalletId ? theme.onPrimaryContainer : theme.onSurfaceVariant,
                  }}
                >
                  Auto by Provider
                </Text>
              </TouchableOpacity>
              {wallets.map((w) => {
                const active = selectedWalletId === w.id;
                return (
                  <TouchableOpacity
                    key={w.id}
                    onPress={() => setSelectedWalletId(w.id)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? theme.primary : theme.pillBg,
                        borderColor: active ? theme.primary : theme.divider,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 11.5,
                        fontWeight: active ? '800' : '600',
                        color: active ? theme.onPrimary : theme.onSurface,
                      }}
                    >
                      {w.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <TouchableOpacity
              onPress={handleSaveRule}
              style={[styles.saveBtn, { backgroundColor: theme.primary }]}
              activeOpacity={0.8}
            >
              <MaterialCommunityIcons name="check" size={16} color={theme.onPrimary} />
              <Text style={{ fontSize: 13, fontWeight: '800', color: theme.onPrimary }}>
                {editingId ? 'Update Rule' : 'Save Rule'}
              </Text>
            </TouchableOpacity>
          </View>

          {/* User-Defined Rules List */}
          <View style={{ gap: 8 }}>
            <Text style={[styles.sectionLabel, { color: theme.onSurfaceVariant }]}>
              YOUR CUSTOM RULES ({userRules.length})
            </Text>
            {userRules.length === 0 ? (
              <Text style={{ fontSize: 12, color: theme.onSurfaceVariant }}>
                No custom rules yet. Add one above or tap "+ Rule" on any parsed SMS card.
              </Text>
            ) : (
              userRules.map(renderRuleRow)
            )}
          </View>

          {/* Auto-Learned Rules List */}
          {learnedRules.length > 0 && (
            <View style={{ gap: 8 }}>
              <Text style={[styles.sectionLabel, { color: theme.onSurfaceVariant }]}>
                AUTO-LEARNED FROM YOUR EDITS ({learnedRules.length})
              </Text>
              {learnedRules.map(renderRuleRow)}
            </View>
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
  card: {
    padding: 12,
    borderRadius: M3Shape.medium,
    borderWidth: 1,
    gap: 10,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  input: {
    borderWidth: 1,
    borderRadius: M3Shape.small,
    paddingHorizontal: 10,
    paddingVertical: 9,
    fontSize: 13,
    fontWeight: '600',
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: M3Shape.full,
    borderWidth: 1,
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: M3Shape.full,
    marginTop: 2,
  },
  ruleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 11,
    borderRadius: M3Shape.medium,
    borderWidth: 1,
  },
  smallBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: M3Shape.full,
  },
  iconPill: {
    padding: 7,
    borderRadius: M3Shape.full,
  },
});
