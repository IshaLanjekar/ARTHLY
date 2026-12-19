import { useState } from 'react';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  PiggyBank,
  Wallet,
} from 'lucide-react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import {
  CategoryExpenseChart,
  DailyQuote,
  IncomeVsExpenseChart,
  MonthlySpendingChart,
  SummaryCard,
} from '../components/dashboard';
import { Button, Card, CardHeader, CardTitle } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useFinance } from '../context/FinanceContext';
import { usePreferences } from '../context/PreferencesContext';
import {
  buildCategoryExpenseBreakdown,
  buildMonthlySeries,
  calculateBudgetProgress,
  calculateDashboardMetrics,
  calculateGoalProgress,
  calculateMonthlyBudgetOverview,
  formatCurrency,
  formatSignedCurrency,
  getRecentTransactions,
  getTransactionTitle,
} from '../utils/finance';

interface LayoutOutletContext {
  openTransactionModal: () => void;
}

export function OverviewPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { preferences } = usePreferences();
  const currency = preferences.currency;
  const {
    transactions,
    budgets,
    goals,
    loading,
    seeding,
    error,
    refreshData,
    seedSampleData,
  } = useFinance();
  const { openTransactionModal } = useOutletContext<LayoutOutletContext>();
  const [seedError, setSeedError] = useState<string | null>(null);

  const metrics = calculateDashboardMetrics(transactions, budgets, goals);
  const monthlySeries = buildMonthlySeries(transactions, 6);
  const categoryBreakdown = buildCategoryExpenseBreakdown(transactions);
  const recentTransactions = getRecentTransactions(transactions, 6);
  const monthlyOverview = calculateMonthlyBudgetOverview(
    budgets,
    transactions,
    metrics.currentMonthKey,
  );
  const topBudgets = monthlyOverview.categoryBudgets.slice(0, 4).map((item) => item.budget);
  const topGoals = goals.slice(0, 3);

  const isCompletelyEmpty =
    !loading &&
    transactions.length === 0 &&
    budgets.length === 0 &&
    goals.length === 0;

  const incomeCount = transactions.filter((t) => t.type === 'income').length;
  const expenseCount = transactions.filter((t) => t.type === 'expense').length;

  const handleLoadSample = async () => {
    setSeedError(null);
    try {
      await seedSampleData();
    } catch (err) {
      setSeedError(
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : 'Unable to load sample ledger right now.',
      );
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#334155] dark:text-[#A6B5C1] mb-1">
            {metrics.currentMonthLabel} Ledger
          </p>
          <h2 className="font-display text-2xl sm:text-[28px] font-semibold tracking-[-0.02em] text-[#15232D] dark:text-[#F1F5F8]">
            Financial Dashboard
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {isCompletelyEmpty ? (
            <Button
              variant="secondary"
              size="sm"
              disabled={seeding}
              onClick={() => void handleLoadSample()}
            >
              {seeding ? 'Loading Sample...' : 'Load Sample Ledger'}
            </Button>
          ) : null}
          <Button
            variant="secondary"
            size="sm"
            rightIcon={<ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />}
            onClick={() => navigate('/transactions')}
          >
            Full Ledger
          </Button>
        </div>
      </div>

      {/* Daily motivational quote — renders strictly the quote text alone */}
      <DailyQuote />

      {error || seedError ? (
        <div
          role="alert"
          className="rounded-[14px] border border-[#FECACA] bg-[#FEF2F2] dark:border-[#5D2A2D] dark:bg-[#2E181A] px-4 py-3 flex items-center justify-between gap-3 text-xs text-[#991B1B] dark:text-[#FCA5A5]"
        >
          <span>{seedError ?? error}</span>
          {error ? (
            <Button variant="secondary" size="sm" onClick={() => void refreshData()}>
              Retry
            </Button>
          ) : null}
        </div>
      ) : null}

      {user && !user.emailVerified ? (
        <div className="rounded-[14px] border border-[#E7D8B6] bg-[#FAF6EC] dark:border-[#4B3D22] dark:bg-[#2A2315] px-4 py-3 text-xs text-[#6D4F18] dark:text-[#E5C98E]">
          Verify your email address from your inbox to create and persist new financial records.
        </div>
      ) : null}

      {/* 1. Financial Summary Cards */}
      <section
        aria-label="Financial summary"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
      >
        <SummaryCard
          title="Total Income"
          value={formatCurrency(metrics.totalIncome, currency)}
          subtitle={
            incomeCount === 0
              ? 'No deposits recorded yet'
              : `${incomeCount} recorded ${incomeCount === 1 ? 'deposit' : 'deposits'}`
          }
          icon={<ArrowUpRight className="w-4 h-4 text-[#164A31] dark:text-[#A6D9BE]" aria-hidden="true" />}
          loading={loading}
        />

        <SummaryCard
          title="Total Expenses"
          value={formatCurrency(metrics.totalExpenses, currency)}
          subtitle={
            expenseCount === 0
              ? 'No outflows recorded yet'
              : `${expenseCount} recorded ${expenseCount === 1 ? 'outflow' : 'outflows'}`
          }
          icon={<ArrowDownRight className="w-4 h-4 text-[#6D4F18] dark:text-[#E5C98E]" aria-hidden="true" />}
          loading={loading}
        />

        <SummaryCard
          tone="navy"
          title="Available Balance"
          value={formatCurrency(metrics.availableBalance, currency)}
          subtitle={
            metrics.totalIncome > 0
              ? `${metrics.savingsRate}% of income retained`
              : 'Add entries to calculate balance'
          }
          icon={<Wallet className="w-4 h-4 text-[#C5E3D2]" aria-hidden="true" />}
          loading={loading}
        />

        <SummaryCard
          tone="sage"
          title="Total Savings"
          value={formatCurrency(metrics.totalSavings, currency)}
          subtitle={
            goals.length === 0
              ? 'No savings goals yet'
              : `${metrics.savingsTargetPercent}% of ${formatCurrency(metrics.totalSavingsTarget, currency)} target`
          }
          icon={<PiggyBank className="w-4 h-4 text-[#164A31] dark:text-[#A6D9BE]" aria-hidden="true" />}
          loading={loading}
        />
      </section>

      {/* 2. Financial Overview Strip */}
      <section aria-label="Financial overview summaries">
        <Card padding="md">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 divide-y sm:divide-y-0 lg:divide-x divide-[#E2E3DC] dark:divide-[#233442]">
            <div className="pt-3 first:pt-0 sm:pt-0">
              <p className="text-xs font-medium text-[#334155] dark:text-[#A6B5C1]">Income vs. Expenses</p>
              <p className="mt-1.5 font-mono tabular-nums text-base font-semibold text-[#15232D] dark:text-[#F1F5F8]">
                {metrics.totalIncome > 0
                  ? `${Math.round((metrics.totalExpenses / metrics.totalIncome) * 100)}% expense ratio`
                  : '0% expense ratio'}
              </p>
              <p className="mt-1 text-xs font-mono tabular-nums text-[#334155] dark:text-[#CAD6E0]">
                Net {formatCurrency(metrics.availableBalance, currency)}
              </p>
            </div>

            <div className="pt-3 sm:pt-0 lg:pl-6">
              <p className="text-xs font-medium text-[#334155] dark:text-[#A6B5C1]">Monthly Spending Summary</p>
              <p className="mt-1.5 font-mono tabular-nums text-base font-semibold text-[#15232D] dark:text-[#F1F5F8]">
                {formatCurrency(metrics.currentMonthSpending, currency)}
              </p>
              <p className="mt-1 text-xs font-mono tabular-nums text-[#334155] dark:text-[#CAD6E0]">
                {metrics.currentMonthLabel} · Prev {formatCurrency(metrics.previousMonthSpending, currency)}
              </p>
            </div>

            <div className="pt-3 sm:pt-0 lg:pl-6">
              <p className="text-xs font-medium text-[#334155] dark:text-[#A6B5C1]">Savings Overview</p>
              <p className="mt-1.5 font-mono tabular-nums text-base font-semibold text-[#164A31] dark:text-[#A6D9BE]">
                {metrics.savingsTargetPercent}% funded
              </p>
              <p className="mt-1 text-xs font-mono tabular-nums text-[#334155] dark:text-[#CAD6E0]">
                {formatCurrency(metrics.totalSavings, currency)} across {goals.length}{' '}
                {goals.length === 1 ? 'goal' : 'goals'}
              </p>
            </div>

            <div className="pt-3 sm:pt-0 lg:pl-6">
              <p className="text-xs font-medium text-[#334155] dark:text-[#A6B5C1]">Budget Usage Summary</p>
              <p className="mt-1.5 font-mono tabular-nums text-base font-semibold text-[#15232D] dark:text-[#F1F5F8]">
                {metrics.budgetUtilizationPercent}% utilized
              </p>
              <p className="mt-1 text-xs font-mono tabular-nums text-[#334155] dark:text-[#CAD6E0]">
                {formatCurrency(metrics.totalBudgetSpent, currency)} of{' '}
                {formatCurrency(metrics.totalBudgetLimit, currency)} cap
              </p>
            </div>
          </div>
        </Card>
      </section>

      {/* 3. Charts Section (Chart.js) */}
      <section aria-label="Financial analytics charts" className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <IncomeVsExpenseChart series={monthlySeries} loading={loading} />
        <MonthlySpendingChart series={monthlySeries} loading={loading} />
      </section>

      <section aria-label="Category expense breakdown and allocations" className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-6">
          <CategoryExpenseChart breakdown={categoryBreakdown} loading={loading} />
        </div>

        {/* Budget Usage & Savings Overview Cards */}
        <div className="lg:col-span-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-6">
          <Card padding="md">
            <CardHeader>
              <div>
                <CardTitle>Budget Usage</CardTitle>
                <p className="text-xs text-[#334155] dark:text-[#A6B5C1] mt-0.5">Category spending caps</p>
              </div>
              <Link
                to="/budgets"
                className="text-xs font-medium text-[#15232D] dark:text-[#C5E3D2] hover:underline whitespace-nowrap shrink-0"
              >
                Manage
              </Link>
            </CardHeader>

            {loading ? (
              <div className="space-y-4" aria-busy="true">
                <div className="h-10 rounded-[8px] bg-[#ECECE5] dark:bg-[#1E303F] animate-pulse" />
                <div className="h-10 rounded-[8px] bg-[#ECECE5] dark:bg-[#1E303F] animate-pulse" />
              </div>
            ) : topBudgets.length === 0 ? (
              <div className="py-6 text-center">
                <p className="text-xs font-medium text-[#15232D] dark:text-[#F1F5F8]">No budgets configured</p>
                <p className="mt-1 text-xs text-[#334155] dark:text-[#A6B5C1]">
                  Set category limits on the Budgets page.
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-4">
                {topBudgets.map((budget) => {
                  const progress = calculateBudgetProgress(budget, transactions);
                  const barColor =
                    progress.status === 'over-budget'
                      ? 'bg-[#B42318] dark:bg-[#F97066]'
                      : progress.status === 'near-limit'
                        ? 'bg-[#D6B77A]'
                        : 'bg-[#15232D] dark:bg-[#C5E3D2]';
                  const statusLabel =
                    progress.status === 'over-budget'
                      ? 'Over budget'
                      : progress.status === 'near-limit'
                        ? 'Near limit'
                        : 'On track';

                  return (
                    <div key={budget.id} className="flex flex-col gap-1.5">
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="font-medium text-[#15232D] dark:text-[#F1F5F8]">{budget.category}</span>
                        <span className="font-mono tabular-nums text-[#334155] dark:text-[#CAD6E0]">
                          {formatCurrency(progress.spent, currency)} / {formatCurrency(budget.limit, currency)}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[#ECECE5] dark:bg-[#1E303F] overflow-hidden">
                        <div
                          className={`h-full rounded-full ${barColor}`}
                          style={{ width: `${progress.percentage}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-xs text-[#334155] dark:text-[#A6B5C1]">
                        <span>{statusLabel}</span>
                        <span className="font-mono tabular-nums">{progress.percentage}% used</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          <Card padding="md">
            <CardHeader>
              <div>
                <CardTitle>Savings Overview</CardTitle>
                <p className="text-xs text-[#334155] dark:text-[#A6B5C1] mt-0.5">Active reserve goals</p>
              </div>
              <Link
                to="/goals"
                className="text-xs font-medium text-[#15232D] dark:text-[#C5E3D2] hover:underline whitespace-nowrap shrink-0"
              >
                View goals
              </Link>
            </CardHeader>

            {loading ? (
              <div className="space-y-4" aria-busy="true">
                <div className="h-12 rounded-[8px] bg-[#ECECE5] dark:bg-[#1E303F] animate-pulse" />
                <div className="h-12 rounded-[8px] bg-[#ECECE5] dark:bg-[#1E303F] animate-pulse" />
              </div>
            ) : topGoals.length === 0 ? (
              <div className="py-6 text-center">
                <p className="text-xs font-medium text-[#15232D] dark:text-[#F1F5F8]">No savings goals yet</p>
                <p className="mt-1 text-xs text-[#334155] dark:text-[#A6B5C1]">
                  Create a reserve target on the Goals page.
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-4">
                {topGoals.map((goal) => {
                  const progress = calculateGoalProgress(goal);
                  return (
                    <div
                      key={goal.id}
                      className="pt-3 first:pt-0 border-t first:border-t-0 border-[#E2E3DC] dark:border-[#233442]"
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-sm font-medium text-[#15232D] dark:text-[#F1F5F8]">{goal.name}</span>
                        <span className="font-mono tabular-nums text-xs font-medium text-[#164A31] dark:text-[#A6D9BE]">
                          {progress.percentage}%
                        </span>
                      </div>
                      <div className="mt-2 h-2 rounded-full bg-[#EEF7F2] dark:bg-[#142B22] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#164A31] dark:bg-[#49A377]"
                          style={{ width: `${progress.percentage}%` }}
                        />
                      </div>
                      <p className="mt-1.5 font-mono tabular-nums text-xs text-[#334155] dark:text-[#A6B5C1]">
                        {formatCurrency(goal.currentAmount, currency)} of {formatCurrency(goal.targetAmount, currency)}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      </section>

      {/* 4. Recent Transactions Table */}
      <section aria-label="Recent transactions">
        <Card padding="none">
          <div className="px-6 pt-5 pb-4 border-b border-[#E2E3DC] dark:border-[#233442] flex items-center justify-between gap-4">
            <div>
              <CardTitle>Recent Transactions</CardTitle>
              <p className="text-xs text-[#334155] dark:text-[#A6B5C1] mt-0.5">
                Latest ledger entries with category, date, and transaction type
              </p>
            </div>
            <Link
              to="/transactions"
              className="text-xs font-medium text-[#15232D] dark:text-[#C5E3D2] hover:underline whitespace-nowrap shrink-0"
            >
              View all
            </Link>
          </div>

          {loading ? (
            <div className="p-6 space-y-3" aria-busy="true">
              <div className="h-10 rounded-[10px] bg-[#ECECE5] dark:bg-[#1E303F] animate-pulse" />
              <div className="h-10 rounded-[10px] bg-[#ECECE5] dark:bg-[#1E303F] animate-pulse" />
              <div className="h-10 rounded-[10px] bg-[#ECECE5] dark:bg-[#1E303F] animate-pulse" />
            </div>
          ) : recentTransactions.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-medium text-[#15232D] dark:text-[#F1F5F8]">No transactions recorded yet</p>
              <p className="mt-1 text-xs text-[#334155] dark:text-[#A6B5C1]">
                Record your first deposit or expense to populate your financial dashboard.
              </p>
              <div className="mt-4 flex items-center justify-center gap-3">
                <Button size="sm" onClick={openTransactionModal}>
                  Record Transaction
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={seeding}
                  onClick={() => void handleLoadSample()}
                >
                  {seeding ? 'Loading Sample...' : 'Load Sample Ledger'}
                </Button>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E2E3DC] dark:border-[#233442] text-xs font-medium text-[#334155] dark:text-[#A6B5C1]">
                    <th className="py-3 pl-6 pr-3 font-medium">Transaction Name</th>
                    <th className="py-3 px-3 font-medium hidden sm:table-cell">Category</th>
                    <th className="py-3 px-3 font-medium hidden md:table-cell">Type</th>
                    <th className="py-3 px-3 font-medium hidden sm:table-cell">Date</th>
                    <th className="py-3 pl-3 pr-6 font-medium text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E3DC] dark:divide-[#233442]">
                  {recentTransactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-[#F5F5F0]/60 dark:hover:bg-[#1A2B37]/60 transition-colors">
                      <td className="py-3.5 pl-6 pr-3">
                        <p className="text-sm font-medium text-[#15232D] dark:text-[#F1F5F8]">
                          {getTransactionTitle(tx)}
                        </p>
                        <p className="text-xs text-[#334155] dark:text-[#A6B5C1] sm:hidden">
                          {tx.category} · {tx.type === 'income' ? 'Income' : 'Expense'} · {tx.date}
                        </p>
                      </td>
                      <td className="py-3.5 px-3 text-xs text-[#334155] dark:text-[#CAD6E0] hidden sm:table-cell whitespace-nowrap">
                        {tx.category}
                      </td>
                      <td
                        className={[
                          'py-3.5 px-3 text-xs font-medium hidden md:table-cell whitespace-nowrap',
                          tx.type === 'income'
                            ? 'text-[#15693F] dark:text-[#8ED0AE]'
                            : 'text-[#334155] dark:text-[#CAD6E0]',
                        ].join(' ')}
                      >
                        {tx.type === 'income' ? 'Income' : 'Expense'}
                      </td>
                      <td className="py-3.5 px-3 font-mono tabular-nums text-xs text-[#334155] dark:text-[#A6B5C1] hidden sm:table-cell whitespace-nowrap">
                        {tx.date}
                      </td>
                      <td
                        className={[
                          'py-3.5 pl-3 pr-6 font-mono tabular-nums text-sm font-medium text-right whitespace-nowrap',
                          tx.type === 'income'
                            ? 'text-[#15693F] dark:text-[#8ED0AE]'
                            : 'text-[#15232D] dark:text-[#F1F5F8]',
                        ].join(' ')}
                      >
                        {formatSignedCurrency(tx.amount, tx.type, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </section>
    </div>
  );
}
