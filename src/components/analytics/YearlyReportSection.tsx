import { useEffect, useRef } from 'react';
import {
  BarController,
  BarElement,
  CategoryScale,
  Chart,
  Legend,
  LinearScale,
  Tooltip,
} from 'chart.js';
import { usePreferences } from '../../context/PreferencesContext';
import type { YearlyFinancialReport } from '../../utils/analytics';
import { formatCompactCurrency, formatCurrency } from '../../utils/finance';
import { Card, CardDescription, CardHeader, CardTitle, Select } from '../ui';

Chart.register(BarController, BarElement, CategoryScale, LinearScale, Tooltip, Legend);

export interface YearlyReportSectionProps {
  report: YearlyFinancialReport | null;
  availableYears: number[];
  selectedYear: number;
  onSelectYear: (year: number) => void;
  loading?: boolean;
}

export function YearlyReportSection({
  report,
  availableYears,
  selectedYear,
  onSelectYear,
  loading = false,
}: YearlyReportSectionProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);
  const { preferences } = usePreferences();
  const isDark = preferences.theme === 'dark';

  const hasYearData = Boolean(
    report && (report.totalIncome > 0 || report.totalExpenses > 0),
  );

  useEffect(() => {
    if (loading || !report || !hasYearData || !canvasRef.current) {
      chartRef.current?.destroy();
      chartRef.current = null;
      return;
    }

    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;

    const legendColor = isDark ? '#CAD6E0' : '#334155';
    const tickColor = isDark ? '#A6B5C1' : '#334155';
    const gridColor = isDark ? '#233442' : '#ECECE5';
    const axisBorderColor = isDark ? '#2F4455' : '#E2E3DC';

    chartRef.current?.destroy();
    chartRef.current = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: report.months.map((m) => m.shortLabel.split(' ')[0]),
        datasets: [
          {
            label: 'Income',
            data: report.months.map((m) => m.income),
            backgroundColor: isDark ? '#49A377' : '#2E6F4E',
            borderRadius: 4,
            maxBarThickness: 18,
          },
          {
            label: 'Expenses',
            data: report.months.map((m) => m.expenses),
            backgroundColor: isDark ? '#D6B77A' : '#15232D',
            borderRadius: 4,
            maxBarThickness: 18,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: {
            position: 'top',
            align: 'end',
            labels: {
              boxWidth: 10,
              boxHeight: 10,
              usePointStyle: true,
              pointStyle: 'circle',
              color: legendColor,
              font: { family: "'DM Sans', sans-serif", size: 13, weight: 500 },
            },
          },
          tooltip: {
            backgroundColor: isDark ? '#0B1319' : '#15232D',
            titleColor: '#FFFFFF',
            bodyColor: '#F5F5F0',
            titleFont: { family: "'DM Sans', sans-serif", size: 13, weight: 600 },
            bodyFont: { family: "'DM Sans', sans-serif", size: 13 },
            padding: 10,
            cornerRadius: 8,
            callbacks: {
              title: (items) => {
                const idx = items[0]?.dataIndex;
                return idx !== undefined && report.months[idx]
                  ? report.months[idx].label
                  : '';
              },
              label: (context) => {
                const val = typeof context.parsed.y === 'number' ? context.parsed.y : 0;
                return `${context.dataset.label}: ${formatCurrency(val, preferences.currency)}`;
              },
              afterBody: (items) => {
                const idx = items[0]?.dataIndex;
                const row = idx !== undefined ? report.months[idx] : undefined;
                if (!row) return '';
                return `Net Savings: ${formatCurrency(row.netSavings, preferences.currency)}`;
              },
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            border: { color: axisBorderColor },
            ticks: {
              color: tickColor,
              font: { family: "'DM Sans', sans-serif", size: 12 },
            },
          },
          y: {
            beginAtZero: true,
            border: { display: false },
            grid: { color: gridColor },
            ticks: {
              color: tickColor,
              font: { family: "'JetBrains Mono', monospace", size: 12 },
              callback: (value) => {
                const numeric = Number(value);
                if (!Number.isFinite(numeric)) return String(value);
                return formatCompactCurrency(numeric, preferences.currency);
              },
            },
          },
        },
      },
    });

    return () => {
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, [report, hasYearData, loading, isDark, preferences.currency]);

  return (
    <Card padding="none">
      <div className="px-6 pt-5 pb-4 border-b border-[#E2E3DC] dark:border-[#233442] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <CardTitle>Yearly Financial Report ({selectedYear})</CardTitle>
          <CardDescription>
            Annual totals and month-by-month income, spending, and savings breakdown
          </CardDescription>
        </div>

        <div className="w-36 shrink-0">
          <Select
            aria-label="Select report year"
            value={String(selectedYear)}
            onChange={(e) => onSelectYear(Number(e.target.value))}
            options={availableYears.map((yr) => ({ label: String(yr), value: String(yr) }))}
          />
        </div>
      </div>

      {/* Annual Summary Strip */}
      <div className="px-6 py-5 border-b border-[#E2E3DC] dark:border-[#233442] grid grid-cols-2 lg:grid-cols-4 gap-5">
        <div>
          <p className="text-[13px] font-medium text-[#334155] dark:text-[#A6B5C1]">
            Total Yearly Income
          </p>
          <p className="mt-1 font-mono tabular-nums text-lg font-semibold text-[#15693F] dark:text-[#6EE7A8]">
            {loading || !report ? '—' : formatCurrency(report.totalIncome, preferences.currency)}
          </p>
        </div>
        <div>
          <p className="text-[13px] font-medium text-[#334155] dark:text-[#A6B5C1]">
            Total Yearly Expenses
          </p>
          <p className="mt-1 font-mono tabular-nums text-lg font-semibold text-[#15232D] dark:text-[#F1F5F8]">
            {loading || !report ? '—' : formatCurrency(report.totalExpenses, preferences.currency)}
          </p>
        </div>
        <div>
          <p className="text-[13px] font-medium text-[#334155] dark:text-[#A6B5C1]">
            Total Yearly Savings
          </p>
          <p
            className={[
              'mt-1 font-mono tabular-nums text-lg font-semibold',
              report && report.totalSavings < 0
                ? 'text-[#B42318] dark:text-[#FCA5A5]'
                : 'text-[#164A31] dark:text-[#A6D9BE]',
            ].join(' ')}
          >
            {loading || !report ? '—' : formatCurrency(report.totalSavings, preferences.currency)}
          </p>
          {!loading && report && report.totalIncome > 0 ? (
            <p className="mt-0.5 text-xs font-mono tabular-nums text-[#334155] dark:text-[#A6B5C1]">
              {report.savingsRate}% annual savings rate
            </p>
          ) : null}
        </div>
        <div>
          <p className="text-[13px] font-medium text-[#334155] dark:text-[#A6B5C1]">
            Top Annual Expense
          </p>
          <p className="mt-1 text-sm font-semibold text-[#15232D] dark:text-[#F1F5F8] truncate">
            {loading || !report
              ? '—'
              : report.highestSpendingCategory
                ? report.highestSpendingCategory.category
                : 'None recorded'}
          </p>
          {!loading && report?.highestSpendingCategory ? (
            <p className="mt-0.5 text-xs font-mono tabular-nums text-[#334155] dark:text-[#A6B5C1]">
              {formatCurrency(report.highestSpendingCategory.amount, preferences.currency)} (
              {report.highestSpendingCategory.percentage}%)
            </p>
          ) : null}
        </div>
      </div>

      {/* 12-Month Bar Chart */}
      <div className="p-6 border-b border-[#E2E3DC] dark:border-[#233442]">
        {loading ? (
          <div
            className="h-[240px] rounded-[12px] bg-[#ECECE5] dark:bg-[#1E3240] animate-pulse"
            aria-busy="true"
          />
        ) : !hasYearData ? (
          <div className="h-[200px] rounded-[12px] border border-dashed border-[#E2E3DC] dark:border-[#233442] flex flex-col items-center justify-center text-center px-6">
            <p className="text-sm font-medium text-[#15232D] dark:text-[#F1F5F8]">
              No transactions recorded in {selectedYear}
            </p>
            <p className="mt-1.5 text-[13px] text-[#334155] dark:text-[#A6B5C1] leading-relaxed">
              Select another year or add income and expense entries to build the annual chart.
            </p>
          </div>
        ) : (
          <div className="h-[240px] w-full relative">
            <canvas ref={canvasRef} aria-label={`${selectedYear} monthly income versus expense chart`} />
          </div>
        )}
      </div>

      {/* Month-by-Month Breakdown Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[#E2E3DC] dark:border-[#233442] text-xs font-semibold text-[#334155] dark:text-[#A6B5C1]">
              <th className="py-3 pl-6 pr-3 font-semibold">Month</th>
              <th className="py-3 px-3 font-semibold text-right">Income</th>
              <th className="py-3 px-3 font-semibold text-right">Expenses</th>
              <th className="py-3 px-3 font-semibold text-right">Net Savings</th>
              <th className="py-3 px-3 font-semibold hidden md:table-cell">Top Category</th>
              <th className="py-3 pl-3 pr-6 font-semibold text-right hidden sm:table-cell">Entries</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E3DC] dark:divide-[#233442]">
            {(report?.months ?? []).map((row) => (
              <tr
                key={row.monthKey}
                className={
                  row.transactionCount > 0
                    ? 'hover:bg-[#F5F5F0]/60 dark:hover:bg-[#1A2B37]/60 transition-colors'
                    : 'text-[#334155] dark:text-[#A6B5C1]'
                }
              >
                <td className="py-3 pl-6 pr-3 text-sm font-medium text-[#15232D] dark:text-[#F1F5F8] whitespace-nowrap">
                  {row.label}
                </td>
                <td className="py-3 px-3 font-mono tabular-nums text-sm text-right text-[#15693F] dark:text-[#6EE7A8] whitespace-nowrap">
                  {formatCurrency(row.income, preferences.currency)}
                </td>
                <td className="py-3 px-3 font-mono tabular-nums text-sm text-right text-[#15232D] dark:text-[#F1F5F8] whitespace-nowrap">
                  {formatCurrency(row.expenses, preferences.currency)}
                </td>
                <td
                  className={[
                    'py-3 px-3 font-mono tabular-nums text-sm font-semibold text-right whitespace-nowrap',
                    row.netSavings < 0
                      ? 'text-[#B42318] dark:text-[#FCA5A5]'
                      : row.netSavings > 0
                        ? 'text-[#164A31] dark:text-[#A6D9BE]'
                        : 'text-[#334155] dark:text-[#A6B5C1]',
                  ].join(' ')}
                >
                  {formatCurrency(row.netSavings, preferences.currency)}
                </td>
                <td className="py-3 px-3 text-[13px] text-[#334155] dark:text-[#CAD6E0] hidden md:table-cell whitespace-nowrap">
                  {row.topCategory
                    ? `${row.topCategory.category} (${formatCurrency(row.topCategory.amount, preferences.currency)})`
                    : '—'}
                </td>
                <td className="py-3 pl-3 pr-6 font-mono tabular-nums text-[13px] text-right text-[#334155] dark:text-[#A6B5C1] hidden sm:table-cell whitespace-nowrap">
                  {row.transactionCount}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
