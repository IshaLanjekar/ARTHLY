import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  Download,
  FileDown,
  FileSpreadsheet,
  PiggyBank,
  Printer,
  RotateCcw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { Button, Card, CardDescription, CardHeader, CardTitle, Input } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useFinance } from '../context/FinanceContext';
import { usePreferences } from '../context/PreferencesContext';
import { authFetch } from '../lib/firebase';
import type { TransactionType } from '../types/finance';
import { isValidCalendarIsoDate } from '../utils/analytics';
import {
  buildSafeExportFilename,
  type ExportDatePreset,
  type ExportReportType,
  type HistoryExportPayload,
} from '../utils/exports';
import { formatCurrency, formatSignedCurrency, getTransactionTitle } from '../utils/finance';

const PRESET_OPTIONS: Array<{ value: ExportDatePreset; label: string }> = [
  { value: 'current-month', label: 'Current Month' },
  { value: 'previous-month', label: 'Previous Month' },
  { value: 'current-year', label: 'Current Year' },
  { value: 'month-year', label: 'Month & Year' },
  { value: 'custom', label: 'Custom Range' },
  { value: 'all', label: 'All History' },
];

const MONTH_OPTIONS = [
  { value: 'all', label: 'All Months' },
  { value: '1', label: 'January' },
  { value: '2', label: 'February' },
  { value: '3', label: 'March' },
  { value: '4', label: 'April' },
  { value: '5', label: 'May' },
  { value: '6', label: 'June' },
  { value: '7', label: 'July' },
  { value: '8', label: 'August' },
  { value: '9', label: 'September' },
  { value: '10', label: 'October' },
  { value: '11', label: 'November' },
  { value: '12', label: 'December' },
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

function parseFilenameFromHeader(headerValue: string | null, fallbackName: string): string {
  if (!headerValue) return fallbackName;
  const match = headerValue.match(/filename="?([^";\r\n]+)"?/i);
  if (!match?.[1]) return fallbackName;
  const candidate = match[1].trim();
  const base = candidate.replace(/\.csv$/i, '');
  return buildSafeExportFilename(base, 'csv');
}

export function HistoryExportPage() {
  const { user, authReady } = useAuth();
  const { transactions: ledgerTransactions, goals: ledgerGoals } = useFinance();
  const { preferences } = usePreferences();

  const defaults = useMemo(() => getDefaultCustomRange(), []);
  const currentYear = useMemo(() => new Date().getFullYear(), []);
  const currentMonth = useMemo(() => String(new Date().getMonth() + 1), []);

  const [preset, setPreset] = useState<ExportDatePreset>('current-month');
  const [customStart, setCustomStart] = useState(defaults.startDate);
  const [customEnd, setCustomEnd] = useState(defaults.endDate);
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonth);
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);

  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [searchInput, setSearchInput] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');

  const [historyData, setHistoryData] = useState<HistoryExportPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [downloadingType, setDownloadingType] = useState<ExportReportType | null>(null);
  const [downloadStatus, setDownloadStatus] = useState<{
    tone: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const customRangeError =
    preset === 'custom'
      ? !isValidCalendarIsoDate(customStart) || !isValidCalendarIsoDate(customEnd)
        ? 'Select valid calendar start and end dates.'
        : customStart > customEnd
          ? 'Start date must be on or before end date.'
          : null
      : null;

  const buildQueryParams = useCallback(
    (reportType: ExportReportType = 'transactions') => {
      const params = new URLSearchParams({
        preset,
        type: typeFilter,
        year: String(selectedYear),
        reportType,
      });

      if (preset === 'month-year' && selectedMonth !== 'all') {
        params.set('month', selectedMonth);
      }
      if (preset === 'custom') {
        params.set('startDate', customStart);
        params.set('endDate', customEnd);
      }
      if (categoryFilter !== 'all') {
        params.set('category', categoryFilter);
      }
      if (debouncedSearch) {
        params.set('search', debouncedSearch);
      }

      return params;
    },
    [preset, typeFilter, selectedYear, selectedMonth, customStart, customEnd, categoryFilter, debouncedSearch],
  );

  const fetchHistory = useCallback(
    async (signal?: AbortSignal) => {
      if (!authReady || !user) return;
      if (customRangeError) return;

      setLoading(true);
      setLoadError(null);

      try {
        const params = buildQueryParams('transactions');
        const res = await authFetch(`/api/exports/history?${params.toString()}`, {
          method: 'GET',
          signal,
        });

        const payload = (await res.json()) as {
          history?: HistoryExportPayload;
          error?: string;
        };

        if (!res.ok || !payload.history) {
          throw new Error(payload.error ?? 'Unable to load financial history right now.');
        }

        setHistoryData(payload.history);
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        setLoadError(
          err instanceof Error && !err.message.startsWith('{')
            ? err.message
            : 'Unable to load financial history right now.',
        );
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [authReady, user, customRangeError, buildQueryParams],
  );

  useEffect(() => {
    const controller = new AbortController();
    void fetchHistory(controller.signal);
    return () => controller.abort();
  }, [fetchHistory, ledgerTransactions, ledgerGoals]);

  const handleDownloadCsv = async (reportType: ExportReportType, friendlyLabel: string) => {
    if (customRangeError) {
      setDownloadStatus({ tone: 'error', message: customRangeError });
      return;
    }

    setDownloadingType(reportType);
    setDownloadStatus(null);

    try {
      const params = buildQueryParams(reportType);
      const res = await authFetch(`/api/exports/csv?${params.toString()}`, {
        method: 'GET',
      });

      if (!res.ok) {
        let errorMessage = 'Unable to generate CSV export right now.';
        try {
          const errJson = (await res.json()) as { error?: string };
          if (errJson?.error) errorMessage = errJson.error;
        } catch {
          // Ignore non-JSON error body
        }
        throw new Error(errorMessage);
      }

      const fallbackFilename = buildSafeExportFilename(`arthly-${reportType}`, 'csv');
      const filename = parseFilenameFromHeader(
        res.headers.get('Content-Disposition'),
        fallbackFilename,
      );
      const rowCountHeader = Number(res.headers.get('X-Export-Row-Count') ?? 'NaN');
      const blob = await res.blob();

      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);

      const countSuffix =
        Number.isFinite(rowCountHeader) && reportType === 'transactions'
          ? rowCountHeader === 0
            ? ' (header-only file — no matching transactions)'
            : ` (${rowCountHeader} ${rowCountHeader === 1 ? 'row' : 'rows'})`
          : '';

      setDownloadStatus({
        tone: 'success',
        message: `Downloaded ${friendlyLabel} as ${filename}${countSuffix}.`,
      });
    } catch (err) {
      setDownloadStatus({
        tone: 'error',
        message:
          err instanceof Error ? err.message : 'Unable to download export right now.',
      });
    } finally {
      setDownloadingType(null);
    }
  };

  const handleResetFilters = () => {
    setPreset('current-month');
    setSelectedMonth(currentMonth);
    setSelectedYear(currentYear);
    setCustomStart(defaults.startDate);
    setCustomEnd(defaults.endDate);
    setTypeFilter('all');
    setCategoryFilter('all');
    setSearchInput('');
    setDebouncedSearch('');
    setDownloadStatus(null);
  };

  const currency = preferences.currency;
  const availableYears = historyData?.availableYears ?? [currentYear];
  const availableCategories = historyData?.availableCategories ?? [];
  const filteredTransactions = historyData?.transactions ?? [];
  const filteredSummary = historyData?.filteredSummary;
  const monthly = historyData?.monthlySummary;
  const yearly = historyData?.yearlyReport;
  const breakdown = historyData?.incomeExpenseBreakdown;
  const savings = historyData?.savingsSummary;

  const isInitialLoading = loading && !historyData;

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#334155] dark:text-[#A6B5C1] mb-1">
            {historyData ? historyData.range.label : 'Historical Ledger'} · CSV & Printable Reports
          </p>
          <h2 className="font-display text-2xl sm:text-[28px] font-semibold tracking-[-0.02em] text-[#15232D] dark:text-[#F1F5F8]">
            Financial History & Exports
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 print:hidden">
          <Button
            variant="secondary"
            size="md"
            leftIcon={<Printer className="w-4 h-4" aria-hidden="true" />}
            onClick={() => window.print()}
          >
            Print / Save PDF
          </Button>
          <Button
            variant="primary"
            size="md"
            leftIcon={<Download className="w-4 h-4" aria-hidden="true" />}
            disabled={downloadingType !== null || Boolean(customRangeError)}
            onClick={() => void handleDownloadCsv('transactions', 'Transactions CSV')}
          >
            {downloadingType === 'transactions' ? 'Preparing CSV…' : 'Export Transactions CSV'}
          </Button>
        </div>
      </div>

      {/* Status / Feedback Banners */}
      {downloadStatus ? (
        <div
          role={downloadStatus.tone === 'error' ? 'alert' : 'status'}
          className={[
            'rounded-[14px] border px-4 py-3 flex items-center justify-between gap-3 text-xs print:hidden',
            downloadStatus.tone === 'success'
              ? 'border-[#C5E3D2] bg-[#EEF7F2] text-[#164A31] dark:border-[#245940] dark:bg-[#142B22] dark:text-[#A6D9BE]'
              : 'border-[#FECACA] bg-[#FEF2F2] text-[#991B1B] dark:border-[#5D2A2D] dark:bg-[#2E181A] dark:text-[#FCA5A5]',
          ].join(' ')}
        >
          <div className="flex items-center gap-2 min-w-0">
            {downloadStatus.tone === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : null}
            <span className="truncate sm:whitespace-normal">{downloadStatus.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setDownloadStatus(null)}
            className="text-xs font-medium underline shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {loadError ? (
        <div
          role="alert"
          className="rounded-[14px] border border-[#FECACA] bg-[#FEF2F2] dark:border-[#5D2A2D] dark:bg-[#2E181A] px-4 py-3 flex items-center justify-between gap-3 text-xs text-[#991B1B] dark:text-[#FCA5A5] print:hidden"
        >
          <span>{loadError}</span>
          <Button variant="secondary" size="sm" onClick={() => void fetchHistory()}>
            Retry
          </Button>
        </div>
      ) : null}

      {/* Date Range Filter Bar */}
      <Card padding="md" className="print:hidden">
        <div className="flex flex-col gap-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-medium text-[#334155] dark:text-[#CAD6E0]">
              <Calendar className="w-4 h-4 text-[#334155] dark:text-[#A6B5C1]" aria-hidden="true" />
              <span>Date Range</span>
            </div>

            <div
              role="group"
              aria-label="Export date range filter"
              className="inline-flex flex-wrap items-center gap-1.5"
            >
              {PRESET_OPTIONS.map((option) => {
                const active = preset === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setPreset(option.value)}
                    className={[
                      'px-3 py-1.5 rounded-[9px] text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                      active
                        ? 'bg-[#15232D] text-white dark:bg-[#C5E3D2] dark:text-[#15232D]'
                        : 'bg-[#F5F5F0] text-[#334155] hover:text-[#15232D] dark:bg-[#0F1922] dark:text-[#CAD6E0] dark:hover:bg-[#1A2B37] dark:hover:text-[#F1F5F8]',
                    ].join(' ')}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          {preset === 'month-year' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-[#E2E3DC] dark:border-[#233442]">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="export-month-select"
                  className="text-xs font-medium text-[#334155] dark:text-[#CAD6E0]"
                >
                  Month
                </label>
                <select
                  id="export-month-select"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="h-10 rounded-[10px] border border-[#E2E3DC] bg-white px-3 text-sm text-[#15232D] dark:border-[#233442] dark:bg-[#0F1922] dark:text-[#F1F5F8] focus:outline-2 focus:outline-[#15232D] dark:focus:outline-[#C5E3D2]"
                >
                  {MONTH_OPTIONS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="export-year-select"
                  className="text-xs font-medium text-[#334155] dark:text-[#CAD6E0]"
                >
                  Year
                </label>
                <select
                  id="export-year-select"
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(Number(e.target.value))}
                  className="h-10 rounded-[10px] border border-[#E2E3DC] bg-white px-3 text-sm font-mono tabular-nums text-[#15232D] dark:border-[#233442] dark:bg-[#0F1922] dark:text-[#F1F5F8] focus:outline-2 focus:outline-[#15232D] dark:focus:outline-[#C5E3D2]"
                >
                  {availableYears.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : null}

          {preset === 'custom' ? (
            <div className="flex flex-col sm:flex-row sm:items-end gap-4 pt-2 border-t border-[#E2E3DC] dark:border-[#233442]">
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
              <div className="flex-1 text-xs pb-2">
                {customRangeError ? (
                  <span className="font-medium text-[#B42318] dark:text-[#FCA5A5]">
                    {customRangeError}
                  </span>
                ) : (
                  <span className="text-[#334155] dark:text-[#A6B5C1]">
                    Both transaction history and exported reports reflect this inclusive date range.
                  </span>
                )}
              </div>
            </div>
          ) : null}
        </div>
      </Card>

      {/* Financial Reports Preview & Download Grid */}
      <section aria-label="Financial summary reports" className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* 1. Monthly Financial Summary */}
        <Card padding="md" className="flex flex-col justify-between gap-4">
          <div className="flex flex-col gap-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-[#334155] dark:text-[#A6B5C1]">
                  {monthly ? monthly.label : 'Selected Month'}
                </p>
                <h3 className="font-display text-base font-semibold text-[#15232D] dark:text-[#F1F5F8] mt-0.5">
                  Monthly Financial Summary
                </h3>
              </div>
              <FileSpreadsheet className="w-5 h-5 text-[#164A31] dark:text-[#A6D9BE] shrink-0" aria-hidden="true" />
            </div>

            {isInitialLoading || !monthly ? (
              <div className="h-20 rounded-[12px] bg-[#ECECE5] dark:bg-[#1E303F] animate-pulse" />
            ) : (
              <div className="grid grid-cols-3 gap-2.5 rounded-[12px] border border-[#E2E3DC] bg-[#F5F5F0]/60 dark:border-[#233442] dark:bg-[#0F1922] p-3">
                <div>
                  <p className="text-xs text-[#334155] dark:text-[#A6B5C1]">Income</p>
                  <p className="mt-1 font-mono tabular-nums text-xs sm:text-sm font-semibold text-[#164A31] dark:text-[#A6D9BE]">
                    {formatCurrency(monthly.summary.totalIncome, currency)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#334155] dark:text-[#A6B5C1]">Expenses</p>
                  <p className="mt-1 font-mono tabular-nums text-xs sm:text-sm font-semibold text-[#15232D] dark:text-[#F1F5F8]">
                    {formatCurrency(monthly.summary.totalExpenses, currency)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#334155] dark:text-[#A6B5C1]">Net Saved</p>
                  <p
                    className={[
                      'mt-1 font-mono tabular-nums text-xs sm:text-sm font-semibold',
                      monthly.summary.netSavings < 0
                        ? 'text-[#B42318] dark:text-[#FCA5A5]'
                        : 'text-[#164A31] dark:text-[#A6D9BE]',
                    ].join(' ')}
                  >
                    {formatCurrency(monthly.summary.netSavings, currency)}
                  </p>
                </div>
              </div>
            )}

            <p className="text-xs text-[#334155] dark:text-[#A6B5C1]">
              {monthly?.highestSpendingCategory
                ? `Top expense category: ${monthly.highestSpendingCategory.category} (${monthly.highestSpendingCategory.percentage}% of monthly spend).`
                : 'Includes monthly KPI totals and category-wise expense breakdown.'}
            </p>
          </div>

          <div className="pt-2 border-t border-[#E2E3DC] dark:border-[#233442] flex items-center justify-between gap-2 print:hidden">
            <span className="font-mono tabular-nums text-xs text-[#334155] dark:text-[#A6B5C1]">
              {monthly ? `${monthly.summary.transactionCount} records` : '—'}
            </span>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<FileDown className="w-3.5 h-3.5" aria-hidden="true" />}
              disabled={downloadingType !== null || Boolean(customRangeError)}
              onClick={() => void handleDownloadCsv('monthly-summary', 'Monthly Financial Summary')}
            >
              {downloadingType === 'monthly-summary' ? 'Downloading…' : 'Download CSV'}
            </Button>
          </div>
        </Card>

        {/* 2. Yearly Financial Summary */}
        <Card padding="md" className="flex flex-col justify-between gap-4">
          <div className="flex flex-col gap-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-[#334155] dark:text-[#A6B5C1]">
                  12-Month Breakdown
                </p>
                <h3 className="font-display text-base font-semibold text-[#15232D] dark:text-[#F1F5F8] mt-0.5">
                  Yearly Financial Summary
                </h3>
              </div>

              <select
                aria-label="Yearly report year"
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                className="h-8 rounded-[8px] border border-[#E2E3DC] bg-white px-2.5 text-xs font-mono tabular-nums text-[#15232D] dark:border-[#233442] dark:bg-[#0F1922] dark:text-[#F1F5F8] print:hidden"
              >
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            {isInitialLoading || !yearly ? (
              <div className="h-20 rounded-[12px] bg-[#ECECE5] dark:bg-[#1E303F] animate-pulse" />
            ) : (
              <div className="grid grid-cols-3 gap-2.5 rounded-[12px] border border-[#E2E3DC] bg-[#F5F5F0]/60 dark:border-[#233442] dark:bg-[#0F1922] p-3">
                <div>
                  <p className="text-xs text-[#334155] dark:text-[#A6B5C1]">Income</p>
                  <p className="mt-1 font-mono tabular-nums text-xs sm:text-sm font-semibold text-[#164A31] dark:text-[#A6D9BE]">
                    {formatCurrency(yearly.totalIncome, currency)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#334155] dark:text-[#A6B5C1]">Expenses</p>
                  <p className="mt-1 font-mono tabular-nums text-xs sm:text-sm font-semibold text-[#15232D] dark:text-[#F1F5F8]">
                    {formatCurrency(yearly.totalExpenses, currency)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#334155] dark:text-[#A6B5C1]">Net Saved</p>
                  <p
                    className={[
                      'mt-1 font-mono tabular-nums text-xs sm:text-sm font-semibold',
                      yearly.totalSavings < 0
                        ? 'text-[#B42318] dark:text-[#FCA5A5]'
                        : 'text-[#164A31] dark:text-[#A6D9BE]',
                    ].join(' ')}
                  >
                    {formatCurrency(yearly.totalSavings, currency)}
                  </p>
                </div>
              </div>
            )}

            <p className="text-xs text-[#334155] dark:text-[#A6B5C1]">
              {yearly
                ? `${yearly.year} savings rate: ${yearly.savingsRate}% across ${yearly.transactionCount} annual transactions.`
                : 'Month-by-month totals from January through December.'}
            </p>
          </div>

          <div className="pt-2 border-t border-[#E2E3DC] dark:border-[#233442] flex items-center justify-between gap-2 print:hidden">
            <span className="font-mono tabular-nums text-xs text-[#334155] dark:text-[#A6B5C1]">
              {yearly ? `${yearly.year} · 12 months` : '—'}
            </span>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<FileDown className="w-3.5 h-3.5" aria-hidden="true" />}
              disabled={downloadingType !== null || Boolean(customRangeError)}
              onClick={() => void handleDownloadCsv('yearly-summary', 'Yearly Financial Summary')}
            >
              {downloadingType === 'yearly-summary' ? 'Downloading…' : 'Download CSV'}
            </Button>
          </div>
        </Card>

        {/* 3. Income & Expense Breakdown */}
        <Card padding="md" className="flex flex-col justify-between gap-4">
          <div className="flex flex-col gap-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-[#334155] dark:text-[#A6B5C1]">
                  Category Attribution
                </p>
                <h3 className="font-display text-base font-semibold text-[#15232D] dark:text-[#F1F5F8] mt-0.5">
                  Income & Expense Breakdown
                </h3>
              </div>
              <div className="flex items-center gap-1 shrink-0" aria-hidden="true">
                <ArrowUpRight className="w-4 h-4 text-[#164A31] dark:text-[#A6D9BE]" />
                <ArrowDownRight className="w-4 h-4 text-[#6D4F18] dark:text-[#E5C98E]" />
              </div>
            </div>

            {isInitialLoading || !breakdown ? (
              <div className="h-20 rounded-[12px] bg-[#ECECE5] dark:bg-[#1E303F] animate-pulse" />
            ) : (
              <div className="grid grid-cols-2 gap-2.5 rounded-[12px] border border-[#E2E3DC] bg-[#F5F5F0]/60 dark:border-[#233442] dark:bg-[#0F1922] p-3">
                <div>
                  <p className="text-xs text-[#334155] dark:text-[#A6B5C1]">Income Sources</p>
                  <p className="mt-1 font-mono tabular-nums text-xs sm:text-sm font-semibold text-[#164A31] dark:text-[#A6D9BE]">
                    {breakdown.incomeCategories.length} categories
                  </p>
                  <p className="mt-0.5 font-mono tabular-nums text-xs text-[#334155] dark:text-[#A6B5C1]">
                    {formatCurrency(breakdown.totalIncome, currency)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#334155] dark:text-[#A6B5C1]">Expense Categories</p>
                  <p className="mt-1 font-mono tabular-nums text-xs sm:text-sm font-semibold text-[#15232D] dark:text-[#F1F5F8]">
                    {breakdown.expenseCategories.length} categories
                  </p>
                  <p className="mt-0.5 font-mono tabular-nums text-xs text-[#334155] dark:text-[#A6B5C1]">
                    {formatCurrency(breakdown.totalExpenses, currency)}
                  </p>
                </div>
              </div>
            )}

            <p className="text-xs text-[#334155] dark:text-[#A6B5C1]">
              Separates every income source and spending category with percentage share for the selected range.
            </p>
          </div>

          <div className="pt-2 border-t border-[#E2E3DC] dark:border-[#233442] flex items-center justify-between gap-2 print:hidden">
            <span className="font-mono tabular-nums text-xs text-[#334155] dark:text-[#A6B5C1]">
              Net {formatCurrency(breakdown?.netCashFlow ?? 0, currency)}
            </span>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<FileDown className="w-3.5 h-3.5" aria-hidden="true" />}
              disabled={downloadingType !== null || Boolean(customRangeError)}
              onClick={() => void handleDownloadCsv('income-expense', 'Income & Expense Breakdown')}
            >
              {downloadingType === 'income-expense' ? 'Downloading…' : 'Download CSV'}
            </Button>
          </div>
        </Card>

        {/* 4. Savings Summary */}
        <Card padding="md" className="flex flex-col justify-between gap-4">
          <div className="flex flex-col gap-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-[#334155] dark:text-[#A6B5C1]">
                  Cash Flow & Reserves
                </p>
                <h3 className="font-display text-base font-semibold text-[#15232D] dark:text-[#F1F5F8] mt-0.5">
                  Savings Summary
                </h3>
              </div>
              <PiggyBank className="w-5 h-5 text-[#164A31] dark:text-[#A6D9BE] shrink-0" aria-hidden="true" />
            </div>

            {isInitialLoading || !savings ? (
              <div className="h-20 rounded-[12px] bg-[#ECECE5] dark:bg-[#1E303F] animate-pulse" />
            ) : (
              <div className="grid grid-cols-3 gap-2.5 rounded-[12px] border border-[#E2E3DC] bg-[#F5F5F0]/60 dark:border-[#233442] dark:bg-[#0F1922] p-3">
                <div>
                  <p className="text-xs text-[#334155] dark:text-[#A6B5C1]">Goal Reserves</p>
                  <p className="mt-1 font-mono tabular-nums text-xs sm:text-sm font-semibold text-[#164A31] dark:text-[#A6D9BE]">
                    {formatCurrency(savings.goalsSummary.totalSaved, currency)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#334155] dark:text-[#A6B5C1]">Goal Target</p>
                  <p className="mt-1 font-mono tabular-nums text-xs sm:text-sm font-semibold text-[#15232D] dark:text-[#F1F5F8]">
                    {formatCurrency(savings.goalsSummary.totalTarget, currency)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#334155] dark:text-[#A6B5C1]">Funded</p>
                  <p className="mt-1 font-mono tabular-nums text-xs sm:text-sm font-semibold text-[#15232D] dark:text-[#F1F5F8]">
                    {savings.goalsSummary.overallPercentage}%
                  </p>
                </div>
              </div>
            )}

            <p className="text-xs text-[#334155] dark:text-[#A6B5C1]">
              {savings
                ? `${savings.goals.length} savings ${savings.goals.length === 1 ? 'goal' : 'goals'} tracked · ${savings.savingsRate}% retained cash flow in period.`
                : 'Combines retained income cash flow with savings goal balances.'}
            </p>
          </div>

          <div className="pt-2 border-t border-[#E2E3DC] dark:border-[#233442] flex items-center justify-between gap-2 print:hidden">
            <span className="font-mono tabular-nums text-xs text-[#334155] dark:text-[#A6B5C1]">
              {savings ? `${savings.goalsSummary.completedCount} completed` : '—'}
            </span>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<FileDown className="w-3.5 h-3.5" aria-hidden="true" />}
              disabled={downloadingType !== null || Boolean(customRangeError)}
              onClick={() => void handleDownloadCsv('savings-summary', 'Savings Summary')}
            >
              {downloadingType === 'savings-summary' ? 'Downloading…' : 'Download CSV'}
            </Button>
          </div>
        </Card>
      </section>

      {/* Transaction History Explorer */}
      <Card padding="md">
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 w-full">
            <div>
              <CardTitle>Transaction History</CardTitle>
              <CardDescription>
                {historyData
                  ? `${historyData.filteredCount} matching ${historyData.filteredCount === 1 ? 'record' : 'records'} · ${historyData.range.label}`
                  : 'Browse and filter historical income and expense entries'}
              </CardDescription>
            </div>

            {filteredSummary ? (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums">
                <span className="text-[#164A31] dark:text-[#A6D9BE]">
                  +{formatCurrency(filteredSummary.totalIncome, currency)}
                </span>
                <span className="text-[#334155] dark:text-[#CAD6E0]">
                  -{formatCurrency(filteredSummary.totalExpenses, currency)}
                </span>
                <span
                  className={
                    filteredSummary.netSavings < 0
                      ? 'font-semibold text-[#B42318] dark:text-[#FCA5A5]'
                      : 'font-semibold text-[#15232D] dark:text-[#F1F5F8]'
                  }
                >
                  Net {formatCurrency(filteredSummary.netSavings, currency)}
                </span>
              </div>
            ) : null}
          </div>
        </CardHeader>

        {/* Search & Attribute Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 mb-5 print:hidden">
          <div className="lg:col-span-5 relative">
            <Search
              className="w-4 h-4 text-[#334155] dark:text-[#A6B5C1] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Search transaction history"
              placeholder="Search title, category, method, or description…"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="w-full h-10 rounded-[10px] border border-[#E2E3DC] bg-white pl-9 pr-3 text-sm text-[#15232D] placeholder:text-[#334155] dark:border-[#233442] dark:bg-[#0F1922] dark:text-[#F1F5F8] dark:placeholder:text-[#A6B5C1] focus:outline-2 focus:outline-[#15232D] dark:focus:outline-[#C5E3D2]"
            />
          </div>

          <div className="lg:col-span-2">
            <select
              aria-label="Filter by transaction type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'all' | TransactionType)}
              className="w-full h-10 rounded-[10px] border border-[#E2E3DC] bg-white px-3 text-sm text-[#15232D] dark:border-[#233442] dark:bg-[#0F1922] dark:text-[#F1F5F8] focus:outline-2 focus:outline-[#15232D] dark:focus:outline-[#C5E3D2]"
            >
              <option value="all">All types</option>
              <option value="income">Income</option>
              <option value="expense">Expense</option>
            </select>
          </div>

          <div className="lg:col-span-3">
            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full h-10 rounded-[10px] border border-[#E2E3DC] bg-white px-3 text-sm text-[#15232D] dark:border-[#233442] dark:bg-[#0F1922] dark:text-[#F1F5F8] focus:outline-2 focus:outline-[#15232D] dark:focus:outline-[#C5E3D2]"
            >
              <option value="all">All categories</option>
              {availableCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2 flex justify-end">
            <Button
              variant="secondary"
              size="md"
              className="w-full h-10"
              leftIcon={<RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />}
              onClick={handleResetFilters}
            >
              Reset
            </Button>
          </div>
        </div>

        {/* History Table */}
        {isInitialLoading ? (
          <div className="flex flex-col gap-2.5" aria-busy="true">
            <div className="h-11 rounded-[10px] bg-[#ECECE5] dark:bg-[#1E303F] animate-pulse" />
            <div className="h-11 rounded-[10px] bg-[#ECECE5] dark:bg-[#1E303F] animate-pulse" />
            <div className="h-11 rounded-[10px] bg-[#ECECE5] dark:bg-[#1E303F] animate-pulse" />
          </div>
        ) : filteredTransactions.length === 0 ? (
          <div className="rounded-[12px] border border-dashed border-[#CFD1C8] dark:border-[#2F4455] px-6 py-10 text-center">
            <p className="text-sm font-medium text-[#15232D] dark:text-[#F1F5F8]">
              No transactions match your current filters
            </p>
            <p className="mt-1 text-xs text-[#334155] dark:text-[#A6B5C1]">
              Adjust the date range, category, or search term. Exporting right now still downloads a clean header-only CSV.
            </p>
            <div className="mt-4 print:hidden">
              <Button variant="secondary" size="sm" onClick={handleResetFilters}>
                Reset Filters
              </Button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto -mx-2 px-2">
            <table className="w-full text-left border-collapse min-w-[680px]">
              <thead>
                <tr className="border-b border-[#E2E3DC] dark:border-[#233442] text-xs font-semibold uppercase tracking-[0.05em] text-[#334155] dark:text-[#A6B5C1]">
                  <th className="py-2.5 pr-4">Date</th>
                  <th className="py-2.5 pr-4">Title</th>
                  <th className="py-2.5 pr-4">Type</th>
                  <th className="py-2.5 pr-4">Category</th>
                  <th className="py-2.5 pr-4">Payment Method</th>
                  <th className="py-2.5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E3DC] dark:divide-[#233442] text-sm">
                {filteredTransactions.map((tx) => {
                  const title = getTransactionTitle(tx);
                  const isIncome = tx.type === 'income';
                  return (
                    <tr
                      key={tx.id}
                      className="hover:bg-[#F5F5F0]/60 dark:hover:bg-[#1A2B37]/60 transition-colors"
                    >
                      <td className="py-3 pr-4 font-mono tabular-nums text-xs text-[#334155] dark:text-[#CAD6E0] whitespace-nowrap">
                        {tx.date}
                      </td>
                      <td className="py-3 pr-4 max-w-[260px]">
                        <p className="font-medium text-[#15232D] dark:text-[#F1F5F8] truncate">
                          {title}
                        </p>
                        {tx.description ? (
                          <p className="text-xs text-[#334155] dark:text-[#A6B5C1] truncate mt-0.5">
                            {tx.description}
                          </p>
                        ) : null}
                      </td>
                      <td className="py-3 pr-4 whitespace-nowrap">
                        <span
                          className={[
                            'inline-block px-2 py-0.5 rounded-[5px] text-xs font-medium',
                            isIncome
                              ? 'bg-[#EEF7F2] text-[#164A31] dark:bg-[#142B22] dark:text-[#A6D9BE]'
                              : 'bg-[#F5F5F0] text-[#334155] dark:bg-[#0F1922] dark:text-[#CAD6E0]',
                          ].join(' ')}
                        >
                          {isIncome ? 'Income' : 'Expense'}
                        </span>
                      </td>
                      <td className="py-3 pr-4 text-xs text-[#334155] dark:text-[#CAD6E0] whitespace-nowrap">
                        {tx.category}
                      </td>
                      <td className="py-3 pr-4 text-xs text-[#334155] dark:text-[#A6B5C1] whitespace-nowrap">
                        {tx.paymentMethod}
                      </td>
                      <td
                        className={[
                          'py-3 text-right font-mono tabular-nums text-sm font-medium whitespace-nowrap',
                          isIncome
                            ? 'text-[#164A31] dark:text-[#A6D9BE]'
                            : 'text-[#15232D] dark:text-[#F1F5F8]',
                        ].join(' ')}
                      >
                        {formatSignedCurrency(tx.amount, tx.type, currency)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Subtle Export Privacy & Formatting Note */}
      <div className="flex items-start gap-2.5 text-xs text-[#334155] dark:text-[#A6B5C1] px-1 print:hidden">
        <ShieldCheck className="w-4 h-4 shrink-0 text-[#164A31] dark:text-[#A6D9BE] mt-0.5" aria-hidden="true" />
        <p>
          Exports are generated on demand strictly for your signed-in account and saved as UTF-8 CSV files with text cells neutralized so spreadsheet apps cannot execute accidental formulas.
        </p>
      </div>
    </div>
  );
}
