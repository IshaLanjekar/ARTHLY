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
