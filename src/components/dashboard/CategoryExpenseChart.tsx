import { useEffect, useRef } from 'react';
import {
  ArcElement,
  Chart,
  DoughnutController,
  Tooltip,
} from 'chart.js';
import { usePreferences } from '../../context/PreferencesContext';
import type { CategoryExpenseItem } from '../../utils/finance';
import { formatCurrency } from '../../utils/finance';
import { Card, CardDescription, CardHeader, CardTitle } from '../ui';

Chart.register(DoughnutController, ArcElement, Tooltip);

const LIGHT_CATEGORY_COLORS = [
  '#15232D',
  '#2E6F4E',
  '#D6B77A',
  '#567185',
  '#82B39B',
  '#A5874B',
  '#8D9BA6',
] as const;

const DARK_CATEGORY_COLORS = [
  '#7BA3BD',
  '#49A377',
  '#D6B77A',
  '#C5E3D2',
  '#8C99A3',
  '#C7A35B',
  '#5E8199',
] as const;

export interface CategoryExpenseChartProps {
  breakdown: CategoryExpenseItem[];
  loading?: boolean;
}

export function CategoryExpenseChart({
  breakdown,
  loading = false,
}: CategoryExpenseChartProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);
  const { preferences } = usePreferences();
  const isDark = preferences.theme === 'dark';
  const palette = isDark ? DARK_CATEGORY_COLORS : LIGHT_CATEGORY_COLORS;

  useEffect(() => {
    if (loading || breakdown.length === 0 || !canvasRef.current) {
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
        labels: breakdown.map((item) => item.category),
        datasets: [
          {
            data: breakdown.map((item) => item.amount),
            backgroundColor: breakdown.map((_, idx) => palette[idx % palette.length]),
            borderColor: isDark ? '#13202A' : '#FFFFFF',
            borderWidth: 2,
            hoverOffset: 4,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '70%',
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
                const idx = context.dataIndex;
                const item = breakdown[idx];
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
  }, [breakdown, loading, isDark, palette, preferences.currency]);

  return (
    <Card padding="md" className="flex flex-col">
      <CardHeader>
        <div>
          <CardTitle>Category Expense Overview</CardTitle>
          <CardDescription>Share of spending across categories</CardDescription>
        </div>
      </CardHeader>

      {loading ? (
        <div
          className="h-[250px] rounded-[12px] bg-[#ECECE5] dark:bg-[#1E3240] animate-pulse"
          aria-busy="true"
        />
      ) : breakdown.length === 0 ? (
        <div className="h-[250px] rounded-[12px] border border-dashed border-[#E2E3DC] dark:border-[#233442] flex flex-col items-center justify-center text-center px-6">
          <p className="text-sm font-medium text-[#15232D] dark:text-[#F1F5F8]">
            No categorized expenses yet
          </p>
          <p className="mt-1.5 text-[13px] text-[#334155] dark:text-[#A6B5C1] leading-relaxed">
            Expense entries will populate your category spending breakdown here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
          <div className="sm:col-span-5 h-[200px] relative">
            <canvas ref={canvasRef} aria-label="Category expense breakdown doughnut chart" />
          </div>

          <ul className="sm:col-span-7 flex flex-col divide-y divide-[#E2E3DC] dark:divide-[#233442]">
            {breakdown.slice(0, 6).map((item, idx) => (
              <li
                key={item.category}
                className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-[13px]"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{
                      backgroundColor: palette[idx % palette.length],
                    }}
                    aria-hidden="true"
                  />
                  <span className="font-medium text-[#15232D] dark:text-[#F1F5F8] truncate">
                    {item.category}
                  </span>
                </div>
                <div className="flex items-baseline gap-3 shrink-0 font-mono tabular-nums">
                  <span className="text-[#334155] dark:text-[#A6B5C1]">{item.percentage}%</span>
                  <span className="font-semibold text-[#15232D] dark:text-[#F1F5F8]">
                    {formatCurrency(item.amount, preferences.currency)}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
