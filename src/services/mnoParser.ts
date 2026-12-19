import type { Category, DebtItem, Transaction, TransactionType, Wallet } from '../types';

export type MnoProvider = 'Selcom' | 'HaloPesa' | 'Mixx by Yas' | 'CRDB' | 'Mobile Money';

export interface ParsedMnoTransaction {
  id: string;
  provider: MnoProvider;
  toProvider?: MnoProvider;
  type: TransactionType; // 'income' | 'expense' | 'transfer'
  amount: number; // total amount (or principal for transfers)
  tax_amount: number; // fee / Ada
  currency: string;
  date: string; // YYYY-MM-DD
  time?: string; // HH:mm
  counterparty?: string;
  note: string;
  ref?: string;
  toRef?: string;
  updatedBalance?: number;
  toUpdatedBalance?: number;
  suggestedWalletId?: string;
  suggestedToWalletId?: string;
  suggestedCategoryId?: string;
  suggestedSubcategoryId?: string;
  categoryMatchSource?: 'user_rule' | 'learned_rule' | 'history' | 'default';
  pairedIds?: string[];
  rawText: string;
}

export interface MnoContactMatch {
  personName: string;
  owedToMe: number;
  iOwe: number;
  openDebts: DebtItem[];
}

const parseAmount = (raw?: string): number => {
  if (!raw) return 0;
  const cleaned = raw.replace(/,/g, '').trim();
  const n = parseFloat(cleaned);
  return isNaN(n) ? 0 : Math.round(n * 100) / 100;
};

const pad2 = (n: number) => String(n).padStart(2, '0');

const normalizeDate = (rawDate: string): string => {
  // YYYY-MM-DD
  const iso = rawDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

  // DD/MM/YYYY or DD/MM/YY
  const dmy = rawDate.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (dmy) {
    const day = pad2(parseInt(dmy[1], 10));
    const mon = pad2(parseInt(dmy[2], 10));
    const yrRaw = parseInt(dmy[3], 10);
    const yr = yrRaw < 100 ? 2000 + yrRaw : yrRaw;
    return `${yr}-${mon}-${day}`;
  }

  const now = new Date();
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
};

const extractDateTime = (text: string): { date: string; time?: string; hasExplicitDate: boolean } => {
  // 2026-12-12 21:02:21 or 2026-12-11T17:58
  const isoMatch = text.match(/(\d{4}-\d{2}-\d{2})[T\s]+(\d{2}:\d{2})(?::\d{2})?/);
  if (isoMatch) {
    return { date: isoMatch[1], time: isoMatch[2], hasExplicitDate: true };
  }
  // 30/11/2026 09:09:49 or 04/12/26 21:06
  const dmyMatch = text.match(/(\d{1,2}\/\d{1,2}\/\d{2,4})\s+(\d{2}:\d{2})(?::\d{2})?/);
  if (dmyMatch) {
    return { date: normalizeDate(dmyMatch[1]), time: dmyMatch[2], hasExplicitDate: true };
  }
  const now = new Date();
  return {
    date: `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`,
    time: `${pad2(now.getHours())}:${pad2(now.getMinutes())}`,
    hasExplicitDate: false,
  };
};

const isOtpOrIgnoredMessage = (text: string): boolean => {
  const lower = text.toLowerCase();
  if (
    lower.includes('enter code') ||
    lower.includes('to verify your') ||
    lower.includes('do not share this code') ||
    lower.includes('one time password') ||
    lower.includes('otp is')
  ) {
    return true;
  }
  return false;
};

const matchWalletForProvider = (provider: MnoProvider, wallets: Wallet[]): string | undefined => {
  if (!wallets.length) return undefined;
  const keywords: Record<MnoProvider, string[]> = {
    Selcom: ['selcom'],
    HaloPesa: ['halopesa', 'halo'],
    'Mixx by Yas': ['mixx', 'mix', 'tigo', 'yas'],
    CRDB: ['crdb'],
    'Mobile Money': ['mobile', 'mpesa', 'm-pesa', 'mix', 'airtel'],
  };
  const keys = keywords[provider] || [];
  for (const k of keys) {
    const found = wallets.find((w) => w.name.toLowerCase().includes(k));
    if (found) return found.id;
  }
  return wallets[0]?.id;
};

const suggestCategory = (
  type: TransactionType,
  text: string,
  counterparty: string | undefined,
  categories: Category[]
): string | undefined => {
  const hay = `${text} ${counterparty || ''}`.toLowerCase();
  const findCat = (id: string) => categories.find((c) => c.id === id)?.id;

  if (type === 'income') {
    if (hay.includes('riba') || hay.includes('gawio') || hay.includes('dividend') || hay.includes('interest')) {
      return findCat('cat-investment') || findCat('cat-rewards');
    }
    return undefined;
  }

  // Expense hints
  if (
    hay.includes('tukuza') ||
    hay.includes('luku') ||
    hay.includes('mita:') ||
    hay.includes('bando') ||
    hay.includes('bundle') ||
    hay.includes('kifurushi') ||
    hay.includes('dawasa')
  ) {
    return findCat('cat-housing');
  }
  if (hay.includes('youtube') || hay.includes('netflix') || hay.includes('spotify') || hay.includes('dstv')) {
    return findCat('cat-fun') || findCat('cat-housing');
  }
  if (hay.includes('aliexpress') || hay.includes('amazon') || hay.includes('jumia')) {
    return findCat('cat-shopping');
  }
  return undefined;
};

/**
 * Parse a single Tanzania MNO / Bank SMS or notification text.
 * Supports Selcom, HaloPesa, Mixx by Yas, and CRDB (English & Swahili).
 */
export const parseSingleMnoSms = (
  rawText: string,
  wallets: Wallet[] = [],
  categories: Category[] = []
): ParsedMnoTransaction | null => {
  const parsed = parseSingleMnoSmsCore(rawText, wallets, categories);
  if (!parsed) return null;
  if (parsed.ref && !parsed.note.toLowerCase().includes(parsed.ref.toLowerCase())) {
    return { ...parsed, note: `${parsed.note} • Ref: ${parsed.ref}` };
  }
  return parsed;
};

const parseSingleMnoSmsCore = (
  rawText: string,
  wallets: Wallet[] = [],
  categories: Category[] = []
): ParsedMnoTransaction | null => {
  const text = rawText.replace(/\s+/g, ' ').trim();
  if (!text || text.length < 15 || isOtpOrIgnoredMessage(text)) return null;

  const { date, time } = extractDateTime(text);

  // 1. SELCOM
  // "1212156RGA Confirmed. You have received TZS 16,000.00 from JOHN SOLOMON MADAHA - DTB (...) on 2026-12-12 21:02:21. Updated balance is TZS 16,278.56."
  // "1213157HRQ Confirmed. You have paid TZS 15,700.00 to GOOGLE YouTube using your card ending 5282 on 2026-12-13 00:36:53. Updated balance is TZS 578.56."
  const selcomMatch = text.match(
    /\b([A-Z0-9]{8,14})\s+Confirmed\.\s+You have\s+(received|paid)\s+([A-Z]{3})\s+([\d,]+(?:\.\d+)?)\s+(from|to)\s+(.+?)\s+(?:using your card[^.]*?\s+)?on\s+\d{4}-\d{2}-\d{2}/i
  );
  if (selcomMatch) {
    const ref = selcomMatch[1];
    const dir = selcomMatch[2].toLowerCase() === 'received' ? 'income' : 'expense';
    const currency = selcomMatch[3].toUpperCase();
    const amount = parseAmount(selcomMatch[4]);
    const counterparty = selcomMatch[6].replace(/\s*\([^)]*\)\s*$/, '').trim();
    const balMatch = text.match(/Updated balance is\s+[A-Z]{3}\s+([\d,]+(?:\.\d+)?)/i);
    const updatedBalance = balMatch ? parseAmount(balMatch[1]) : undefined;
    const provider: MnoProvider = 'Selcom';
    return {
      id: `mno-${ref}`,
      provider,
      type: dir,
      amount,
      tax_amount: 0,
      currency,
      date,
      time,
      counterparty,
      note: `${dir === 'income' ? 'From' : 'To'} ${counterparty} (Selcom ${ref})`,
      ref,
      updatedBalance,
      suggestedWalletId: matchWalletForProvider(provider, wallets),
      suggestedCategoryId: suggestCategory(dir, text, counterparty, categories),
      rawText: text,
    };
  }

  // 2. HALOPESA (Swahili & English)
  const isHaloPesa =
    /\bTnx\s+\d{10,}/i.test(text) ||
    /HaloPesa/i.test(text) ||
    /Kitambulisho cha Muamala:/i.test(text);
  if (isHaloPesa) {
    const refMatch = text.match(/(?:Tnx|Transaction ID:|Kitambulisho cha Muamala:)\s*([A-Z0-9]+)/i);
    const ref = refMatch?.[1];
    const balMatch = text.match(/(?:Salio(?: lako)? jipya(?:\s+ni)?:?|Balance:)\s*([\d,]+(?:\.\d+)?)\s*TZS/i);
    const updatedBalance = balMatch ? parseAmount(balMatch[1]) : undefined;
    const feeMatch = text.match(/(?:Ada|Fee):\s*([\d,]+(?:\.\d+)?)\s*TZS/i);
    const fee = feeMatch ? parseAmount(feeMatch[1]) : 0;

    // Inflow: Umewekewa / Umepokea
    const haloIn = text.match(
      /(Umewekewa|Umepokea)\s+([\d,]+(?:\.\d+)?)\s*TZS\b(?:.*?(?:kutoka|kama\s+riba\s+kutoka)\s+([^.]+?)(?:\s+(?:tarehe|mnamo)|\.|$))?/i
    );
    if (haloIn) {
      const amount = parseAmount(haloIn[2]);
      const isInterest = /kama\s+riba/i.test(text);
      const rawParty = haloIn[3]?.replace(/\([^)]*\)/g, '').trim();
      const counterparty = isInterest ? 'HaloPesa Interest (Riba)' : rawParty || 'HaloPesa';
      const provider: MnoProvider = 'HaloPesa';
      return {
        id: `mno-${ref || Date.now()}`,
        provider,
        type: 'income',
        amount,
        tax_amount: 0,
        currency: 'TZS',
        date,
        time,
        counterparty,
        note: isInterest ? 'HaloPesa Interest (Riba)' : `From ${counterparty} (HaloPesa)`,
        ref,
        updatedBalance,
        suggestedWalletId: matchWalletForProvider(provider, wallets),
        suggestedCategoryId: suggestCategory('income', text, counterparty, categories),
        rawText: text,
      };
    }

    // Outflow: Umelipa / You have paid
    const haloOut = text.match(
      /(?:Umelipa|You have paid)\s+([\d,]+(?:\.\d+)?)\s*TZS\b/i
    );
    if (haloOut) {
      const baseAmount = parseAmount(haloOut[1]);
      const totalAmount = Math.round((baseAmount + fee) * 100) / 100;
      const isBundle = /bando|buy bundle|kifurushi/i.test(text);
      const targetMatch = text.match(/(?:kwa|for phone number)\s+([A-Z0-9\s-]{4,25}?)(?:\s+(?:tarehe|of|via)|\.|$)/i);
      const counterparty = isBundle
        ? `Bundle${targetMatch?.[1] ? ` (${targetMatch[1].trim()})` : ''}`
        : targetMatch?.[1]?.trim() || 'HaloPesa Payment';
      const provider: MnoProvider = 'HaloPesa';
      return {
        id: `mno-${ref || Date.now()}`,
        provider,
        type: 'expense',
        amount: totalAmount,
        tax_amount: fee,
        currency: 'TZS',
        date,
        time,
        counterparty,
        note: `${counterparty} (HaloPesa)`,
        ref,
        updatedBalance,
        suggestedWalletId: matchWalletForProvider(provider, wallets),
        suggestedCategoryId: suggestCategory('expense', text, counterparty, categories),
        rawText: text,
      };
    }
  }

  // 3. CRDB
  // "Muamala umefanikiwa. Umeweka TSh 200000.00 kwenye akaunti 01525****7600 Tarehe 2026-12-11 17:58:34.575 REF: 1a2659cf5d28fa94. CRDB Wakala"
  // "Dear Customer, you have received TZS200,000.00 in your account number: 0152********600 2026-12-11T17:58 REF:FT26345Y3Y66"
  const isCrdb =
    /CRDB/i.test(text) ||
    /in your account number:/i.test(text) ||
    /Umeweka\s+TSh\s*[\d,]+(?:\.\d+)?\s+kwenye akaunti/i.test(text);
  if (isCrdb) {
    const refMatch = text.match(/REF:\s*([A-Z0-9]+)/i);
    const ref = refMatch?.[1];
    const crdbIn = text.match(/(?:Umeweka|you have received)\s+(?:TSh|TZS)\s*([\d,]+(?:\.\d+)?)/i);
    if (crdbIn) {
      const amount = parseAmount(crdbIn[1]);
      const isWakala = /wakala/i.test(text);
      const counterparty = isWakala ? 'CRDB Wakala Deposit' : 'CRDB Deposit';
      const provider: MnoProvider = 'CRDB';
      return {
        id: `mno-${ref || Date.now()}`,
        provider,
        type: 'income',
        amount,
        tax_amount: 0,
        currency: 'TZS',
        date,
        time,
        counterparty,
        note: `${counterparty}${ref ? ` (${ref})` : ''}`,
        ref,
        suggestedWalletId: matchWalletForProvider(provider, wallets),
        suggestedCategoryId: suggestCategory('income', text, counterparty, categories),
        rawText: text,
      };
    }
    const crdbOut = text.match(/(?:Umetoa|you have withdrawn|debited|paid)\s+(?:TSh|TZS)\s*([\d,]+(?:\.\d+)?)/i);
    if (crdbOut) {
      const amount = parseAmount(crdbOut[1]);
      const provider: MnoProvider = 'CRDB';
      return {
        id: `mno-${ref || Date.now()}`,
        provider,
        type: 'expense',
        amount,
        tax_amount: 0,
        currency: 'TZS',
        date,
        time,
        counterparty: 'CRDB',
        note: `CRDB Withdrawal/Payment${ref ? ` (${ref})` : ''}`,
        ref,
        suggestedWalletId: matchWalletForProvider(provider, wallets),
        suggestedCategoryId: suggestCategory('expense', text, 'CRDB', categories),
        rawText: text,
      };
    }
  }

  // 4. MIXX BY YAS (Tigo Pesa)
  const isMixx =
    /Mixx/i.test(text) ||
    /Kumbukumbu\s+No\.?/i.test(text) ||
    /Malipo\s+(?:ya\s+TSh|yamekamilika)/i.test(text) ||
    /Umetuma\s+(?:kikamilifu\s+)?TSh/i.test(text) ||
    /Umepokea\s+TSh/i.test(text);
  if (isMixx) {
    const refMatch = text.match(/(?:Kumbukumbu\s+No\.?:?|Namba\s+ya\s+muamala:|Muamala:)\s*([A-Z0-9]+)/i);
    const ref = refMatch?.[1];
    const balMatch = text.match(/Salio(?:\s+lako)?\s+jipya(?:\s+ni)?:?\s*(?:TSh|Tsh|TZS)\s*([\d,]+(?:\.\d+)?)/i);
    const updatedBalance = balMatch ? parseAmount(balMatch[1]) : undefined;
    // Note: on Mixx, "Ada TSh 45. VAT TSh 7" -> Ada (45) / Jumla ya makato (45) is the total fee charged on top of base!
    const feeMatch = text.match(/(?:Jumla ya makato|Ada)\s*(?:TSh|Tsh|TZS)\s*([\d,]+(?:\.\d+)?)/i);
    const fee = feeMatch ? parseAmount(feeMatch[1]) : 0;
    const provider: MnoProvider = 'Mixx by Yas';

    // Inflow: Umepokea TSh X kutoka kwa ...
    const mixxIn = text.match(/Umepokea\s+(?:TSh|Tsh|TZS)\s*([\d,]+(?:\.\d+)?)\s+kutoka\s+(?:kwa\s+)?([^,.]+)/i);
    if (mixxIn) {
      const amount = parseAmount(mixxIn[1]);
      const isGawio = /gawio/i.test(text);
      const counterparty = isGawio
        ? 'Mixx by Yas (Gawio)'
        : mixxIn[2].replace(/\s+/g, ' ').trim();
      return {
        id: `mno-${ref || Date.now()}`,
        provider,
        type: 'income',
        amount,
        tax_amount: 0,
        currency: 'TZS',
        date,
        time,
        counterparty,
        note: isGawio ? 'Mixx by Yas Gawio' : `From ${counterparty} (Mixx)`,
        ref,
        updatedBalance,
        suggestedWalletId: matchWalletForProvider(provider, wallets),
        suggestedCategoryId: suggestCategory('income', text, counterparty, categories),
        rawText: text,
      };
    }

    // Outflow 1: Umetuma (kikamilifu) TSh X kwenda kwa ...
    const mixxSend = text.match(
      /Umetuma\s+(?:kikamilifu\s+)?(?:TSh|Tsh|TZS)\s*([\d,]+(?:\.\d+)?)\s+kwenda\s+(?:kwa\s+)?([^.]+)/i
    );
    if (mixxSend) {
      const baseAmount = parseAmount(mixxSend[1]);
      const totalAmount = Math.round((baseAmount + fee) * 100) / 100;
      const counterparty = mixxSend[2].replace(/^mpokeaji wa\s+/i, '').trim();
      return {
        id: `mno-${ref || Date.now()}`,
        provider,
        type: 'expense',
        amount: totalAmount,
        tax_amount: fee,
        currency: 'TZS',
        date,
        time,
        counterparty,
        note: `Sent to ${counterparty} (Mixx)`,
        ref,
        updatedBalance,
        suggestedWalletId: matchWalletForProvider(provider, wallets),
        suggestedCategoryId: suggestCategory('expense', text, counterparty, categories),
        rawText: text,
      };
    }

    // Outflow 2: Malipo ya TSh X yamekamilika kwenda TUKUZA...
    const mixxBill = text.match(
      /Malipo\s+ya\s+(?:TSh|Tsh|TZS)\s*([\d,]+(?:\.\d+)?)\s+yamekamilika\s+kwenda\s+([^.]+)/i
    );
    if (mixxBill) {
      const amount = parseAmount(mixxBill[1]);
      const counterparty = mixxBill[2].trim();
      return {
        id: `mno-${ref || Date.now()}`,
        provider,
        type: 'expense',
        amount: Math.round((amount + fee) * 100) / 100,
        tax_amount: fee,
        currency: 'TZS',
        date,
        time,
        counterparty,
        note: `Paid ${counterparty} (Mixx)`,
        ref,
        updatedBalance,
        suggestedWalletId: matchWalletForProvider(provider, wallets),
        suggestedCategoryId: suggestCategory('expense', text, counterparty, categories),
        rawText: text,
      };
    }

    // Outflow 3: Malipo yamekamilika. Kiasi Tsh10,000.
    const mixxSimplePay = text.match(/Malipo\s+yamekamilika\.\s+Kiasi\s+(?:TSh|Tsh|TZS)\s*([\d,]+(?:\.\d+)?)/i);
    if (mixxSimplePay) {
      const amount = parseAmount(mixxSimplePay[1]);
      return {
        id: `mno-${ref || Date.now()}`,
        provider,
        type: 'expense',
        amount: Math.round((amount + fee) * 100) / 100,
        tax_amount: fee,
        currency: 'TZS',
        date,
        time,
        counterparty: 'Mixx Payment',
        note: `Mixx Payment${ref ? ` (${ref})` : ''}`,
        ref,
        updatedBalance,
        suggestedWalletId: matchWalletForProvider(provider, wallets),
        suggestedCategoryId: suggestCategory('expense', text, 'Mixx Payment', categories),
        rawText: text,
      };
    }
  }

  return null;
};

/**
 * Splits a multi-SMS clipboard dump into individual messages, parses each,
 * and deduplicates by transaction reference or same-minute (provider + type + amount).
 */
export const parseMnoMessages = (
  bulkText: string,
  wallets: Wallet[] = [],
  categories: Category[] = []
): ParsedMnoTransaction[] => {
  if (!bulkText || !bulkText.trim()) return [];

  // Split on common message boundaries (blank lines, day/time headers from SMS apps, or known SMS prefixes)
  const lines = bulkText.split(/\r?\n/);
  const chunks: string[] = [];
  let current: string[] = [];

  const isDayHeader = (line: string) =>
    /^(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Today|Yesterday)\b.*?(?:AM|PM)$/i.test(line.trim()) ||
    /^\d{1,2}:\d{2}\s*(?:AM|PM)$/i.test(line.trim());

  const isNewSmsStart = (line: string) => {
    const t = line.trim();
    return (
      /^[A-Z0-9]{8,14}\s+Confirmed\./i.test(t) ||
      /^Tnx\s+\d{10,}/i.test(t) ||
      /^Transaction ID:/i.test(t) ||
      /^Kitambulisho cha Muamala:/i.test(t) ||
      /^Enter code\s+\d+/i.test(t) ||
      /^IMEFANIKIWA!/i.test(t) ||
      /^Umepokea\s+TSh/i.test(t) ||
      /^Malipo\s+(?:yamekamilika|ya\s+TSh)/i.test(t) ||
      /^Umetuma\s+/i.test(t) ||
      /^Ndugu Mteja,/i.test(t) ||
      /^Muamala umefanikiwa\./i.test(t) ||
      /^Dear Customer,/i.test(t)
    );
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || isDayHeader(trimmed)) {
      if (current.length > 0) {
        chunks.push(current.join(' '));
        current = [];
      }
      continue;
    }
    if (isNewSmsStart(trimmed) && current.length > 0) {
      // Keep "IMEFANIKIWA!" glued to the Tnx line right below it
      if (current.length === 1 && /^IMEFANIKIWA!$/i.test(current[0].trim())) {
        current.push(trimmed);
      } else {
        chunks.push(current.join(' '));
        current = [trimmed];
      }
    } else {
      current.push(trimmed);
    }
  }
  if (current.length > 0) {
    chunks.push(current.join(' '));
  }

  const results: ParsedMnoTransaction[] = [];
  const seenRefs = new Set<string>();
  const seenFingerprints = new Set<string>();

  for (const chunk of chunks) {
    const parsed = parseSingleMnoSms(chunk, wallets, categories);
    if (!parsed) continue;
    if (parsed.ref && seenRefs.has(parsed.ref)) continue;
    const { hasExplicitDate } = extractDateTime(chunk);
    const fp = `${parsed.provider}|${parsed.type}|${parsed.amount}|${parsed.date}|${parsed.time || ''}`;
    if (hasExplicitDate && seenFingerprints.has(fp)) continue;

    if (parsed.ref) seenRefs.add(parsed.ref);
    if (hasExplicitDate) seenFingerprints.add(fp);
    results.push(parsed);
  }

  return pairSelfTransfers(results);
};

const timeToMinutes = (t?: string): number | null => {
  if (!t) return null;
  const m = t.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
};

/**
 * Pairs matching outgoing (expense) + incoming (income) MNO/bank messages across
 * different providers/wallets within 5 minutes into a single Transfer transaction.
 */
export const pairSelfTransfers = (items: ParsedMnoTransaction[]): ParsedMnoTransaction[] => {
  if (items.length < 2) return items;
  const used = new Set<number>();
  const paired: ParsedMnoTransaction[] = [];

  for (let i = 0; i < items.length; i++) {
    if (used.has(i)) continue;
    const a = items[i];
    let matchedIdx = -1;

    if (a.type === 'expense' || a.type === 'income') {
      for (let j = i + 1; j < items.length; j++) {
        if (used.has(j)) continue;
        const b = items[j];
        if (b.type === a.type || b.type === 'transfer') continue;

        const outTx = a.type === 'expense' ? a : b;
        const inTx = a.type === 'income' ? a : b;

        // Must be different providers (or different matched wallets)
        const diffProvider = outTx.provider !== inTx.provider;
        const diffWallet =
          Boolean(outTx.suggestedWalletId && inTx.suggestedWalletId) &&
          outTx.suggestedWalletId !== inTx.suggestedWalletId;
        if (!diffProvider && !diffWallet) continue;

        // Must be same date and within 5 minutes
        if (outTx.date !== inTx.date) continue;
        const outMin = timeToMinutes(outTx.time);
        const inMin = timeToMinutes(inTx.time);
        if (outMin !== null && inMin !== null && Math.abs(outMin - inMin) > 5) continue;

        // Principal amount must match within 1 TZS
        const outPrincipal = Math.round((outTx.amount - (outTx.tax_amount || 0)) * 100) / 100;
        const principalMatch =
          Math.abs(outPrincipal - inTx.amount) <= 1 || Math.abs(outTx.amount - inTx.amount) <= 1;
        if (!principalMatch) continue;

        matchedIdx = j;
        break;
      }
    }

    if (matchedIdx !== -1) {
      used.add(i);
      used.add(matchedIdx);
      const b = items[matchedIdx];
      const outTx = a.type === 'expense' ? a : b;
      const inTx = a.type === 'income' ? a : b;
      const refSuffix = outTx.ref ? ` • Ref: ${outTx.ref}` : inTx.ref ? ` • Ref: ${inTx.ref}` : '';

      paired.push({
        id: `transfer-${outTx.id}-${inTx.id}`,
        provider: outTx.provider,
        toProvider: inTx.provider,
        type: 'transfer',
        amount: inTx.amount,
        tax_amount: outTx.tax_amount || 0,
        currency: outTx.currency || inTx.currency || 'TZS',
        date: outTx.date,
        time: outTx.time || inTx.time,
        counterparty: `${outTx.provider} → ${inTx.provider}`,
        note: `Transfer ${outTx.provider} → ${inTx.provider}${refSuffix}`,
        ref: outTx.ref || inTx.ref,
        toRef: outTx.ref && inTx.ref && outTx.ref !== inTx.ref ? inTx.ref : undefined,
        updatedBalance: outTx.updatedBalance,
        toUpdatedBalance: inTx.updatedBalance,
        suggestedWalletId: outTx.suggestedWalletId,
        suggestedToWalletId: inTx.suggestedWalletId,
        pairedIds: [outTx.id, inTx.id],
        rawText: `${outTx.rawText}\n---\n${inTx.rawText}`,
      });
    } else {
      used.add(i);
      paired.push(a);
    }
  }

  return paired;
};

/**
 * Checks whether a parsed MNO transaction has already been logged in the DB
 * by matching its reference code (in transaction notes) or exact date/time/amount/wallet.
 */
export const isMnoAlreadyLogged = (
  item: ParsedMnoTransaction,
  transactions: Transaction[]
): boolean => {
  const refs = [item.ref, item.toRef]
    .filter((r): r is string => Boolean(r && r.trim().length >= 6))
    .map((r) => r.trim().toLowerCase());

  for (const tx of transactions) {
    const txNote = (tx.note || '').toLowerCase();
    if (refs.length > 0 && txNote) {
      for (const r of refs) {
        if (txNote.includes(r)) return true;
      }
    }
    if (tx.date === item.date && Math.abs((tx.amount || 0) - item.amount) < 0.01) {
      const sameType = tx.type === item.type;
      const sameWallet = !item.suggestedWalletId || tx.wallet_id === item.suggestedWalletId;
      const sameTime = Boolean(item.time && tx.time && tx.time.slice(0, 5) === item.time.slice(0, 5));
      if (sameType && sameWallet && sameTime) return true;
    }
  }
  return false;
};

/**
 * Matches a parsed MNO transaction's counterparty against known contacts from debts/loans.
 */
export const matchMnoContact = (
  item: ParsedMnoTransaction,
  debts: DebtItem[]
): MnoContactMatch | null => {
  if (item.type === 'transfer') return null;
  const hay = `${item.counterparty || ''} ${item.note || ''}`.toLowerCase();
  if (!hay.trim() || debts.length === 0) return null;

  // Group debts by normalized person name
  const byPerson = new Map<string, { displayName: string; openDebts: DebtItem[]; owedToMe: number; iOwe: number }>();
  for (const d of debts) {
    const rawName = (d.person_name || '').trim();
    if (rawName.length < 3) continue;
    const key = rawName.toLowerCase();
    const entry = byPerson.get(key) || { displayName: rawName, openDebts: [], owedToMe: 0, iOwe: 0 };
    if (d.status !== 'settled') {
      const rem = Math.max(0, (d.amount || 0) - (d.paid_amount || 0));
      if (rem > 0.009) {
        entry.openDebts.push(d);
        if (d.type === 'lent') entry.owedToMe += rem;
        else entry.iOwe += rem;
      }
    }
    byPerson.set(key, entry);
  }

  let best: MnoContactMatch | null = null;
  let bestScore = 0;

  for (const [key, info] of byPerson.entries()) {
    // Match full name or significant name tokens (len >= 3) on word boundaries
    const tokens = key.split(/\s+/).filter((t) => t.length >= 3);
    let score = 0;
    if (hay.includes(key)) {
      score += 10 + key.length;
    } else {
      for (const tok of tokens) {
        const re = new RegExp(`\\b${tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
        if (re.test(hay)) score += 5 + tok.length;
      }
    }
    if (score > 0 && info.openDebts.length > 0) score += 4;
    if (score > bestScore) {
      bestScore = score;
      best = {
        personName: info.displayName,
        owedToMe: Math.round(info.owedToMe * 100) / 100,
        iOwe: Math.round(info.iOwe * 100) / 100,
        openDebts: info.openDebts,
      };
    }
  }

  return best;
};
