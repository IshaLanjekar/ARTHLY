import test from 'node:test';
import assert from 'node:assert/strict';
import type { SavingsGoal, Transaction } from '../types/finance.ts';
import {
  TRANSACTION_CSV_HEADERS,
  buildCsvDocument,
  buildExportCsvResult,
  buildHistoryExportPayload,
  buildSafeExportFilename,
  buildTransactionsCsv,
  neutralizeFormulaInjection,
  sanitizeCsvCell,
  validateExportQueryParams,
} from './exports.ts';

const SAMPLE_TRANSACTIONS: Transaction[] = [
  {
    id: 'tx-1',
    title: 'December Salary',
    amount: 5400,
    type: 'income',
    category: 'Salary',
    date: '2026-12-01',
    paymentMethod: 'Bank Transfer',
    description: 'Monthly payroll deposit',
  },
  {
    id: 'tx-2',
    title: 'Fresh Market, "Organic"',
    amount: 145.5,
    type: 'expense',
    category: 'Food',
    date: '2026-12-05',
    paymentMethod: 'Credit Card',
    description: 'Line one\nLine two',
  },
  {
    id: 'tx-3',
    title: '=SUM(A1:A10)',
    amount: 25,
    type: 'expense',
    category: 'Other',
    date: '2026-12-08',
    paymentMethod: '+cmd|\' /C calc\'!A0',
    description: '  =HYPERLINK("http://evil.example","Click")',
  },
  {
    id: 'tx-4',
    title: 'November Flight',
    amount: 420,
    type: 'expense',
    category: 'Travel',
    date: '2026-11-14',
    paymentMethod: 'Debit Card',
    description: 'Round-trip airfare',
  },
  {
    id: 'tx-5',
    title: '2025 Bonus',
    amount: 1200,
    type: 'income',
    category: 'Business',
    date: '2025-12-20',
    paymentMethod: 'Bank Transfer',
    description: 'Year-end bonus',
  },
];

const SAMPLE_GOALS: SavingsGoal[] = [
  {
    id: 'g-1',
    name: 'Emergency Reserve',
    targetAmount: 10000,
    currentAmount: 4500,
    targetDate: '2027-06-30',
    status: 'active',
  },
  {
    id: 'g-2',
    name: '=1+1 Trip',
    targetAmount: 3000,
    currentAmount: 3000,
    targetDate: '2026-12-01',
    status: 'completed',
  },
];

const REF_DATE = new Date('2026-12-18T12:00:00');

test('neutralizes spreadsheet formula injection vectors across prefixes and whitespace', () => {
  assert.equal(neutralizeFormulaInjection('=SUM(A1)'), "'=SUM(A1)");
  assert.equal(neutralizeFormulaInjection('+1+1'), "'+1+1");
  assert.equal(neutralizeFormulaInjection('-1+1'), "'-1+1");
  assert.equal(neutralizeFormulaInjection('@IMPORTXML(1)'), "'@IMPORTXML(1)");
  assert.equal(neutralizeFormulaInjection('\t=1'), "'\t=1");
  assert.equal(neutralizeFormulaInjection('\r=1'), "'\r=1");
  assert.equal(neutralizeFormulaInjection('  =cmd'), "'  =cmd");
  assert.equal(neutralizeFormulaInjection('Safe Grocery Store'), 'Safe Grocery Store');
});

test('formats RFC 4180 CSV cells with proper quoting, newline handling, and numeric safety', () => {
  assert.equal(sanitizeCsvCell('Simple'), 'Simple');
  assert.equal(sanitizeCsvCell('One, Two'), '"One, Two"');
  assert.equal(sanitizeCsvCell('Say "Hi"'), '"Say ""Hi"""');
  assert.equal(sanitizeCsvCell('Line1\r\nLine2'), '"Line1\nLine2"');
  assert.equal(sanitizeCsvCell('=1+1'), '"\'=1+1"');
  assert.equal(sanitizeCsvCell(-125.5), '-125.5');
  assert.equal(sanitizeCsvCell('-125.50'), '-125.50');
  assert.equal(sanitizeCsvCell('-1+1'), '"\'-1+1"');
  assert.equal(sanitizeCsvCell(null), '');
  assert.equal(sanitizeCsvCell(undefined), '');

  const doc = buildCsvDocument(['A', 'B'], [['x,y', '=SUM(1)']]);
  assert.equal(doc, '\uFEFFA,B\r\n"x,y","\'=SUM(1)"');
});

test('sanitizes download filenames to safe ASCII', () => {
  assert.equal(
    buildSafeExportFilename('Arthly Transactions/2026..12; evil.exe', 'csv'),
    'arthly-transactions-2026-12-evil-exe.csv',
  );
  assert.equal(buildSafeExportFilename('***', 'CSV'), 'arthly-export.csv');
});

test('validates export query params including leap years, reversed dates, and bounds', () => {
  assert.equal(validateExportQueryParams({}).valid, true);
  assert.equal(
    validateExportQueryParams({ preset: 'custom', startDate: '2024-02-29', endDate: '2024-03-01' }).valid,
    true,
  );
  assert.equal(
    validateExportQueryParams({ preset: 'custom', startDate: '2026-02-29', endDate: '2026-03-01' }).valid,
    false,
  );
  assert.equal(
    validateExportQueryParams({ preset: 'custom', startDate: '2026-12-20', endDate: '2026-12-01' }).valid,
    false,
  );
  assert.equal(validateExportQueryParams({ preset: 'month-year', month: '13', year: '2026' }).valid, false);
  assert.equal(validateExportQueryParams({ preset: 'month-year', year: '1999' }).valid, false);
  assert.equal(validateExportQueryParams({ reportType: 'unknown' }).valid, false);
  assert.equal(validateExportQueryParams({ type: 'transfer' }).valid, false);
  assert.equal(
    validateExportQueryParams({ preset: 'all', type: 'expense', category: 'Food', search: 'fresh' }).valid,
    true,
  );
});

test('builds transactions CSV with exact required columns, RFC 4180 escaping, and formula protection', () => {
  const csv = buildTransactionsCsv(SAMPLE_TRANSACTIONS.slice(0, 3), 'USD');
  assert.ok(csv.startsWith('\uFEFF'));
  const content = csv.slice(1);
  const lines = content.split('\r\n');
  assert.equal(lines[0], TRANSACTION_CSV_HEADERS.join(','));
  assert.equal(
    lines[0],
    'Date,Title,Transaction Type,Category,Amount,Payment Method,Description',
  );
  assert.ok(lines[1].includes('2026-12-01,December Salary,Income,Salary,5400.00,Bank Transfer,Monthly payroll deposit'));
  assert.ok(content.includes('"Fresh Market, ""Organic""",Expense,Food,145.50,Credit Card,"Line one\nLine two"'));
  assert.ok(content.includes('"\'=SUM(A1:A10)",Expense,Other,25.00'));
  assert.ok(content.includes('"\'+cmd|\' /C calc\'!A0"'));
  assert.ok(content.includes('"\'  =HYPERLINK(""http://evil.example"",""Click"")"'));
});

test('builds empty transactions CSV cleanly with headers and no NaN values', () => {
  const payload = buildHistoryExportPayload(
    [],
    [],
    { preset: 'current-month', type: 'all', reportType: 'transactions' },
    'USD',
    REF_DATE,
  );
  assert.equal(payload.filteredCount, 0);

  for (const reportType of [
    'transactions',
    'monthly-summary',
    'yearly-summary',
    'income-expense',
    'savings-summary',
  ] as const) {
    const result = buildExportCsvResult(payload, reportType);
    assert.ok(result.csv.startsWith('\uFEFF'));
    assert.ok(!result.csv.includes('NaN'));
    assert.ok(!result.csv.includes('undefined'));
    if (reportType === 'transactions') {
      assert.equal(result.csv.slice(1), TRANSACTION_CSV_HEADERS.join(','));
      assert.equal(result.rowCount, 0);
    }
  }
});

test('filters history by month/year, category, type, and search and computes all 4 reports', () => {
  const payload = buildHistoryExportPayload(
    SAMPLE_TRANSACTIONS,
    SAMPLE_GOALS,
    {
      preset: 'month-year',
      year: 2026,
      month: 12,
      type: 'expense',
      category: 'Food',
      search: 'organic',
      reportType: 'transactions',
    },
    'USD',
    REF_DATE,
  );

  assert.equal(payload.filteredCount, 1);
  assert.equal(payload.transactions[0]?.id, 'tx-2');
  assert.deepEqual(payload.availableYears, [2026, 2025]);
  assert.ok(payload.availableCategories.includes('Food'));
  assert.equal(payload.monthlySummary.summary.totalIncome, 5400);
  assert.equal(payload.monthlySummary.summary.totalExpenses, 170.5);
  assert.equal(payload.yearlyReport.totalIncome, 5400);
  assert.equal(payload.yearlyReport.totalExpenses, 590.5);
  assert.equal(payload.savingsSummary.goalsSummary.totalSaved, 7500);

  const savingsCsv = buildExportCsvResult(payload, 'savings-summary');
  assert.ok(savingsCsv.csv.includes('"\'=1+1 Trip"'));
  assert.ok(savingsCsv.filename.endsWith('.csv'));

  const yearlyCsv = buildExportCsvResult(payload, 'yearly-summary');
  assert.ok(yearlyCsv.csv.includes('2026 Annual Total'));
  assert.equal(yearlyCsv.rowCount, 13);

  const ieCsv = buildExportCsvResult(payload, 'income-expense');
  assert.ok(ieCsv.csv.includes('Income Breakdown'));
  assert.ok(ieCsv.csv.includes('Expense Breakdown'));
});
