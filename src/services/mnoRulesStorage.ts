import { getDB } from './db';
import type { MnoCategoryRule } from './mnoCategorizer';
import { schedulePushLocalChanges } from './cloudSync';

const SETTINGS_KEY = 'mno_category_rules';

export const loadMnoCategoryRules = (): MnoCategoryRule[] => {
  try {
    const db = getDB();
    const row = db.getFirstSync<{ value: string }>(
      `SELECT value FROM settings WHERE key = ?`,
      [SETTINGS_KEY]
    );
    if (!row?.value) return [];
    const parsed = JSON.parse(row.value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

export const saveMnoCategoryRules = (rules: MnoCategoryRule[]): void => {
  try {
    const db = getDB();
    db.runSync(`INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)`, [
      SETTINGS_KEY,
      JSON.stringify(rules),
    ]);
    schedulePushLocalChanges();
  } catch {
    // ignore
  }
};

export const upsertMnoCategoryRule = (
  input: Omit<MnoCategoryRule, 'id' | 'created_at'> & { id?: string }
): MnoCategoryRule[] => {
  const existing = loadMnoCategoryRules();
  const cleanKw = input.keyword.trim();
  if (cleanKw.length < 2 || !input.category_id) return existing;

  const normKw = cleanKw.toLowerCase();

  // Never let an auto-learned rule overwrite a user-defined rule for the same keyword & type
  if (
    input.source === 'learned' &&
    existing.some(
      (r) =>
        r.source === 'user' &&
        r.keyword.trim().toLowerCase() === normKw &&
        (r.txType === 'any' || r.txType === input.txType)
    )
  ) {
    return existing;
  }

  const nowIso = new Date().toISOString();
  let updated = false;
  const next = existing.map((r) => {
    const sameId = Boolean(input.id && r.id === input.id);
    const sameKey =
      !input.id &&
      r.source === input.source &&
      r.keyword.trim().toLowerCase() === normKw &&
      r.txType === input.txType;
    if (sameId || sameKey) {
      updated = true;
      return {
        ...r,
        keyword: cleanKw,
        txType: input.txType,
        category_id: input.category_id,
        subcategory_id: input.subcategory_id || undefined,
        wallet_id: input.wallet_id || undefined,
        source: input.source,
      };
    }
    return r;
  });

  if (!updated) {
    next.unshift({
      id: input.id || `smsrule-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      keyword: cleanKw,
      txType: input.txType,
      category_id: input.category_id,
      subcategory_id: input.subcategory_id || undefined,
      wallet_id: input.wallet_id || undefined,
      source: input.source,
      created_at: nowIso,
    });
  }

  saveMnoCategoryRules(next);
  return next;
};

export const deleteMnoCategoryRule = (id: string): MnoCategoryRule[] => {
  const next = loadMnoCategoryRules().filter((r) => r.id !== id);
  saveMnoCategoryRules(next);
  return next;
};
