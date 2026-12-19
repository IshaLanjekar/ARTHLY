import { MONTHLY_BUDGET_CATEGORY } from '../data/financeConstants.ts';
import type {
  Budget,
  BudgetKind,
  GoalStatus,
  GoalStoredStatus,
  SavingsGoal,
  SupportedCurrency,
  Transaction,
  TransactionFilterOptions,
  TransactionFormInput,
  TransactionType,
  ValidationResult,
} from '../types/finance.ts';

const MONTH_NAMES = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
] as const;

const MONTH_KEY_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

let activeCurrencyCode: SupportedCurrency = 'USD';

export function getActiveCurrency(): SupportedCurrency {
  return activeCurrencyCode;
}

export function setActiveCurrency(currency: SupportedCurrency): void {
  activeCurrencyCode = currency;
}

export function roundCurrency(value: number): number {
  return Math.round(value * 100) / 100;
}

export function formatCurrency(amount: number, currency: string = activeCurrencyCode): string {
  const zeroDecimals = currency === 'JPY';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: zeroDecimals ? 0 : 2,
    maximumFractionDigits: zeroDecimals ? 0 : 2,
  }).format(amount);
}

export function formatCompactCurrency(
  amount: number,
  currency: string = activeCurrencyCode,
): string {
  if (!Number.isFinite(amount)) return String(amount);
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  const parts = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).formatToParts(0);
  const symbol = parts.find((part) => part.type === 'currency')?.value ?? '$';
  return abs >= 1000 ? `${sign}${symbol}${(abs / 1000).toFixed(1)}k` : `${sign}${symbol}${abs}`;
}

export function formatSignedCurrency(
  amount: number,
  type: TransactionType,
  currency: string = activeCurrencyCode,
): string {
  const formatted = formatCurrency(Math.abs(amount), currency);
  return type === 'income' ? `+${formatted}` : `-${formatted}`;
}

export function getTransactionTitle(tx: Pick<Transaction, 'title' | 'description'>): string {
  return (tx.title || tx.description || 'Untitled transaction').trim();
}

export function getCurrentMonthKey(referenceDate: Date = new Date()): string {
  const year = referenceDate.getFullYear();
  const month = String(referenceDate.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function getTodayIsoDate(referenceDate: Date = new Date()): string {
  const year = referenceDate.getFullYear();
  const month = String(referenceDate.getMonth() + 1).padStart(2, '0');
  const day = String(referenceDate.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatMonthPeriodLabel(monthKey: string): string {
  const [yearStr, monthStr] = monthKey.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
    return monthKey;
  }
  return new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(
    new Date(year, month - 1, 15),
  );
}

function formatMonthLabel(monthKey: string): string {
  const [yearStr, monthStr] = monthKey.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
    return monthKey;
  }
  return new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric' }).format(
    new Date(year, month - 1, 15),
  );
}

export function parsePeriodToMonthKey(period: string): string | null {
  const trimmed = period.trim();
  if (MONTH_KEY_REGEX.test(trimmed)) {
    return trimmed;
  }

  const match = trimmed.match(/^([a-zA-Z]+)\s+(\d{4})$/);
  if (!match) return null;

  const monthIdx = MONTH_NAMES.indexOf(match[1].toLowerCase() as (typeof MONTH_NAMES)[number]);
  if (monthIdx < 0) return null;

  return `${match[2]}-${String(monthIdx + 1).padStart(2, '0')}`;
}

export function resolveBudgetMonthKey(
  budget: Pick<Budget, 'monthKey' | 'period'>,
  fallbackMonthKey: string = getCurrentMonthKey(),
): string {
  if (budget.monthKey && MONTH_KEY_REGEX.test(budget.monthKey)) {
    return budget.monthKey;
  }
  return parsePeriodToMonthKey(budget.period) ?? fallbackMonthKey;
}

export function resolveBudgetKind(budget: Pick<Budget, 'kind' | 'category'>): BudgetKind {
  if (budget.kind === 'monthly' || budget.category === MONTHLY_BUDGET_CATEGORY) {
    return 'monthly';
  }
  return 'category';
}

export function getMonthlyExpenses(transactions: Transaction[], monthKey: string): number {
  let total = 0;
  for (const tx of transactions) {
    if (tx.type === 'expense' && tx.date.slice(0, 7) === monthKey) {
      total += tx.amount;
    }
  }
  return roundCurrency(total);
}

export function getCategoryExpensesForMonth(
  transactions: Transaction[],
  category: string,
  monthKey: string,
): number {
  const normalizedCat = category.trim().toLowerCase();
  let total = 0;
  for (const tx of transactions) {
    if (
      tx.type === 'expense' &&
      tx.date.slice(0, 7) === monthKey &&
      tx.category.trim().toLowerCase() === normalizedCat
    ) {
      total += tx.amount;
    }
  }
  return roundCurrency(total);
}

export interface FinancialSummary {
  totalIncome: number;
  totalExpenses: number;
  netCashFlow: number;
  savingsRate: number;
}

export function calculateSummary(transactions: Transaction[]): FinancialSummary {
  let totalIncome = 0;
  let totalExpenses = 0;

  for (const item of transactions) {
    if (item.type === 'income') {
      totalIncome += item.amount;
    } else {
      totalExpenses += item.amount;
    }
  }

  const netCashFlow = roundCurrency(totalIncome - totalExpenses);
  const savingsRate =
    totalIncome > 0 ? Math.round(((totalIncome - totalExpenses) / totalIncome) * 1000) / 10 : 0;

  return {
    totalIncome: roundCurrency(totalIncome),
    totalExpenses: roundCurrency(totalExpenses),
    netCashFlow,
    savingsRate,
  };
}

export interface DashboardMetrics {
  totalIncome: number;
  totalExpenses: number;
  availableBalance: number;
  totalSavings: number;
  totalSavingsTarget: number;
  savingsTargetPercent: number;
  savingsRate: number;
  currentMonthKey: string;
  currentMonthLabel: string;
  currentMonthSpending: number;
  previousMonthSpending: number;
  totalBudgetLimit: number;
  totalBudgetSpent: number;
  budgetUtilizationPercent: number;
  budgetsNearOrOverCount: number;
}

function getMonthKey(dateStr: string): string {
  return dateStr.slice(0, 7);
}

export function calculateDashboardMetrics(
  transactions: Transaction[],
  budgets: Budget[],
  goals: SavingsGoal[],
  referenceDate: Date = new Date(),
): DashboardMetrics {
  const summary = calculateSummary(transactions);

  const totalSavings = goals.reduce((sum, goal) => sum + goal.currentAmount, 0);
  const totalSavingsTarget = goals.reduce((sum, goal) => sum + goal.targetAmount, 0);
  const savingsTargetPercent =
    totalSavingsTarget > 0
      ? Math.min(100, Math.round((totalSavings / totalSavingsTarget) * 100))
      : 0;

  const fallbackMonthKey = getCurrentMonthKey(referenceDate);

  const monthKeys = Array.from(
    new Set(transactions.map((tx) => getMonthKey(tx.date)).filter((k) => MONTH_KEY_REGEX.test(k))),
  ).sort();

  const currentMonthKey =
    monthKeys.length > 0 ? monthKeys[monthKeys.length - 1] : fallbackMonthKey;
  const prevMonthKey = monthKeys.length > 1 ? monthKeys[monthKeys.length - 2] : '';

  const currentMonthSpending = getMonthlyExpenses(transactions, currentMonthKey);
  const previousMonthSpending = prevMonthKey ? getMonthlyExpenses(transactions, prevMonthKey) : 0;

  const overview = calculateMonthlyBudgetOverview(budgets, transactions, currentMonthKey);
  const totalBudgetLimit = overview.totalBudget;
  const totalBudgetSpent = overview.hasMonthlyCap
    ? overview.totalSpent
    : roundCurrency(
        overview.categoryBudgets.reduce((sum, item) => sum + item.progress.spent, 0),
      );

  const budgetUtilizationPercent =
    totalBudgetLimit > 0 ? Math.min(100, Math.round((totalBudgetSpent / totalBudgetLimit) * 100)) : 0;

  return {
    totalIncome: summary.totalIncome,
    totalExpenses: summary.totalExpenses,
    availableBalance: summary.netCashFlow,
    totalSavings: roundCurrency(totalSavings),
    totalSavingsTarget: roundCurrency(totalSavingsTarget),
    savingsTargetPercent,
    savingsRate: summary.savingsRate,
    currentMonthKey,
    currentMonthLabel: formatMonthLabel(currentMonthKey),
    currentMonthSpending,
    previousMonthSpending,
    totalBudgetLimit,
    totalBudgetSpent,
    budgetUtilizationPercent,
    budgetsNearOrOverCount: overview.alerts.length,
  };
}

export interface MonthlyChartSeries {
  monthKeys: string[];
  labels: string[];
  incomeSeries: number[];
  expenseSeries: number[];
}

export function buildMonthlySeries(
  transactions: Transaction[],
  maxMonths = 6,
): MonthlyChartSeries {
  const buckets = new Map<string, { income: number; expense: number }>();

  for (const tx of transactions) {
    const monthKey = getMonthKey(tx.date);
    if (!MONTH_KEY_REGEX.test(monthKey)) continue;
    const entry = buckets.get(monthKey) ?? { income: 0, expense: 0 };
    if (tx.type === 'income') {
      entry.income += tx.amount;
    } else {
      entry.expense += tx.amount;
    }
    buckets.set(monthKey, entry);
  }

  const sortedKeys = Array.from(buckets.keys()).sort().slice(-maxMonths);

  return {
    monthKeys: sortedKeys,
    labels: sortedKeys.map((key) => formatMonthLabel(key)),
    incomeSeries: sortedKeys.map((key) => roundCurrency(buckets.get(key)?.income ?? 0)),
    expenseSeries: sortedKeys.map((key) => roundCurrency(buckets.get(key)?.expense ?? 0)),
  };
}

export interface CategoryExpenseItem {
  category: string;
  amount: number;
  percentage: number;
}

export function buildCategoryExpenseBreakdown(
  transactions: Transaction[],
  monthKey?: string,
): CategoryExpenseItem[] {
  const totals = new Map<string, number>();
  let grandTotal = 0;

  for (const tx of transactions) {
    if (tx.type !== 'expense') continue;
    if (monthKey && tx.date.slice(0, 7) !== monthKey) continue;
    totals.set(tx.category, (totals.get(tx.category) ?? 0) + tx.amount);
    grandTotal += tx.amount;
  }

  if (grandTotal <= 0) return [];

  return Array.from(totals.entries())
    .map(([category, amount]) => ({
      category,
      amount: roundCurrency(amount),
      percentage: Math.round((amount / grandTotal) * 1000) / 10,
    }))
    .sort((a, b) => b.amount - a.amount);
}

export function getRecentTransactions(transactions: Transaction[], limit = 6): Transaction[] {
  return [...transactions]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, limit);
}

export interface BudgetProgress {
  spent: number;
  remaining: number;
  percentage: number;
  exactPercentage: number;
  status: 'on-track' | 'near-limit' | 'over-budget';
}

export function calculateBudgetProgress(
  budget: Budget,
  transactions: Transaction[],
): BudgetProgress {
  const kind = resolveBudgetKind(budget);
  const monthKey = resolveBudgetMonthKey(budget);

  const spent =
    kind === 'monthly'
      ? getMonthlyExpenses(transactions, monthKey)
      : getCategoryExpensesForMonth(transactions, budget.category, monthKey);

  const remaining = roundCurrency(budget.limit - spent);
  const exactPercentage =
    budget.limit > 0 ? Math.round((spent / budget.limit) * 1000) / 10 : 0;
  const percentage = Math.min(100, Math.max(0, Math.round(exactPercentage)));

  let status: BudgetProgress['status'] = 'on-track';
  if (spent > budget.limit) {
    status = 'over-budget';
  } else if (exactPercentage >= 80) {
    status = 'near-limit';
  }

  return {
    spent,
    remaining,
    percentage,
    exactPercentage,
    status,
  };
}

export interface BudgetAlert {
  id: string;
  scope: BudgetKind;
  category: string;
  severity: 'warning' | 'exceeded';
  exactPercentage: number;
  spent: number;
  limit: number;
  remaining: number;
}

export interface CategoryBudgetItem {
  budget: Budget;
  progress: BudgetProgress;
}

export interface MonthlyBudgetOverview {
  monthKey: string;
  periodLabel: string;
  monthlyBudget: Budget | null;
  monthlyProgress: BudgetProgress | null;
  categoryBudgets: CategoryBudgetItem[];
  allocatedCategoryTotal: number;
  totalBudget: number;
  hasMonthlyCap: boolean;
  totalSpent: number;
  remaining: number;
  exactPercentage: number;
  barPercentage: number;
  status: BudgetProgress['status'];
  alerts: BudgetAlert[];
  topCategories: CategoryExpenseItem[];
}

export function calculateMonthlyBudgetOverview(
  budgets: Budget[],
  transactions: Transaction[],
  monthKey: string,
): MonthlyBudgetOverview {
  const monthBudgets = budgets.filter((b) => resolveBudgetMonthKey(b) === monthKey);
  const monthlyBudget =
    monthBudgets.find((b) => resolveBudgetKind(b) === 'monthly') ?? null;
  const categoryBudgetList = monthBudgets.filter((b) => resolveBudgetKind(b) === 'category');

  const categoryBudgets: CategoryBudgetItem[] = categoryBudgetList
    .map((budget) => ({
      budget,
      progress: calculateBudgetProgress(budget, transactions),
    }))
    .sort((a, b) => b.progress.exactPercentage - a.progress.exactPercentage || b.progress.spent - a.progress.spent);

  const allocatedCategoryTotal = roundCurrency(
    categoryBudgetList.reduce((sum, item) => sum + item.limit, 0),
  );

  const monthlyProgress = monthlyBudget
    ? calculateBudgetProgress(monthlyBudget, transactions)
    : null;

  const hasMonthlyCap = Boolean(monthlyBudget);
  const totalBudget = monthlyBudget ? roundCurrency(monthlyBudget.limit) : allocatedCategoryTotal;
  const totalSpent = getMonthlyExpenses(transactions, monthKey);
  const remaining = roundCurrency(totalBudget - totalSpent);
  const exactPercentage =
    totalBudget > 0 ? Math.round((totalSpent / totalBudget) * 1000) / 10 : 0;
  const barPercentage = Math.min(100, Math.max(0, Math.round(exactPercentage)));

  let status: BudgetProgress['status'] = 'on-track';
  if (totalBudget > 0) {
    if (totalSpent > totalBudget) {
      status = 'over-budget';
    } else if (exactPercentage >= 80) {
      status = 'near-limit';
    }
  }

  const alerts: BudgetAlert[] = [];

  if (monthlyBudget && monthlyProgress && monthlyProgress.status !== 'on-track') {
    alerts.push({
      id: monthlyBudget.id,
      scope: 'monthly',
      category: MONTHLY_BUDGET_CATEGORY,
      severity: monthlyProgress.status === 'over-budget' ? 'exceeded' : 'warning',
      exactPercentage: monthlyProgress.exactPercentage,
      spent: monthlyProgress.spent,
      limit: monthlyBudget.limit,
      remaining: monthlyProgress.remaining,
    });
  }

  for (const item of categoryBudgets) {
    if (item.progress.status !== 'on-track') {
      alerts.push({
        id: item.budget.id,
        scope: 'category',
        category: item.budget.category,
        severity: item.progress.status === 'over-budget' ? 'exceeded' : 'warning',
        exactPercentage: item.progress.exactPercentage,
        spent: item.progress.spent,
        limit: item.budget.limit,
        remaining: item.progress.remaining,
      });
    }
  }

  alerts.sort((a, b) => {
    if (a.severity !== b.severity) return a.severity === 'exceeded' ? -1 : 1;
    return b.exactPercentage - a.exactPercentage;
  });

  const topCategories = buildCategoryExpenseBreakdown(transactions, monthKey);

  return {
    monthKey,
    periodLabel: formatMonthPeriodLabel(monthKey),
    monthlyBudget,
    monthlyProgress,
    categoryBudgets,
    allocatedCategoryTotal,
    totalBudget,
    hasMonthlyCap,
    totalSpent,
    remaining,
    exactPercentage,
    barPercentage,
    status,
    alerts,
    topCategories,
  };
}

export interface BudgetHistoryRow {
  monthKey: string;
  periodLabel: string;
  totalBudget: number;
  hasMonthlyCap: boolean;
  categoryBudgetCount: number;
  totalSpent: number;
  remaining: number;
  exactPercentage: number;
  status: BudgetProgress['status'] | 'unbudgeted';
}

export function buildBudgetHistory(
  budgets: Budget[],
  transactions: Transaction[],
  referenceDate: Date = new Date(),
): BudgetHistoryRow[] {
  const monthKeys = new Set<string>([getCurrentMonthKey(referenceDate)]);

  for (const budget of budgets) {
    monthKeys.add(resolveBudgetMonthKey(budget));
  }

  for (const tx of transactions) {
    const key = tx.date.slice(0, 7);
    if (MONTH_KEY_REGEX.test(key)) {
      monthKeys.add(key);
    }
  }

  return Array.from(monthKeys)
    .sort((a, b) => b.localeCompare(a))
    .map((monthKey) => {
      const overview = calculateMonthlyBudgetOverview(budgets, transactions, monthKey);
      return {
        monthKey,
        periodLabel: overview.periodLabel,
        totalBudget: overview.totalBudget,
        hasMonthlyCap: overview.hasMonthlyCap,
        categoryBudgetCount: overview.categoryBudgets.length,
        totalSpent: overview.totalSpent,
        remaining: overview.remaining,
        exactPercentage: overview.exactPercentage,
        status: overview.totalBudget > 0 ? overview.status : 'unbudgeted',
      };
    });
}

export interface NormalizedBudgetPayload {
  kind: BudgetKind;
  category: string;
  limit: number;
  monthKey: string;
  period: string;
}

export type ServerBudgetValidationResult =
  | { valid: true; data: NormalizedBudgetPayload }
  | { valid: false; errors: Partial<Record<'kind' | 'category' | 'limit' | 'monthKey', string>> };

export function validateServerBudgetPayload(payload: unknown): ServerBudgetValidationResult {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { valid: false, errors: { limit: 'Invalid budget payload.' } };
  }

  const record = payload as Record<string, unknown>;
  const errors: Partial<Record<'kind' | 'category' | 'limit' | 'monthKey', string>> = {};

  const kind: BudgetKind =
    record.kind === 'monthly' ? 'monthly' : record.kind === 'category' ? 'category' : ('' as BudgetKind);
  if (kind !== 'monthly' && kind !== 'category') {
    errors.kind = 'Budget kind must be monthly or category.';
  }

  const rawCategory =
    kind === 'monthly'
      ? MONTHLY_BUDGET_CATEGORY
      : typeof record.category === 'string'
        ? record.category.trim()
        : '';
  if (!rawCategory) {
    errors.category = 'Select a budget category.';
  } else if (rawCategory.length > 60) {
    errors.category = 'Category must be 60 characters or fewer.';
  }

  let parsedLimit = NaN;
  if (typeof record.limit === 'number') {
    parsedLimit = record.limit;
  } else if (typeof record.limit === 'string' && record.limit.trim()) {
    parsedLimit = Number(record.limit);
  }

  const roundedLimit = Number.isFinite(parsedLimit) ? roundCurrency(parsedLimit) : NaN;
  if (!Number.isFinite(roundedLimit) || roundedLimit <= 0) {
    errors.limit = 'Budget limit must be greater than zero.';
  } else if (roundedLimit > 100_000_000) {
    errors.limit = 'Budget limit cannot exceed $100,000,000.';
  }

  const rawMonthKey =
    typeof record.monthKey === 'string' && MONTH_KEY_REGEX.test(record.monthKey.trim())
      ? record.monthKey.trim()
      : typeof record.period === 'string'
        ? parsePeriodToMonthKey(record.period) ?? ''
        : '';

  if (!rawMonthKey || !MONTH_KEY_REGEX.test(rawMonthKey)) {
    errors.monthKey = 'Select a valid budget month (YYYY-MM).';
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    data: {
      kind,
      category: rawCategory,
      limit: roundedLimit,
      monthKey: rawMonthKey,
      period: formatMonthPeriodLabel(rawMonthKey),
    },
  };
}

export interface GoalProgress {
  percentage: number;
  exactPercentage: number;
  remaining: number;
  surplus: number;
  completed: boolean;
  status: GoalStatus;
}

export function calculateGoalProgress(
  goal: SavingsGoal,
  referenceDate: Date = new Date(),
): GoalProgress {
  const exactPercentage =
    goal.targetAmount > 0
      ? Math.round((goal.currentAmount / goal.targetAmount) * 1000) / 10
      : 0;
  const percentage = Math.min(100, Math.max(0, Math.round(exactPercentage)));
  const rawRemaining = roundCurrency(goal.targetAmount - goal.currentAmount);
  const remaining = Math.max(0, rawRemaining);
  const surplus = rawRemaining < 0 ? roundCurrency(Math.abs(rawRemaining)) : 0;

  const completed =
    goal.status === 'completed' ||
    (goal.targetAmount > 0 && goal.currentAmount >= goal.targetAmount);

  const todayIso = getTodayIsoDate(referenceDate);
  let status: GoalStatus = 'in-progress';
  if (completed) {
    status = 'completed';
  } else if (goal.targetDate && goal.targetDate < todayIso) {
    status = 'past-target-date';
  }

  return {
    percentage,
    exactPercentage,
    remaining,
    surplus,
    completed,
    status,
  };
}

export interface GoalsSummary {
  totalSaved: number;
  totalTarget: number;
  overallPercentage: number;
  inProgressCount: number;
  completedCount: number;
  pastTargetDateCount: number;
}

export function calculateGoalsSummary(
  goals: SavingsGoal[],
  referenceDate: Date = new Date(),
): GoalsSummary {
  let totalSaved = 0;
  let totalTarget = 0;
  let inProgressCount = 0;
  let completedCount = 0;
  let pastTargetDateCount = 0;

  for (const goal of goals) {
    totalSaved += goal.currentAmount;
    totalTarget += goal.targetAmount;
    const progress = calculateGoalProgress(goal, referenceDate);
    if (progress.status === 'completed') {
      completedCount += 1;
    } else if (progress.status === 'past-target-date') {
      pastTargetDateCount += 1;
    } else {
      inProgressCount += 1;
    }
  }

  const roundedSaved = roundCurrency(totalSaved);
  const roundedTarget = roundCurrency(totalTarget);
  const overallPercentage =
    roundedTarget > 0
      ? Math.min(100, Math.round((roundedSaved / roundedTarget) * 1000) / 10)
      : 0;

  return {
    totalSaved: roundedSaved,
    totalTarget: roundedTarget,
    overallPercentage,
    inProgressCount,
    completedCount,
    pastTargetDateCount,
  };
}

export interface NormalizedGoalPayload {
  name: string;
  targetAmount: number;
  currentAmount: number;
  targetDate: string;
  description: string;
  status: GoalStoredStatus;
}

export type ServerGoalValidationResult =
  | { valid: true; data: NormalizedGoalPayload }
  | {
      valid: false;
      errors: Partial<
        Record<'name' | 'targetAmount' | 'currentAmount' | 'targetDate' | 'description' | 'status', string>
      >;
    };

export function validateServerGoalPayload(payload: unknown): ServerGoalValidationResult {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { valid: false, errors: { name: 'Invalid savings goal payload.' } };
  }

  const record = payload as Record<string, unknown>;
  const errors: Partial<
    Record<'name' | 'targetAmount' | 'currentAmount' | 'targetDate' | 'description' | 'status', string>
  > = {};

  const rawName =
    typeof record.name === 'string'
      ? record.name.trim()
      : typeof record.title === 'string'
        ? record.title.trim()
        : '';

  if (!rawName) {
    errors.name = 'Enter a goal title.';
  } else if (rawName.length < 2) {
    errors.name = 'Goal title must be at least 2 characters.';
  } else if (rawName.length > 100) {
    errors.name = 'Goal title must be 100 characters or fewer.';
  }

  const parseNum = (val: unknown): number => {
    if (typeof val === 'number') return val;
    if (typeof val === 'string' && val.trim()) return Number(val);
    return NaN;
  };

  const rawTarget = parseNum(record.targetAmount);
  const targetAmount = Number.isFinite(rawTarget) ? roundCurrency(rawTarget) : NaN;
  if (!Number.isFinite(targetAmount) || targetAmount <= 0) {
    errors.targetAmount = 'Target amount must be greater than zero.';
  } else if (targetAmount > 100_000_000) {
    errors.targetAmount = 'Target amount cannot exceed $100,000,000.';
  }

  const rawCurrent =
    record.currentAmount === undefined || record.currentAmount === null || record.currentAmount === ''
      ? 0
      : parseNum(record.currentAmount);
  const currentAmount = Number.isFinite(rawCurrent) ? roundCurrency(rawCurrent) : NaN;
  if (!Number.isFinite(currentAmount) || currentAmount < 0) {
    errors.currentAmount = 'Current saved amount cannot be negative.';
  } else if (currentAmount > 100_000_000) {
    errors.currentAmount = 'Current saved amount cannot exceed $100,000,000.';
  }

  const rawDate = typeof record.targetDate === 'string' ? record.targetDate.trim() : '';
  if (!rawDate || !isValidIsoCalendarDate(rawDate)) {
    errors.targetDate = 'Select a valid calendar target date.';
  }

  const rawDescription = typeof record.description === 'string' ? record.description.trim() : '';
  if (rawDescription.length > 500) {
    errors.description = 'Description must be 500 characters or fewer.';
  }

  let status: GoalStoredStatus = 'active';
  if (record.status !== undefined) {
    if (record.status !== 'active' && record.status !== 'completed') {
      errors.status = 'Goal status must be active or completed.';
    } else {
      status = record.status;
    }
  } else if (
    Number.isFinite(targetAmount) &&
    Number.isFinite(currentAmount) &&
    targetAmount > 0 &&
    currentAmount >= targetAmount
  ) {
    status = 'completed';
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  if (currentAmount >= targetAmount) {
    status = 'completed';
  }

  return {
    valid: true,
    data: {
      name: rawName,
      targetAmount,
      currentAmount,
      targetDate: rawDate,
      description: rawDescription,
      status,
    },
  };
}

export interface NormalizedContributionPayload {
  amount: number;
  date: string;
  note: string;
}

export type ServerContributionValidationResult =
  | { valid: true; data: NormalizedContributionPayload }
  | { valid: false; errors: Partial<Record<'amount' | 'date' | 'note', string>> };

export function validateServerContributionPayload(
  payload: unknown,
  fallbackDate: string = getTodayIsoDate(),
): ServerContributionValidationResult {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { valid: false, errors: { amount: 'Invalid contribution payload.' } };
  }

  const record = payload as Record<string, unknown>;
  const errors: Partial<Record<'amount' | 'date' | 'note', string>> = {};

  let parsedAmount = NaN;
  if (typeof record.amount === 'number') {
    parsedAmount = record.amount;
  } else if (typeof record.amount === 'string' && record.amount.trim()) {
    parsedAmount = Number(record.amount);
  }

  const amount = Number.isFinite(parsedAmount) ? roundCurrency(parsedAmount) : NaN;
  if (!Number.isFinite(amount) || amount <= 0) {
    errors.amount = 'Contribution amount must be greater than zero.';
  } else if (amount > 100_000_000) {
    errors.amount = 'Contribution amount cannot exceed $100,000,000.';
  }

  const rawDate =
    typeof record.date === 'string' && record.date.trim()
      ? record.date.trim()
      : fallbackDate;
  if (!isValidIsoCalendarDate(rawDate)) {
    errors.date = 'Select a valid contribution date.';
  }

  const rawNote = typeof record.note === 'string' ? record.note.trim() : '';
  if (rawNote.length > 200) {
    errors.note = 'Contribution note must be 200 characters or fewer.';
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    data: {
      amount,
      date: rawDate,
      note: rawNote,
    },
  };
}

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function isValidIsoCalendarDate(value: string): boolean {
  if (!ISO_DATE_REGEX.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const parsed = new Date(Date.UTC(y, m - 1, d));
  return (
    parsed.getUTCFullYear() === y &&
    parsed.getUTCMonth() === m - 1 &&
    parsed.getUTCDate() === d
  );
}

export function validateTransactionInput(input: TransactionFormInput): ValidationResult {
  const errors: ValidationResult['errors'] = {};

  const trimmedTitle = input.title.trim();
  if (!trimmedTitle) {
    errors.title = 'Enter a transaction title.';
  } else if (trimmedTitle.length < 2) {
    errors.title = 'Transaction title must be at least 2 characters.';
  } else if (trimmedTitle.length > 120) {
    errors.title = 'Transaction title must be 120 characters or fewer.';
  }

  const parsedAmount = Number(input.amount);
  if (!input.amount.trim()) {
    errors.amount = 'Enter a transaction amount.';
  } else if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
    errors.amount = 'Amount must be greater than zero.';
  } else if (parsedAmount > 100_000_000) {
    errors.amount = 'Amount cannot exceed $100,000,000.';
  }

  if (input.type !== 'income' && input.type !== 'expense') {
    errors.type = 'Transaction type must be income or expense.';
  }

  const trimmedCategory = input.category.trim();
  if (!trimmedCategory) {
    errors.category = 'Select a category.';
  } else if (trimmedCategory.length > 60) {
    errors.category = 'Category must be 60 characters or fewer.';
  }

  if (!input.date.trim() || !isValidIsoCalendarDate(input.date.trim())) {
    errors.date = 'Select a valid calendar date.';
  }

  const trimmedPaymentMethod = input.paymentMethod.trim();
  if (!trimmedPaymentMethod) {
    errors.paymentMethod = 'Select a payment method.';
  } else if (trimmedPaymentMethod.length > 80) {
    errors.paymentMethod = 'Payment method must be 80 characters or fewer.';
  }

  if (input.description.trim().length > 500) {
    errors.description = 'Description must be 500 characters or fewer.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export interface NormalizedTransactionPayload {
  title: string;
  amount: number;
  type: TransactionType;
  category: string;
  date: string;
  paymentMethod: string;
  description: string;
}

export type ServerValidationResult =
  | { valid: true; data: NormalizedTransactionPayload }
  | { valid: false; errors: Partial<Record<keyof TransactionFormInput, string>> };

export function validateServerTransactionPayload(payload: unknown): ServerValidationResult {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return {
      valid: false,
      errors: { title: 'Invalid transaction payload.' },
    };
  }

  const record = payload as Record<string, unknown>;
  const rawTitle = typeof record.title === 'string' ? record.title : '';
  const rawType = record.type === 'income' || record.type === 'expense' ? record.type : ('' as TransactionType);
  const rawCategory = typeof record.category === 'string' ? record.category : '';
  const rawDate = typeof record.date === 'string' ? record.date : '';
  const rawPaymentMethod = typeof record.paymentMethod === 'string' ? record.paymentMethod : '';
  const rawDescription = typeof record.description === 'string' ? record.description : '';

  let amountString = '';
  if (typeof record.amount === 'number' && Number.isFinite(record.amount)) {
    amountString = String(record.amount);
  } else if (typeof record.amount === 'string') {
    amountString = record.amount;
  }

  const check = validateTransactionInput({
    title: rawTitle,
    amount: amountString,
    type: rawType,
    category: rawCategory,
    date: rawDate,
    paymentMethod: rawPaymentMethod,
    description: rawDescription,
  });

  if (!check.valid) {
    return { valid: false, errors: check.errors };
  }

  const roundedAmount = roundCurrency(Number(amountString));
  if (roundedAmount <= 0) {
    return {
      valid: false,
      errors: { amount: 'Amount must be at least $0.01.' },
    };
  }

  return {
    valid: true,
    data: {
      title: rawTitle.trim(),
      amount: roundedAmount,
      type: rawType,
      category: rawCategory.trim(),
      date: rawDate.trim(),
      paymentMethod: rawPaymentMethod.trim(),
      description: rawDescription.trim(),
    },
  };
}

export function filterAndSortTransactions(
  transactions: Transaction[],
  options: TransactionFilterOptions,
): Transaction[] {
  const query = options.search.trim().toLowerCase();
  const category = options.category && options.category !== 'all' ? options.category : null;
  const dateFrom = options.dateFrom?.trim() ?? '';
  const dateTo = options.dateTo?.trim() ?? '';
  const sortBy = options.sortBy ?? 'date-desc';

  const filtered = transactions.filter((tx) => {
    if (options.type !== 'all' && tx.type !== options.type) {
      return false;
    }

    if (category && tx.category !== category) {
      return false;
    }

    if (dateFrom && tx.date < dateFrom) {
      return false;
    }

    if (dateTo && tx.date > dateTo) {
      return false;
    }

    if (!query) {
      return true;
    }

    const title = (tx.title ?? '').toLowerCase();
    const description = (tx.description ?? '').toLowerCase();
    const paymentMethod = (tx.paymentMethod ?? '').toLowerCase();

    return (
      title.includes(query) ||
      description.includes(query) ||
      tx.category.toLowerCase().includes(query) ||
      paymentMethod.includes(query)
    );
  });

  return [...filtered].sort((a, b) => {
    switch (sortBy) {
      case 'date-asc':
        return a.date.localeCompare(b.date) || a.id.localeCompare(b.id);
      case 'amount-desc':
        return b.amount - a.amount || b.date.localeCompare(a.date);
      case 'amount-asc':
        return a.amount - b.amount || b.date.localeCompare(a.date);
      case 'date-desc':
      default:
        return b.date.localeCompare(a.date) || a.id.localeCompare(b.id);
    }
  });
}

export function filterTransactions(
  transactions: Transaction[],
  options: { search: string; type: 'all' | TransactionType },
): Transaction[] {
  return filterAndSortTransactions(transactions, options);
}
