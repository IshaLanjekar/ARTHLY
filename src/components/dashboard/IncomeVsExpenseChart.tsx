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
import type { MonthlyChartSeries } from '../../utils/finance';
import { formatCompactCurrency, formatCurrency } from '../../utils/finance';
import { Card, CardDescription, CardHeader, CardTitle } from '../ui';

Chart.register(BarController, BarElement, CategoryScale, LinearScale, Tooltip, Legend);

export interface IncomeVsExpenseChartProps {
  series: MonthlyChartSeries;
  loading?: boolean;
}

export function IncomeVsExpenseChart({ series, loading = false }: IncomeVsExpenseChartProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);
  const { preferences } = usePreferences();
  const isDark = preferences.theme === 'dark';

  useEffect(() => {
    if (loading || series.labels.length === 0 || !canvasRef.current) {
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
        labels: series.labels,
        datasets: [
          {
            label: 'Income',
            data: series.incomeSeries,
            backgroundColor: isDark ? '#49A377' : '#2E6F4E',
            borderRadius: 6,
            maxBarThickness: 28,
          },
          {
            label: 'Expenses',
            data: series.expenseSeries,
            backgroundColor: isDark ? '#D6B77A' : '#15232D',
            borderRadius: 6,
            maxBarThickness: 28,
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
          legend: {
            position: 'top',
            align: 'end',
            labels: {
              boxWidth: 10,
              boxHeight: 10,
              usePointStyle: true,
              pointStyle: 'circle',
              color: legendColor,
              font: {
                family: "'DM Sans', sans-serif",
                size: 13,
                weight: 500,
              },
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
            grid: {
              color: gridColor,
            },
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
  }, [series, loading, isDark, preferences.currency]);

  return (
    <Card padding="md" className="flex flex-col">
      <CardHeader>
        <div>
          <CardTitle>Income vs. Expenses</CardTitle>
          <CardDescription>Monthly inflows compared with total outflows</CardDescription>
        </div>
      </CardHeader>

      {loading ? (
        <div
          className="h-[250px] rounded-[12px] bg-[#ECECE5] dark:bg-[#1E3240] animate-pulse"
          aria-busy="true"
        />
      ) : series.labels.length === 0 ? (
        <div className="h-[250px] rounded-[12px] border border-dashed border-[#E2E3DC] dark:border-[#233442] flex flex-col items-center justify-center text-center px-6">
          <p className="text-sm font-medium text-[#15232D] dark:text-[#F1F5F8]">
            No monthly cash flow data yet
          </p>
          <p className="mt-1.5 text-[13px] text-[#334155] dark:text-[#A6B5C1] leading-relaxed">
            Record income or expense transactions to compare monthly totals.
          </p>
        </div>
      ) : (
        <div className="h-[250px] w-full relative">
          <canvas ref={canvasRef} aria-label="Income versus expense bar chart" />
        </div>
      )}
    </Card>
  );
}
