import { useEffect, useRef } from 'react';
import { ArcElement, Chart, DoughnutController, Tooltip } from 'chart.js';
import { usePreferences } from '../../context/PreferencesContext';
import type { AnalyticsCategoryItem } from '../../utils/analytics';
import { formatCurrency } from '../../utils/finance';
import { Card, CardDescription, CardHeader, CardTitle } from '../ui';

Chart.register(DoughnutController, ArcElement, Tooltip);

const LIGHT_CATEGORY_COLORS = [
  '#15232D',
  '#2E6F4E',
  '#D6B77A',
  '#4F6D82',
  '#7FB197',
  '#A6874A',
  '#8C99A3',
  '#3A5263',
  '#B6C8BE',
] as const;

const DARK_CATEGORY_COLORS = [
  '#7BA3BD',
  '#49A377',
  '#D6B77A',
  '#C5E3D2',
  '#8C99A3',
  '#C7A35B',
  '#5E8199',
  '#94B4C9',
  '#A6D9BE',
] as const;

export interface CategoryAnalyticsSectionProps {
  activeCategories: AnalyticsCategoryItem[];
  coreCategoryBreakdown: AnalyticsCategoryItem[];
  highestCategory: AnalyticsCategoryItem | null;
  periodLabel: string;
  totalExpenses: number;
  loading?: boolean;
}

export function CategoryAnalyticsSection({
  activeCategories,
  coreCategoryBreakdown,
  highestCategory,
  periodLabel,
  totalExpenses,
  loading = false,
}: CategoryAnalyticsSectionProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);
  const { preferences } = usePreferences();
  const isDark = preferences.theme === 'dark';
  const palette = isDark ? DARK_CATEGORY_COLORS : LIGHT_CATEGORY_COLORS;

  useEffect(() => {
    if (loading || activeCategories.length === 0 || !canvasRef.current) {
      chartRef.current?.destroy();
      chartRef.current = null;
      return;
    }

    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;

    chartRef.current?.destroy();
    chartRef.current = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: activeCategories.map((item) => item.category),
        datasets: [
          {
            data: activeCategories.map((item) => item.amount),
            backgroundColor: activeCategories.map((_, idx) => palette[idx % palette.length]),
            borderColor: isDark ? '#13202A' : '#FFFFFF',
            borderWidth: 2,
            hoverOffset: 4,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '68%',
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: isDark ? '#0B1319' : '#15232D',
            titleColor: '#FFFFFF',
            bodyColor: '#F5F5F0',
            titleFont: { family: "'DM Sans', sans-serif", size: 13, weight: 600 },
            bodyFont: { family: "'DM Sans', sans-serif", size: 13 },
            padding: 10,
            cornerRadius: 8,
            callbacks: {
              label: (context) => {
                const item = activeCategories[context.dataIndex];
                if (!item) return '';
                return `${item.category}: ${formatCurrency(item.amount, preferences.currency)} (${item.percentage}%)`;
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
  }, [activeCategories, loading, isDark, palette, preferences.currency]);

  return (
    <Card padding="md" className="flex flex-col">
      <CardHeader>
        <div>
          <CardTitle>Category-Wise Spending</CardTitle>
          <CardDescription>
            Expense distribution for {periodLabel} ({formatCurrency(totalExpenses, preferences.currency)} total)
          </CardDescription>
        </div>
        {highestCategory ? (
          <div className="text-right shrink-0">
            <p className="text-xs font-medium text-[#334155] dark:text-[#A6B5C1]">
              Highest Category
            </p>
            <p className="text-[13px] font-semibold text-[#15232D] dark:text-[#F1F5F8] font-mono tabular-nums">
              {highestCategory.category} · {formatCurrency(highestCategory.amount, preferences.currency)}
            </p>
          </div>
        ) : null}
      </CardHeader>

      {loading ? (
        <div
          className="h-[260px] rounded-[12px] bg-[#ECECE5] dark:bg-[#1E3240] animate-pulse"
          aria-busy="true"
        />
      ) : activeCategories.length === 0 ? (
        <div className="h-[220px] rounded-[12px] border border-dashed border-[#E2E3DC] dark:border-[#233442] flex flex-col items-center justify-center text-center px-6">
          <p className="text-sm font-medium text-[#15232D] dark:text-[#F1F5F8]">
            No expenses in {periodLabel}
          </p>
          <p className="mt-1.5 text-[13px] text-[#334155] dark:text-[#A6B5C1] leading-relaxed">
            Only expense transactions are included here. Income entries are never double-counted as spending.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 flex flex-col items-center">
            <div className="w-full max-w-[230px] h-[220px] relative">
              <canvas ref={canvasRef} aria-label="Category spending doughnut chart" />
            </div>
            <p className="mt-3 text-[13px] text-[#334155] dark:text-[#A6B5C1] text-center">
              {activeCategories.length}{' '}
              {activeCategories.length === 1 ? 'active expense category' : 'active expense categories'}
            </p>
          </div>

          <div className="lg:col-span-7 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E3DC] dark:border-[#233442] text-xs font-semibold text-[#334155] dark:text-[#A6B5C1]">
                  <th className="py-2.5 pr-3 font-semibold">Category</th>
                  <th className="py-2.5 px-3 font-semibold text-right hidden sm:table-cell">Entries</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Share</th>
                  <th className="py-2.5 pl-3 font-semibold text-right">Spent</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E3DC] dark:divide-[#233442]">
                {coreCategoryBreakdown.map((item) => {
                  const activeIdx = activeCategories.findIndex(
                    (active) => active.category.toLowerCase() === item.category.toLowerCase(),
                  );
                  const dotColor =
                    activeIdx >= 0
                      ? palette[activeIdx % palette.length]
                      : isDark
                        ? '#2F4455'
                        : '#D9DBD3';
                  const isHighest =
                    highestCategory &&
                    highestCategory.category.toLowerCase() === item.category.toLowerCase();

                  return (
                    <tr key={item.category} className="text-[13px]">
                      <td className="py-2.5 pr-3">
                        <div className="flex items-center gap-2.5">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: dotColor }}
                            aria-hidden="true"
                          />
                          <span
                            className={
                              item.amount > 0
                                ? 'font-medium text-[#15232D] dark:text-[#F1F5F8]'
                                : 'text-[#334155] dark:text-[#A6B5C1]'
                            }
                          >
                            {item.category}
                          </span>
                          {isHighest ? (
                            <span className="text-xs font-semibold text-[#6D4F18] dark:text-[#E5C88E]">
                              Highest
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#334155] dark:text-[#A6B5C1] hidden sm:table-cell">
                        {item.transactionCount}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#334155] dark:text-[#CAD6E0]">
                        {item.percentage}%
                      </td>
                      <td
                        className={[
                          'py-2.5 pl-3 text-right font-mono tabular-nums',
                          item.amount > 0
                            ? 'font-semibold text-[#15232D] dark:text-[#F1F5F8]'
                            : 'text-[#334155] dark:text-[#A6B5C1]',
                        ].join(' ')}
                      >
                        {formatCurrency(item.amount, preferences.currency)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Card>
  );
}
