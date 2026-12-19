import { useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle, Pencil, Plus, Trash2 } from 'lucide-react';
import { Button, Card, CardDescription, CardHeader, CardTitle, Input, Modal, Select } from '../components/ui';
import { useFinance } from '../context/FinanceContext';
import { usePreferences } from '../context/PreferencesContext';
import { EXPENSE_CATEGORIES, MONTHLY_BUDGET_CATEGORY } from '../data/seedData';
import type { Budget } from '../types/finance';
import {
  buildBudgetHistory,
  calculateMonthlyBudgetOverview,
  formatCurrency,
  formatMonthPeriodLabel,
  getCurrentMonthKey,
} from '../utils/finance';
import { getCurrencySymbol } from '../utils/preferences';

const CUSTOM_CATEGORY_OPTION = '__custom__';

export function BudgetsPage() {
  const { preferences } = usePreferences();
  const currency = preferences.currency;
  const currencySymbol = getCurrencySymbol(currency);
  const {
    budgets,
    transactions,
    loading,
    error,
    refreshData,
    saveBudget,
    deleteBudget,
  } = useFinance();

  const history = useMemo(
    () => buildBudgetHistory(budgets, transactions),
    [budgets, transactions],
  );

  const defaultMonthKey = history[0]?.monthKey ?? getCurrentMonthKey();
  const [selectedMonthKey, setSelectedMonthKey] = useState<string>(defaultMonthKey);

  // Keep selected month valid or default to latest active month
  const activeMonthKey = selectedMonthKey || defaultMonthKey;

  const overview = useMemo(
    () => calculateMonthlyBudgetOverview(budgets, transactions, activeMonthKey),
    [budgets, transactions, activeMonthKey],
  );

  // Monthly budget modal state
  const [monthlyModalOpen, setMonthlyModalOpen] = useState(false);
  const [monthlyLimit, setMonthlyLimit] = useState('');
  const [monthlyMonthKey, setMonthlyMonthKey] = useState(activeMonthKey);
  const [monthlyError, setMonthlyError] = useState<string | undefined>();
  const [submittingMonthly, setSubmittingMonthly] = useState(false);

  // Category budget modal state
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [editingBudget, setEditingBudget] = useState<Budget | null>(null);
  const [categorySelect, setCategorySelect] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [customCategory, setCustomCategory] = useState('');
  const [categoryLimit, setCategoryLimit] = useState('');
  const [categoryMonthKey, setCategoryMonthKey] = useState(activeMonthKey);
  const [categoryError, setCategoryError] = useState<string | undefined>();
  const [submittingCategory, setSubmittingCategory] = useState(false);

  // Delete confirmation modal state
  const [deleteTarget, setDeleteTarget] = useState<Budget | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const openMonthlyModal = () => {
    setMonthlyMonthKey(activeMonthKey);
    setMonthlyLimit(overview.monthlyBudget ? String(overview.monthlyBudget.limit) : '');
    setMonthlyError(undefined);
    setMonthlyModalOpen(true);
  };

  const openCategoryCreateModal = () => {
    setEditingBudget(null);
    setCategorySelect(EXPENSE_CATEGORIES[0]);
    setCustomCategory('');
    setCategoryLimit('');
    setCategoryMonthKey(activeMonthKey);
    setCategoryError(undefined);
    setCategoryModalOpen(true);
  };

  const openCategoryEditModal = (budget: Budget) => {
    setEditingBudget(budget);
    const isPreset = EXPENSE_CATEGORIES.includes(budget.category as never);
    setCategorySelect(isPreset ? budget.category : CUSTOM_CATEGORY_OPTION);
    setCustomCategory(isPreset ? '' : budget.category);
    setCategoryLimit(String(budget.limit));
    setCategoryMonthKey(budget.monthKey ?? activeMonthKey);
    setCategoryError(undefined);
    setCategoryModalOpen(true);
  };

  const resolvedCategoryName =
    categorySelect === CUSTOM_CATEGORY_OPTION ? customCategory.trim() : categorySelect;

  const existingDuplicateMatch = useMemo(() => {
    if (editingBudget || !resolvedCategoryName) return null;
    return (
      overview.categoryBudgets.find(
        (item) =>
          item.budget.category.trim().toLowerCase() === resolvedCategoryName.toLowerCase() &&
          (item.budget.monthKey ?? activeMonthKey) === categoryMonthKey,
      )?.budget ?? null
    );
  }, [editingBudget, resolvedCategoryName, overview.categoryBudgets, categoryMonthKey, activeMonthKey]);

  const handleSaveMonthly = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const numeric = Number(monthlyLimit);
    if (!monthlyLimit.trim() || !Number.isFinite(numeric) || numeric <= 0) {
      setMonthlyError('Enter a monthly budget limit greater than zero.');
      return;
    }

    setSubmittingMonthly(true);
    try {
      await saveBudget(
        {
          kind: 'monthly',
          category: MONTHLY_BUDGET_CATEGORY,
          limit: Math.round(numeric * 100) / 100,
          monthKey: monthlyMonthKey,
        },
        overview.monthlyBudget?.monthKey === monthlyMonthKey ? overview.monthlyBudget.id : undefined,
      );
      setSelectedMonthKey(monthlyMonthKey);
      setMonthlyModalOpen(false);
    } catch (err) {
      setMonthlyError(
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : 'Unable to save monthly budget right now.',
      );
    } finally {
      setSubmittingMonthly(false);
    }
  };

  const handleSaveCategory = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!resolvedCategoryName) {
      setCategoryError('Enter or select a valid category.');
      return;
    }

    const numeric = Number(categoryLimit);
    if (!categoryLimit.trim() || !Number.isFinite(numeric) || numeric <= 0) {
      setCategoryError('Enter a category spending limit greater than zero.');
      return;
    }

    setSubmittingCategory(true);
    try {
      await saveBudget(
        {
          kind: 'category',
          category: editingBudget ? editingBudget.category : resolvedCategoryName,
          limit: Math.round(numeric * 100) / 100,
          monthKey: categoryMonthKey,
        },
        editingBudget?.id,
      );
      setSelectedMonthKey(categoryMonthKey);
      setCategoryModalOpen(false);
    } catch (err) {
      setCategoryError(
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : 'Unable to save category budget right now.',
      );
    } finally {
      setSubmittingCategory(false);
    }
  };

  const handleConfirmDelete = async (id: string) => {
    setDeleteError(null);
    setDeleting(true);
    try {
      await deleteBudget(id);
      setDeleteTarget(null);
    } catch (err) {
      setDeleteError(
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : 'Unable to delete budget right now.',
      );
    } finally {
      setDeleting(false);
    }
  };

  const monthlyBarColor =
    overview.status === 'over-budget'
      ? 'bg-[#B42318]'
      : overview.status === 'near-limit'
        ? 'bg-[#D6B77A]'
        : 'bg-[#C5E3D2]';

  return (
    <div className="flex flex-col gap-6">
      {/* Header & Month Selector */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#334155] dark:text-[#A6B5C1] mb-1">
            {overview.periodLabel} · Expense Controls
          </p>
          <h2 className="font-display text-2xl sm:text-[28px] font-semibold tracking-[-0.02em] text-[#15232D] dark:text-[#F1F5F8]">
            Budgets
          </h2>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div className="w-44">
            <Input
              label="Active Month"
              type="month"
              aria-label="Select budget month"
              className="font-mono tabular-nums"
              value={activeMonthKey}
              onChange={(e) => {
                if (e.target.value) setSelectedMonthKey(e.target.value);
              }}
            />
          </div>

          <Button variant="secondary" onClick={openMonthlyModal}>
            {overview.monthlyBudget ? 'Edit Monthly Budget' : 'Set Monthly Budget'}
          </Button>

          <Button
            leftIcon={<Plus className="w-4 h-4" aria-hidden="true" />}
            onClick={openCategoryCreateModal}
          >
            Add Category Budget
          </Button>
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          className="rounded-[14px] border border-[#FECACA] bg-[#FEF2F2] dark:border-[#5D2A2D] dark:bg-[#2E181A] px-4 py-3 flex items-center justify-between gap-3 text-xs text-[#991B1B] dark:text-[#FCA5A5]"
        >
          <span>{error}</span>
          <Button variant="secondary" size="sm" onClick={() => void refreshData()}>
            Retry
          </Button>
        </div>
      ) : null}

      {/* 1. Monthly Spending Budget Overview */}
      <Card tone="navy" padding="md">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex-1">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-[#CAD6E0]">
                  {overview.hasMonthlyCap
                    ? `Monthly Spending Budget (${overview.periodLabel})`
                    : `Category Budget Summary (${overview.periodLabel})`}
                </p>
                <p className="mt-1 text-[13px] text-[#C4D2DC] leading-relaxed">
                  Calculated strictly from actual expense transactions in {overview.periodLabel}.
                </p>
              </div>
              {overview.monthlyBudget ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={openMonthlyModal}
                    className="text-xs font-medium text-[#C5E3D2] hover:underline cursor-pointer"
                  >
                    Edit limit
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteError(null);
                      setDeleteTarget(overview.monthlyBudget);
                    }}
                    className="text-xs font-medium text-[#CAD6E0] hover:text-white cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              ) : null}
            </div>

            <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div>
                <p className="text-xs text-[#CAD6E0]">Total Budget</p>
                <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-white">
                  {overview.totalBudget > 0 ? formatCurrency(overview.totalBudget, currency) : 'Not set'}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#CAD6E0]">Amount Spent</p>
                <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-white">
                  {formatCurrency(overview.totalSpent, currency)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#CAD6E0]">
                  {overview.remaining >= 0 ? 'Remaining Budget' : 'Exceeded By'}
                </p>
                <p
                  className={[
                    'mt-1 font-mono tabular-nums text-xl font-semibold',
                    overview.remaining < 0 ? 'text-[#FCA5A5]' : 'text-[#C5E3D2]',
                  ].join(' ')}
                >
                  {overview.totalBudget > 0
                    ? formatCurrency(Math.abs(overview.remaining), currency)
                    : formatCurrency(0, currency)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#CAD6E0]">Percentage Used</p>
                <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-white">
                  {overview.exactPercentage}%
                </p>
              </div>
            </div>

            <div className="mt-5">
              <div className="h-2.5 rounded-full bg-white/15 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${monthlyBarColor}`}
                  style={{ width: `${overview.barPercentage}%` }}
                />
              </div>
              {overview.hasMonthlyCap && overview.allocatedCategoryTotal > 0 ? (
                <p className="mt-2 text-xs font-mono tabular-nums text-[#CAD6E0]">
                  Category caps allocated: {formatCurrency(overview.allocatedCategoryTotal, currency)} across{' '}
                  {overview.categoryBudgets.length}{' '}
                  {overview.categoryBudgets.length === 1 ? 'category' : 'categories'}
                </p>
              ) : null}
            </div>
          </div>
        </div>
      </Card>

      {/* 2. Alerts & Top Spending Categories */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <Card padding="md" className="lg:col-span-6">
          <CardHeader>
            <div>
              <CardTitle>Spending Alerts</CardTitle>
              <CardDescription>
                Automatic warnings at 80% utilization and exceeded limits
              </CardDescription>
            </div>
          </CardHeader>

          {loading ? (
            <div className="space-y-3" aria-busy="true">
              <div className="h-12 rounded-[10px] bg-[#ECECE5] dark:bg-[#1E303F] animate-pulse" />
              <div className="h-12 rounded-[10px] bg-[#ECECE5] dark:bg-[#1E303F] animate-pulse" />
            </div>
          ) : overview.alerts.length === 0 ? (
            <div className="rounded-[12px] border border-[#E2E3DC] bg-[#F5F5F0] dark:border-[#233442] dark:bg-[#0F1922] px-4 py-4">
              <p className="text-sm font-medium text-[#164A31] dark:text-[#A6D9BE]">All budgets within threshold</p>
              <p className="mt-1 text-xs text-[#334155] dark:text-[#CAD6E0]">
                No budgets in {overview.periodLabel} have reached 80% utilization or exceeded their limit.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {overview.alerts.map((alert) => {
                const isExceeded = alert.severity === 'exceeded';
                return (
                  <div
                    key={alert.id}
                    className={[
                      'rounded-[12px] border px-4 py-3 flex items-start justify-between gap-3',
                      isExceeded
                        ? 'border-[#FECACA] bg-[#FEF2F2] dark:border-[#5D2A2D] dark:bg-[#2E181A]'
                        : 'border-[#E7D8B6] bg-[#FAF6EC] dark:border-[#4B3D22] dark:bg-[#2A2315]',
                    ].join(' ')}
                  >
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle
                        className={[
                          'w-4 h-4 mt-0.5 shrink-0',
                          isExceeded
                            ? 'text-[#B42318] dark:text-[#FCA5A5]'
                            : 'text-[#6D4F18] dark:text-[#E5C98E]',
                        ].join(' ')}
                        aria-hidden="true"
                      />
                      <div>
                        <p
                          className={[
                            'text-xs font-semibold',
                            isExceeded
                              ? 'text-[#991B1B] dark:text-[#FCA5A5]'
                              : 'text-[#6D4F18] dark:text-[#E5C98E]',
                          ].join(' ')}
                        >
                          {alert.category} —{' '}
                          {isExceeded
                            ? `Exceeded by ${formatCurrency(Math.abs(alert.remaining), currency)}`
                            : `${alert.exactPercentage}% used (80%+ threshold)`}
                        </p>
                        <p className="mt-0.5 text-xs font-mono tabular-nums text-[#334155] dark:text-[#CAD6E0]">
                          {formatCurrency(alert.spent, currency)} spent of {formatCurrency(alert.limit, currency)} limit
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Card padding="md" className="lg:col-span-6">
          <CardHeader>
            <div>
              <CardTitle>Highest Spending Categories</CardTitle>
              <CardDescription>
                Categories consuming the most money in {overview.periodLabel}
              </CardDescription>
            </div>
          </CardHeader>

          {loading ? (
            <div className="space-y-3" aria-busy="true">
              <div className="h-10 rounded-[10px] bg-[#ECECE5] dark:bg-[#1E303F] animate-pulse" />
              <div className="h-10 rounded-[10px] bg-[#ECECE5] dark:bg-[#1E303F] animate-pulse" />
            </div>
          ) : overview.topCategories.length === 0 ? (
            <div className="rounded-[12px] border border-[#E2E3DC] bg-[#F5F5F0] dark:border-[#233442] dark:bg-[#0F1922] px-4 py-4">
              <p className="text-sm font-medium text-[#15232D] dark:text-[#F1F5F8]">No expenses in {overview.periodLabel}</p>
              <p className="mt-1 text-xs text-[#334155] dark:text-[#A6B5C1]">
                Expense transactions recorded in this month will appear ranked here automatically.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#E2E3DC] dark:divide-[#233442]">
              {overview.topCategories.slice(0, 5).map((item, idx) => {
                const matchedBudget = overview.categoryBudgets.find(
                  (b) => b.budget.category.toLowerCase() === item.category.toLowerCase(),
                );
                return (
                  <li
                    key={item.category}
                    className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-mono tabular-nums text-[#334155] dark:text-[#A6B5C1] w-4">
                        {idx + 1}.
                      </span>
                      <span className="font-medium text-[#15232D] dark:text-[#F1F5F8] truncate">{item.category}</span>
                      {matchedBudget ? (
                        <span className="text-xs font-mono tabular-nums text-[#334155] dark:text-[#A6B5C1]">
                          ({matchedBudget.progress.exactPercentage}% of cap)
                        </span>
                      ) : null}
                    </div>
                    <div className="flex items-baseline gap-3 shrink-0 font-mono tabular-nums">
                      <span className="text-[#334155] dark:text-[#A6B5C1]">{item.percentage}%</span>
                      <span className="font-semibold text-[#15232D] dark:text-[#F1F5F8]">
                        {formatCurrency(item.amount, currency)}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      {/* 3. Category-wise Budgets Grid */}
      <section aria-label="Category budgets" className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-lg font-semibold text-[#15232D] dark:text-[#F1F5F8]">
            Category Limits ({overview.periodLabel})
          </h3>
          <span className="text-xs font-mono tabular-nums text-[#334155] dark:text-[#A6B5C1]">
            {overview.categoryBudgets.length}{' '}
            {overview.categoryBudgets.length === 1 ? 'category' : 'categories'}
          </span>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4" aria-busy="true">
            <div className="h-44 rounded-[16px] bg-[#ECECE5] dark:bg-[#1E303F] animate-pulse" />
            <div className="h-44 rounded-[16px] bg-[#ECECE5] dark:bg-[#1E303F] animate-pulse" />
            <div className="h-44 rounded-[16px] bg-[#ECECE5] dark:bg-[#1E303F] animate-pulse" />
          </div>
        ) : overview.categoryBudgets.length === 0 ? (
          <Card padding="lg" className="text-center">
            <p className="text-sm font-medium text-[#15232D] dark:text-[#F1F5F8]">
              No category budgets set for {overview.periodLabel}
            </p>
            <p className="mt-1 text-xs text-[#334155] dark:text-[#A6B5C1]">
              Set limits for Food, Shopping, Travel, Education, Entertainment, Healthcare, or other categories.
            </p>
            <div className="mt-4">
              <Button size="sm" onClick={openCategoryCreateModal}>
                Add Category Budget
              </Button>
            </div>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {overview.categoryBudgets.map(({ budget, progress }) => {
              const barColor =
                progress.status === 'over-budget'
                  ? 'bg-[#B42318] dark:bg-[#F97066]'
                  : progress.status === 'near-limit'
                    ? 'bg-[#D6B77A]'
                    : 'bg-[#15232D] dark:bg-[#C5E3D2]';
              const statusText =
                progress.status === 'over-budget'
                  ? 'Over budget'
                  : progress.status === 'near-limit'
                    ? 'Near limit (80%+)'
                    : 'On track';
              const statusTextColor =
                progress.status === 'over-budget'
                  ? 'text-[#B42318] dark:text-[#FCA5A5]'
                  : progress.status === 'near-limit'
                    ? 'text-[#6D4F18] dark:text-[#E5C98E]'
                    : 'text-[#164A31] dark:text-[#A6D9BE]';

              return (
                <Card key={budget.id} padding="md">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h4 className="font-display text-base font-semibold text-[#15232D] dark:text-[#F1F5F8]">
                        {budget.category}
                      </h4>
                      <p className={`text-xs font-medium mt-0.5 ${statusTextColor}`}>
                        {statusText}
                      </p>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openCategoryEditModal(budget)}
                        aria-label={`Edit ${budget.category} budget`}
                        title="Edit budget"
                        className="inline-flex items-center justify-center w-8 h-8 rounded-[8px] text-[#334155] hover:text-[#15232D] hover:bg-[#ECECE5] dark:text-[#A6B5C1] dark:hover:text-[#F1F5F8] dark:hover:bg-[#1E303F] transition-colors cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteError(null);
                          setDeleteTarget(budget);
                        }}
                        aria-label={`Delete ${budget.category} budget`}
                        title="Delete budget"
                        className="inline-flex items-center justify-center w-8 h-8 rounded-[8px] text-[#334155] hover:text-[#B42318] hover:bg-[#FEF3F2] dark:text-[#A6B5C1] dark:hover:text-[#FCA5A5] dark:hover:bg-[#3A1E21] transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-4">
                    <div className="flex items-baseline justify-between text-sm">
                      <span className="font-mono tabular-nums font-semibold text-[#15232D] dark:text-[#F1F5F8]">
                        {formatCurrency(progress.spent, currency)}
                      </span>
                      <span className="font-mono tabular-nums text-xs text-[#334155] dark:text-[#A6B5C1]">
                        of {formatCurrency(budget.limit, currency)} ({progress.exactPercentage}%)
                      </span>
                    </div>

                    <div className="mt-2 h-2.5 rounded-full bg-[#ECECE5] dark:bg-[#1E303F] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${barColor}`}
                        style={{ width: `${progress.percentage}%` }}
                      />
                    </div>

                    <div className="mt-3 pt-3 border-t border-[#E2E3DC] dark:border-[#233442] flex items-center justify-between text-xs text-[#334155] dark:text-[#CAD6E0]">
                      <span>{progress.remaining >= 0 ? 'Remaining' : 'Exceeded by'}</span>
                      <span
                        className={[
                          'font-mono tabular-nums font-medium',
                          progress.remaining < 0
                            ? 'text-[#B42318] dark:text-[#FCA5A5]'
                            : 'text-[#15232D] dark:text-[#F1F5F8]',
                        ].join(' ')}
                      >
                        {formatCurrency(Math.abs(progress.remaining), currency)}
                      </span>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {/* 4. Budget History */}
      <Card padding="none">
        <div className="px-6 pt-5 pb-4 border-b border-[#E2E3DC] dark:border-[#233442]">
          <CardTitle>Budget History</CardTitle>
          <p className="text-xs text-[#334155] dark:text-[#A6B5C1] mt-0.5">
            Monthly budgets compared with actual expenses across active and past months
          </p>
        </div>

        {loading ? (
          <div className="p-6 space-y-3" aria-busy="true">
            <div className="h-10 rounded-[10px] bg-[#ECECE5] dark:bg-[#1E303F] animate-pulse" />
            <div className="h-10 rounded-[10px] bg-[#ECECE5] dark:bg-[#1E303F] animate-pulse" />
          </div>
        ) : history.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-medium text-[#15232D] dark:text-[#F1F5F8]">No monthly budget history yet</p>
            <p className="mt-1 text-xs text-[#334155] dark:text-[#A6B5C1]">
              Set a monthly budget or record expenses to build historical comparisons.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E3DC] dark:border-[#233442] text-xs font-medium text-[#334155] dark:text-[#A6B5C1]">
                  <th className="py-3 pl-6 pr-3 font-medium">Month</th>
                  <th className="py-3 px-3 font-medium text-right">Budget</th>
                  <th className="py-3 px-3 font-medium text-right">Actual Spent</th>
                  <th className="py-3 px-3 font-medium text-right hidden sm:table-cell">Remaining</th>
                  <th className="py-3 px-3 font-medium text-right hidden md:table-cell">Used</th>
                  <th className="py-3 px-3 font-medium hidden sm:table-cell">Status</th>
                  <th className="py-3 pl-3 pr-6 font-medium text-right">View</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E3DC] dark:divide-[#233442]">
                {history.map((row) => {
                  const isActive = row.monthKey === activeMonthKey;
                  const statusLabel =
                    row.status === 'over-budget'
                      ? 'Exceeded'
                      : row.status === 'near-limit'
                        ? 'Near limit'
                        : row.status === 'on-track'
                          ? 'On track'
                          : 'No budget';
                  const statusColor =
                    row.status === 'over-budget'
                      ? 'text-[#B42318] dark:text-[#FCA5A5]'
                      : row.status === 'near-limit'
                        ? 'text-[#6D4F18] dark:text-[#E5C98E]'
                        : row.status === 'on-track'
                          ? 'text-[#164A31] dark:text-[#A6D9BE]'
                          : 'text-[#334155] dark:text-[#A6B5C1]';

                  return (
                    <tr
                      key={row.monthKey}
                      className={
                        isActive
                          ? 'bg-[#F5F5F0]/80 dark:bg-[#1A2B37]/80'
                          : 'hover:bg-[#F5F5F0]/50 dark:hover:bg-[#1A2B37]/40 transition-colors'
                      }
                    >
                      <td className="py-3.5 pl-6 pr-3 text-sm font-medium text-[#15232D] dark:text-[#F1F5F8] whitespace-nowrap">
                        {row.periodLabel}
                      </td>
                      <td className="py-3.5 px-3 font-mono tabular-nums text-sm text-right text-[#15232D] dark:text-[#F1F5F8] whitespace-nowrap">
                        {row.totalBudget > 0 ? formatCurrency(row.totalBudget, currency) : '—'}
                      </td>
                      <td className="py-3.5 px-3 font-mono tabular-nums text-sm text-right text-[#15232D] dark:text-[#F1F5F8] whitespace-nowrap">
                        {formatCurrency(row.totalSpent, currency)}
                      </td>
                      <td
                        className={[
                          'py-3.5 px-3 font-mono tabular-nums text-sm text-right hidden sm:table-cell whitespace-nowrap',
                          row.totalBudget > 0 && row.remaining < 0
                            ? 'text-[#B42318] dark:text-[#FCA5A5]'
                            : 'text-[#334155] dark:text-[#CAD6E0]',
                        ].join(' ')}
                      >
                        {row.totalBudget > 0 ? formatCurrency(row.remaining, currency) : '—'}
                      </td>
                      <td className="py-3.5 px-3 font-mono tabular-nums text-xs text-right text-[#334155] dark:text-[#A6B5C1] hidden md:table-cell whitespace-nowrap">
                        {row.totalBudget > 0 ? `${row.exactPercentage}%` : '—'}
                      </td>
                      <td className={`py-3.5 px-3 text-xs font-medium hidden sm:table-cell whitespace-nowrap ${statusColor}`}>
                        {statusLabel}
                      </td>
                      <td className="py-3.5 pl-3 pr-6 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSelectedMonthKey(row.monthKey)}
                          className={[
                            'text-xs font-medium cursor-pointer',
                            isActive
                              ? 'text-[#164A31] dark:text-[#A6D9BE]'
                              : 'text-[#15232D] dark:text-[#C5E3D2] hover:underline',
                          ].join(' ')}
                        >
                          {isActive ? 'Selected' : 'Inspect'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Monthly Budget Modal */}
      <Modal
        open={monthlyModalOpen}
        onClose={() => {
          setMonthlyError(undefined);
          setMonthlyModalOpen(false);
        }}
        title={overview.monthlyBudget ? 'Edit Monthly Budget' : 'Set Monthly Budget'}
        description="Define an overall monthly spending ceiling across all expense categories."
        size="sm"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setMonthlyModalOpen(false)}
              disabled={submittingMonthly}
            >
              Cancel
            </Button>
            <Button type="submit" form="monthly-budget-form" disabled={submittingMonthly}>
              {submittingMonthly ? 'Saving...' : 'Save Monthly Budget'}
            </Button>
          </>
        }
      >
        <form id="monthly-budget-form" onSubmit={handleSaveMonthly} className="flex flex-col gap-4" noValidate>
          <Input
            label="Month"
            type="month"
            className="font-mono tabular-nums"
            value={monthlyMonthKey}
            onChange={(e) => setMonthlyMonthKey(e.target.value)}
          />
          <Input
            label="Monthly Spending Limit"
            type="number"
            min="0.01"
            step="10"
            placeholder="3500.00"
            prefixNode={currencySymbol}
            className="font-mono tabular-nums"
            value={monthlyLimit}
            error={monthlyError}
            onChange={(e) => {
              setMonthlyLimit(e.target.value);
              if (monthlyError) setMonthlyError(undefined);
            }}
          />
        </form>
      </Modal>

      {/* Category Budget Modal */}
      <Modal
        open={categoryModalOpen}
        onClose={() => {
          setCategoryError(undefined);
          setCategoryModalOpen(false);
        }}
        title={editingBudget ? `Edit ${editingBudget.category} Budget` : 'Set Category Budget'}
        description={
          editingBudget
            ? `Adjust the spending limit for ${editingBudget.category} (${formatMonthPeriodLabel(categoryMonthKey)}).`
            : 'Assign a monthly spending limit for an expense category.'
        }
        size="sm"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setCategoryModalOpen(false)}
              disabled={submittingCategory}
            >
              Cancel
            </Button>
            <Button type="submit" form="category-budget-form" disabled={submittingCategory}>
              {submittingCategory ? 'Saving...' : 'Save Category Budget'}
            </Button>
          </>
        }
      >
        <form id="category-budget-form" onSubmit={handleSaveCategory} className="flex flex-col gap-4" noValidate>
          <Input
            label="Month"
            type="month"
            className="font-mono tabular-nums"
            value={categoryMonthKey}
            onChange={(e) => setCategoryMonthKey(e.target.value)}
          />

          {editingBudget ? (
            <Input label="Category" value={editingBudget.category} disabled />
          ) : (
            <>
              <Select
                label="Category"
                value={categorySelect}
                onChange={(e) => setCategorySelect(e.target.value)}
                options={[
                  ...EXPENSE_CATEGORIES.map((c) => ({ label: c, value: c })),
                  { label: 'Custom category...', value: CUSTOM_CATEGORY_OPTION },
                ]}
              />

              {categorySelect === CUSTOM_CATEGORY_OPTION ? (
                <Input
                  label="Custom Category Name"
                  placeholder="e.g., Fitness or Subscriptions"
                  value={customCategory}
                  onChange={(e) => setCustomCategory(e.target.value)}
                />
              ) : null}
            </>
          )}

          {existingDuplicateMatch ? (
            <p className="text-xs text-[#6D4F18] dark:text-[#E5C98E]">
              An active budget for {existingDuplicateMatch.category} in{' '}
              {formatMonthPeriodLabel(categoryMonthKey)} already exists ({formatCurrency(existingDuplicateMatch.limit, currency)}). Saving updates it without creating a duplicate.
            </p>
          ) : null}

          <Input
            label="Category Limit"
            type="number"
            min="0.01"
            step="10"
            placeholder="500.00"
            prefixNode={currencySymbol}
            className="font-mono tabular-nums"
            value={categoryLimit}
            error={categoryError}
            onChange={(e) => {
              setCategoryLimit(e.target.value);
              if (categoryError) setCategoryError(undefined);
            }}
          />
        </form>
      </Modal>

      {/* Confirm Delete Budget Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (!deleting) {
            setDeleteError(null);
            setDeleteTarget(null);
          }
        }}
        title="Delete Budget"
        description="Are you sure you want to remove this budget limit? Underlying transactions are not affected."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteTarget(null)} disabled={deleting}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={deleting}
              onClick={() => deleteTarget && void handleConfirmDelete(deleteTarget.id)}
            >
              {deleting ? 'Deleting...' : 'Delete Budget'}
            </Button>
          </>
        }
      >
        {deleteTarget ? (
          <div className="flex flex-col gap-3">
            {deleteError ? (
              <div
                role="alert"
                className="rounded-[10px] border border-[#FECACA] bg-[#FEF2F2] dark:border-[#5D2A2D] dark:bg-[#2E181A] px-3.5 py-2.5 text-xs text-[#991B1B] dark:text-[#FCA5A5]"
              >
                {deleteError}
              </div>
            ) : null}
            <div className="rounded-[12px] border border-[#E2E3DC] bg-[#F5F5F0] dark:border-[#233442] dark:bg-[#0F1922] p-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-[#15232D] dark:text-[#F1F5F8]">{deleteTarget.category}</p>
                <p className="text-xs text-[#334155] dark:text-[#A6B5C1]">{deleteTarget.period}</p>
              </div>
              <p className="font-mono tabular-nums text-sm font-semibold text-[#15232D] dark:text-[#F1F5F8]">
                {formatCurrency(deleteTarget.limit, currency)}
              </p>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
