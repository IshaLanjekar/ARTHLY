import { useEffect, useRef } from 'react';
import {
  BarController,
  BarElement,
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
import type { MonthlyTrendPoint } from '../../utils/analytics';
import { formatCompactCurrency, formatCurrency } from '../../utils/finance';
import { Card, CardDescription, CardHeader, CardTitle } from '../ui';

Chart.register(
  BarController,
  BarElement,
  LineController,
  LineElement,
  PointElement,
  CategoryScale,
  LinearScale,
  Filler,
  Tooltip,
  Legend,
);

export interface AnalyticsTrendChartProps {
  trends: MonthlyTrendPoint[];
  windowLabel: string;
  loading?: boolean;
}

export function AnalyticsCashFlowChart({
  trends,
  windowLabel,
  loading = false,
}: AnalyticsTrendChartProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);
  const { preferences } = usePreferences();
  const isDark = preferences.theme === 'dark';

  const hasData = trends.some((point) => point.income > 0 || point.expenses > 0);

  useEffect(() => {
    if (loading || !hasData || !canvasRef.current) {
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
        labels: trends.map((t) => t.shortLabel),
        datasets: [
          {
            label: 'Income',
            data: trends.map((t) => t.income),
            backgroundColor: isDark ? '#49A377' : '#2E6F4E',
            borderRadius: 6,
            maxBarThickness: 28,
          },
          {
            label: 'Expenses',
            data: trends.map((t) => t.expenses),
            backgroundColor: isDark ? '#D6B77A' : '#15232D',
            borderRadius: 6,
            maxBarThickness: 28,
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
              label: (context) => {
                const val = typeof context.parsed.y === 'number' ? context.parsed.y : 0;
                return `${context.dataset.label}: ${formatCurrency(val, preferences.currency)}`;
              },
              afterBody: (items) => {
                const idx = items[0]?.dataIndex;
                if (idx === undefined) return '';
                const point = trends[idx];
                if (!point) return '';
                return `Net Savings: ${formatCurrency(point.netSavings, preferences.currency)}`;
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
  }, [trends, hasData, loading, isDark, preferences.currency]);

  return (
    <Card padding="md" className="flex flex-col">
      <CardHeader>
        <div>
          <CardTitle>Monthly Income vs. Expenses</CardTitle>
          <CardDescription>{windowLabel}</CardDescription>
        </div>
      </CardHeader>

      {loading ? (
        <div
          className="h-[260px] rounded-[12px] bg-[#ECECE5] dark:bg-[#1E3240] animate-pulse"
          aria-busy="true"
        />
      ) : !hasData ? (
        <div className="h-[260px] rounded-[12px] border border-dashed border-[#E2E3DC] dark:border-[#233442] flex flex-col items-center justify-center text-center px-6">
          <p className="text-sm font-medium text-[#15232D] dark:text-[#F1F5F8]">
            No cash flow activity in this window
          </p>
          <p className="mt-1.5 text-[13px] text-[#334155] dark:text-[#A6B5C1] leading-relaxed">
            Record income or expense transactions to compare monthly inflows and outflows.
          </p>
        </div>
      ) : (
        <div className="h-[260px] w-full relative">
          <canvas ref={canvasRef} aria-label="Monthly income versus expenses bar chart" />
        </div>
      )}
    </Card>
  );
}

export function MonthlySpendingTrendChart({
  trends,
  windowLabel,
  loading = false,
}: AnalyticsTrendChartProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);
  const { preferences } = usePreferences();
  const isDark = preferences.theme === 'dark';

  const hasExpenses = trends.some((point) => point.expenses > 0);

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
        labels: trends.map((t) => t.shortLabel),
        datasets: [
          {
            label: 'Monthly Spending',
            data: trends.map((t) => t.expenses),
            borderColor: isDark ? '#D6B77A' : '#15232D',
            backgroundColor: isDark ? 'rgba(214, 183, 122, 0.16)' : 'rgba(214, 183, 122, 0.22)',
            fill: true,
            tension: 0.25,
            borderWidth: 2,
            pointBackgroundColor: isDark ? '#13202A' : '#FFFFFF',
            pointBorderColor: isDark ? '#D6B77A' : '#15232D',
            pointBorderWidth: 2,
            pointRadius: 4,
            pointHoverRadius: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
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
                return `Expenses: ${formatCurrency(val, preferences.currency)}`;
              },
              afterLabel: (context) => {
                const point = trends[context.dataIndex];
                if (!point?.topCategory) return '';
                return `Top Category: ${point.topCategory.category} (${formatCurrency(point.topCategory.amount, preferences.currency)})`;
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
  }, [trends, hasExpenses, loading, isDark, preferences.currency]);

  return (
    <Card padding="md" className="flex flex-col">
      <CardHeader>
        <div>
          <CardTitle>Monthly Spending Trends</CardTitle>
          <CardDescription>{windowLabel}</CardDescription>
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
            No expense trend recorded
          </p>
          <p className="mt-1.5 text-[13px] text-[#334155] dark:text-[#A6B5C1] leading-relaxed">
            Add expense entries to plot monthly spending movement over time.
          </p>
        </div>
      ) : (
        <div className="h-[250px] w-full relative">
          <canvas ref={canvasRef} aria-label="Monthly spending trend line chart" />
        </div>
      )}
    </Card>
  );
}

export function MonthlySavingsTrendChart({
  trends,
  windowLabel,
  loading = false,
}: AnalyticsTrendChartProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);
  const { preferences } = usePreferences();
  const isDark = preferences.theme === 'dark';

  const hasActivity = trends.some(
    (point) => point.income > 0 || point.expenses > 0 || point.netSavings !== 0,
  );

  useEffect(() => {
    if (loading || !hasActivity || !canvasRef.current) {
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
      type: 'bar',
      data: {
        labels: trends.map((t) => t.shortLabel),
        datasets: [
          {
            label: 'Net Savings',
            data: trends.map((t) => t.netSavings),
            backgroundColor: trends.map((t) =>
              t.netSavings >= 0 ? (isDark ? '#49A377' : '#2E6F4E') : isDark ? '#F87171' : '#B42318',
            ),
            borderRadius: 6,
            maxBarThickness: 32,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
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
                const prefix = val >= 0 ? 'Net Savings' : 'Net Deficit';
                return `${prefix}: ${formatCurrency(val, preferences.currency)}`;
              },
              afterLabel: (context) => {
                const point = trends[context.dataIndex];
                if (!point) return '';
                return `Income ${formatCurrency(point.income, preferences.currency)} · Expenses ${formatCurrency(point.expenses, preferences.currency)}`;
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
  }, [trends, hasActivity, loading, isDark, preferences.currency]);

  return (
    <Card padding="md" className="flex flex-col">
      <CardHeader>
        <div>
          <CardTitle>Monthly Savings Trends</CardTitle>
          <CardDescription>{windowLabel} · Income minus expenses</CardDescription>
        </div>
      </CardHeader>

      {loading ? (
        <div
          className="h-[250px] rounded-[12px] bg-[#ECECE5] dark:bg-[#1E3240] animate-pulse"
          aria-busy="true"
        />
      ) : !hasActivity ? (
        <div className="h-[250px] rounded-[12px] border border-dashed border-[#E2E3DC] dark:border-[#233442] flex flex-col items-center justify-center text-center px-6">
          <p className="text-sm font-medium text-[#15232D] dark:text-[#F1F5F8]">
            No savings trend recorded
          </p>
          <p className="mt-1.5 text-[13px] text-[#334155] dark:text-[#A6B5C1] leading-relaxed">
            Net savings equals monthly income minus monthly expenses once transactions exist.
          </p>
        </div>
      ) : (
        <div className="h-[250px] w-full relative">
          <canvas ref={canvasRef} aria-label="Monthly net savings trend bar chart" />
        </div>
      )}
    </Card>
  );
}
