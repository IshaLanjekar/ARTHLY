import test from 'node:test';
import assert from 'node:assert/strict';
import type { Transaction } from '../types/finance';
import {
  buildAnalyticsReport,
  resolveAnalyticsDateRange,
  validateAnalyticsQueryParams,
} from './analytics';

const ledger: Transaction[] = [
  {
    id: 'tx-1',
    title: 'December Salary',
    amount: 6000,
    type: 'income',
    category: 'Salary',
    date: '2026-12-01',
    paymentMethod: 'Bank Transfer',
  },
  {
    id: 'tx-2',
    title: 'December Groceries',
    amount: 450.25,
    type: 'expense',
    category: 'Food',
    date: '2026-12-05',
    paymentMethod: 'Credit Card',
  },
  {
    id: 'tx-3',
    title: 'Online Course',
    amount: 199.75,
    type: 'expense',
    category: 'Education',
    date: '2026-12-10',
    paymentMethod: 'Credit Card',
  },
  {
    id: 'tx-4',
    title: 'December Healthcare Checkup',
    amount: 150,
    type: 'expense',
    category: 'Healthcare',
    date: '2026-12-18',
    paymentMethod: 'Debit Card',
  },
  {
    id: 'tx-5',
    title: 'November Salary',
    amount: 5500,
    type: 'income',
    category: 'Salary',
    date: '2026-11-15',
    paymentMethod: 'Bank Transfer',
  },
  {
    id: 'tx-6',
    title: 'November Flight',
    amount: 600,
    type: 'expense',
    category: 'Travel',
    date: '2026-11-20',
    paymentMethod: 'Credit Card',
  },
  {
    id: 'tx-7',
    title: 'November Dining & Food',
    amount: 300,
    type: 'expense',
    category: 'Food',
    date: '2026-11-25',
    paymentMethod: 'Debit Card',
  },
  {
    id: 'tx-8',
    title: 'October Freelance',
    amount: 1200,
    type: 'income',
    category: 'Freelance',
    date: '2026-10-12',
    paymentMethod: 'Bank Transfer',
  },
  {
    id: 'tx-9',
    title: 'October Shopping',
    amount: 1500,
    type: 'expense',
    category: 'Shopping',
    date: '2026-10-20',
    paymentMethod: 'Credit Card',
  },
  {
    id: 'tx-10',
    title: 'Prior Year Expense (2025)',
    amount: 999,
    type: 'expense',
    category: 'Entertainment',
    date: '2025-12-28',
    paymentMethod: 'Cash',
  },
];

const refDate = new Date('2026-12-18T12:00:00');

test('validates analytics query presets, custom calendar dates, and year bounds', () => {
  assert.equal(validateAnalyticsQueryParams({ preset: 'current-month' }).valid, true);
  assert.equal(validateAnalyticsQueryParams({ preset: 'invalid' }).valid, false);
  assert.equal(
    validateAnalyticsQueryParams({
      preset: 'custom',
      startDate: '2026-12-15',
      endDate: '2026-12-01',
    }).valid,
    false,
  );
  assert.equal(
    validateAnalyticsQueryParams({
      preset: 'custom',
      startDate: '2026-02-30',
      endDate: '2026-03-01',
    }).valid,
    false,
  );
  assert.equal(
    validateAnalyticsQueryParams({
      preset: 'current-year',
      year: '2026',
    }).valid,
    true,
  );
  assert.equal(
    validateAnalyticsQueryParams({
      preset: 'current-year',
      year: '1980',
    }).valid,
    false,
  );
});

test('resolves date range boundaries accurately including January previous-month wrap and leap years', () => {
  const janRef = new Date('2026-01-15T12:00:00');
  const prevDec = resolveAnalyticsDateRange({ preset: 'previous-month' }, janRef);
  assert.equal(prevDec.startDate, '2025-12-01');
  assert.equal(prevDec.endDate, '2025-12-31');

  const marLeapRef = new Date('2024-03-10T12:00:00');
  const prevLeapFeb = resolveAnalyticsDateRange({ preset: 'previous-month' }, marLeapRef);
  assert.equal(prevLeapFeb.startDate, '2024-02-01');
  assert.equal(prevLeapFeb.endDate, '2024-02-29');
});

test('computes current-month report, category share, and MoM comparison accurately without double-counting', () => {
  // Inject a duplicate ID entry to ensure deduplication prevents double-counting
  const ledgerWithDuplicate: Transaction[] = [
    ...ledger,
    { ...ledger[1] },
  ];

  const report = buildAnalyticsReport(
    ledgerWithDuplicate,
    { preset: 'current-month' },
    refDate,
  );

  assert.equal(report.range.startDate, '2026-12-01');
  assert.equal(report.range.endDate, '2026-12-31');

  // December: Income = 6000, Expenses = 450.25 + 199.75 + 150 = 800, Net Savings = 5200
  assert.equal(report.summary.totalIncome, 6000);
  assert.equal(report.summary.totalExpenses, 800);
  assert.equal(report.summary.netSavings, 5200);
  assert.equal(report.summary.savingsRate, 86.7);
  assert.equal(report.summary.transactionCount, 4);

  // Highest category in December: Food ($450.25 / $800 = 56.3%)
  assert.equal(report.highestSpendingCategory?.category, 'Food');
  assert.equal(report.highestSpendingCategory?.amount, 450.25);
  assert.equal(report.highestSpendingCategory?.percentage, 56.3);
  assert.equal(report.categorySpending.length, 3);

  // Core breakdown lists Travel, Shopping, Entertainment at $0.00 when unused in December
  const travelRow = report.coreCategoryBreakdown.find((c) => c.category === 'Travel');
  assert.equal(travelRow?.amount, 0);

  // Trailing 6-month trend window ends at 2026-12 and handles negative savings in Oct (1200 - 1500 = -300)
  assert.equal(report.monthlyTrends.length, 6);
  assert.equal(report.monthlyTrends[3].monthKey, '2026-10');
  assert.equal(report.monthlyTrends[3].netSavings, -300);
  assert.equal(report.monthlyTrends[4].monthKey, '2026-11');
  assert.equal(report.monthlyTrends[4].income, 5500);
  assert.equal(report.monthlyTrends[4].expenses, 900);
  assert.equal(report.monthlyTrends[5].monthKey, '2026-12');
  assert.equal(report.monthlyTrends[5].netSavings, 5200);

  // MoM comparison: Dec vs Nov
  assert.equal(report.monthComparison.currentMonth.expenses, 800);
  assert.equal(report.monthComparison.previousMonth.expenses, 900);
  assert.equal(report.monthComparison.expenseDelta, -100);
  assert.equal(report.monthComparison.expenseDeltaPercent, -11.1);
  assert.equal(report.monthComparison.incomeDelta, 500);
  assert.equal(report.monthComparison.savingsDelta, 600);
});

test('computes previous-month, current-year, custom date range, and 12-month yearly breakdown accurately', () => {
  const prevReport = buildAnalyticsReport(ledger, { preset: 'previous-month' }, refDate);
  assert.equal(prevReport.summary.totalIncome, 5500);
  assert.equal(prevReport.summary.totalExpenses, 900);
  assert.equal(prevReport.summary.netSavings, 4600);
  assert.equal(prevReport.highestSpendingCategory?.category, 'Travel');

  const customReport = buildAnalyticsReport(
    ledger,
    { preset: 'custom', startDate: '2026-11-20', endDate: '2026-12-05' },
    refDate,
  );
  // Inclusive: tx-6 (600 exp), tx-7 (300 exp), tx-1 (6000 inc), tx-2 (450.25 exp)
  assert.equal(customReport.summary.totalIncome, 6000);
  assert.equal(customReport.summary.totalExpenses, 1350.25);
  assert.equal(customReport.summary.netSavings, 4649.75);
  assert.equal(customReport.monthlyTrends.length, 2);

  const yearReport = buildAnalyticsReport(ledger, { preset: 'current-year', year: 2026 }, refDate);
  // 2026 Income: 6000 + 5500 + 1200 = 12700; 2026 Expenses: 800 + 900 + 1500 = 3200; Net: 9500
  assert.equal(yearReport.yearlyReport.year, 2026);
  assert.equal(yearReport.yearlyReport.totalIncome, 12700);
  assert.equal(yearReport.yearlyReport.totalExpenses, 3200);
  assert.equal(yearReport.yearlyReport.totalSavings, 9500);
  assert.equal(yearReport.yearlyReport.months.length, 12);
  assert.equal(yearReport.yearlyReport.months[0].income, 0);
  assert.equal(yearReport.yearlyReport.months[9].netSavings, -300);
  assert.equal(yearReport.yearlyReport.months[11].income, 6000);
  assert.equal(yearReport.yearlyReport.highestSpendingCategory?.category, 'Shopping');
  assert.deepEqual(yearReport.availableYears, [2026, 2025]);
});

test('handles empty transaction dataset gracefully without NaN or missing structure', () => {
  const empty = buildAnalyticsReport([], { preset: 'current-month' }, refDate);
  assert.equal(empty.summary.totalIncome, 0);
  assert.equal(empty.summary.totalExpenses, 0);
  assert.equal(empty.summary.netSavings, 0);
  assert.equal(empty.summary.savingsRate, 0);
  assert.equal(empty.categorySpending.length, 0);
  assert.equal(empty.highestSpendingCategory, null);
  assert.equal(empty.monthlyTrends.length, 6);
  assert.equal(empty.yearlyReport.months.length, 12);
  assert.equal(empty.yearlyReport.totalSavings, 0);
});
