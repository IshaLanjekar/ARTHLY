import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBudgetHistory,
  buildCategoryExpenseBreakdown,
  buildMonthlySeries,
  calculateBudgetProgress,
  calculateDashboardMetrics,
  calculateGoalProgress,
  calculateGoalsSummary,
  calculateMonthlyBudgetOverview,
  calculateSummary,
  filterAndSortTransactions,
  filterTransactions,
  formatCurrency,
  formatSignedCurrency,
  getRecentTransactions,
  validateServerBudgetPayload,
  validateServerContributionPayload,
  validateServerGoalPayload,
  validateServerTransactionPayload,
  validateTransactionInput,
} from './finance';
import type { Budget, SavingsGoal, Transaction } from '../types/finance';

const sampleTransactions: Transaction[] = [
  {
    id: '1',
    title: 'Monthly Salary',
    amount: 6000,
    type: 'income',
    category: 'Salary',
    date: '2026-12-01',
    paymentMethod: 'Bank Transfer',
    description: 'Primary payroll deposit',
  },
  {
    id: '2',
    title: 'Fresh Market Groceries',
    amount: 420,
    type: 'expense',
    category: 'Food',
    date: '2026-12-05',
    paymentMethod: 'Credit Card',
    description: 'Weekly groceries and produce',
  },
  {
    id: '3',
    title: 'City Transit Pass',
    amount: 180,
    type: 'expense',
    category: 'Travel',
    date: '2026-11-08',
    paymentMethod: 'Debit Card',
    description: 'Monthly rail pass',
  },
];

test('formats currency and signed currency values cleanly', () => {
  assert.equal(formatCurrency(1250.5), '$1,250.50');
  assert.equal(formatSignedCurrency(500, 'income'), '+$500.00');
  assert.equal(formatSignedCurrency(84.5, 'expense'), '-$84.50');
});

test('calculates cash flow summary accurately', () => {
  const summary = calculateSummary(sampleTransactions);
  assert.equal(summary.totalIncome, 6000);
  assert.equal(summary.totalExpenses, 600);
  assert.equal(summary.netCashFlow, 5400);
  assert.equal(summary.savingsRate, 90);
});

test('calculates dashboard metrics across transactions, budgets, and goals', () => {
  const budgets: Budget[] = [
    { id: 'b1', category: 'Food', limit: 500, period: 'December 2026' },
  ];
  const goals: SavingsGoal[] = [
    {
      id: 'g1',
      name: 'Emergency Reserve',
      targetAmount: 10000,
      currentAmount: 7500,
      targetDate: '2027-06-01',
    },
  ];
  const metrics = calculateDashboardMetrics(sampleTransactions, budgets, goals);
  assert.equal(metrics.totalIncome, 6000);
  assert.equal(metrics.totalExpenses, 600);
  assert.equal(metrics.availableBalance, 5400);
  assert.equal(metrics.totalSavings, 7500);
  assert.equal(metrics.savingsTargetPercent, 75);
  assert.equal(metrics.currentMonthSpending, 420);
  assert.equal(metrics.previousMonthSpending, 180);
  assert.equal(metrics.budgetUtilizationPercent, 84);
  assert.equal(metrics.budgetsNearOrOverCount, 1);
});

test('builds chronological monthly chart series and category breakdown', () => {
  const series = buildMonthlySeries(sampleTransactions);
  assert.deepEqual(series.monthKeys, ['2026-11', '2026-12']);
  assert.deepEqual(series.incomeSeries, [0, 6000]);
  assert.deepEqual(series.expenseSeries, [180, 420]);

  const categories = buildCategoryExpenseBreakdown(sampleTransactions);
  assert.equal(categories.length, 2);
  assert.equal(categories[0].category, 'Food');
  assert.equal(categories[0].amount, 420);
  assert.equal(categories[0].percentage, 70);
});

test('sorts recent transactions descending by date', () => {
  const recent = getRecentTransactions(sampleTransactions, 2);
  assert.equal(recent[0].id, '2');
  assert.equal(recent[1].id, '1');
});

test('computes budget utilization status thresholds across zero, partial, 80%, and exceeded spending', () => {
  const zeroSpendBudget: Budget = {
    id: 'b0',
    kind: 'category',
    category: 'Shopping',
    limit: 300,
    monthKey: '2026-12',
    period: 'December 2026',
  };
  const onTrackBudget: Budget = {
    id: 'b1',
    kind: 'category',
    category: 'Food',
    limit: 600,
    monthKey: '2026-12',
    period: 'December 2026',
  };
  const nearLimitBudget: Budget = {
    id: 'b2',
    kind: 'category',
    category: 'Food',
    limit: 500,
    monthKey: '2026-12',
    period: 'December 2026',
  };
  const overBudget: Budget = {
    id: 'b3',
    kind: 'category',
    category: 'Food',
    limit: 350,
    monthKey: '2026-12',
    period: 'December 2026',
  };

  const zeroProgress = calculateBudgetProgress(zeroSpendBudget, sampleTransactions);
  assert.equal(zeroProgress.spent, 0);
  assert.equal(zeroProgress.remaining, 300);
  assert.equal(zeroProgress.exactPercentage, 0);
  assert.equal(zeroProgress.status, 'on-track');

  assert.equal(calculateBudgetProgress(onTrackBudget, sampleTransactions).status, 'on-track');
  assert.equal(calculateBudgetProgress(nearLimitBudget, sampleTransactions).status, 'near-limit');

  const exceededProgress = calculateBudgetProgress(overBudget, sampleTransactions);
  assert.equal(exceededProgress.status, 'over-budget');
  assert.equal(exceededProgress.remaining, -70);
  assert.equal(exceededProgress.exactPercentage, 120);
  assert.equal(exceededProgress.percentage, 100);
});

test('excludes income transactions and enforces strict YYYY-MM month boundaries in budgets', () => {
  const transactionsWithBoundary: Transaction[] = [
    ...sampleTransactions,
    {
      id: '4',
      title: 'Food Refund / Bonus Income',
      amount: 1000,
      type: 'income',
      category: 'Food',
      date: '2026-12-10',
      paymentMethod: 'Bank Transfer',
    },
    {
      id: '5',
      title: 'November Groceries',
      amount: 250,
      type: 'expense',
      category: 'Food',
      date: '2026-11-30',
      paymentMethod: 'Credit Card',
    },
    {
      id: '6',
      title: 'January Groceries',
      amount: 150,
      type: 'expense',
      category: 'Food',
      date: '2027-01-01',
      paymentMethod: 'Credit Card',
    },
  ];

  const decFoodBudget: Budget = {
    id: 'b-dec',
    kind: 'category',
    category: 'Food',
    limit: 500,
    monthKey: '2026-12',
    period: 'December 2026',
  };
  const decMonthlyBudget: Budget = {
    id: 'b-month',
    kind: 'monthly',
    category: 'Monthly Overall',
    limit: 400,
    monthKey: '2026-12',
    period: 'December 2026',
  };

  const overview = calculateMonthlyBudgetOverview(
    [decMonthlyBudget, decFoodBudget],
    transactionsWithBoundary,
    '2026-12',
  );

  // Only December expenses ($420) are counted; November ($250), January ($150), and Income ($1000/$6000) are excluded.
  assert.equal(overview.totalBudget, 400);
  assert.equal(overview.totalSpent, 420);
  assert.equal(overview.remaining, -20);
  assert.equal(overview.status, 'over-budget');
  assert.equal(overview.alerts.length, 2);
  assert.equal(overview.alerts[0].severity, 'exceeded');
  assert.equal(overview.alerts[1].severity, 'warning');
  assert.equal(overview.topCategories[0].category, 'Food');
  assert.equal(overview.topCategories[0].amount, 420);
});

test('builds chronological budget history across past and current months', () => {
  const budgets: Budget[] = [
    {
      id: 'b1',
      kind: 'monthly',
      category: 'Monthly Overall',
      limit: 1000,
      monthKey: '2026-12',
      period: 'December 2026',
    },
    {
      id: 'b2',
      kind: 'category',
      category: 'Travel',
      limit: 200,
      monthKey: '2026-11',
      period: 'November 2026',
    },
  ];

  const history = buildBudgetHistory(budgets, sampleTransactions, new Date('2026-12-18T12:00:00'));
  assert.equal(history.length, 2);
  assert.equal(history[0].monthKey, '2026-12');
  assert.equal(history[0].totalBudget, 1000);
  assert.equal(history[0].totalSpent, 420);
  assert.equal(history[0].status, 'on-track');

  assert.equal(history[1].monthKey, '2026-11');
  assert.equal(history[1].totalBudget, 200);
  assert.equal(history[1].totalSpent, 180);
  assert.equal(history[1].status, 'near-limit');
});

test('validates budget payloads on the server', () => {
  assert.equal(
    validateServerBudgetPayload({
      kind: 'category',
      category: 'Food',
      limit: 0,
      monthKey: '2026-12',
    }).valid,
    false,
  );
  assert.equal(
    validateServerBudgetPayload({
      kind: 'monthly',
      category: 'Monthly Overall',
      limit: 2500.555,
      monthKey: '2026-12',
    }).valid,
    true,
  );
});

test('computes savings goal progress, status transitions, and avoids double-counting income', () => {
  const refDate = new Date('2026-12-18T12:00:00');
  const inProgressGoal: SavingsGoal = {
    id: 'g1',
    name: 'Emergency Reserve',
    targetAmount: 10000,
    currentAmount: 7500,
    targetDate: '2027-06-01',
    status: 'active',
  };
  const pastDueGoal: SavingsGoal = {
    id: 'g2',
    name: 'Buy a laptop',
    targetAmount: 2000,
    currentAmount: 1200,
    targetDate: '2026-11-30',
    status: 'active',
  };
  const completedGoal: SavingsGoal = {
    id: 'g3',
    name: 'Birthday savings',
    targetAmount: 500,
    currentAmount: 500,
    targetDate: '2026-10-01',
    status: 'active',
  };
  const manuallyCompletedGoal: SavingsGoal = {
    id: 'g4',
    name: 'Vacation Fund',
    targetAmount: 3000,
    currentAmount: 2400,
    targetDate: '2026-10-15',
    status: 'completed',
  };

  const progress = calculateGoalProgress(inProgressGoal, refDate);
  assert.equal(progress.percentage, 75);
  assert.equal(progress.exactPercentage, 75);
  assert.equal(progress.remaining, 2500);
  assert.equal(progress.completed, false);
  assert.equal(progress.status, 'in-progress');

  const pastDue = calculateGoalProgress(pastDueGoal, refDate);
  assert.equal(pastDue.status, 'past-target-date');
  assert.equal(pastDue.remaining, 800);

  const completed = calculateGoalProgress(completedGoal, refDate);
  assert.equal(completed.completed, true);
  assert.equal(completed.status, 'completed');
  assert.equal(completed.remaining, 0);

  const manualComplete = calculateGoalProgress(manuallyCompletedGoal, refDate);
  assert.equal(manualComplete.completed, true);
  assert.equal(manualComplete.status, 'completed');

  const goalsSummary = calculateGoalsSummary(
    [inProgressGoal, pastDueGoal, completedGoal, manuallyCompletedGoal],
    refDate,
  );
  assert.equal(goalsSummary.totalSaved, 11600);
  assert.equal(goalsSummary.totalTarget, 15500);
  assert.equal(goalsSummary.inProgressCount, 1);
  assert.equal(goalsSummary.pastTargetDateCount, 1);
  assert.equal(goalsSummary.completedCount, 2);

  // Confirm goal savings updates totalSavings without inflating totalIncome or availableBalance
  const baseMetrics = calculateDashboardMetrics(sampleTransactions, [], [inProgressGoal], refDate);
  const afterGoalContributionMetrics = calculateDashboardMetrics(
    sampleTransactions,
    [],
    [{ ...inProgressGoal, currentAmount: 9500 }],
    refDate,
  );
  assert.equal(afterGoalContributionMetrics.totalSavings, 9500);
  assert.equal(afterGoalContributionMetrics.totalIncome, baseMetrics.totalIncome);
  assert.equal(afterGoalContributionMetrics.totalExpenses, baseMetrics.totalExpenses);
  assert.equal(afterGoalContributionMetrics.availableBalance, baseMetrics.availableBalance);
});

test('validates savings goal and contribution payloads on the server', () => {
  assert.equal(
    validateServerGoalPayload({
      name: ' ',
      targetAmount: 0,
      currentAmount: -10,
      targetDate: '2026-02-31',
    }).valid,
    false,
  );

  const validGoal = validateServerGoalPayload({
    name: '  Save for a vacation  ',
    targetAmount: 2500.456,
    currentAmount: 500,
    targetDate: '2027-08-15',
    description: '  Summer flights and hotel  ',
  });
  assert.equal(validGoal.valid, true);
  if (validGoal.valid) {
    assert.equal(validGoal.data.name, 'Save for a vacation');
    assert.equal(validGoal.data.targetAmount, 2500.46);
    assert.equal(validGoal.data.status, 'active');
  }

  assert.equal(validateServerContributionPayload({ amount: -25, date: '2026-12-18' }).valid, false);
  assert.equal(validateServerContributionPayload({ amount: 0, date: '2026-12-18' }).valid, false);

  const validContribution = validateServerContributionPayload({
    amount: 150.255,
    date: '2026-12-18',
    note: '  December bonus transfer  ',
  });
  assert.equal(validContribution.valid, true);
  if (validContribution.valid) {
    assert.equal(validContribution.data.amount, 150.26);
    assert.equal(validContribution.data.note, 'December bonus transfer');
  }
});

test('validates required transaction fields without silent defaults', () => {
  const invalid = validateTransactionInput({
    title: ' ',
    category: '',
    paymentMethod: '',
    date: '2026-02-31',
    amount: '-10',
    type: 'expense',
    description: '',
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.title);
  assert.ok(invalid.errors.amount);
  assert.ok(invalid.errors.category);
  assert.ok(invalid.errors.paymentMethod);
  assert.ok(invalid.errors.date);

  const valid = validateTransactionInput({
    title: 'Whole Foods Market',
    category: 'Food',
    paymentMethod: 'Credit Card',
    date: '2026-12-18',
    amount: '84.50',
    type: 'expense',
    description: '',
  });
  assert.equal(valid.valid, true);
  assert.deepEqual(valid.errors, {});
});

test('validates server transaction payloads and rejects invalid types or amounts', () => {
  const badType = validateServerTransactionPayload({
    title: 'Transfer',
    amount: 50,
    type: 'transfer',
    category: 'Other',
    date: '2026-12-18',
    paymentMethod: 'Bank Transfer',
  });
  assert.equal(badType.valid, false);

  const zeroAmount = validateServerTransactionPayload({
    title: 'Zero Item',
    amount: 0,
    type: 'expense',
    category: 'Food',
    date: '2026-12-18',
    paymentMethod: 'Cash',
  });
  assert.equal(zeroAmount.valid, false);

  const normalized = validateServerTransactionPayload({
    title: '  Client Retainer  ',
    amount: 1250.456,
    type: 'income',
    category: 'Freelance',
    date: '2026-12-18',
    paymentMethod: 'Bank Transfer',
    description: '  December milestone  ',
  });
  assert.equal(normalized.valid, true);
  if (normalized.valid) {
    assert.equal(normalized.data.title, 'Client Retainer');
    assert.equal(normalized.data.amount, 1250.46);
    assert.equal(normalized.data.description, 'December milestone');
  }
});

test('filters transactions by search text, type, category, and date range and sorts cleanly', () => {
  const expenses = filterTransactions(sampleTransactions, { search: '', type: 'expense' });
  assert.equal(expenses.length, 2);

  const byCategory = filterAndSortTransactions(sampleTransactions, {
    search: '',
    type: 'all',
    category: 'Travel',
  });
  assert.equal(byCategory.length, 1);
  assert.equal(byCategory[0].id, '3');

  const decemberOnly = filterAndSortTransactions(sampleTransactions, {
    search: '',
    type: 'all',
    dateFrom: '2026-12-01',
    dateTo: '2026-12-31',
    sortBy: 'amount-asc',
  });
  assert.equal(decemberOnly.length, 2);
  assert.equal(decemberOnly[0].id, '2');
  assert.equal(decemberOnly[1].id, '1');

  const searchByMethod = filterAndSortTransactions(sampleTransactions, {
    search: 'debit',
    type: 'all',
  });
  assert.equal(searchByMethod.length, 1);
  assert.equal(searchByMethod[0].id, '3');
});
