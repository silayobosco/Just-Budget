import type { Category, Transaction } from '../types';
import type { ParsedMnoTransaction } from './mnoParser';

export interface MnoCategoryRule {
  id: string;
  keyword: string;
  txType: 'any' | 'expense' | 'income';
  category_id: string;
  subcategory_id?: string;
  wallet_id?: string;
  source: 'user' | 'learned';
  created_at: string;
}

export interface MnoCategoryResolution {
  categoryId?: string;
  subcategoryId?: string;
  walletId?: string;
  matchSource?: 'user_rule' | 'learned_rule' | 'history' | 'default';
  matchedKeyword?: string;
}

/**
 * Extracts a clean, reusable merchant/keyword from a parsed SMS item
 * suitable for prefilling a new rule or auto-learning.
 */
export const extractMerchantKeyword = (item: ParsedMnoTransaction): string => {
  const raw = (item.counterparty || '').trim();
  if (raw) {
    // Strip trailing bank/phone noise like " - DTB", " - 2557...", "(619999999, Azam)"
    const cleaned = raw
      .replace(/\s*\([^)]*\)\s*/g, ' ')
      .replace(/\s*-\s*(?:255\d+|\d{6,}|DTB|CRDBBANK|NMB|NBC|EXIM|ABSA).*$/i, '')
      .replace(/^Wakala\s*-\s*/i, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (cleaned.length >= 3) return cleaned;
  }

  const hay = `${item.note || ''} ${item.rawText || ''}`;
  if (/bando|bundle|kifurushi/i.test(hay)) return 'Buy Bundle';
  if (/tukuza|luku|mita:/i.test(hay)) return 'TUKUZA';
  if (/gawio/i.test(hay)) return 'Gawio';
  if (/riba/i.test(hay)) return 'Riba';
  return raw || item.provider;
};

const findCategoryAndSub = (
  categories: Category[],
  txType: 'expense' | 'income',
  catIds: string[],
  catNameRegex: RegExp | null,
  subNameRegex: RegExp | null
): { categoryId?: string; subcategoryId?: string } => {
  const pool = categories.filter((c) => c.type === txType);
  let cat =
    catIds.map((id) => pool.find((c) => c.id === id)).find(Boolean) ||
    (catNameRegex ? pool.find((c) => catNameRegex.test(c.name)) : undefined);

  // If no primary category matched by ID/name, search all categories of that type for a matching subcategory
  if (!cat && subNameRegex) {
    for (const c of pool) {
      const sub = (c.subcategories || []).find((s) => subNameRegex.test(s.name));
      if (sub) return { categoryId: c.id, subcategoryId: sub.id };
    }
    return {};
  }

  if (!cat) return {};

  let subId: string | undefined;
  if (subNameRegex && cat.subcategories && cat.subcategories.length > 0) {
    const matchedSub = cat.subcategories.find((s) => subNameRegex.test(s.name));
    if (matchedSub) subId = matchedSub.id;
  }

  // If not found under primary cat, check if another category has an exact subcategory match
  if (!subId && subNameRegex) {
    for (const c of pool) {
      const sub = (c.subcategories || []).find((s) => subNameRegex.test(s.name));
      if (sub) return { categoryId: c.id, subcategoryId: sub.id };
    }
  }

  return { categoryId: cat.id, subcategoryId: subId };
};

/**
 * 4-layer smart categorization for MNO/Bank SMS:
 * 1. User-defined rules (highest priority, longest keyword wins)
 * 2. Auto-learned rules (from previous SMS edits)
 * 3. Past transaction history (most frequent category+subcategory for that merchant)
 * 4. Smart built-in Tanzania defaults (matched dynamically to real category & subcategory names)
 */
export const resolveMnoCategorization = (
  item: ParsedMnoTransaction,
  categories: Category[],
  rules: MnoCategoryRule[],
  transactions: Transaction[] = []
): MnoCategoryResolution => {
  if (item.type === 'transfer') {
    return {};
  }

  const hay = `${item.rawText || ''} ${item.counterparty || ''} ${item.note || ''}`.toLowerCase();
  const validCatIds = new Set(categories.map((c) => c.id));
  const validSubByCat = new Map(
    categories.map((c) => [c.id, new Set((c.subcategories || []).map((s) => s.id))])
  );

  const matchRuleList = (
    list: MnoCategoryRule[],
    sourceLabel: 'user_rule' | 'learned_rule'
  ): MnoCategoryResolution | null => {
    const candidates = list
      .filter((r) => {
        if (r.txType !== 'any' && r.txType !== item.type) return false;
        const kw = r.keyword.trim().toLowerCase();
        if (kw.length < 2) return false;
        if (!validCatIds.has(r.category_id)) return false;
        return hay.includes(kw);
      })
      .sort((a, b) => b.keyword.trim().length - a.keyword.trim().length);

    if (candidates.length === 0) return null;
    const best = candidates[0];
    const subValid =
      best.subcategory_id && validSubByCat.get(best.category_id)?.has(best.subcategory_id)
        ? best.subcategory_id
        : undefined;

    return {
      categoryId: best.category_id,
      subcategoryId: subValid,
      walletId: best.wallet_id || undefined,
      matchSource: sourceLabel,
      matchedKeyword: best.keyword,
    };
  };

  // Layer 1: User-defined rules
  const userMatch = matchRuleList(
    rules.filter((r) => r.source === 'user'),
    'user_rule'
  );
  if (userMatch) return userMatch;

  // Layer 2: Auto-learned rules
  const learnedMatch = matchRuleList(
    rules.filter((r) => r.source === 'learned'),
    'learned_rule'
  );
  if (learnedMatch) return learnedMatch;

  // Layer 3: Past transaction history for same merchant
  const merchantKw = extractMerchantKeyword(item).toLowerCase();
  if (merchantKw.length >= 4 && merchantKw !== item.provider.toLowerCase() && transactions.length > 0) {
    const counts = new Map<string, { catId: string; subId?: string; count: number }>();
    for (const tx of transactions) {
      if (tx.type !== item.type || !tx.category_id || !validCatIds.has(tx.category_id)) continue;
      const txNote = (tx.note || '').toLowerCase();
      if (!txNote.includes(merchantKw)) continue;
      const subId =
        tx.subcategory_id && validSubByCat.get(tx.category_id)?.has(tx.subcategory_id)
          ? tx.subcategory_id
          : undefined;
      const key = `${tx.category_id}|${subId || ''}`;
      const existing = counts.get(key);
      if (existing) existing.count += 1;
      else counts.set(key, { catId: tx.category_id, subId, count: 1 });
    }
    let bestHist: { catId: string; subId?: string; count: number } | null = null;
    for (const entry of counts.values()) {
      if (!bestHist || entry.count > bestHist.count) bestHist = entry;
    }
    if (bestHist) {
      return {
        categoryId: bestHist.catId,
        subcategoryId: bestHist.subId,
        matchSource: 'history',
        matchedKeyword: extractMerchantKeyword(item),
      };
    }
  }

  // Layer 4: Smart Built-in Tanzania defaults (Category + Subcategory)
  if (item.type === 'income') {
    if (/riba|gawio|dividend|interest/i.test(hay)) {
      const m = findCategoryAndSub(
        categories,
        'income',
        ['cat-investment', 'cat-rewards'],
        /invest|reward|interest/i,
        /interest|dividend|riba|gawio|return/i
      );
      if (m.categoryId) return { ...m, matchSource: 'default' };
    }
    if (/salary|mshahara|payroll/i.test(hay)) {
      const m = findCategoryAndSub(categories, 'income', ['cat-salary'], /salary/i, /salary|monthly|wage/i);
      if (m.categoryId) return { ...m, matchSource: 'default' };
    }
    return {};
  }

  // Expense defaults
  const expensePatterns: {
    test: RegExp;
    catIds: string[];
    catName: RegExp;
    subName: RegExp;
  }[] = [
    {
      test: /tukuza|luku|mita:|tanesco/i,
      catIds: ['cat-housing'],
      catName: /hous|utilit|bill/i,
      subName: /electric|luku|power|utilit/i,
    },
    {
      test: /dawasa|duwasa|water\s+bill/i,
      catIds: ['cat-housing'],
      catName: /hous|utilit|bill/i,
      subName: /water|utilit/i,
    },
    {
      test: /bando|bundle|kifurushi|airtime|vocha|internet|wifi|fiber/i,
      catIds: ['cat-housing'],
      catName: /hous|utilit|bill|phone|internet/i,
      subName: /internet|data|bundle|phone|airtime|mobile|wifi|utilit/i,
    },
    {
      test: /youtube|netflix|spotify|dstv|azamtv|icloud|apple\.com|google\s+play|showmax/i,
      catIds: ['cat-entertainment', 'cat-fun'],
      catName: /entertain|fun|subscrip/i,
      subName: /subscrip|stream|tv|media|music|video/i,
    },
    {
      test: /aliexpress|amazon|jumia|kikuu|shein|ebay/i,
      catIds: ['cat-shopping'],
      catName: /shop/i,
      subName: /online|electr|gadget|cloth|general/i,
    },
    {
      test: /\bbolt\b|\buber\b|indrive|faras|totalenergies|oryx|puma\s+energy|lake\s+oil|petrol|fuel/i,
      catIds: ['cat-transport'],
      catName: /transport|travel|commut/i,
      subName: /fuel|gas|petrol|ride|taxi|uber|bolt|fare/i,
    },
    {
      test: /kfc|pizza|restaurant|cafe|bakery|supermarket|shoppers|village\s+market/i,
      catIds: ['cat-food'],
      catName: /food|dining/i,
      subName: /grocer|dining|restaurant|eat|coffee|snack|lunch|dinner/i,
    },
    {
      test: /pharmacy|hospital|clinic|dispensary|nhif|medical/i,
      catIds: ['cat-health'],
      catName: /health|med/i,
      subName: /pharm|med|doctor|hosp|clinic/i,
    },
  ];

  for (const pat of expensePatterns) {
    if (pat.test.test(hay)) {
      const m = findCategoryAndSub(categories, 'expense', pat.catIds, pat.catName, pat.subName);
      if (m.categoryId) return { ...m, matchSource: 'default' };
    }
  }

  return {};
};
