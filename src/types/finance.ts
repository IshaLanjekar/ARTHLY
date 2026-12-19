export type TransactionType = 'income' | 'expense';

export type TransactionSortOption =
  | 'date-desc'
  | 'date-asc'
  | 'amount-desc'
  | 'amount-asc';

export interface Transaction {
  id: string;
  title: string;
  amount: number;
  type: TransactionType;
  category: string;
  date: string;
  paymentMethod: string;
  description?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type BudgetKind = 'monthly' | 'category';

export interface Budget {
  id: string;
  kind?: BudgetKind;
  category: string;
  limit: number;
  monthKey?: string;
  period: string;
  createdAt?: string;
  updatedAt?: string;
}

export type GoalStoredStatus = 'active' | 'completed';
export type GoalStatus = 'in-progress' | 'completed' | 'past-target-date';

export interface SavingsGoal {
  id: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  targetDate: string;
  description?: string;
  status?: GoalStoredStatus;
  createdAt?: string;
  updatedAt?: string;
}

export interface GoalContribution {
  id: string;
  goalId: string;
  amount: number;
  date: string;
  note?: string;
  createdAt?: string;
}

export interface TransactionFormInput {
  title: string;
  amount: string;
  type: TransactionType;
  category: string;
  date: string;
  paymentMethod: string;
  description: string;
}

export interface TransactionFilterOptions {
  search: string;
  type: 'all' | TransactionType;
  category?: string;
  dateFrom?: string;
  dateTo?: string;
  sortBy?: TransactionSortOption;
}

export interface ValidationResult {
  valid: boolean;
  errors: Partial<Record<keyof TransactionFormInput, string>>;
}

export type NotificationType =
  | 'budget_monthly_80'
  | 'budget_category_near'
  | 'budget_monthly_exceeded'
  | 'goal_progress'
  | 'goal_completed'
  | 'goal_target_approaching'
  | 'reminder_monthly_summary'
  | 'reminder_review_spending'
  | 'reminder_update_goals'
  | 'system';

export type NotificationCategory = 'budget' | 'savings' | 'reminder';

export interface AppNotification {
  id: string;
  userId?: string;
  title: string;
  message: string;
  type: NotificationType;
  category: NotificationCategory;
  eventKey: string;
  isRead: boolean;
  createdAt: string;
  updatedAt?: string;
}

export type SupportedCurrency = 'USD' | 'EUR' | 'GBP' | 'INR' | 'CAD' | 'AUD' | 'JPY';
export type ThemeMode = 'light' | 'dark';

export interface UserPreferences {
  currency: SupportedCurrency;
  theme: ThemeMode;
  budgetAlertThreshold: number;
  savingsRateTarget: number;
  monthStartDay: number;
  inAppNotifications: boolean;
  budgetAlertsEnabled: boolean;
  categoryAlertsEnabled: boolean;
  goalAlertsEnabled: boolean;
  monthlyRemindersEnabled: boolean;
}

export interface UserProfileSettings {
  uid: string;
  name: string;
  email: string;
  preferences: UserPreferences;
  createdAt?: string;
  updatedAt?: string;
}
