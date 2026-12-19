import type { SavingsGoal, SupportedCurrency, Transaction, TransactionType } from '../types/finance.ts';
import {
  buildYearlyReport,
  computeCategorySpending,
  formatShortMonthLabel,
  getMonthBoundaries,
  isValidCalendarIsoDate,
  summarizeTransactions,
  type AnalyticsCategoryItem,
  type AnalyticsPeriodSummary,
  type YearlyFinancialReport,
} from './analytics.ts';
import {
  calculateGoalProgress,
  calculateGoalsSummary,
  formatMonthPeriodLabel,
  getTransactionTitle,
  roundCurrency,
  type GoalsSummary,
} from './finance.ts';

export type ExportDatePreset =
  | 'current-month'
  | 'previous-month'
  | 'current-year'
  | 'custom'
  | 'month-year'
  | 'all';

export type ExportReportType =
  | 'transactions'
  | 'monthly-summary'
  | 'yearly-summary'
  | 'income-expense'
  | 'savings-summary';

export interface ExportFilterParams {
  preset: ExportDatePreset;
  startDate?: string;
  endDate?: string;
  month?: number;
  year?: number;
  type: 'all' | TransactionType;
  category?: string;
  search?: string;
  reportType: ExportReportType;
}

export interface ExportDateRange {
  preset: ExportDatePreset;
  label: string;
  startDate: string | null;
  endDate: string | null;
}

export interface IncomeExpenseBreakdownReport {
  range: ExportDateRange;
  totalIncome: number;
  totalExpenses: number;
  netCashFlow: number;
  savingsRate: number;
  incomeCount: number;
  expenseCount: number;
  incomeCategories: AnalyticsCategoryItem[];
  expenseCategories: AnalyticsCategoryItem[];
}

export interface SavingsGoalExportRow {
  id: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  remainingAmount: number;
  progressPercent: number;
  targetDate: string;
  statusLabel: string;
}

export interface SavingsSummaryReport {
  range: ExportDateRange;
  periodIncome: number;
  periodExpenses: number;
  netCashFlowSaved: number;
  savingsRate: number;
  goalsSummary: GoalsSummary;
  goals: SavingsGoalExportRow[];
}

export interface MonthlySummaryExportReport {
  monthKey: string;
  label: string;
  summary: AnalyticsPeriodSummary;
  highestSpendingCategory: AnalyticsCategoryItem | null;
  categorySpending: AnalyticsCategoryItem[];
}

export interface HistoryExportPayload {
  currency: SupportedCurrency;
  range: ExportDateRange;
  filteredCount: number;
  filteredSummary: AnalyticsPeriodSummary;
  transactions: Transaction[];
  availableYears: number[];
  availableCategories: string[];
  monthlySummary: MonthlySummaryExportReport;
  yearlyReport: YearlyFinancialReport;
  incomeExpenseBreakdown: IncomeExpenseBreakdownReport;
  savingsSummary: SavingsSummaryReport;
}

export type ExportQueryValidation =
  | { valid: true; data: ExportFilterParams }
  | { valid: false; error: string };

const VALID_PRESETS: readonly ExportDatePreset[] = [
  'current-month',
  'previous-month',
  'current-year',
  'custom',
  'month-year',
  'all',
];

const VALID_REPORT_TYPES: readonly ExportReportType[] = [
  'transactions',
  'monthly-summary',
  'yearly-summary',
  'income-expense',
  'savings-summary',
];

const FORMULA_PREFIX_REGEX = /^[=+\-@\t\r]/;
const LEADING_WS_FORMULA_REGEX = /^\s+[=+\-@]/;
const STRICT_NUMBER_REGEX = /^-?\d+(?:\.\d+)?$/;

export function neutralizeFormulaInjection(value: string): string {
  if (!value) return '';
  if (FORMULA_PREFIX_REGEX.test(value) || LEADING_WS_FORMULA_REGEX.test(value)) {
    return `'${value}`;
  }
  return value;
}

function formatNumericForCsv(value: number, currency: string): string {
  if (!Number.isFinite(value)) return '0';
  const decimals = currency === 'JPY' ? 0 : 2;
  const rounded = decimals === 0 ? Math.round(value) : roundCurrency(value);
  const normalized = Object.is(rounded, -0) ? 0 : rounded;
  return normalized.toFixed(decimals);
}

/**
 * Formats a single CSV cell following RFC 4180 while neutralizing spreadsheet
 * formula injection vectors (=, +, -, @, tab, CR, or leading spaces before them).
 */
export function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';

  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '0';
    return String(Object.is(value, -0) ? 0 : value);
  }

  if (typeof value === 'boolean') {
    return value ? 'Yes' : 'No';
  }

  const rawString = String(value).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const isStrictNumericString = STRICT_NUMBER_REGEX.test(rawString);
  const safeString = isStrictNumericString
    ? rawString
    : neutralizeFormulaInjection(rawString);

  const needsQuotes =
    safeString.includes(',') ||
    safeString.includes('"') ||
    safeString.includes('\n') ||
    safeString.includes('\r') ||
    safeString.startsWith("'") ||
    /^\s|\s$/.test(safeString);

  if (!needsQuotes) {
    return safeString;
  }

  return `"${safeString.replace(/"/g, '""')}"`;
}

export function buildCsvDocument(headers: string[], rows: Array<Array<unknown>>): string {
  const headerLine = headers.map((header) => sanitizeCsvCell(header)).join(',');
  const dataLines = rows.map((row) => row.map((cell) => sanitizeCsvCell(cell)).join(','));
  // Prepend UTF-8 BOM for clean Unicode and currency display in Excel
  return `\uFEFF${[headerLine, ...dataLines].join('\r\n')}`;
}

export function buildSafeExportFilename(baseName: string, extension = 'csv'): string {
  const cleanedBase = baseName
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
  const cleanedExt = extension.toLowerCase().replace(/[^a-z0-9]/g, '') || 'csv';
  return `${cleanedBase || 'arthly-export'}.${cleanedExt}`;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function validateExportQueryParams(raw: {
  preset?: unknown;
  startDate?: unknown;
  endDate?: unknown;
  month?: unknown;
  year?: unknown;
  type?: unknown;
  category?: unknown;
  search?: unknown;
  reportType?: unknown;
}): ExportQueryValidation {
  const rawPreset =
    typeof raw.preset === 'string' && raw.preset.trim() ? raw.preset.trim() : 'current-month';

  if (!VALID_PRESETS.includes(rawPreset as ExportDatePreset)) {
    return {
      valid: false,
      error:
        'Date filter preset must be current-month, previous-month, current-year, custom, month-year, or all.',
    };
  }
  const preset = rawPreset as ExportDatePreset;

  const rawReportType =
    typeof raw.reportType === 'string' && raw.reportType.trim()
      ? raw.reportType.trim()
      : 'transactions';
  if (!VALID_REPORT_TYPES.includes(rawReportType as ExportReportType)) {
    return {
      valid: false,
      error:
        'Report type must be transactions, monthly-summary, yearly-summary, income-expense, or savings-summary.',
    };
  }
  const reportType = rawReportType as ExportReportType;

  const rawType = typeof raw.type === 'string' && raw.type.trim() ? raw.type.trim() : 'all';
  if (rawType !== 'all' && rawType !== 'income' && rawType !== 'expense') {
    return {
      valid: false,
      error: 'Transaction type filter must be all, income, or expense.',
    };
  }

  let startDate: string | undefined;
  let endDate: string | undefined;

  if (preset === 'custom') {
    const rawStart = typeof raw.startDate === 'string' ? raw.startDate.trim() : '';
    const rawEnd = typeof raw.endDate === 'string' ? raw.endDate.trim() : '';

    if (!isValidCalendarIsoDate(rawStart) || !isValidCalendarIsoDate(rawEnd)) {
      return {
        valid: false,
        error: 'Custom date range requires valid start and end calendar dates (YYYY-MM-DD).',
      };
    }

    if (rawStart > rawEnd) {
      return {
        valid: false,
        error: 'Start date must be on or before end date.',
      };
    }

    startDate = rawStart;
    endDate = rawEnd;
  }

  let month: number | undefined;
  if (raw.month !== undefined && raw.month !== '' && raw.month !== 'all') {
    const parsedMonth = Number(raw.month);
    if (!Number.isInteger(parsedMonth) || parsedMonth < 1 || parsedMonth > 12) {
      return {
        valid: false,
        error: 'Month must be a number between 1 and 12.',
      };
    }
    month = parsedMonth;
  }

  let year: number | undefined;
  if (raw.year !== undefined && raw.year !== '' && raw.year !== 'all') {
    const parsedYear = Number(raw.year);
    if (!Number.isInteger(parsedYear) || parsedYear < 2000 || parsedYear > 2100) {
      return {
        valid: false,
        error: 'Year must be a four-digit year between 2000 and 2100.',
      };
    }
    year = parsedYear;
  }

  if (preset === 'month-year' && year === undefined) {
    return {
      valid: false,
      error: 'Select a valid year when filtering by month and year.',
    };
  }

  const category =
    typeof raw.category === 'string' && raw.category.trim() && raw.category.trim() !== 'all'
      ? raw.category.trim()
      : undefined;
  if (category && category.length > 60) {
    return {
      valid: false,
      error: 'Category filter must be 60 characters or fewer.',
    };
  }

  const search = typeof raw.search === 'string' ? raw.search.trim() : undefined;
  if (search && search.length > 120) {
    return {
      valid: false,
      error: 'Search query must be 120 characters or fewer.',
    };
  }

  return {
    valid: true,
    data: {
      preset,
      startDate,
      endDate,
      month,
      year,
      type: rawType,
      category,
      search: search || undefined,
      reportType,
    },
  };
}

export function resolveExportDateRange(
  filters: Pick<ExportFilterParams, 'preset' | 'startDate' | 'endDate' | 'month' | 'year'>,
  referenceDate: Date = new Date(),
): ExportDateRange {
  const refYear = referenceDate.getFullYear();
  const refMonth = referenceDate.getMonth() + 1;

  if (filters.preset === 'all') {
    return {
      preset: 'all',
      label: 'All Recorded History',
      startDate: null,
      endDate: null,
    };
  }

  if (filters.preset === 'previous-month') {
    const prevYear = refMonth === 1 ? refYear - 1 : refYear;
    const prevMonth = refMonth === 1 ? 12 : refMonth - 1;
    const bounds = getMonthBoundaries(prevYear, prevMonth);
    return {
      preset: 'previous-month',
      label: formatMonthPeriodLabel(bounds.monthKey),
      startDate: bounds.startDate,
      endDate: bounds.endDate,
    };
  }

  if (filters.preset === 'current-year') {
    return {
      preset: 'current-year',
      label: `${refYear} Full Year`,
      startDate: `${refYear}-01-01`,
      endDate: `${refYear}-12-31`,
    };
  }

  if (filters.preset === 'month-year') {
    const targetYear = filters.year ?? refYear;
    if (filters.month !== undefined) {
      const bounds = getMonthBoundaries(targetYear, filters.month);
      return {
        preset: 'month-year',
        label: formatMonthPeriodLabel(bounds.monthKey),
        startDate: bounds.startDate,
        endDate: bounds.endDate,
      };
    }
    return {
      preset: 'month-year',
      label: `${targetYear} Full Year`,
      startDate: `${targetYear}-01-01`,
      endDate: `${targetYear}-12-31`,
    };
  }

  if (
    filters.preset === 'custom' &&
    filters.startDate &&
    filters.endDate &&
    isValidCalendarIsoDate(filters.startDate) &&
    isValidCalendarIsoDate(filters.endDate) &&
    filters.startDate <= filters.endDate
  ) {
    return {
      preset: 'custom',
      label: `${filters.startDate} to ${filters.endDate}`,
      startDate: filters.startDate,
      endDate: filters.endDate,
    };
  }

  const currentBounds = getMonthBoundaries(refYear, refMonth);
  return {
    preset: 'current-month',
    label: formatMonthPeriodLabel(currentBounds.monthKey),
    startDate: currentBounds.startDate,
    endDate: currentBounds.endDate,
  };
}

function deduplicateValidTransactions(transactions: Transaction[]): Transaction[] {
  const seen = new Set<string>();
  const clean: Transaction[] = [];

  for (const tx of transactions) {
    if (!tx || !isValidCalendarIsoDate(tx.date)) continue;
    if (!Number.isFinite(tx.amount) || tx.amount <= 0) continue;
    if (tx.type !== 'income' && tx.type !== 'expense') continue;
    if (tx.id) {
      if (seen.has(tx.id)) continue;
      seen.add(tx.id);
    }
    clean.push(tx);
  }

  return clean;
}

export function filterTransactionsForHistory(
  transactions: Transaction[],
  filters: Pick<ExportFilterParams, 'type' | 'category' | 'search'>,
  range: ExportDateRange,
): Transaction[] {
  const clean = deduplicateValidTransactions(transactions);
  const categoryLower = filters.category?.trim().toLowerCase() ?? '';
  const query = filters.search?.trim().toLowerCase() ?? '';

  return clean
    .filter((tx) => {
      if (range.startDate && tx.date < range.startDate) return false;
      if (range.endDate && tx.date > range.endDate) return false;
      if (filters.type !== 'all' && tx.type !== filters.type) return false;
      if (categoryLower && tx.category.trim().toLowerCase() !== categoryLower) return false;

      if (query) {
        const title = getTransactionTitle(tx).toLowerCase();
        const category = (tx.category ?? '').toLowerCase();
        const payment = (tx.paymentMethod ?? '').toLowerCase();
        const desc = (tx.description ?? '').toLowerCase();
        const matches =
          title.includes(query) ||
          category.includes(query) ||
          payment.includes(query) ||
          desc.includes(query);
        if (!matches) return false;
      }

      return true;
    })
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
}

function computeIncomeCategories(transactions: Transaction[]): AnalyticsCategoryItem[] {
  const buckets = new Map<string, { display: string; amount: number; count: number }>();
  let totalIncome = 0;

  for (const tx of transactions) {
    if (tx.type !== 'income') continue;
    const display = (tx.category || 'Other income').trim() || 'Other income';
    const key = display.toLowerCase();
    const existing = buckets.get(key) ?? { display, amount: 0, count: 0 };
    existing.amount += tx.amount;
    existing.count += 1;
    buckets.set(key, existing);
    totalIncome += tx.amount;
  }

  const roundedTotal = roundCurrency(totalIncome);

  return Array.from(buckets.values())
    .map((entry) => {
      const amount = roundCurrency(entry.amount);
      return {
        category: entry.display,
        amount,
        percentage: roundedTotal > 0 ? Math.round((amount / roundedTotal) * 1000) / 10 : 0,
        transactionCount: entry.count,
      };
    })
    .sort((a, b) => b.amount - a.amount || a.category.localeCompare(b.category));
}

export function buildIncomeExpenseBreakdown(
  transactions: Transaction[],
  range: ExportDateRange,
): IncomeExpenseBreakdownReport {
  const summary = summarizeTransactions(transactions);
  const incomeCategories = computeIncomeCategories(transactions);
  const { activeCategories: expenseCategories } = computeCategorySpending(transactions);

  return {
    range,
    totalIncome: summary.totalIncome,
    totalExpenses: summary.totalExpenses,
    netCashFlow: summary.netSavings,
    savingsRate: summary.savingsRate,
    incomeCount: summary.incomeCount,
    expenseCount: summary.expenseCount,
    incomeCategories,
    expenseCategories,
  };
}

export function buildSavingsSummaryReport(
  goals: SavingsGoal[],
  transactions: Transaction[],
  range: ExportDateRange,
  referenceDate: Date = new Date(),
): SavingsSummaryReport {
  const summary = summarizeTransactions(transactions);
  const goalsSummary = calculateGoalsSummary(goals, referenceDate);

  const goalRows: SavingsGoalExportRow[] = [...goals]
    .sort((a, b) => a.targetDate.localeCompare(b.targetDate) || a.name.localeCompare(b.name))
    .map((goal) => {
      const progress = calculateGoalProgress(goal, referenceDate);
      const statusLabel =
        progress.status === 'completed'
          ? 'Completed'
          : progress.status === 'past-target-date'
            ? 'Past Target Date'
            : 'In Progress';
      return {
        id: goal.id,
        name: goal.name,
        targetAmount: roundCurrency(goal.targetAmount),
        currentAmount: roundCurrency(goal.currentAmount),
        remainingAmount: progress.remaining,
        progressPercent: progress.exactPercentage,
        targetDate: goal.targetDate,
        statusLabel,
      };
    });

  return {
    range,
    periodIncome: summary.totalIncome,
    periodExpenses: summary.totalExpenses,
    netCashFlowSaved: summary.netSavings,
    savingsRate: summary.savingsRate,
    goalsSummary,
    goals: goalRows,
  };
}

export function resolveReportMonthKey(
  filters: Pick<ExportFilterParams, 'preset' | 'month' | 'year' | 'endDate'>,
  referenceDate: Date = new Date(),
): string {
  const refYear = referenceDate.getFullYear();
  const refMonth = referenceDate.getMonth() + 1;

  if (filters.preset === 'previous-month') {
    const prevYear = refMonth === 1 ? refYear - 1 : refYear;
    const prevMonth = refMonth === 1 ? 12 : refMonth - 1;
    return `${prevYear}-${pad2(prevMonth)}`;
  }

  if (filters.preset === 'month-year' && filters.year && filters.month) {
    return `${filters.year}-${pad2(filters.month)}`;
  }

  if (filters.preset === 'custom' && filters.endDate && isValidCalendarIsoDate(filters.endDate)) {
    return filters.endDate.slice(0, 7);
  }

  return `${refYear}-${pad2(refMonth)}`;
}

export function buildHistoryExportPayload(
  allTransactions: Transaction[],
  goals: SavingsGoal[],
  filters: ExportFilterParams,
  currency: SupportedCurrency = 'USD',
  referenceDate: Date = new Date(),
): HistoryExportPayload {
  const cleanTransactions = deduplicateValidTransactions(allTransactions);
  const range = resolveExportDateRange(filters, referenceDate);
  const filteredTransactions = filterTransactionsForHistory(cleanTransactions, filters, range);
  const filteredSummary = summarizeTransactions(filteredTransactions);

  const yearsSet = new Set<number>([referenceDate.getFullYear()]);
  const categoriesSet = new Set<string>();
  for (const tx of cleanTransactions) {
    const y = Number(tx.date.slice(0, 4));
    if (Number.isInteger(y) && y >= 2000 && y <= 2100) yearsSet.add(y);
    const cat = tx.category?.trim();
    if (cat) categoriesSet.add(cat);
  }

  const availableYears = Array.from(yearsSet).sort((a, b) => b - a);
  const availableCategories = Array.from(categoriesSet).sort((a, b) => a.localeCompare(b));

  const monthKey = resolveReportMonthKey(filters, referenceDate);
  const monthTxs = cleanTransactions.filter((tx) => tx.date.slice(0, 7) === monthKey);
  const monthSpending = computeCategorySpending(monthTxs);
  const monthlySummary: MonthlySummaryExportReport = {
    monthKey,
    label: formatMonthPeriodLabel(monthKey),
    summary: summarizeTransactions(monthTxs),
    highestSpendingCategory: monthSpending.highestCategory,
    categorySpending: monthSpending.activeCategories,
  };

  const reportYear =
    filters.year ??
    (range.endDate ? Number(range.endDate.slice(0, 4)) : referenceDate.getFullYear());
  const yearlyReport = buildYearlyReport(cleanTransactions, reportYear);

  const periodTransactions = cleanTransactions.filter((tx) => {
    if (range.startDate && tx.date < range.startDate) return false;
    if (range.endDate && tx.date > range.endDate) return false;
    return true;
  });

  const incomeExpenseBreakdown = buildIncomeExpenseBreakdown(periodTransactions, range);
  const savingsSummary = buildSavingsSummaryReport(goals, periodTransactions, range, referenceDate);

  return {
    currency,
    range,
    filteredCount: filteredTransactions.length,
    filteredSummary,
    transactions: filteredTransactions,
    availableYears,
    availableCategories,
    monthlySummary,
    yearlyReport,
    incomeExpenseBreakdown,
    savingsSummary,
  };
}

export const TRANSACTION_CSV_HEADERS = [
  'Date',
  'Title',
  'Transaction Type',
  'Category',
  'Amount',
  'Payment Method',
  'Description',
];

export function buildTransactionsCsv(
  transactions: Transaction[],
  currency: SupportedCurrency = 'USD',
): string {
  const rows = transactions.map((tx) => [
    tx.date,
    getTransactionTitle(tx),
    tx.type === 'income' ? 'Income' : 'Expense',
    tx.category || (tx.type === 'income' ? 'Other income' : 'Other'),
    // Positive magnitude paired with Transaction Type keeps spreadsheet arithmetic clean
    formatNumericForCsv(Math.abs(tx.amount), currency),
    tx.paymentMethod || 'Bank Transfer',
    tx.description || '',
  ]);

  return buildCsvDocument(TRANSACTION_CSV_HEADERS, rows);
}

export function buildMonthlySummaryCsv(
  report: MonthlySummaryExportReport,
  currency: SupportedCurrency = 'USD',
): string {
  const headers = ['Section', 'Metric / Category', `Amount (${currency})`, 'Share (%)', 'Transactions'];
  const rows: Array<Array<unknown>> = [
    ['Summary', 'Period', report.label, '', ''],
    ['Summary', 'Total Income', formatNumericForCsv(report.summary.totalIncome, currency), '', report.summary.incomeCount],
    ['Summary', 'Total Expenses', formatNumericForCsv(report.summary.totalExpenses, currency), `${report.summary.expenseRatio}%`, report.summary.expenseCount],
    ['Summary', 'Net Savings', formatNumericForCsv(report.summary.netSavings, currency), `${report.summary.savingsRate}%`, report.summary.transactionCount],
    [
      'Summary',
      'Highest Spending Category',
      report.highestSpendingCategory ? report.highestSpendingCategory.category : 'None',
      report.highestSpendingCategory ? `${report.highestSpendingCategory.percentage}%` : '',
      report.highestSpendingCategory ? report.highestSpendingCategory.transactionCount : 0,
    ],
  ];

  for (const cat of report.categorySpending) {
    rows.push([
      'Expense Category',
      cat.category,
      formatNumericForCsv(cat.amount, currency),
      `${cat.percentage}%`,
      cat.transactionCount,
    ]);
  }

  return buildCsvDocument(headers, rows);
}

export function buildYearlySummaryCsv(
  report: YearlyFinancialReport,
  currency: SupportedCurrency = 'USD',
): string {
  const headers = [
    'Period',
    `Income (${currency})`,
    `Expenses (${currency})`,
    `Net Savings (${currency})`,
    'Savings Rate (%)',
    'Transactions',
    'Top Spending Category',
  ];

  const rows: Array<Array<unknown>> = report.months.map((month) => [
    formatShortMonthLabel(month.monthKey),
    formatNumericForCsv(month.income, currency),
    formatNumericForCsv(month.expenses, currency),
    formatNumericForCsv(month.netSavings, currency),
    `${month.savingsRate}%`,
    month.transactionCount,
    month.topCategory ? month.topCategory.category : 'None',
  ]);

  rows.push([
    `${report.year} Annual Total`,
    formatNumericForCsv(report.totalIncome, currency),
    formatNumericForCsv(report.totalExpenses, currency),
    formatNumericForCsv(report.totalSavings, currency),
    `${report.savingsRate}%`,
    report.transactionCount,
    report.highestSpendingCategory ? report.highestSpendingCategory.category : 'None',
  ]);

  return buildCsvDocument(headers, rows);
}

export function buildIncomeExpenseBreakdownCsv(
  report: IncomeExpenseBreakdownReport,
  currency: SupportedCurrency = 'USD',
): string {
  const headers = ['Section', 'Category / Metric', `Amount (${currency})`, 'Share (%)', 'Transactions'];
  const rows: Array<Array<unknown>> = [
    ['Overview', 'Period', report.range.label, '', ''],
    ['Overview', 'Total Income', formatNumericForCsv(report.totalIncome, currency), '', report.incomeCount],
    ['Overview', 'Total Expenses', formatNumericForCsv(report.totalExpenses, currency), '', report.expenseCount],
    ['Overview', 'Net Cash Flow', formatNumericForCsv(report.netCashFlow, currency), `${report.savingsRate}%`, report.incomeCount + report.expenseCount],
  ];

  for (const cat of report.incomeCategories) {
    rows.push([
      'Income Breakdown',
      cat.category,
      formatNumericForCsv(cat.amount, currency),
      `${cat.percentage}%`,
      cat.transactionCount,
    ]);
  }

  for (const cat of report.expenseCategories) {
    rows.push([
      'Expense Breakdown',
      cat.category,
      formatNumericForCsv(cat.amount, currency),
      `${cat.percentage}%`,
      cat.transactionCount,
    ]);
  }

  return buildCsvDocument(headers, rows);
}

export function buildSavingsSummaryCsv(
  report: SavingsSummaryReport,
  currency: SupportedCurrency = 'USD',
): string {
  const headers = [
    'Section',
    'Item',
    `Current / Amount (${currency})`,
    `Target (${currency})`,
    `Remaining (${currency})`,
    'Progress / Rate (%)',
    'Target Date / Period',
    'Status',
  ];

  const rows: Array<Array<unknown>> = [
    [
      'Cash Flow Savings',
      'Net Retained Income',
      formatNumericForCsv(report.netCashFlowSaved, currency),
      formatNumericForCsv(report.periodIncome, currency),
      formatNumericForCsv(report.periodExpenses, currency),
      `${report.savingsRate}%`,
      report.range.label,
      report.netCashFlowSaved >= 0 ? 'Positive' : 'Deficit',
    ],
    [
      'Goals Portfolio',
      'All Savings Goals',
      formatNumericForCsv(report.goalsSummary.totalSaved, currency),
      formatNumericForCsv(report.goalsSummary.totalTarget, currency),
      formatNumericForCsv(
        Math.max(0, roundCurrency(report.goalsSummary.totalTarget - report.goalsSummary.totalSaved)),
        currency,
      ),
      `${report.goalsSummary.overallPercentage}%`,
      `${report.goals.length} goals`,
      `${report.goalsSummary.completedCount} completed`,
    ],
  ];

  for (const goal of report.goals) {
    rows.push([
      'Savings Goal',
      goal.name,
      formatNumericForCsv(goal.currentAmount, currency),
      formatNumericForCsv(goal.targetAmount, currency),
      formatNumericForCsv(goal.remainingAmount, currency),
      `${goal.progressPercent}%`,
      goal.targetDate,
      goal.statusLabel,
    ]);
  }

  return buildCsvDocument(headers, rows);
}

export function buildExportCsvResult(
  payload: HistoryExportPayload,
  reportType: ExportReportType,
): { csv: string; filename: string; rowCount: number } {
  switch (reportType) {
    case 'monthly-summary':
      return {
        csv: buildMonthlySummaryCsv(payload.monthlySummary, payload.currency),
        filename: buildSafeExportFilename(`arthly-monthly-summary-${payload.monthlySummary.monthKey}`),
        rowCount: payload.monthlySummary.categorySpending.length + 5,
      };
    case 'yearly-summary':
      return {
        csv: buildYearlySummaryCsv(payload.yearlyReport, payload.currency),
        filename: buildSafeExportFilename(`arthly-yearly-summary-${payload.yearlyReport.year}`),
        rowCount: payload.yearlyReport.months.length + 1,
      };
    case 'income-expense':
      return {
        csv: buildIncomeExpenseBreakdownCsv(payload.incomeExpenseBreakdown, payload.currency),
        filename: buildSafeExportFilename(
          `arthly-income-expense-${payload.range.startDate ?? 'all'}-${payload.range.endDate ?? 'history'}`,
        ),
        rowCount:
          payload.incomeExpenseBreakdown.incomeCategories.length +
          payload.incomeExpenseBreakdown.expenseCategories.length +
          4,
      };
    case 'savings-summary':
      return {
        csv: buildSavingsSummaryCsv(payload.savingsSummary, payload.currency),
        filename: buildSafeExportFilename(
          `arthly-savings-summary-${payload.range.startDate ?? 'all'}-${payload.range.endDate ?? 'history'}`,
        ),
        rowCount: payload.savingsSummary.goals.length + 2,
      };
    case 'transactions':
    default:
      return {
        csv: buildTransactionsCsv(payload.transactions, payload.currency),
        filename: buildSafeExportFilename(
          `arthly-transactions-${payload.range.startDate ?? 'all'}-${payload.range.endDate ?? 'history'}`,
        ),
        rowCount: payload.transactions.length,
      };
  }
}
