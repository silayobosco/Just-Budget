import * as SQLite from 'expo-sqlite';
import { Wallet, Category, Subcategory, Transaction, BudgetCycle, AppSettings } from '../types';

let dbInstance: SQLite.SQLiteDatabase | null = null;

export const getDB = (): SQLite.SQLiteDatabase => {
  if (!dbInstance) {
    dbInstance = SQLite.openDatabaseSync('just_budget.db');
  }
  return dbInstance;
};

export const initDatabase = async () => {
  const db = getDB();

  // Create tables if they do not exist
  db.execSync(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS wallets (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      currency TEXT NOT NULL,
      starting_balance REAL NOT NULL DEFAULT 0,
      current_balance REAL NOT NULL DEFAULT 0,
      color TEXT NOT NULL,
      icon TEXT NOT NULL,
      is_default INTEGER NOT NULL DEFAULT 0,
      goal_amount REAL,
      goal_deadline TEXT,
      spendable_amount REAL
    );

    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      type TEXT NOT NULL, -- 'expense' | 'income'
      icon TEXT NOT NULL,
      color TEXT NOT NULL,
      is_default INTEGER NOT NULL DEFAULT 0,
      exclude_from_analytics INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS subcategories (
      id TEXT PRIMARY KEY,
      category_id TEXT NOT NULL,
      name TEXT NOT NULL,
      FOREIGN KEY (category_id) REFERENCES categories (id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      wallet_id TEXT NOT NULL,
      category_id TEXT,
      subcategory_id TEXT,
      type TEXT NOT NULL, -- 'expense' | 'income' | 'transfer'
      amount REAL NOT NULL,
      tax_amount REAL DEFAULT 0,
      currency TEXT NOT NULL,
      base_amount REAL NOT NULL,
      date TEXT NOT NULL, -- YYYY-MM-DD
      time TEXT,
      is_paid INTEGER DEFAULT 1,
      media_uri TEXT,
      note TEXT,
      to_wallet_id TEXT,
      recurring_bill_id TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT,
      FOREIGN KEY (wallet_id) REFERENCES wallets (id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS budget_cycles (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      target_budget REAL,
      target_income REAL,
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS recurring_bills (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      amount REAL NOT NULL,
      currency TEXT NOT NULL,
      frequency TEXT NOT NULL, -- 'weekly' | 'monthly' | 'yearly'
      type TEXT NOT NULL DEFAULT 'expense', -- 'expense' | 'income'
      due_day INTEGER NOT NULL,
      next_due_date TEXT NOT NULL,
      category_id TEXT,
      subcategory_id TEXT,
      wallet_id TEXT NOT NULL,
      reminder_enabled INTEGER NOT NULL DEFAULT 1,
      is_active INTEGER NOT NULL DEFAULT 1,
      end_type TEXT DEFAULT 'never', -- 'never' | 'after_occurrences' | 'on_date'
      end_occurrences INTEGER,
      end_date TEXT,
      occurrences_count INTEGER DEFAULT 0,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (wallet_id) REFERENCES wallets (id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS budgets (
      id TEXT PRIMARY KEY,
      scope TEXT NOT NULL, -- 'overall' | 'category' | 'subcategory'
      category_id TEXT,
      subcategory_id TEXT,
      amount REAL NOT NULL,
      period TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (category_id) REFERENCES categories (id) ON DELETE CASCADE,
      FOREIGN KEY (subcategory_id) REFERENCES subcategories (id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS debts (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL, -- 'lent' | 'borrowed'
      person_name TEXT NOT NULL,
      amount REAL NOT NULL,
      paid_amount REAL NOT NULL DEFAULT 0,
      currency TEXT NOT NULL,
      date TEXT NOT NULL,
      due_date TEXT,
      note TEXT,
      wallet_id TEXT,
      origin_transaction_id TEXT,
      status TEXT NOT NULL DEFAULT 'open', -- 'open' | 'settled'
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT
    );

    CREATE TABLE IF NOT EXISTS debt_settlements (
      id TEXT PRIMARY KEY NOT NULL,
      transaction_id TEXT,
      debt_id TEXT NOT NULL,
      debt_type TEXT NOT NULL,
      person_name TEXT NOT NULL,
      applied_amount REAL NOT NULL,
      excess_amount REAL NOT NULL DEFAULT 0,
      excess_mode TEXT,
      created_debt_id TEXT,
      currency TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS quick_register_prefs (
      preset_key TEXT PRIMARY KEY,
      status TEXT NOT NULL,
      payload TEXT,
      variable_amount INTEGER DEFAULT 0,
      updated_at TEXT
    );
  `);

  // Safe migrations for table changes
  try {
    db.runSync(`ALTER TABLE budget_cycles ADD COLUMN target_income REAL`);
  } catch {
    // Column already exists
  }
  try {
    db.runSync(`ALTER TABLE transactions ADD COLUMN time TEXT`);
  } catch {}
  try {
    db.runSync(`ALTER TABLE transactions ADD COLUMN is_paid INTEGER DEFAULT 1`);
  } catch {}
  try {
    db.runSync(`ALTER TABLE transactions ADD COLUMN media_uri TEXT`);
  } catch {}
  try {
    db.runSync(`ALTER TABLE transactions ADD COLUMN recurring_bill_id TEXT`);
  } catch {}
  try {
    db.runSync(`ALTER TABLE transactions ADD COLUMN updated_at TEXT`);
  } catch {}
  try {
    db.runSync(`ALTER TABLE transactions ADD COLUMN tax_amount REAL DEFAULT 0`);
  } catch {}
  try {
    db.runSync(`ALTER TABLE debts ADD COLUMN origin_transaction_id TEXT`);
  } catch {}
  try {
    db.runSync(`ALTER TABLE recurring_bills ADD COLUMN type TEXT DEFAULT 'expense'`);
  } catch {}
  try {
    db.runSync(`ALTER TABLE recurring_bills ADD COLUMN end_type TEXT DEFAULT 'never'`);
  } catch {}
  try {
    db.runSync(`ALTER TABLE recurring_bills ADD COLUMN end_occurrences INTEGER`);
  } catch {}
  try {
    db.runSync(`ALTER TABLE recurring_bills ADD COLUMN end_date TEXT`);
  } catch {}
  try {
    db.runSync(`ALTER TABLE recurring_bills ADD COLUMN occurrences_count INTEGER DEFAULT 0`);
  } catch {}
  try {
    db.runSync(`ALTER TABLE recurring_bills ADD COLUMN subcategory_id TEXT`);
  } catch {}
  try {
    db.runSync(`ALTER TABLE recurring_bills ADD COLUMN paid_by TEXT DEFAULT 'wallet'`);
  } catch {}
  try {
    db.runSync(`ALTER TABLE recurring_bills ADD COLUMN split_participants TEXT`);
  } catch {}
  try {
    db.runSync(`ALTER TABLE categories ADD COLUMN exclude_from_analytics INTEGER DEFAULT 0`);
  } catch {}
  try {
    db.runSync(`ALTER TABLE categories ADD COLUMN sort_order INTEGER DEFAULT 0`);
  } catch {}
  try {
    db.runSync(`ALTER TABLE wallets ADD COLUMN goal_amount REAL`);
  } catch {}
  try {
    db.runSync(`ALTER TABLE wallets ADD COLUMN goal_deadline TEXT`);
  } catch {}
  try {
    db.runSync(`ALTER TABLE wallets ADD COLUMN spendable_amount REAL`);
  } catch {}

  // Run migrations & ensure defaults
  ensureDefaultExpenseCategories(db);
  ensureDefaultIncomeCategories(db);

  // Retroactively categorize legacy uncategorized loan settlement transactions under Loans
  try {
    db.runSync(
      `UPDATE transactions
       SET category_id = CASE WHEN type = 'income' THEN 'cat-loans-in' ELSE 'cat-loans-out' END
       WHERE (category_id IS NULL OR category_id = '')
         AND type IN ('expense', 'income')
         AND (
           note LIKE 'Loan settlement (%'
           OR note LIKE 'Loan Repaid:%'
           OR note LIKE 'Loan Paid:%'
           OR id IN (SELECT transaction_id FROM debt_settlements WHERE transaction_id IS NOT NULL)
         )`
    );
  } catch (err) {
    console.warn('Legacy loan categorization migration warning:', err);
  }

  // Retroactively categorize uncategorized wallet reconciliation transactions under Miscellaneous > Wallet Resolution
  try {
    const expSub = db.getFirstSync<{ id: string }>(
      `SELECT id FROM subcategories WHERE category_id = 'cat-misc-out' AND LOWER(name) = 'wallet resolution' LIMIT 1`
    );
    const incSub = db.getFirstSync<{ id: string }>(
      `SELECT id FROM subcategories WHERE category_id = 'cat-misc-in' AND LOWER(name) = 'wallet resolution' LIMIT 1`
    );
    db.runSync(
      `UPDATE transactions
       SET category_id = 'cat-misc-out', subcategory_id = ?
       WHERE (category_id IS NULL OR category_id = '' OR category_id = 'cat-anonymous-out')
         AND type = 'expense'
         AND (note LIKE '%Balance reconciliation%' OR note LIKE '%Wallet resolution%')`,
      [expSub?.id || null]
    );
    db.runSync(
      `UPDATE transactions
       SET category_id = 'cat-misc-in', subcategory_id = ?
       WHERE (category_id IS NULL OR category_id = '' OR category_id = 'cat-anonymous-in')
         AND type = 'income'
         AND (note LIKE '%Balance reconciliation%' OR note LIKE '%Wallet resolution%')`,
      [incSub?.id || null]
    );
  } catch (err) {
    console.warn('Legacy wallet resolution categorization migration warning:', err);
  }
  const currSetting = db.getFirstSync<{ value: string }>(`SELECT value FROM settings WHERE key = 'base_currency'`);
  ensureDefaultWallets(db, currSetting?.value || 'TZS');

  // Seed default data if database is empty
  seedInitialData(db);
};

export const DEFAULT_WALLETS = [
  { id: 'w-cash', name: 'Cash', color: '#10B981', icon: 'cash', is_default: 1 },
  { id: 'w-bank', name: 'Bank', color: '#3B82F6', icon: 'bank', is_default: 0 },
  { id: 'w-mobile', name: 'Mobile Money', color: '#F59E0B', icon: 'cellphone', is_default: 0 },
  { id: 'w-savings', name: 'Savings', color: '#8B5CF6', icon: 'piggy-bank', is_default: 0 },
];

export const DEFAULT_EXPENSE_CATEGORIES: {
  id: string;
  name: string;
  type: 'expense';
  icon: string;
  color: string;
  exclude_from_analytics?: number;
  subs: string[];
}[] = [
  {
    id: 'cat-food',
    name: 'Food & Dining',
    type: 'expense',
    icon: 'silverware-fork-knife',
    color: '#FF6F61',
    subs: ['Breakfast', 'Lunch', 'Dinner', 'Drinks', 'Snacks', 'Groceries', 'Delivery', 'Restaurant'],
  },
  {
    id: 'cat-housing',
    name: 'Housing & Bills',
    type: 'expense',
    icon: 'home-outline',
    color: '#3B82F6',
    subs: ['Rent / Mortgage', 'Electricity', 'Water', 'Internet / Wi-Fi', 'Repairs & Upkeep'],
  },
  {
    id: 'cat-transport',
    name: 'Transportation',
    type: 'expense',
    icon: 'car-outline',
    color: '#F59E0B',
    subs: ['Fuel & Gas', 'Public Transit', 'Taxi & Rideshare', 'Parking & Tolls', 'Vehicle Maintenance'],
  },
  {
    id: 'cat-shopping',
    name: 'Shopping & Goods',
    type: 'expense',
    icon: 'shopping-outline',
    color: '#8B5CF6',
    subs: ['Clothing & Shoes', 'Electronics', 'Home Goods', 'Personal Care', 'Gifts'],
  },
  {
    id: 'cat-entertainment',
    name: 'Fun & Leisure',
    type: 'expense',
    icon: 'gamepad-variant-outline',
    color: '#EC4899',
    subs: ['Subscriptions & Streaming', 'Cinema & Events', 'Hobbies', 'Travel & Outings'],
  },
  {
    id: 'cat-health',
    name: 'Health & Wellness',
    type: 'expense',
    icon: 'heart-pulse',
    color: '#06B6D4',
    subs: ['Doctor & Pharmacy', 'Fitness & Gym', 'Dental & Vision', 'Therapy'],
  },
  {
    id: 'cat-gifts-expense',
    name: 'Gifts & Contributions',
    type: 'expense',
    icon: 'gift-outline',
    color: '#EC4899',
    subs: [
      'Family & Friends',
      'Donations',
      'Grants',
      'Allowances',
      'Weddings & Celebrations',
      'Condolences & Funerals',
    ],
  },
  {
    id: 'cat-business-expense',
    name: 'Business',
    type: 'expense',
    icon: 'store-outline',
    color: '#6366F1',
    subs: [
      'Inventory & Stock',
      'Supplies & Equipment',
      'Marketing & Ads',
      'Shipping & Logistics',
      'Wages & Freelancers',
      'Licenses & Taxes',
    ],
  },
  {
    id: 'cat-loans-out',
    name: 'Loans',
    type: 'expense',
    icon: 'handshake-outline',
    color: '#4F46E5',
    exclude_from_analytics: 1,
    subs: ['Lent Out', 'Debt Repaid', 'Split Settled'],
  },
  {
    id: 'cat-misc-out',
    name: 'Miscellaneous',
    type: 'expense',
    icon: 'dots-horizontal-circle-outline',
    color: '#64748B',
    subs: ['Wallet Resolution', 'Untracked'],
  },
];

export const ensureDefaultExpenseCategories = (db: SQLite.SQLiteDatabase) => {
  try {
    for (const cat of DEFAULT_EXPENSE_CATEGORIES) {
      db.runSync(
        `INSERT OR IGNORE INTO categories (id, name, type, icon, color, is_default, exclude_from_analytics) VALUES (?, ?, ?, ?, ?, 1, ?)`,
        [cat.id, cat.name, cat.type, cat.icon, cat.color, cat.exclude_from_analytics ?? 0]
      );

      // Keep default Gifts & Contributions name in sync
      if (cat.id === 'cat-gifts-expense') {
        db.runSync(`UPDATE categories SET name = ? WHERE id = ? AND name = 'Gifts'`, [cat.name, cat.id]);
      }

      // Clean up legacy default Food subcategories if they have no transactions
      if (cat.id === 'cat-food') {
        const legacyUnusedNames = ['Coffee & Tea', 'Restaurants', 'Snacks & Drinks'];
        for (const oldName of legacyUnusedNames) {
          const used = db.getFirstSync<{ count: number }>(`
            SELECT COUNT(*) as count FROM transactions t 
            JOIN subcategories s ON t.subcategory_id = s.id 
            WHERE s.category_id = 'cat-food' AND LOWER(s.name) = LOWER(?)
          `, [oldName]);
          if (!used || used.count === 0) {
            db.runSync(`DELETE FROM subcategories WHERE category_id = 'cat-food' AND LOWER(name) = LOWER(?)`, [oldName]);
          }
        }
      }

      for (let i = 0; i < cat.subs.length; i++) {
        const subName = cat.subs[i];
        const existing = db.getFirstSync<{ id: string }>(
          `SELECT id FROM subcategories WHERE category_id = ? AND LOWER(name) = LOWER(?)`,
          [cat.id, subName]
        );
        if (!existing) {
          const subId = `${cat.id}-sub-${subName.toLowerCase().replace(/[^a-z0-9]/g, '-')}`;
          db.runSync(
            `INSERT OR IGNORE INTO subcategories (id, category_id, name) VALUES (?, ?, ?)`,
            [subId, cat.id, subName]
          );
        }
      }
    }
  } catch (err) {
    console.error('Error ensuring default expense categories:', err);
  }
};

export const DEFAULT_INCOME_CATEGORIES: {
  id: string;
  name: string;
  type: 'income';
  icon: string;
  color: string;
  exclude_from_analytics?: number;
  subs: string[];
}[] = [
  {
    id: 'cat-salary',
    name: 'Salary',
    type: 'income',
    icon: 'briefcase-check',
    color: '#10B981',
    subs: ['Monthly Salary', 'Overtime', 'Bonus', 'Commission'],
  },
  {
    id: 'cat-investment',
    name: 'Investment',
    type: 'income',
    icon: 'trending-up',
    color: '#3B82F6',
    subs: ['Dividends', 'Capital Gains', 'Interest', 'Real Estate'],
  },
  {
    id: 'cat-rewards',
    name: 'Rewards',
    type: 'income',
    icon: 'trophy-outline',
    color: '#F59E0B',
    subs: ['Cashback', 'Points & Vouchers', 'Refunds', 'Contests'],
  },
  {
    id: 'cat-gifts',
    name: 'Gifts',
    type: 'income',
    icon: 'gift-outline',
    color: '#EC4899',
    subs: ['Family & Friends', 'Grants', 'Donations', 'Allowances'],
  },
  {
    id: 'cat-business',
    name: 'Business',
    type: 'income',
    icon: 'store-outline',
    color: '#8B5CF6',
    subs: ['Product Sales', 'Services & Freelance', 'Consulting', 'Royalties'],
  },
  {
    id: 'cat-loans-in',
    name: 'Loans',
    type: 'income',
    icon: 'handshake-outline',
    color: '#10B981',
    exclude_from_analytics: 1,
    subs: ['Borrowed', 'Loan Collected', 'Split Received'],
  },
  {
    id: 'cat-misc-in',
    name: 'Miscellaneous',
    type: 'income',
    icon: 'dots-horizontal-circle-outline',
    color: '#64748B',
    subs: ['Wallet Resolution', 'Untracked'],
  },
];

export const ensureDefaultWallets = (db: SQLite.SQLiteDatabase, currency: string = 'TZS') => {
  try {
    for (const w of DEFAULT_WALLETS) {
      const existing = db.getFirstSync<{ id: string }>(`SELECT id FROM wallets WHERE id = ?`, [w.id]);
      if (!existing) {
        db.runSync(
          `INSERT INTO wallets (id, name, currency, starting_balance, current_balance, color, icon, is_default) VALUES (?, ?, ?, 0, 0, ?, ?, ?)`,
          [w.id, w.name, currency, w.color, w.icon, w.is_default]
        );
      }
    }
  } catch (err) {
    console.error('Error ensuring default wallets:', err);
  }
};

export const ensureDefaultIncomeCategories = (db: SQLite.SQLiteDatabase) => {
  try {
    // If legacy cat-income exists, migrate its transactions and remove it
    const legacyIncome = db.getFirstSync<{ id: string }>(`SELECT id FROM categories WHERE id = 'cat-income'`);
    if (legacyIncome) {
      db.runSync(`UPDATE transactions SET category_id = 'cat-salary' WHERE category_id = 'cat-income'`);
      db.runSync(`DELETE FROM subcategories WHERE category_id = 'cat-income'`);
      db.runSync(`DELETE FROM categories WHERE id = 'cat-income'`);
    }

    for (const cat of DEFAULT_INCOME_CATEGORIES) {
      db.runSync(
        `INSERT OR IGNORE INTO categories (id, name, type, icon, color, is_default, exclude_from_analytics) VALUES (?, ?, ?, ?, ?, 1, ?)`,
        [cat.id, cat.name, cat.type, cat.icon, cat.color, cat.exclude_from_analytics ?? 0]
      );
      for (let i = 0; i < cat.subs.length; i++) {
        const subId = `${cat.id}-sub-${i + 1}`;
        db.runSync(
          `INSERT OR IGNORE INTO subcategories (id, category_id, name) VALUES (?, ?, ?)`,
          [subId, cat.id, cat.subs[i]]
        );
      }
    }
  } catch (err) {
    console.error('Error ensuring default income categories:', err);
  }
};

export const restoreAllDefaultCategories = (db: SQLite.SQLiteDatabase) => {
  ensureDefaultExpenseCategories(db);
  ensureDefaultIncomeCategories(db);
};

const seedInitialData = (db: SQLite.SQLiteDatabase) => {
  // Check if onboarding is completed
  const onboardingRow = db.getFirstSync<{ value: string }>(
    `SELECT value FROM settings WHERE key = 'onboarding_completed'`
  );

  // If this is a fresh setup or onboarding was never explicitly marked completed:
  // Clean up any legacy dummy recurring bills or dummy budgets
  if (!onboardingRow || onboardingRow.value !== '1') {
    // Clean up dummy recurring bills
    db.runSync(`DELETE FROM recurring_bills WHERE id IN ('bill-1', 'bill-2')`);
    // Clean up dummy pre-seeded budgets
    db.runSync(`DELETE FROM budgets WHERE id IN ('b-food', 'b-food-groc', 'b-food-rest', 'b-housing', 'b-transport', 'b-shopping', 'b-entertainment')`);
    // Clean up dummy cycle targets
    db.runSync(`UPDATE budget_cycles SET target_budget = NULL, target_income = NULL WHERE target_budget = 2000`);

    if (!onboardingRow) {
      db.runSync(`INSERT OR REPLACE INTO settings (key, value) VALUES ('onboarding_completed', '0')`);
      db.runSync(`INSERT OR REPLACE INTO settings (key, value) VALUES ('theme_mode', 'light')`);
      db.runSync(`INSERT OR REPLACE INTO settings (key, value) VALUES ('app_name', 'just budget')`);
      db.runSync(`INSERT OR REPLACE INTO settings (key, value) VALUES ('base_currency', 'TZS')`);
      db.runSync(`UPDATE wallets SET currency = 'TZS'`);
    } else if (onboardingRow.value !== '1') {
      const hasBase = db.getFirstSync<{ value: string }>(`SELECT value FROM settings WHERE key = 'base_currency'`);
      if (!hasBase || hasBase.value === 'USD') {
        db.runSync(`INSERT OR REPLACE INTO settings (key, value) VALUES ('base_currency', 'TZS')`);
        db.runSync(`UPDATE wallets SET currency = 'TZS'`);
      }
    }
  }

  // Restore default wallets with 0 balance
  const curr = db.getFirstSync<{ value: string }>(`SELECT value FROM settings WHERE key = 'base_currency'`)?.value || 'TZS';
  ensureDefaultWallets(db, curr);
  ensureDefaultExpenseCategories(db);
  ensureDefaultIncomeCategories(db);

  // Check categories (Seed standard categories taxonomy if empty, without monetary amounts)
  const catCount = db.getFirstSync<{ count: number }>(`SELECT COUNT(*) as count FROM categories`);
  if (!catCount || catCount.count === 0) {
    const defaultCategories = [
      ...DEFAULT_EXPENSE_CATEGORIES,
      ...DEFAULT_INCOME_CATEGORIES,
    ];

    for (const cat of defaultCategories) {
      db.runSync(
        `INSERT INTO categories (id, name, type, icon, color, is_default) VALUES (?, ?, ?, ?, ?, 1)`,
        [cat.id, cat.name, cat.type, cat.icon, cat.color]
      );
      for (let i = 0; i < cat.subs.length; i++) {
        const subId = `${cat.id}-sub-${i + 1}`;
        db.runSync(
          `INSERT INTO subcategories (id, category_id, name) VALUES (?, ?, ?)`,
          [subId, cat.id, cat.subs[i]]
        );
      }
    }
  }

  // Note: No dummy wallets, no dummy recurring bills, and no dummy budgets are seeded.
  // The app invites the user to create their first wallet and budget cycle on onboarding.
};
