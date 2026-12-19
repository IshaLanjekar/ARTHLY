import { useMemo, useState } from 'react';
import { Eye, Pencil, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import { useOutletContext } from 'react-router-dom';
import { AddTransactionModal } from '../components/modals/AddTransactionModal';
import { ConfirmDeleteModal } from '../components/modals/ConfirmDeleteModal';
import { TransactionDetailModal } from '../components/modals/TransactionDetailModal';
import { Button, Card, Input, Select } from '../components/ui';
import { useFinance } from '../context/FinanceContext';
import { usePreferences } from '../context/PreferencesContext';
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from '../data/seedData';
import type {
  Transaction,
  TransactionSortOption,
  TransactionType,
} from '../types/finance';
import {
  calculateSummary,
  filterAndSortTransactions,
  formatCurrency,
  formatSignedCurrency,
  getTransactionTitle,
} from '../utils/finance';

interface LayoutOutletContext {
  openTransactionModal: () => void;
}

export function TransactionsPage() {
  const { preferences } = usePreferences();
  const currency = preferences.currency;
  const { transactions, loading, error, refreshData, deleteTransaction } = useFinance();
  const { openTransactionModal } = useOutletContext<LayoutOutletContext>();

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState<TransactionSortOption>('date-desc');

  const [detailTarget, setDetailTarget] = useState<Transaction | null>(null);
  const [editTarget, setEditTarget] = useState<Transaction | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Transaction | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const categoryOptions = useMemo(() => {
    const base =
      typeFilter === 'income'
        ? [...INCOME_CATEGORIES]
        : typeFilter === 'expense'
          ? [...EXPENSE_CATEGORIES]
          : [...INCOME_CATEGORIES, ...EXPENSE_CATEGORIES];

    const merged = new Set<string>(base);
    for (const tx of transactions) {
      if (tx.category && (typeFilter === 'all' || tx.type === typeFilter)) {
        merged.add(tx.category);
      }
    }

    return [
      { label: 'All Categories', value: 'all' },
      ...Array.from(merged).map((cat) => ({ label: cat, value: cat })),
    ];
  }, [transactions, typeFilter]);

  const filtered = useMemo(
    () =>
      filterAndSortTransactions(transactions, {
        search,
        type: typeFilter,
        category: categoryFilter,
        dateFrom,
        dateTo,
        sortBy,
      }),
    [transactions, search, typeFilter, categoryFilter, dateFrom, dateTo, sortBy],
  );

  const filteredSummary = useMemo(() => calculateSummary(filtered), [filtered]);

  const hasActiveFilters =
    Boolean(search.trim()) ||
    typeFilter !== 'all' ||
    categoryFilter !== 'all' ||
    Boolean(dateFrom) ||
    Boolean(dateTo) ||
    sortBy !== 'date-desc';

  const resetFilters = () => {
    setSearch('');
    setTypeFilter('all');
    setCategoryFilter('all');
    setDateFrom('');
    setDateTo('');
    setSortBy('date-desc');
  };

  const handleConfirmDelete = async (id: string) => {
    setDeleteError(null);
    setDeleting(true);
    try {
      await deleteTransaction(id);
      setDeleteTarget(null);
    } catch (err) {
      setDeleteError(
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : 'Unable to delete transaction right now.',
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#334155] dark:text-[#A6B5C1] mb-1">Income & Expense Ledger</p>
          <h2 className="font-display text-2xl sm:text-[28px] font-semibold tracking-[-0.02em] text-[#15232D] dark:text-[#F1F5F8]">
            Transactions
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-[#ECECE5] dark:bg-[#0F1922] dark:border dark:border-[#233442] rounded-[10px]">
            {(['all', 'income', 'expense'] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => {
                  setTypeFilter(option);
                  setCategoryFilter('all');
                }}
                className={[
                  'px-3.5 py-1.5 text-xs font-medium rounded-[8px] transition-colors cursor-pointer whitespace-nowrap capitalize',
                  typeFilter === option
                    ? 'bg-white text-[#15232D] dark:bg-[#1E3240] dark:text-white shadow-[0_1px_2px_rgba(21,35,45,0.06)]'
                    : 'text-[#334155] hover:text-[#15232D] dark:text-[#CAD6E0] dark:hover:text-[#F1F5F8]',
                ].join(' ')}
              >
                {option === 'all' ? 'All Entries' : option}
              </button>
            ))}
          </div>

          <Button
            size="sm"
            leftIcon={<Plus className="w-4 h-4" aria-hidden="true" />}
            onClick={openTransactionModal}
          >
            Add Transaction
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

      {/* Filtered Ledger Totals Strip */}
      <Card padding="md">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 divide-y sm:divide-y-0 lg:divide-x divide-[#E2E3DC] dark:divide-[#233442]">
          <div>
            <p className="text-xs font-medium text-[#334155] dark:text-[#A6B5C1]">Entries in View</p>
            <p className="mt-1 font-mono tabular-nums text-lg font-semibold text-[#15232D] dark:text-[#F1F5F8]">
              {filtered.length}{' '}
              <span className="text-xs font-normal text-[#334155] dark:text-[#A6B5C1]">of {transactions.length}</span>
            </p>
          </div>
          <div className="lg:pl-5">
            <p className="text-xs font-medium text-[#334155] dark:text-[#A6B5C1]">Total Income</p>
            <p className="mt-1 font-mono tabular-nums text-lg font-semibold text-[#15693F] dark:text-[#8ED0AE]">
              {formatCurrency(filteredSummary.totalIncome, currency)}
            </p>
          </div>
          <div className="pt-3 sm:pt-0 lg:pl-5">
            <p className="text-xs font-medium text-[#334155] dark:text-[#A6B5C1]">Total Expenses</p>
            <p className="mt-1 font-mono tabular-nums text-lg font-semibold text-[#15232D] dark:text-[#F1F5F8]">
              {formatCurrency(filteredSummary.totalExpenses, currency)}
            </p>
          </div>
          <div className="pt-3 sm:pt-0 lg:pl-5">
            <p className="text-xs font-medium text-[#334155] dark:text-[#A6B5C1]">Net Cash Flow</p>
            <p className="mt-1 font-mono tabular-nums text-lg font-semibold text-[#15232D] dark:text-[#F1F5F8]">
              {formatCurrency(filteredSummary.netCashFlow, currency)}
            </p>
          </div>
        </div>
      </Card>

      <Card padding="none">
        {/* Search, Category, Date Range & Sort Toolbar */}
        <div className="p-4 sm:px-6 border-b border-[#E2E3DC] dark:border-[#233442] flex flex-col gap-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-4">
              <Input
                label="Search"
                aria-label="Search transactions"
                placeholder="Search title, category, method, or notes..."
                prefixNode={<Search className="w-4 h-4" aria-hidden="true" />}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <div className="md:col-span-2">
              <Select
                label="Category"
                aria-label="Filter by category"
                value={categoryFilter}
                options={categoryOptions}
                onChange={(e) => setCategoryFilter(e.target.value)}
              />
            </div>

            <div className="md:col-span-2">
              <Input
                label="From Date"
                aria-label="Filter from date"
                type="date"
                className="font-mono tabular-nums"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
              />
            </div>

            <div className="md:col-span-2">
              <Input
                label="To Date"
                aria-label="Filter to date"
                type="date"
                className="font-mono tabular-nums"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
              />
            </div>

            <div className="md:col-span-2">
              <Select
                label="Sort By"
                aria-label="Sort transactions"
                value={sortBy}
                options={[
                  { label: 'Newest first', value: 'date-desc' },
                  { label: 'Oldest first', value: 'date-asc' },
                  { label: 'Highest amount', value: 'amount-desc' },
                  { label: 'Lowest amount', value: 'amount-asc' },
                ]}
                onChange={(e) => setSortBy(e.target.value as TransactionSortOption)}
              />
            </div>
          </div>

          {hasActiveFilters ? (
            <div className="flex items-center justify-between pt-1">
              <p className="text-xs text-[#334155] dark:text-[#A6B5C1] font-mono tabular-nums">
                Showing {filtered.length} matching {filtered.length === 1 ? 'entry' : 'entries'}
              </p>
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#15232D] dark:text-[#C5E3D2] hover:underline cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Reset filters
              </button>
            </div>
          ) : null}
        </div>

        {loading ? (
          <div className="p-8 space-y-3" aria-busy="true">
            <div className="h-10 rounded-[10px] bg-[#ECECE5] dark:bg-[#1E303F] animate-pulse" />
            <div className="h-10 rounded-[10px] bg-[#ECECE5] dark:bg-[#1E303F] animate-pulse" />
            <div className="h-10 rounded-[10px] bg-[#ECECE5] dark:bg-[#1E303F] animate-pulse" />
          </div>
        ) : transactions.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-[#15232D] dark:text-[#F1F5F8]">No transactions recorded yet</p>
            <p className="mt-1 text-xs text-[#334155] dark:text-[#A6B5C1]">
              Record your first income deposit or expense entry to start tracking cash flow.
            </p>
            <div className="mt-4">
              <Button size="sm" onClick={openTransactionModal}>
                Record First Transaction
              </Button>
            </div>
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-[#15232D] dark:text-[#F1F5F8]">No matching transactions</p>
            <p className="mt-1 text-xs text-[#334155] dark:text-[#A6B5C1]">
              Adjust your search, category, or date range filters to view entries.
            </p>
            <div className="mt-4 flex items-center justify-center gap-3">
              <Button variant="secondary" size="sm" onClick={resetFilters}>
                Clear Filters
              </Button>
              <Button size="sm" onClick={openTransactionModal}>
                Add Transaction
              </Button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E3DC] dark:border-[#233442] text-xs font-medium text-[#334155] dark:text-[#A6B5C1]">
                  <th className="py-3 pl-6 pr-3 font-medium">Transaction</th>
                  <th className="py-3 px-3 font-medium hidden sm:table-cell">Category</th>
                  <th className="py-3 px-3 font-medium hidden lg:table-cell">Payment Method</th>
                  <th className="py-3 px-3 font-medium hidden md:table-cell">Type</th>
                  <th className="py-3 px-3 font-medium hidden sm:table-cell">Date</th>
                  <th className="py-3 px-3 font-medium text-right">Amount</th>
                  <th className="py-3 pl-2 pr-6 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E3DC] dark:divide-[#233442]">
                {filtered.map((tx) => {
                  const title = getTransactionTitle(tx);
                  return (
                    <tr key={tx.id} className="hover:bg-[#F5F5F0]/60 dark:hover:bg-[#1A2B37]/60 transition-colors">
                      <td className="py-3.5 pl-6 pr-3 max-w-[260px]">
                        <button
                          type="button"
                          onClick={() => setDetailTarget(tx)}
                          className="text-left group cursor-pointer"
                        >
                          <p className="text-sm font-medium text-[#15232D] dark:text-[#F1F5F8] group-hover:underline">
                            {title}
                          </p>
                          {tx.description ? (
                            <p className="text-xs text-[#334155] dark:text-[#A6B5C1] truncate max-w-[240px]">
                              {tx.description}
                            </p>
                          ) : null}
                          <p className="text-xs text-[#334155] dark:text-[#A6B5C1] sm:hidden mt-0.5">
                            {tx.category} · {tx.paymentMethod} · {tx.date}
                          </p>
                        </button>
                      </td>
                      <td className="py-3.5 px-3 text-xs text-[#334155] dark:text-[#CAD6E0] hidden sm:table-cell whitespace-nowrap">
                        {tx.category}
                      </td>
                      <td className="py-3.5 px-3 text-xs text-[#334155] dark:text-[#A6B5C1] hidden lg:table-cell whitespace-nowrap">
                        {tx.paymentMethod}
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
                          'py-3.5 px-3 font-mono tabular-nums text-sm font-medium text-right whitespace-nowrap',
                          tx.type === 'income'
                            ? 'text-[#15693F] dark:text-[#8ED0AE]'
                            : 'text-[#15232D] dark:text-[#F1F5F8]',
                        ].join(' ')}
                      >
                        {formatSignedCurrency(tx.amount, tx.type, currency)}
                      </td>
                      <td className="py-3.5 pl-2 pr-6 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setDetailTarget(tx)}
                            aria-label={`View details for ${title}`}
                            title="View details"
                            className="inline-flex items-center justify-center w-8 h-8 rounded-[8px] text-[#334155] hover:text-[#15232D] hover:bg-[#ECECE5] dark:text-[#A6B5C1] dark:hover:text-[#F1F5F8] dark:hover:bg-[#1E303F] transition-colors cursor-pointer"
                          >
                            <Eye className="w-4 h-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditTarget(tx)}
                            aria-label={`Edit ${title}`}
                            title="Edit transaction"
                            className="inline-flex items-center justify-center w-8 h-8 rounded-[8px] text-[#334155] hover:text-[#15232D] hover:bg-[#ECECE5] dark:text-[#A6B5C1] dark:hover:text-[#F1F5F8] dark:hover:bg-[#1E303F] transition-colors cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteError(null);
                              setDeleteTarget(tx);
                            }}
                            aria-label={`Delete ${title}`}
                            title="Delete transaction"
                            className="inline-flex items-center justify-center w-8 h-8 rounded-[8px] text-[#334155] hover:text-[#B42318] hover:bg-[#FEF3F2] dark:text-[#A6B5C1] dark:hover:text-[#FCA5A5] dark:hover:bg-[#3A1E21] transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <TransactionDetailModal
        transaction={detailTarget}
        onClose={() => setDetailTarget(null)}
        onEdit={(tx) => setEditTarget(tx)}
        onDelete={(tx) => {
          setDeleteError(null);
          setDeleteTarget(tx);
        }}
      />

      <AddTransactionModal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        transactionToEdit={editTarget}
      />

      <ConfirmDeleteModal
        transaction={deleteTarget}
        deleting={deleting}
        error={deleteError}
        onCancel={() => {
          setDeleteError(null);
          setDeleteTarget(null);
        }}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
