import { EXPENSE_CATEGORIES } from '../data/financeConstants.ts';
import type { Transaction } from '../types/finance.ts';
import { formatMonthPeriodLabel, roundCurrency } from './finance.ts';

export type AnalyticsFilterPreset =
  | 'current-month'
  | 'previous-month'
  | 'current-year'
  | 'custom';

export interface AnalyticsFilterInput {
  preset: AnalyticsFilterPreset;
  startDate?: string;
  endDate?: string;
  year?: number;
}

export interface AnalyticsDateRange {
  preset: AnalyticsFilterPreset;
  label: string;
  startDate: string;
  endDate: string;
}

export interface AnalyticsPeriodSummary {
  totalIncome: number;
  totalExpenses: number;
  netSavings: number;
  savingsRate: number;
  expenseRatio: number;
  transactionCount: number;
  incomeCount: number;
  expenseCount: number;
}

export interface AnalyticsCategoryItem {
  category: string;
  amount: number;
  percentage: number;
  transactionCount: number;
}

export interface MonthlyTrendPoint {
  monthKey: string;
  shortLabel: string;
  label: string;
  income: number;
  expenses: number;
  netSavings: number;
  savingsRate: number;
  transactionCount: number;
  topCategory: AnalyticsCategoryItem | null;
}

export interface MonthSnapshot {
  monthKey: string;
  label: string;
  income: number;
  expenses: number;
  netSavings: number;
  savingsRate: number;
  topCategory: AnalyticsCategoryItem | null;
}

export interface MonthOverMonthComparison {
  currentMonth: MonthSnapshot;
  previousMonth: MonthSnapshot;
  incomeDelta: number;
  incomeDeltaPercent: number | null;
  expenseDelta: number;
  expenseDeltaPercent: number | null;
  savingsDelta: number;
}

export interface YearlyFinancialReport {
  year: number;
  totalIncome: number;
  totalExpenses: number;
  totalSavings: number;
  savingsRate: number;
  transactionCount: number;
  highestSpendingCategory: AnalyticsCategoryItem | null;
  months: MonthlyTrendPoint[];
}

export interface AnalyticsReport {
  range: AnalyticsDateRange;
  summary: AnalyticsPeriodSummary;
  categorySpending: AnalyticsCategoryItem[];
  coreCategoryBreakdown: AnalyticsCategoryItem[];
  highestSpendingCategory: AnalyticsCategoryItem | null;
  monthlyTrends: MonthlyTrendPoint[];
  trendWindowLabel: string;
  monthComparison: MonthOverMonthComparison;
  yearlyReport: YearlyFinancialReport;
  availableYears: number[];
}

export type AnalyticsQueryValidation =
  | {
      valid: true;
      data: {
        preset: AnalyticsFilterPreset;
        startDate?: string;
        endDate?: string;
        year?: number;
      };
    }
  | { valid: false; error: string };

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const SHORT_MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export function isValidCalendarIsoDate(value: string): boolean {
  if (!ISO_DATE_REGEX.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const parsed = new Date(Date.UTC(y, m - 1, d));
  return (
    parsed.getUTCFullYear() === y &&
    parsed.getUTCMonth() === m - 1 &&
    parsed.getUTCDate() === d
  );
}

function daysInMonth(year: number, month1To12: number): number {
  return new Date(year, month1To12, 0).getDate();
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatShortMonthLabel(monthKey: string): string {
  const [yearStr, monthStr] = monthKey.split('-');
  const monthIdx = Number(monthStr) - 1;
  const shortName = SHORT_MONTH_NAMES[monthIdx];
  if (!shortName || !yearStr) return monthKey;
  return `${shortName} ${yearStr}`;
}

export function getMonthBoundaries(year: number, month1To12: number): {
  monthKey: string;
  startDate: string;
  endDate: string;
} {
  const monthKey = `${year}-${pad2(month1To12)}`;
  const lastDay = daysInMonth(year, month1To12);
  return {
    monthKey,
    startDate: `${monthKey}-01`,
    endDate: `${monthKey}-${pad2(lastDay)}`,
  };
}

export function getPreviousYearMonth(year: number, month1To12: number): {
  year: number;
  month: number;
} {
  if (month1To12 <= 1) {
    return { year: year - 1, month: 12 };
  }
  return { year, month: month1To12 - 1 };
}

export function listTrailingMonthKeys(endMonthKey: string, count: number): string[] {
  const [yearStr, monthStr] = endMonthKey.split('-');
  let year = Number(yearStr);
  let month = Number(monthStr);
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
    return [];
  }

  const keys: string[] = [];
  for (let i = 0; i < count; i += 1) {
    keys.unshift(`${year}-${pad2(month)}`);
    const prev = getPreviousYearMonth(year, month);
    year = prev.year;
    month = prev.month;
  }
  return keys;
}

export function listMonthKeysBetween(startDate: string, endDate: string, maxMonths = 24): string[] {
  const [startY, startM] = startDate.slice(0, 7).split('-').map(Number);
  const [endY, endM] = endDate.slice(0, 7).split('-').map(Number);
  if (
    !Number.isFinite(startY) ||
    !Number.isFinite(startM) ||
    !Number.isFinite(endY) ||
    !Number.isFinite(endM)
  ) {
    return [];
  }

  const keys: string[] = [];
  let y = startY;
  let m = startM;
  while (y < endY || (y === endY && m <= endM)) {
    keys.push(`${y}-${pad2(m)}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    if (keys.length >= maxMonths) {
      // Keep the most recent maxMonths up to endDate if range spans > 2 years
      const allKeys: string[] = [`${startY}-${pad2(startM)}`];
      let ay = startY;
      let am = startM;
      while (ay < endY || (ay === endY && am <= endM)) {
        if (ay !== startY || am !== startM) {
          allKeys.push(`${ay}-${pad2(am)}`);
        }
        am += 1;
        if (am > 12) {
          am = 1;
          ay += 1;
        }
        if (allKeys.length > 120) break;
      }
      return allKeys.slice(-maxMonths);
    }
  }
  return keys;
}

export function validateAnalyticsQueryParams(raw: {
  preset?: unknown;
  startDate?: unknown;
  endDate?: unknown;
  year?: unknown;
}): AnalyticsQueryValidation {
  const rawPreset = typeof raw.preset === 'string' && raw.preset.trim() ? raw.preset.trim() : 'current-month';
  const validPresets: AnalyticsFilterPreset[] = [
    'current-month',
    'previous-month',
    'current-year',
    'custom',
  ];

  if (!validPresets.includes(rawPreset as AnalyticsFilterPreset)) {
    return {
      valid: false,
      error: 'Filter preset must be current-month, previous-month, current-year, or custom.',
    };
  }

  const preset = rawPreset as AnalyticsFilterPreset;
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

  let year: number | undefined;
  if (raw.year !== undefined && raw.year !== '') {
    const parsedYear = Number(raw.year);
    if (!Number.isInteger(parsedYear) || parsedYear < 2000 || parsedYear > 2100) {
      return {
        valid: false,
        error: 'Report year must be a four-digit year between 2000 and 2100.',
      };
    }
    year = parsedYear;
  }

  return {
    valid: true,
    data: {
      preset,
      startDate,
      endDate,
      year,
    },
  };
}

export function resolveAnalyticsDateRange(
  input: AnalyticsFilterInput,
  referenceDate: Date = new Date(),
): AnalyticsDateRange {
  const refYear = referenceDate.getFullYear();
  const refMonth = referenceDate.getMonth() + 1;

  if (input.preset === 'previous-month') {
    const prev = getPreviousYearMonth(refYear, refMonth);
    const bounds = getMonthBoundaries(prev.year, prev.month);
    return {
      preset: 'previous-month',
      label: formatMonthPeriodLabel(bounds.monthKey),
      startDate: bounds.startDate,
      endDate: bounds.endDate,
    };
  }

  if (input.preset === 'current-year') {
    return {
      preset: 'current-year',
      label: `${refYear} Annual View`,
      startDate: `${refYear}-01-01`,
      endDate: `${refYear}-12-31`,
    };
  }

  if (
    input.preset === 'custom' &&
    input.startDate &&
    input.endDate &&
    isValidCalendarIsoDate(input.startDate) &&
    isValidCalendarIsoDate(input.endDate) &&
    input.startDate <= input.endDate
  ) {
    return {
      preset: 'custom',
      label: `${input.startDate} to ${input.endDate}`,
      startDate: input.startDate,
      endDate: input.endDate,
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
  const seenIds = new Set<string>();
  const clean: Transaction[] = [];

  for (const tx of transactions) {
    if (!tx || !isValidCalendarIsoDate(tx.date)) continue;
    if (!Number.isFinite(tx.amount) || tx.amount <= 0) continue;
    if (tx.type !== 'income' && tx.type !== 'expense') continue;

    if (tx.id) {
      if (seenIds.has(tx.id)) continue;
      seenIds.add(tx.id);
    }
    clean.push(tx);
  }

  return clean;
}

export function summarizeTransactions(transactions: Transaction[]): AnalyticsPeriodSummary {
  let totalIncome = 0;
  let totalExpenses = 0;
  let incomeCount = 0;
  let expenseCount = 0;

  for (const tx of transactions) {
    if (tx.type === 'income') {
      totalIncome += tx.amount;
      incomeCount += 1;
    } else {
      totalExpenses += tx.amount;
      expenseCount += 1;
    }
  }

  const roundedIncome = roundCurrency(totalIncome);
  const roundedExpenses = roundCurrency(totalExpenses);
  const netSavings = roundCurrency(roundedIncome - roundedExpenses);
  const savingsRate =
    roundedIncome > 0 ? Math.round((netSavings / roundedIncome) * 1000) / 10 : 0;
  const expenseRatio =
    roundedIncome > 0 ? Math.round((roundedExpenses / roundedIncome) * 1000) / 10 : 0;

  return {
    totalIncome: roundedIncome,
    totalExpenses: roundedExpenses,
    netSavings,
    savingsRate,
    expenseRatio,
    transactionCount: incomeCount + expenseCount,
    incomeCount,
    expenseCount,
  };
}

export function computeCategorySpending(transactions: Transaction[]): {
  activeCategories: AnalyticsCategoryItem[];
  coreBreakdown: AnalyticsCategoryItem[];
  highestCategory: AnalyticsCategoryItem | null;
} {
  const buckets = new Map<string, { display: string; amount: number; count: number }>();
  let totalExpenses = 0;

  for (const tx of transactions) {
    if (tx.type !== 'expense') continue;
    const display = (tx.category || 'Other').trim() || 'Other';
    const key = display.toLowerCase();
    const existing = buckets.get(key) ?? { display, amount: 0, count: 0 };
    existing.amount += tx.amount;
    existing.count += 1;
    buckets.set(key, existing);
    totalExpenses += tx.amount;
  }

  const roundedTotal = roundCurrency(totalExpenses);

  const activeCategories: AnalyticsCategoryItem[] = Array.from(buckets.values())
    .map((item) => {
      const amount = roundCurrency(item.amount);
      return {
        category: item.display,
        amount,
        percentage: roundedTotal > 0 ? Math.round((amount / roundedTotal) * 1000) / 10 : 0,
        transactionCount: item.count,
      };
    })
    .sort((a, b) => b.amount - a.amount || a.category.localeCompare(b.category));

  const coreMap = new Map<string, AnalyticsCategoryItem>();
  for (const cat of EXPENSE_CATEGORIES) {
    const matched = buckets.get(cat.toLowerCase());
    const amount = matched ? roundCurrency(matched.amount) : 0;
    coreMap.set(cat.toLowerCase(), {
      category: cat,
      amount,
      percentage: roundedTotal > 0 ? Math.round((amount / roundedTotal) * 1000) / 10 : 0,
      transactionCount: matched?.count ?? 0,
    });
  }

  for (const item of activeCategories) {
    const key = item.category.toLowerCase();
    if (!coreMap.has(key)) {
      coreMap.set(key, item);
    }
  }

  const coreBreakdown = Array.from(coreMap.values()).sort(
    (a, b) => b.amount - a.amount || a.category.localeCompare(b.category),
  );

  return {
    activeCategories,
    coreBreakdown,
    highestCategory: activeCategories[0] ?? null,
  };
}

function buildMonthPoint(transactions: Transaction[], monthKey: string): MonthlyTrendPoint {
  const monthTxs = transactions.filter((tx) => tx.date.slice(0, 7) === monthKey);
  const summary = summarizeTransactions(monthTxs);
  const { highestCategory } = computeCategorySpending(monthTxs);

  return {
    monthKey,
    shortLabel: formatShortMonthLabel(monthKey),
    label: formatMonthPeriodLabel(monthKey),
    income: summary.totalIncome,
    expenses: summary.totalExpenses,
    netSavings: summary.netSavings,
    savingsRate: summary.savingsRate,
    transactionCount: summary.transactionCount,
    topCategory: highestCategory,
  };
}

function calculateDeltaPercent(current: number, previous: number): number | null {
  if (previous <= 0) {
    return current === 0 ? 0 : null;
  }
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

export function computeMonthOverMonthComparison(
  cleanTransactions: Transaction[],
  referenceDate: Date = new Date(),
): MonthOverMonthComparison {
  const refYear = referenceDate.getFullYear();
  const refMonth = referenceDate.getMonth() + 1;
  const currentKey = `${refYear}-${pad2(refMonth)}`;
  const prev = getPreviousYearMonth(refYear, refMonth);
  const previousKey = `${prev.year}-${pad2(prev.month)}`;

  const currentPoint = buildMonthPoint(cleanTransactions, currentKey);
  const previousPoint = buildMonthPoint(cleanTransactions, previousKey);

  return {
    currentMonth: {
      monthKey: currentPoint.monthKey,
      label: currentPoint.label,
      income: currentPoint.income,
      expenses: currentPoint.expenses,
      netSavings: currentPoint.netSavings,
      savingsRate: currentPoint.savingsRate,
      topCategory: currentPoint.topCategory,
    },
    previousMonth: {
      monthKey: previousPoint.monthKey,
      label: previousPoint.label,
      income: previousPoint.income,
      expenses: previousPoint.expenses,
      netSavings: previousPoint.netSavings,
      savingsRate: previousPoint.savingsRate,
      topCategory: previousPoint.topCategory,
    },
    incomeDelta: roundCurrency(currentPoint.income - previousPoint.income),
    incomeDeltaPercent: calculateDeltaPercent(currentPoint.income, previousPoint.income),
    expenseDelta: roundCurrency(currentPoint.expenses - previousPoint.expenses),
    expenseDeltaPercent: calculateDeltaPercent(currentPoint.expenses, previousPoint.expenses),
    savingsDelta: roundCurrency(currentPoint.netSavings - previousPoint.netSavings),
  };
}

export function buildYearlyReport(
  cleanTransactions: Transaction[],
  year: number,
): YearlyFinancialReport {
  const startDate = `${year}-01-01`;
  const endDate = `${year}-12-31`;
  const yearTransactions = cleanTransactions.filter(
    (tx) => tx.date >= startDate && tx.date <= endDate,
  );
  const summary = summarizeTransactions(yearTransactions);
  const { highestCategory } = computeCategorySpending(yearTransactions);

  const months: MonthlyTrendPoint[] = [];
  for (let m = 1; m <= 12; m += 1) {
    months.push(buildMonthPoint(yearTransactions, `${year}-${pad2(m)}`));
  }

  return {
    year,
    totalIncome: summary.totalIncome,
    totalExpenses: summary.totalExpenses,
    totalSavings: summary.netSavings,
    savingsRate: summary.savingsRate,
    transactionCount: summary.transactionCount,
    highestSpendingCategory: highestCategory,
    months,
  };
}

export function buildAnalyticsReport(
  transactions: Transaction[],
  input: AnalyticsFilterInput = { preset: 'current-month' },
  referenceDate: Date = new Date(),
): AnalyticsReport {
  const cleanTransactions = deduplicateValidTransactions(transactions);
  const range = resolveAnalyticsDateRange(input, referenceDate);

  const filteredTransactions = cleanTransactions.filter(
    (tx) => tx.date >= range.startDate && tx.date <= range.endDate,
  );

  const summary = summarizeTransactions(filteredTransactions);
  const { activeCategories, coreBreakdown, highestCategory } =
    computeCategorySpending(filteredTransactions);

  // Trend window:
  // - Single-month presets show a trailing 6-month trajectory ending on the selected month
  //   so spending & savings trends always show meaningful month-to-month movement.
  // - Current-year and multi-month custom ranges show all calendar months in that range.
  let trendMonthKeys: string[];
  let trendWindowLabel: string;
  if (range.preset === 'current-month' || range.preset === 'previous-month') {
    const endMonthKey = range.endDate.slice(0, 7);
    trendMonthKeys = listTrailingMonthKeys(endMonthKey, 6);
    trendWindowLabel = `Trailing 6 months ending ${formatMonthPeriodLabel(endMonthKey)}`;
  } else {
    trendMonthKeys = listMonthKeysBetween(range.startDate, range.endDate, 24);
    trendWindowLabel =
      range.preset === 'current-year'
        ? `January – December ${range.startDate.slice(0, 4)}`
        : `${formatShortMonthLabel(range.startDate.slice(0, 7))} – ${formatShortMonthLabel(range.endDate.slice(0, 7))}`;
  }

  const trendSource =
    range.preset === 'custom' || range.preset === 'current-year'
      ? filteredTransactions
      : cleanTransactions;
  const monthlyTrends = trendMonthKeys.map((monthKey) => buildMonthPoint(trendSource, monthKey));

  const monthComparison = computeMonthOverMonthComparison(cleanTransactions, referenceDate);

  const availableYearsSet = new Set<number>([referenceDate.getFullYear()]);
  for (const tx of cleanTransactions) {
    const y = Number(tx.date.slice(0, 4));
    if (Number.isInteger(y) && y >= 2000 && y <= 2100) {
      availableYearsSet.add(y);
    }
  }
  const availableYears = Array.from(availableYearsSet).sort((a, b) => b - a);

  const reportYear =
    input.year ??
    (range.preset === 'current-year'
      ? Number(range.startDate.slice(0, 4))
      : referenceDate.getFullYear());

  const yearlyReport = buildYearlyReport(cleanTransactions, reportYear);

  return {
    range,
    summary,
    categorySpending: activeCategories,
    coreCategoryBreakdown: coreBreakdown,
    highestSpendingCategory: highestCategory,
    monthlyTrends,
    trendWindowLabel,
    monthComparison,
    yearlyReport,
    availableYears,
  };
}
