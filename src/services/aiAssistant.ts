import { getAI, getGenerativeModel, GoogleAIBackend, Schema, ChatSession } from 'firebase/ai';
import { getFirebaseServices } from './firebase';
import type {
  BudgetCycle,
  Category,
  DailyAllowanceStats,
  DebtItem,
  Transaction,
  TransactionType,
  Wallet,
} from '../types';
import { formatLocalDate } from '../utils/date';

export const AI_MODEL_NAME = 'gemini-4-hydrogen';

export interface AiActionBadge {
  label: string;
  detail?: string;
}

export interface AiAssistantContext {
  baseCurrency: string;
  wallets: Wallet[];
  categories: Category[];
  transactions: Transaction[];
  cycleTransactions: Transaction[];
  currentCycle: BudgetCycle | null;
  dailyAllowanceStats: DailyAllowanceStats;
  debts: DebtItem[];
  spentInCycle: number;
  incomeInCycle: number;
  getEffectiveAmount: (tx: Transaction) => number;
  addTransaction: (params: {
    wallet_id: string;
    to_wallet_id?: string;
    category_id?: string;
    subcategory_id?: string;
    type: TransactionType;
    amount: number;
    tax_amount?: number;
    currency?: string;
    date: string;
    time?: string;
    is_paid?: boolean;
    note?: string;
  }) => Promise<void>;
  addDebt: (params: {
    type: 'lent' | 'borrowed';
    person_name: string;
    amount: number;
    currency?: string;
    date: string;
    note?: string;
    wallet_id?: string;
    origin_transaction_id?: string;
  }) => Promise<void>;
  recordDebtPayment: (
    debtId: string,
    paidAmount: number,
    options?: {
      recordExcessAsCredit?: boolean;
      transactionId?: string;
      disableSpillover?: boolean;
    }
  ) => Promise<void>;
  getLastCreatedTransactionId: () => string | null;
}

const AI_TOOLS = [
  {
    functionDeclarations: [
      {
        name: 'get_financial_overview',
        description:
          'Get the user current budget cycle summary, daily allowance, all wallet balances, cycle income/spending, and net loan totals.',
        parameters: Schema.object({
          properties: {},
        }),
      },
      {
        name: 'get_loans_summary',
        description:
          'Get open loans (who owes the user and who the user owes), optionally filtered by a person name.',
        parameters: Schema.object({
          properties: {
            personName: Schema.string({
              description: 'Optional person name to filter by (case-insensitive substring), e.g. James or Madaha.',
            }),
          },
          optionalProperties: ['personName'],
        }),
      },
      {
        name: 'get_spending_by_category',
        description:
          'Get the current budget cycle spending breakdown grouped by category (including transfer fees, excluding split loans and pass-through spending).',
        parameters: Schema.object({
          properties: {},
        }),
      },
      {
        name: 'search_transactions',
        description:
          'Search recent transactions by note/keyword, category name, wallet name, or type.',
        parameters: Schema.object({
          properties: {
            query: Schema.string({ description: 'Optional keyword to match in transaction notes.' }),
            categoryName: Schema.string({ description: 'Optional category name filter.' }),
            walletName: Schema.string({ description: 'Optional wallet name filter.' }),
            type: Schema.string({ description: 'Optional type: expense, income, or transfer.' }),
            currentCycleOnly: Schema.boolean({
              description: 'If true, only search within the active budget cycle. Defaults to true.',
            }),
            limit: Schema.integer({ description: 'Max number of transactions to return (default 15, max 30).' }),
          },
          optionalProperties: ['query', 'categoryName', 'walletName', 'type', 'currentCycleOnly', 'limit'],
        }),
      },
      {
        name: 'log_transaction',
        description:
          'Log a new expense, income, or wallet transfer directly into Just Budget. Supports equal bill splits (splitWith) and buying on behalf of someone (onBehalfOf).',
        parameters: Schema.object({
          properties: {
            type: Schema.string({ description: 'Transaction type: expense, income, or transfer.' }),
            amount: Schema.number({ description: 'Positive numeric amount in the user currency.' }),
            walletName: Schema.string({
              description: 'Source wallet name (e.g. Cash, Selcom, HaloPesa, Mixx, CRDB). Defaults to primary wallet if omitted.',
            }),
            toWalletName: Schema.string({
              description: 'Destination wallet name (required when type is transfer).',
            }),
            categoryName: Schema.string({
              description: 'Category name (e.g. Food, Housing, Transport, Entertainment, Shopping, Loans).',
            }),
            subcategoryName: Schema.string({
              description: 'Optional subcategory name (e.g. Lunch, Electricity, Subscriptions).',
            }),
            note: Schema.string({ description: 'Short description or memo for the transaction.' }),
            date: Schema.string({ description: 'Optional YYYY-MM-DD date. Defaults to today.' }),
            taxAmount: Schema.number({ description: 'Optional transaction fee/tax amount.' }),
            splitWith: Schema.array({
              description: 'Optional list of other people names to split this expense equally with (including the user).',
              items: Schema.string(),
            }),
            onBehalfOf: Schema.string({
              description:
                'Optional person name when buying something on behalf of someone else (pass-through: 0 personal spending, offsets credit you owe them or creates a loan).',
            }),
          },
          optionalProperties: [
            'walletName',
            'toWalletName',
            'categoryName',
            'subcategoryName',
            'note',
            'date',
            'taxAmount',
            'splitWith',
            'onBehalfOf',
          ],
        }),
      },
      {
        name: 'record_loan',
        description:
          'Record a standalone loan/IOU where the user lent money to someone or borrowed money from someone.',
        parameters: Schema.object({
          properties: {
            type: Schema.string({ description: 'lent (they owe me) or borrowed (I owe them).' }),
            personName: Schema.string({ description: 'Person name, e.g. James or Madaha.' }),
            amount: Schema.number({ description: 'Positive numeric loan amount.' }),
            walletName: Schema.string({ description: 'Optional wallet name if cash moved in/out of a wallet.' }),
            note: Schema.string({ description: 'Optional reason or memo.' }),
            date: Schema.string({ description: 'Optional YYYY-MM-DD date. Defaults to today.' }),
          },
          optionalProperties: ['walletName', 'note', 'date'],
        }),
      },
    ],
  },
];

const findWalletByName = (wallets: Wallet[], name?: string): Wallet | undefined => {
  if (!wallets.length) return undefined;
  if (!name?.trim()) return wallets.find((w) => w.is_default) || wallets[0];
  const needle = name.trim().toLowerCase();
  return (
    wallets.find((w) => w.name.toLowerCase() === needle) ||
    wallets.find((w) => w.name.toLowerCase().includes(needle)) ||
    wallets.find((w) => needle.includes(w.name.toLowerCase())) ||
    wallets[0]
  );
};

const findCategoryAndSub = (
  categories: Category[],
  type: TransactionType,
  catName?: string,
  subName?: string
): { category?: Category; subcategoryId?: string } => {
  if (type === 'transfer') return {};
  const pool = categories.filter((c) => c.type === type);
  let cat: Category | undefined;
  if (catName?.trim()) {
    const n = catName.trim().toLowerCase();
    cat =
      pool.find((c) => c.name.toLowerCase() === n) ||
      pool.find((c) => c.name.toLowerCase().includes(n)) ||
      pool.find((c) => n.includes(c.name.toLowerCase()));
  }
  let subId: string | undefined;
  if (subName?.trim()) {
    const sn = subName.trim().toLowerCase();
    if (cat?.subcategories?.length) {
      subId =
        cat.subcategories.find((s) => s.name.toLowerCase() === sn)?.id ||
        cat.subcategories.find((s) => s.name.toLowerCase().includes(sn))?.id;
    }
    if (!subId) {
      for (const c of pool) {
        const found = (c.subcategories || []).find(
          (s) => s.name.toLowerCase() === sn || s.name.toLowerCase().includes(sn)
        );
        if (found) {
          cat = c;
          subId = found.id;
          break;
        }
      }
    }
  }
  return { category: cat, subcategoryId: subId };
};

export class JustBudgetAiSession {
  private chat: ChatSession | null = null;

  private ensureChat(ctx: AiAssistantContext): ChatSession {
    if (this.chat) return this.chat;
    const services = getFirebaseServices();
    if (!services) {
      throw new Error('Firebase is not configured. Connect Firebase in Account & Cloud Sync first.');
    }

    const ai = getAI(services.app, { backend: new GoogleAIBackend() });
    const today = formatLocalDate(new Date());
    const walletList = ctx.wallets.map((w) => w.name).join(', ') || 'None';
    const catList = ctx.categories
      .map((c) => `${c.name} (${c.type})`)
      .slice(0, 24)
      .join(', ');

    const systemInstruction = `You are Just Budget AI, a concise, accurate personal finance assistant inside the Just Budget app.
Today's date is ${today}. Base currency is ${ctx.baseCurrency}.
User's wallets: ${walletList}.
User's categories: ${catList}.
Rules:
- Always call the provided tools to read live balances, loans, spending, or transactions — never guess numbers.
- When the user asks to log/record an expense, income, transfer, split, pass-through purchase ("on behalf of"), or loan, execute the tool directly and confirm clearly with exact amounts and wallet names.
- Keep answers concise, friendly, and formatted clearly for a mobile screen. Always include currency (${ctx.baseCurrency}).`;

    const model = getGenerativeModel(ai, {
      model: AI_MODEL_NAME,
      systemInstruction,
      tools: AI_TOOLS as any,
    });

    this.chat = model.startChat();
    return this.chat;
  }

  public reset() {
    this.chat = null;
  }

  public async sendMessage(
    userText: string,
    ctx: AiAssistantContext
  ): Promise<{ reply: string; actions: AiActionBadge[] }> {
    const chat = this.ensureChat(ctx);
    const actions: AiActionBadge[] = [];

    let result = await chat.sendMessage(userText);

    for (let round = 0; round < 6; round++) {
      const calls = result.response.functionCalls?.() ?? [];
      if (!calls.length) break;

      const functionResponses: any[] = [];
      for (const call of calls) {
        const args = (call.args || {}) as Record<string, any>;
        const responseData = await this.executeTool(call.name, args, ctx, actions);
        functionResponses.push({
          functionResponse: {
            id: (call as any).id,
            name: call.name,
            response: responseData,
          },
        });
      }

      result = await chat.sendMessage(functionResponses);
    }

    const reply = result.response.text?.()?.trim() || 'Done!';
    return { reply, actions };
  }

  private async executeTool(
    name: string,
    args: Record<string, any>,
    ctx: AiAssistantContext,
    actions: AiActionBadge[]
  ): Promise<Record<string, any>> {
    const today = formatLocalDate(new Date());
    const nowTime = `${String(new Date().getHours()).padStart(2, '0')}:${String(new Date().getMinutes()).padStart(2, '0')}`;

    if (name === 'get_financial_overview') {
      const openLent = ctx.debts
        .filter((d) => d.status !== 'settled' && d.type === 'lent')
        .reduce((s, d) => s + Math.max(0, d.amount - (d.paid_amount || 0)), 0);
      const openBorrowed = ctx.debts
        .filter((d) => d.status !== 'settled' && d.type === 'borrowed')
        .reduce((s, d) => s + Math.max(0, d.amount - (d.paid_amount || 0)), 0);

      return {
        currency: ctx.baseCurrency,
        currentCycle: ctx.currentCycle
          ? {
              name: ctx.currentCycle.name,
              start_date: ctx.currentCycle.start_date,
              end_date: ctx.currentCycle.end_date,
              target_budget: ctx.currentCycle.target_budget ?? null,
            }
          : null,
        spentInCycle: Math.round(ctx.spentInCycle * 100) / 100,
        incomeInCycle: Math.round(ctx.incomeInCycle * 100) / 100,
        dailyAllowance: {
          availableToday: Math.round(ctx.dailyAllowanceStats.remainingToday * 100) / 100,
          spentToday: Math.round(ctx.dailyAllowanceStats.spentToday * 100) / 100,
          daysRemaining: ctx.dailyAllowanceStats.daysRemaining,
          status: ctx.dailyAllowanceStats.status,
        },
        wallets: ctx.wallets.map((w) => ({
          name: w.name,
          balance: Math.round(w.current_balance * 100) / 100,
          currency: w.currency,
        })),
        totalWalletBalance: Math.round(
          ctx.wallets.reduce((s, w) => s + w.current_balance, 0) * 100
        ) / 100,
        loans: {
          owedToMe: Math.round(openLent * 100) / 100,
          iOwe: Math.round(openBorrowed * 100) / 100,
          netLoans: Math.round((openLent - openBorrowed) * 100) / 100,
        },
      };
    }

    if (name === 'get_loans_summary') {
      const filter = typeof args.personName === 'string' ? args.personName.trim().toLowerCase() : '';
      const open = ctx.debts.filter((d) => {
        if (d.status === 'settled') return false;
        const rem = Math.max(0, d.amount - (d.paid_amount || 0));
        if (rem <= 0.009) return false;
        if (filter && !d.person_name.toLowerCase().includes(filter)) return false;
        return true;
      });

      const byPerson = new Map<string, { person: string; theyOweMe: number; iOweThem: number; count: number }>();
      for (const d of open) {
        const rem = Math.max(0, d.amount - (d.paid_amount || 0));
        const key = d.person_name.trim().toLowerCase();
        const cur = byPerson.get(key) || { person: d.person_name.trim(), theyOweMe: 0, iOweThem: 0, count: 0 };
        if (d.type === 'lent') cur.theyOweMe = Math.round((cur.theyOweMe + rem) * 100) / 100;
        else cur.iOweThem = Math.round((cur.iOweThem + rem) * 100) / 100;
        cur.count += 1;
        byPerson.set(key, cur);
      }

      return {
        currency: ctx.baseCurrency,
        people: Array.from(byPerson.values()).map((p) => ({
          ...p,
          netPosition: Math.round((p.theyOweMe - p.iOweThem) * 100) / 100,
        })),
        openItems: open.slice(0, 25).map((d) => ({
          person: d.person_name,
          type: d.type,
          remaining: Math.round(Math.max(0, d.amount - (d.paid_amount || 0)) * 100) / 100,
          date: d.date,
          note: d.note || '',
        })),
      };
    }

    if (name === 'get_spending_by_category') {
      const byCat = new Map<string, number>();
      for (const tx of ctx.cycleTransactions) {
        if (tx.type === 'expense') {
          const eff = ctx.getEffectiveAmount(tx);
          if (eff <= 0) continue;
          const catName =
            ctx.categories.find((c) => c.id === tx.category_id)?.name || 'Uncategorized';
          byCat.set(catName, Math.round(((byCat.get(catName) || 0) + eff) * 100) / 100);
        } else if (tx.type === 'transfer' && tx.is_paid !== false && (tx.tax_amount || 0) > 0) {
          byCat.set(
            'Transfer Fees',
            Math.round(((byCat.get('Transfer Fees') || 0) + (tx.tax_amount || 0)) * 100) / 100
          );
        }
      }
      const breakdown = Array.from(byCat.entries())
        .map(([category, amount]) => ({ category, amount }))
        .sort((a, b) => b.amount - a.amount);

      return {
        currency: ctx.baseCurrency,
        cycle: ctx.currentCycle?.name || 'Current Cycle',
        totalSpent: Math.round(ctx.spentInCycle * 100) / 100,
        breakdown,
      };
    }

    if (name === 'search_transactions') {
      const cycleOnly = args.currentCycleOnly !== false;
      const pool = cycleOnly ? ctx.cycleTransactions : ctx.transactions;
      const q = typeof args.query === 'string' ? args.query.trim().toLowerCase() : '';
      const catFilter = typeof args.categoryName === 'string' ? args.categoryName.trim().toLowerCase() : '';
      const walletFilter = typeof args.walletName === 'string' ? args.walletName.trim().toLowerCase() : '';
      const typeFilter = typeof args.type === 'string' ? args.type.trim().toLowerCase() : '';
      const limit = Math.min(30, Math.max(1, Number(args.limit) || 15));

      const matched = pool.filter((tx) => {
        if (typeFilter && tx.type !== typeFilter) return false;
        if (q && !(tx.note || '').toLowerCase().includes(q)) return false;
        if (catFilter) {
          const cName = (ctx.categories.find((c) => c.id === tx.category_id)?.name || '').toLowerCase();
          if (!cName.includes(catFilter)) return false;
        }
        if (walletFilter) {
          const wName = (ctx.wallets.find((w) => w.id === tx.wallet_id)?.name || '').toLowerCase();
          if (!wName.includes(walletFilter)) return false;
        }
        return true;
      });

      const totalAmount = matched.reduce((s, t) => s + (t.type === 'expense' ? ctx.getEffectiveAmount(t) : t.amount), 0);

      return {
        currency: ctx.baseCurrency,
        count: matched.length,
        totalAmount: Math.round(totalAmount * 100) / 100,
        transactions: matched.slice(0, limit).map((t) => ({
          date: t.date,
          type: t.type,
          amount: t.amount,
          effectiveAmount: t.type === 'expense' ? ctx.getEffectiveAmount(t) : t.amount,
          wallet: ctx.wallets.find((w) => w.id === t.wallet_id)?.name || '',
          category: ctx.categories.find((c) => c.id === t.category_id)?.name || '',
          note: t.note || '',
        })),
      };
    }

    if (name === 'log_transaction') {
      const txType = (['expense', 'income', 'transfer'].includes(args.type)
        ? args.type
        : 'expense') as TransactionType;
      const amount = Number(args.amount);
      if (!amount || isNaN(amount) || amount <= 0) {
        return { success: false, error: 'Amount must be greater than 0.' };
      }

      const wallet = findWalletByName(ctx.wallets, args.walletName);
      if (!wallet) {
        return { success: false, error: 'No wallet found in Just Budget.' };
      }

      const toWallet =
        txType === 'transfer' ? findWalletByName(ctx.wallets, args.toWalletName) : undefined;
      if (txType === 'transfer' && (!toWallet || toWallet.id === wallet.id)) {
        return { success: false, error: 'Please specify a different destination wallet for transfer.' };
      }

      const { category, subcategoryId } = findCategoryAndSub(
        ctx.categories,
        txType,
        args.categoryName,
        args.subcategoryName
      );
      const txDate = typeof args.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.date) ? args.date : today;
      const taxAmount = Number(args.taxAmount) > 0 ? Number(args.taxAmount) : 0;
      const splitWith: string[] = Array.isArray(args.splitWith)
        ? args.splitWith.map((s: any) => String(s || '').trim()).filter(Boolean)
        : [];
      const onBehalfOf = typeof args.onBehalfOf === 'string' ? args.onBehalfOf.trim() : '';

      let finalNote = typeof args.note === 'string' ? args.note.trim() : '';
      if (onBehalfOf && !finalNote.toLowerCase().includes(onBehalfOf.toLowerCase())) {
        finalNote = finalNote ? `${finalNote} (On behalf of ${onBehalfOf})` : `On behalf of ${onBehalfOf}`;
      }

      const fallbackCatId =
        category?.id ||
        (onBehalfOf && ctx.categories.some((c) => c.id === 'cat-loans-out') ? 'cat-loans-out' : undefined);

      await ctx.addTransaction({
        wallet_id: wallet.id,
        to_wallet_id: toWallet?.id,
        category_id: txType === 'transfer' ? undefined : fallbackCatId,
        subcategory_id: txType === 'transfer' ? undefined : subcategoryId,
        type: txType,
        amount,
        tax_amount: taxAmount,
        currency: wallet.currency || ctx.baseCurrency,
        date: txDate,
        time: nowTime,
        is_paid: true,
        note: finalNote || undefined,
      });

      const createdId = ctx.getLastCreatedTransactionId() || undefined;

      // Handle pass-through On Behalf Of
      if (txType === 'expense' && onBehalfOf) {
        const lower = onBehalfOf.toLowerCase();
        const matchingBorrowed = ctx.debts
          .filter(
            (d) =>
              d.type === 'borrowed' &&
              d.status !== 'settled' &&
              d.person_name.trim().toLowerCase() === lower
          )
          .sort((a, b) => (a.date || '').localeCompare(b.date || ''));

        let rem = amount;
        for (const d of matchingBorrowed) {
          if (rem <= 0.009) break;
          const dRem = Math.max(0, d.amount - (d.paid_amount || 0));
          const applyAmt = Math.min(rem, dRem);
          if (applyAmt > 0.009) {
            await ctx.recordDebtPayment(d.id, applyAmt, {
              recordExcessAsCredit: false,
              transactionId: createdId,
              disableSpillover: true,
            });
            rem = Math.max(0, Math.round((rem - applyAmt) * 100) / 100);
          }
        }
        if (rem > 0.009) {
          await ctx.addDebt({
            type: 'lent',
            person_name: onBehalfOf,
            amount: rem,
            currency: wallet.currency || ctx.baseCurrency,
            date: txDate,
            wallet_id: wallet.id,
            origin_transaction_id: createdId,
            note: finalNote || `Bought on behalf of ${onBehalfOf}`,
          });
        }
        actions.push({
          label: `Logged pass-through for ${onBehalfOf}`,
          detail: `${amount.toLocaleString()} ${wallet.currency || ctx.baseCurrency} • ${wallet.name}`,
        });
        return {
          success: true,
          type: txType,
          amount,
          wallet: wallet.name,
          onBehalfOf,
          personalSpendingImpact: 0,
        };
      }

      // Handle equal split
      if (txType === 'expense' && splitWith.length > 0) {
        const perPerson = Math.round((amount / (splitWith.length + 1)) * 100) / 100;
        for (const person of splitWith) {
          await ctx.addDebt({
            type: 'lent',
            person_name: person,
            amount: perPerson,
            currency: wallet.currency || ctx.baseCurrency,
            date: txDate,
            wallet_id: wallet.id,
            origin_transaction_id: createdId,
            note: finalNote ? `${finalNote} (Split)` : 'Split expense',
          });
        }
        actions.push({
          label: `Logged split ${txType} (${splitWith.join(', ')})`,
          detail: `${amount.toLocaleString()} ${wallet.currency || ctx.baseCurrency} • ${wallet.name}`,
        });
        return {
          success: true,
          type: txType,
          amount,
          wallet: wallet.name,
          category: category?.name || 'Uncategorized',
          splitWith,
          sharePerPerson: perPerson,
        };
      }

      actions.push({
        label:
          txType === 'transfer'
            ? `Transferred ${wallet.name} → ${toWallet?.name}`
            : `Logged ${txType}${category ? ` (${category.name})` : ''}`,
        detail: `${amount.toLocaleString()} ${wallet.currency || ctx.baseCurrency} • ${wallet.name}`,
      });

      return {
        success: true,
        type: txType,
        amount,
        taxAmount,
        wallet: wallet.name,
        toWallet: toWallet?.name,
        category: category?.name || 'Uncategorized',
        date: txDate,
      };
    }

    if (name === 'record_loan') {
      const loanType = args.type === 'borrowed' ? 'borrowed' : 'lent';
      const personName = String(args.personName || '').trim();
      const amount = Number(args.amount);
      if (!personName || !amount || isNaN(amount) || amount <= 0) {
        return { success: false, error: 'Provide a valid personName and positive amount.' };
      }
      const wallet = args.walletName ? findWalletByName(ctx.wallets, args.walletName) : undefined;
      const loanDate = typeof args.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.date) ? args.date : today;
      await ctx.addDebt({
        type: loanType,
        person_name: personName,
        amount,
        currency: wallet?.currency || ctx.baseCurrency,
        date: loanDate,
        wallet_id: wallet?.id,
        note: typeof args.note === 'string' ? args.note.trim() : undefined,
      });
      actions.push({
        label: loanType === 'lent' ? `Recorded loan to ${personName}` : `Recorded debt to ${personName}`,
        detail: `${amount.toLocaleString()} ${wallet?.currency || ctx.baseCurrency}`,
      });
      return { success: true, type: loanType, personName, amount, date: loanDate };
    }

    return { error: `Unknown tool: ${name}` };
  }
}
