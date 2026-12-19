import type { Budget, SavingsGoal, Transaction } from '../types/finance';

export const INCOME_CATEGORIES = [
  'Salary',
  'Freelance',
  'Business',
  'Investments',
  'Other income',
] as const;

export const EXPENSE_CATEGORIES = [
  'Food',
  'Shopping',
  'Travel',
  'Education',
  'Rent',
  'Entertainment',
  'Healthcare',
  'Bills',
  'Other',
] as const;

export const TRANSACTION_CATEGORIES = [
  ...INCOME_CATEGORIES,
  ...EXPENSE_CATEGORIES,
] as const;

export const PAYMENT_METHODS = [
  'Bank Transfer',
  'Debit Card',
  'Credit Card',
  'Cash',
  'Digital Wallet',
  'Check',
] as const;

export const MONTHLY_BUDGET_CATEGORY = 'Monthly Overall';

export const GOAL_SUGGESTIONS = [
  'Buy a laptop',
  'Save for a vacation',
  'Emergency fund',
  'Birthday savings',
  'Education',
  'Personal goals',
] as const;

// Bounded sample ledger (10 documents total: 4 transactions, 4 budgets, 2 goals)
// Used ONLY when an authenticated user explicitly clicks "Load Sample Ledger".
export const SAMPLE_TRANSACTIONS: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'>[] = [
  {
    title: 'Northstar Labs Payroll',
    amount: 4850.0,
    type: 'income',
    category: 'Salary',
    date: '2026-12-15',
    paymentMethod: 'Bank Transfer',
    description: 'Bi-monthly salaried direct deposit',
  },
  {
    title: 'Parkview Residences Rent',
    amount: 2150.0,
    type: 'expense',
    category: 'Rent',
    date: '2026-12-01',
    paymentMethod: 'Bank Transfer',
    description: 'December apartment lease payment',
  },
  {
    title: 'Fresh Market & Pantry',
    amount: 342.8,
    type: 'expense',
    category: 'Food',
    date: '2026-12-14',
    paymentMethod: 'Credit Card',
    description: 'Weekly groceries and household staples',
  },
  {
    title: 'Northstar Labs Payroll (Nov)',
    amount: 4850.0,
    type: 'income',
    category: 'Salary',
    date: '2026-11-15',
    paymentMethod: 'Bank Transfer',
    description: 'November salaried direct deposit',
  },
];

export const SAMPLE_BUDGETS: Omit<Budget, 'id' | 'createdAt' | 'updatedAt'>[] = [
  {
    kind: 'monthly',
    category: MONTHLY_BUDGET_CATEGORY,
    limit: 3200,
    monthKey: '2026-12',
    period: 'December 2026',
  },
  {
    kind: 'category',
    category: 'Rent',
    limit: 2200,
    monthKey: '2026-12',
    period: 'December 2026',
  },
  {
    kind: 'category',
    category: 'Food',
    limit: 600,
    monthKey: '2026-12',
    period: 'December 2026',
  },
  {
    kind: 'category',
    category: 'Shopping',
    limit: 300,
    monthKey: '2026-12',
    period: 'December 2026',
  },
];

export const SAMPLE_GOALS: Omit<SavingsGoal, 'id' | 'createdAt' | 'updatedAt'>[] = [
  {
    name: 'Emergency Reserve (6 Months)',
    targetAmount: 18000,
    currentAmount: 13400,
    targetDate: '2027-06-30',
    description: 'Six-month core household living expense reserve.',
    status: 'active',
  },
  {
    name: 'Index Portfolio Contribution',
    targetAmount: 12000,
    currentAmount: 9600,
    targetDate: '2027-03-31',
    description: 'Long-term diversified brokerage allocation.',
    status: 'active',
  },
];
