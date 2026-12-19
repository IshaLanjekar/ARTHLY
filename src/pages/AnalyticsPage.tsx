import { useCallback, useEffect, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  PiggyBank,
} from 'lucide-react';
import { useOutletContext } from 'react-router-dom';
import {
  AnalyticsCashFlowChart,
  CategoryAnalyticsSection,
  MonthlySavingsTrendChart,
  MonthlySpendingTrendChart,
  YearlyReportSection,
} from '../components/analytics';
import { SummaryCard } from '../components/dashboard';
import { Button, Card, CardDescription, CardHeader, CardTitle, Input } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useFinance } from '../context/FinanceContext';
import { usePreferences } from '../context/PreferencesContext';
import { authFetch } from '../lib/firebase';
import {
  isValidCalendarIsoDate,
  type AnalyticsFilterPreset,
  type AnalyticsReport,
} from '../utils/analytics';
import { formatCurrency } from '../utils/finance';

interface LayoutOutletContext {
  openTransactionModal: () => void;
}

const FILTER_OPTIONS: Array<{ value: AnalyticsFilterPreset; label: string }> = [
  { value: 'current-month', label: 'Current Month' },
  { value: 'previous-month', label: 'Previous Month' },
  { value: 'current-year', label: 'Current Year' },
  { value: 'custom', label: 'Custom Range' },
];

function getDefaultCustomRange(): { startDate: string; endDate: string } {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return {
    startDate: `${year}-${month}-01`,
    endDate: `${year}-${month}-${day}`,
  };
}

function formatDeltaText(
  delta: number,
  percent: number | null,
  currency: string,
  invertMeaning = false,
): {
  text: string;
  toneClass: string;
} {
  const sign = delta > 0 ? '+' : delta < 0 ? '-' : '';
  const amountLabel = `${sign}${formatCurrency(Math.abs(delta), currency)}`;
  const pctLabel =
    percent === null ? '' : ` (${percent > 0 ? '+' : ''}${percent}%)`;

  if (delta === 0) {
    return { text: `${amountLabel} vs. prior month`, toneClass: 'text-[#334155] dark:text-[#A6B5C1]' };
  }

  const isPositiveOutcome = invertMeaning ? delta < 0 : delta > 0;
  return {
    text: `${amountLabel}${pctLabel}`,
    toneClass: isPositiveOutcome
      ? 'text-[#15693F] dark:text-[#8ED0AE]'
      : 'text-[#B42318] dark:text-[#FCA5A5]',
  };
}

export function AnalyticsPage() {
  const { openTransactionModal } = useOutletContext<LayoutOutletContext>();
  const { user, authReady } = useAuth();
  const { preferences } = usePreferences();
  const currency = preferences.currency;
  const { transactions, loading: ledgerLoading } = useFinance();

  const defaults = getDefaultCustomRange();
  const [preset, setPreset] = useState<AnalyticsFilterPreset>('current-month');
  const [customStart, setCustomStart] = useState(defaults.startDate);
  const [customEnd, setCustomEnd] = useState(defaults.endDate);
  const [selectedYear, setSelectedYear] = useState<number>(() => new Date().getFullYear());

  const [report, setReport] = useState<AnalyticsReport | null>(null);
  const [reportLoading, setReportLoading] = useState<boolean>(true);
  const [reportError, setReportError] = useState<string | null>(null);

  const customRangeValidationError =
    preset === 'custom'
      ? !isValidCalendarIsoDate(customStart) || !isValidCalendarIsoDate(customEnd)
        ? 'Select valid start and end dates.'
        : customStart > customEnd
          ? 'Start date must be on or before end date.'
          : null
      : null;

  const fetchReport = useCallback(
    async (signal?: AbortSignal) => {
      if (!authReady || !user) return;
      if (customRangeValidationError) return;

      setReportLoading(true);
      setReportError(null);

      try {
        const params = new URLSearchParams({
          preset,
          year: String(selectedYear),
        });
        if (preset === 'custom') {
          params.set('startDate', customStart);
          params.set('endDate', customEnd);
        }

        const res = await authFetch(`/api/analytics/report?${params.toString()}`, {
          method: 'GET',
          signal,
        });

        const payload = (await res.json()) as {
          report?: AnalyticsReport;
          error?: string;
        };

        if (!res.ok || !payload.report) {
          throw new Error(payload.error ?? 'Unable to load analytics report right now.');
        }

        setReport(payload.report);
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        setReportError(
          err instanceof Error && !err.message.startsWith('{')
            ? err.message
            : 'Unable to calculate financial analytics right now.',
        );
      } finally {
        if (!signal?.aborted) {
          setReportLoading(false);
        }
      }
    },
    [authReady, user, preset, customStart, customEnd, selectedYear, customRangeValidationError],
  );

  // Re-fetch server-calculated analytics whenever filters or the underlying ledger change
  useEffect(() => {
    const controller = new AbortController();
    void fetchReport(controller.signal);
    return () => controller.abort();
  }, [fetchReport, transactions]);

  const isLoading = ledgerLoading || (reportLoading && !report);
  const summary = report?.summary;
  const highestCategory = report?.highestSpendingCategory ?? null;
  const comparison = report?.monthComparison;

  const incomeDelta = comparison
    ? formatDeltaText(comparison.incomeDelta, comparison.incomeDeltaPercent, currency, false)
    : null;
  const expenseDelta = comparison
    ? formatDeltaText(comparison.expenseDelta, comparison.expenseDeltaPercent, currency, true)
    : null;
  const savingsDelta = comparison
    ? formatDeltaText(comparison.savingsDelta, null, currency, false)
    : null;

  return (
    <div className="flex flex-col gap-6">
      {/* Header & Filter Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#334155] dark:text-[#A6B5C1] mb-1">
            {report ? report.range.label : 'Financial Intelligence'} · Server-Verified Reports
          </p>
          <h2 className="font-display text-2xl sm:text-[28px] font-semibold tracking-[-0.02em] text-[#15232D] dark:text-[#F1F5F8]">
            Analytics & Reports
          </h2>
        </div>

        <div
          role="group"
          aria-label="Report period filter"
          className="inline-flex flex-wrap items-center gap-1.5 rounded-[12px] border border-[#E2E3DC] bg-white dark:border-[#233442] dark:bg-[#13202A] p-1"
        >
          {FILTER_OPTIONS.map((option) => {
            const active = preset === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setPreset(option.value);
                  if (option.value === 'current-year') {
                    setSelectedYear(new Date().getFullYear());
                  }
                }}
                className={[
                  'px-3.5 py-2 rounded-[9px] text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                  active
                    ? 'bg-[#15232D] text-white dark:bg-[#C5E3D2] dark:text-[#15232D]'
                    : 'text-[#334155] hover:bg-[#F5F5F0] hover:text-[#15232D] dark:text-[#CAD6E0] dark:hover:bg-[#1A2B37] dark:hover:text-[#F1F5F8]',
                ].join(' ')}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Custom Date Range Bar */}
      {preset === 'custom' ? (
        <Card padding="md">
          <div className="flex flex-col sm:flex-row sm:items-end gap-4">
            <div className="w-full sm:w-48">
              <Input
                label="Start Date"
                type="date"
                className="font-mono tabular-nums"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
              />
            </div>
            <div className="w-full sm:w-48">
              <Input
                label="End Date"
                type="date"
                className="font-mono tabular-nums"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
              />
            </div>
            <div className="flex-1 text-xs text-[#334155] dark:text-[#A6B5C1] pb-2">
              {customRangeValidationError ? (
                <span className="font-medium text-[#B42318] dark:text-[#FCA5A5]">{customRangeValidationError}</span>
              ) : (
                <span>Inclusive date filter across recorded income and expense transactions.</span>
              )}
            </div>
          </div>
        </Card>
      ) : null}

      {reportError ? (
        <div
          role="alert"
          className="rounded-[14px] border border-[#FECACA] bg-[#FEF2F2] dark:border-[#5D2A2D] dark:bg-[#2E181A] px-4 py-3 flex items-center justify-between gap-3 text-xs text-[#991B1B] dark:text-[#FCA5A5]"
        >
          <span>{reportError}</span>
          <Button variant="secondary" size="sm" onClick={() => void fetchReport()}>
            Retry
          </Button>
        </div>
      ) : null}

      {!ledgerLoading && transactions.length === 0 ? (
        <Card padding="md">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-[#15232D] dark:text-[#F1F5F8]">No transactions recorded yet</p>
              <p className="mt-0.5 text-xs text-[#334155] dark:text-[#A6B5C1]">
                Record income or expense transactions to populate live cash flow, category, and yearly reports.
              </p>
            </div>
            <Button size="sm" onClick={openTransactionModal}>
              Record Transaction
            </Button>
          </div>
        </Card>
      ) : null}

      {/* 1. Income, Expense & Net Savings Summary */}
      <section
        aria-label="Filtered period summary"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
      >
        <SummaryCard
          title="Total Income"
          value={formatCurrency(summary?.totalIncome ?? 0, currency)}
          subtitle={
            summary && summary.incomeCount > 0
              ? `${summary.incomeCount} ${summary.incomeCount === 1 ? 'deposit' : 'deposits'} in period`
              : 'No income in selected period'
          }
          icon={<ArrowUpRight className="w-4 h-4 text-[#164A31] dark:text-[#A6D9BE]" aria-hidden="true" />}
          loading={isLoading}
        />

        <SummaryCard
          title="Total Expenses"
          value={formatCurrency(summary?.totalExpenses ?? 0, currency)}
          subtitle={
            summary && summary.expenseCount > 0
              ? `${summary.expenseCount} ${summary.expenseCount === 1 ? 'expense' : 'expenses'} · ${summary.expenseRatio}% of income`
              : 'No expenses in selected period'
          }
          icon={<ArrowDownRight className="w-4 h-4 text-[#6D4F18] dark:text-[#E5C98E]" aria-hidden="true" />}
          loading={isLoading}
        />

        <SummaryCard
          tone="navy"
          title="Net Savings"
          value={formatCurrency(summary?.netSavings ?? 0, currency)}
          subtitle={
            summary && summary.totalIncome > 0
              ? `${summary.savingsRate}% net savings rate`
              : 'Income minus period expenses'
          }
          icon={<PiggyBank className="w-4 h-4 text-[#C5E3D2]" aria-hidden="true" />}
          loading={isLoading}
        />

        <SummaryCard
          tone="sage"
          title="Highest Spending"
          value={highestCategory ? highestCategory.category : 'None'}
          subtitle={
            highestCategory
              ? `${formatCurrency(highestCategory.amount, currency)} (${highestCategory.percentage}% of spend)`
              : 'No expenses recorded'
          }
          icon={<BarChart3 className="w-4 h-4 text-[#164A31] dark:text-[#A6D9BE]" aria-hidden="true" />}
          loading={isLoading}
        />
      </section>

      {/* 2. Current Month vs. Previous Month Comparison */}
      <Card padding="md">
        <CardHeader>
          <div>
            <CardTitle>Current Month vs. Previous Month</CardTitle>
            <CardDescription>
              {comparison
                ? `${comparison.currentMonth.label} compared with ${comparison.previousMonth.label}`
                : 'Month-over-month income, spending, and savings change'}
            </CardDescription>
          </div>
        </CardHeader>

        {isLoading || !comparison ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4" aria-busy="true">
            <div className="h-24 rounded-[12px] bg-[#ECECE5] dark:bg-[#1E303F] animate-pulse" />
            <div className="h-24 rounded-[12px] bg-[#ECECE5] dark:bg-[#1E303F] animate-pulse" />
            <div className="h-24 rounded-[12px] bg-[#ECECE5] dark:bg-[#1E303F] animate-pulse" />
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-[12px] border border-[#E2E3DC] bg-[#F5F5F0]/60 dark:border-[#233442] dark:bg-[#0F1922] p-4">
              <p className="text-xs font-medium text-[#334155] dark:text-[#A6B5C1]">Monthly Income</p>
              <p className="mt-1.5 font-mono tabular-nums text-xl font-semibold text-[#15232D] dark:text-[#F1F5F8]">
                {formatCurrency(comparison.currentMonth.income, currency)}
              </p>
              <div className="mt-2 flex items-center justify-between gap-2 text-xs font-mono tabular-nums">
                <span className="text-[#334155] dark:text-[#A6B5C1]">
                  Prev {formatCurrency(comparison.previousMonth.income, currency)}
                </span>
                <span className={incomeDelta?.toneClass}>{incomeDelta?.text}</span>
              </div>
            </div>

            <div className="rounded-[12px] border border-[#E2E3DC] bg-[#F5F5F0]/60 dark:border-[#233442] dark:bg-[#0F1922] p-4">
              <p className="text-xs font-medium text-[#334155] dark:text-[#A6B5C1]">Monthly Spending</p>
              <p className="mt-1.5 font-mono tabular-nums text-xl font-semibold text-[#15232D] dark:text-[#F1F5F8]">
                {formatCurrency(comparison.currentMonth.expenses, currency)}
              </p>
              <div className="mt-2 flex items-center justify-between gap-2 text-xs font-mono tabular-nums">
                <span className="text-[#334155] dark:text-[#A6B5C1]">
                  Prev {formatCurrency(comparison.previousMonth.expenses, currency)}
                </span>
                <span className={expenseDelta?.toneClass}>{expenseDelta?.text}</span>
              </div>
            </div>

            <div className="rounded-[12px] border border-[#E2E3DC] bg-[#F5F5F0]/60 dark:border-[#233442] dark:bg-[#0F1922] p-4">
              <p className="text-xs font-medium text-[#334155] dark:text-[#A6B5C1]">Monthly Net Savings</p>
              <p
                className={[
                  'mt-1.5 font-mono tabular-nums text-xl font-semibold',
                  comparison.currentMonth.netSavings < 0
                    ? 'text-[#B42318] dark:text-[#FCA5A5]'
                    : 'text-[#164A31] dark:text-[#A6D9BE]',
                ].join(' ')}
              >
                {formatCurrency(comparison.currentMonth.netSavings, currency)}
              </p>
              <div className="mt-2 flex items-center justify-between gap-2 text-xs font-mono tabular-nums">
                <span className="text-[#334155] dark:text-[#A6B5C1]">
                  Prev {formatCurrency(comparison.previousMonth.netSavings, currency)}
                </span>
                <span className={savingsDelta?.toneClass}>{savingsDelta?.text}</span>
              </div>
            </div>
          </div>
        )}
      </Card>

      {/* 3. Monthly Income vs Expenses, Spending Trends & Savings Trends (Chart.js) */}
      <section aria-label="Monthly analytics charts" className="grid grid-cols-1 gap-6">
        <AnalyticsCashFlowChart
          trends={report?.monthlyTrends ?? []}
          windowLabel={report?.trendWindowLabel ?? 'Monthly trend window'}
          loading={isLoading}
        />

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <MonthlySpendingTrendChart
            trends={report?.monthlyTrends ?? []}
            windowLabel={report?.trendWindowLabel ?? 'Monthly spending progression'}
            loading={isLoading}
          />
          <MonthlySavingsTrendChart
            trends={report?.monthlyTrends ?? []}
            windowLabel={report?.trendWindowLabel ?? 'Monthly savings progression'}
            loading={isLoading}
          />
        </div>
      </section>

      {/* 4. Category-Wise Spending Breakdown */}
      <CategoryAnalyticsSection
        activeCategories={report?.categorySpending ?? []}
        coreCategoryBreakdown={report?.coreCategoryBreakdown ?? []}
        highestCategory={highestCategory}
        periodLabel={report?.range.label ?? 'Selected period'}
        totalExpenses={summary?.totalExpenses ?? 0}
        loading={isLoading}
      />

      {/* 5. Yearly Financial Report */}
      <YearlyReportSection
        report={report?.yearlyReport ?? null}
        availableYears={report?.availableYears ?? [selectedYear]}
        selectedYear={selectedYear}
        onSelectYear={setSelectedYear}
        loading={isLoading}
      />
    </div>
  );
}
