import { useEffect, useRef } from 'react';
import {
  CategoryScale,
  Chart,
  Filler,
  Legend,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip,
} from 'chart.js';
import { usePreferences } from '../../context/PreferencesContext';
import type { MonthlyChartSeries } from '../../utils/finance';
import { formatCompactCurrency, formatCurrency } from '../../utils/finance';
import { Card, CardDescription, CardHeader, CardTitle } from '../ui';

Chart.register(
  LineController,
  LineElement,
  PointElement,
  CategoryScale,
  LinearScale,
  Filler,
  Tooltip,
  Legend,
);

export interface MonthlySpendingChartProps {
  series: MonthlyChartSeries;
  loading?: boolean;
}

export function MonthlySpendingChart({ series, loading = false }: MonthlySpendingChartProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);
  const { preferences } = usePreferences();
  const isDark = preferences.theme === 'dark';

  const hasExpenses = series.expenseSeries.some((amount) => amount > 0);

  useEffect(() => {
    if (loading || !hasExpenses || !canvasRef.current) {
      chartRef.current?.destroy();
      chartRef.current = null;
      return;
    }

    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;

    const tickColor = isDark ? '#A6B5C1' : '#334155';
    const gridColor = isDark ? '#233442' : '#ECECE5';
    const axisBorderColor = isDark ? '#2F4455' : '#E2E3DC';

    chartRef.current?.destroy();
    chartRef.current = new Chart(ctx, {
      type: 'line',
      data: {
        labels: series.labels,
        datasets: [
          {
            label: 'Monthly Spending',
            data: series.expenseSeries,
            borderColor: isDark ? '#C5E3D2' : '#15232D',
            backgroundColor: isDark ? 'rgba(197, 227, 210, 0.16)' : 'rgba(197, 227, 210, 0.4)',
            fill: true,
            tension: 0.25,
            borderWidth: 2,
            pointBackgroundColor: isDark ? '#13202A' : '#FFFFFF',
            pointBorderColor: isDark ? '#C5E3D2' : '#15232D',
            pointBorderWidth: 2,
            pointRadius: 4,
            pointHoverRadius: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: {
          mode: 'index',
          intersect: false,
        },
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
                const val = typeof context.parsed.y === 'number' ? context.parsed.y : 0;
                return `Spending: ${formatCurrency(val, preferences.currency)}`;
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
              font: {
                family: "'DM Sans', sans-serif",
                size: 12,
              },
            },
          },
          y: {
            beginAtZero: true,
            border: { display: false },
            grid: { color: gridColor },
            ticks: {
              color: tickColor,
              font: {
                family: "'JetBrains Mono', monospace",
                size: 12,
              },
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
  }, [series, hasExpenses, loading, isDark, preferences.currency]);

  return (
    <Card padding="md" className="flex flex-col">
      <CardHeader>
        <div>
          <CardTitle>Monthly Spending</CardTitle>
          <CardDescription>Expense progression across active months</CardDescription>
        </div>
      </CardHeader>

      {loading ? (
        <div
          className="h-[250px] rounded-[12px] bg-[#ECECE5] dark:bg-[#1E3240] animate-pulse"
          aria-busy="true"
        />
      ) : !hasExpenses ? (
        <div className="h-[250px] rounded-[12px] border border-dashed border-[#E2E3DC] dark:border-[#233442] flex flex-col items-center justify-center text-center px-6">
          <p className="text-sm font-medium text-[#15232D] dark:text-[#F1F5F8]">
            No expense trend available
          </p>
          <p className="mt-1.5 text-[13px] text-[#334155] dark:text-[#A6B5C1] leading-relaxed">
            Add expense entries to visualize your monthly spending trajectory.
          </p>
        </div>
      ) : (
        <div className="h-[250px] w-full relative">
          <canvas ref={canvasRef} aria-label="Monthly spending line chart" />
        </div>
      )}
    </Card>
  );
}
