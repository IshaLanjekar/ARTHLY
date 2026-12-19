import { useEffect, useState, type FormEvent } from 'react';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  PAYMENT_METHODS,
} from '../../data/seedData';
import { useFinance } from '../../context/FinanceContext';
import { usePreferences } from '../../context/PreferencesContext';
import type { Transaction, TransactionFormInput, TransactionType } from '../../types/finance';
import { validateTransactionInput } from '../../utils/finance';
import { getCurrencySymbol } from '../../utils/preferences';
import { Button, Input, Modal, Select } from '../ui';

export interface AddTransactionModalProps {
  open: boolean;
  onClose: () => void;
  transactionToEdit?: Transaction | null;
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function buildInitialForm(tx?: Transaction | null): TransactionFormInput {
  if (tx) {
    return {
      title: tx.title,
      amount: String(tx.amount),
      type: tx.type,
      category: tx.category,
      date: tx.date,
      paymentMethod: tx.paymentMethod,
      description: tx.description ?? '',
    };
  }
  return {
    title: '',
    amount: '',
    type: 'expense',
    category: EXPENSE_CATEGORIES[0],
    date: getTodayIso(),
    paymentMethod: PAYMENT_METHODS[0],
    description: '',
  };
}

export function AddTransactionModal({
  open,
  onClose,
  transactionToEdit = null,
}: AddTransactionModalProps) {
  const { addTransaction, updateTransaction } = useFinance();
  const { preferences } = usePreferences();
  const currencySymbol = getCurrencySymbol(preferences.currency);
  const [form, setForm] = useState<TransactionFormInput>(() => buildInitialForm(transactionToEdit));
  const [errors, setErrors] = useState<Partial<Record<keyof TransactionFormInput, string>>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const isEditing = Boolean(transactionToEdit);

  useEffect(() => {
    if (open) {
      setForm(buildInitialForm(transactionToEdit));
      setErrors({});
      setSubmitError(null);
    }
  }, [open, transactionToEdit]);

  const resetAndClose = () => {
    setForm(buildInitialForm(null));
    setErrors({});
    setSubmitError(null);
    onClose();
  };

  const baseCategories =
    form.type === 'income' ? [...INCOME_CATEGORIES] : [...EXPENSE_CATEGORIES];
  const categoryOptions =
    form.category && !baseCategories.includes(form.category as never)
      ? [form.category, ...baseCategories]
      : baseCategories;

  const paymentMethodOptions =
    form.paymentMethod && !PAYMENT_METHODS.includes(form.paymentMethod as never)
      ? [form.paymentMethod, ...PAYMENT_METHODS]
      : [...PAYMENT_METHODS];

  const handleTypeChange = (type: TransactionType) => {
    const allowed = type === 'income' ? [...INCOME_CATEGORIES] : [...EXPENSE_CATEGORIES];
    setForm((prev) => ({
      ...prev,
      type,
      category: allowed.includes(prev.category as never) ? prev.category : allowed[0],
    }));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError(null);

    const validation = validateTransactionInput(form);
    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }

    const payload = {
      title: form.title.trim(),
      amount: Math.round(Number(form.amount) * 100) / 100,
      type: form.type,
      category: form.category.trim(),
      date: form.date.trim(),
      paymentMethod: form.paymentMethod.trim(),
      description: form.description.trim(),
    };

    setSubmitting(true);
    try {
      if (transactionToEdit) {
        await updateTransaction(transactionToEdit.id, payload);
      } else {
        await addTransaction(payload);
      }
      resetAndClose();
    } catch (err) {
      setSubmitError(
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : 'Unable to save transaction. Verify your email and try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={resetAndClose}
      title={isEditing ? 'Edit Transaction' : 'Record Transaction'}
      description={
        isEditing
          ? 'Update the details for this income or expense ledger entry.'
          : 'Add an income deposit or expense entry to your Arthly ledger.'
      }
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={resetAndClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" form="add-transaction-form" variant="primary" disabled={submitting}>
            {submitting
              ? isEditing
                ? 'Saving Changes...'
                : 'Saving...'
              : isEditing
                ? 'Save Changes'
                : 'Save Transaction'}
          </Button>
        </>
      }
    >
      <form id="add-transaction-form" onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        {submitError ? (
          <div
            role="alert"
            className="rounded-[10px] border border-[#FECACA] bg-[#FEF2F2] dark:border-[#5D2A2D] dark:bg-[#2E181A] px-3.5 py-2.5 text-xs text-[#991B1B] dark:text-[#FCA5A5]"
          >
            {submitError}
          </div>
        ) : null}

        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-[#15232D] dark:text-[#E5EDF2]">Transaction Type</span>
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#F5F5F0] border border-[#E2E3DC] dark:bg-[#0F1922] dark:border-[#233442] rounded-[10px]">
            <button
              type="button"
              onClick={() => handleTypeChange('expense')}
              className={[
                'min-h-[38px] rounded-[8px] text-sm font-medium transition-colors cursor-pointer',
                form.type === 'expense'
                  ? 'bg-white text-[#15232D] dark:bg-[#1A2B37] dark:text-[#F1F5F8] shadow-[0_1px_2px_rgba(21,35,45,0.06)]'
                  : 'text-[#334155] hover:text-[#15232D] dark:text-[#CAD6E0] dark:hover:text-[#F1F5F8]',
              ].join(' ')}
            >
              Expense
            </button>
            <button
              type="button"
              onClick={() => handleTypeChange('income')}
              className={[
                'min-h-[38px] rounded-[8px] text-sm font-medium transition-colors cursor-pointer',
                form.type === 'income'
                  ? 'bg-[#C5E3D2] text-[#164A31] dark:bg-[#18382B] dark:text-[#A6D9BE] shadow-[0_1px_2px_rgba(21,35,45,0.06)]'
                  : 'text-[#334155] hover:text-[#15232D] dark:text-[#CAD6E0] dark:hover:text-[#F1F5F8]',
              ].join(' ')}
            >
              Income
            </button>
          </div>
        </div>

        <Input
          label="Transaction Title"
          name="title"
          placeholder={form.type === 'income' ? 'e.g., Monthly Salary' : 'e.g., Whole Foods Market'}
          value={form.title}
          error={errors.title}
          onChange={(e) => {
            setForm((prev) => ({ ...prev, title: e.target.value }));
            if (errors.title) setErrors((prev) => ({ ...prev, title: undefined }));
          }}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input
            label="Amount"
            name="amount"
            type="number"
            step="0.01"
            min="0.01"
            placeholder="0.00"
            prefixNode={currencySymbol}
            className="font-mono tabular-nums"
            value={form.amount}
            error={errors.amount}
            onChange={(e) => {
              setForm((prev) => ({ ...prev, amount: e.target.value }));
              if (errors.amount) setErrors((prev) => ({ ...prev, amount: undefined }));
            }}
          />

          <Input
            label="Transaction Date"
            name="date"
            type="date"
            className="font-mono tabular-nums"
            value={form.date}
            error={errors.date}
            onChange={(e) => {
              setForm((prev) => ({ ...prev, date: e.target.value }));
              if (errors.date) setErrors((prev) => ({ ...prev, date: undefined }));
            }}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Select
            label="Category"
            name="category"
            value={form.category}
            error={errors.category}
            options={categoryOptions.map((category) => ({
              label: category,
              value: category,
            }))}
            onChange={(e) => {
              setForm((prev) => ({ ...prev, category: e.target.value }));
              if (errors.category) setErrors((prev) => ({ ...prev, category: undefined }));
            }}
          />

          <Select
            label="Payment Method"
            name="paymentMethod"
            value={form.paymentMethod}
            error={errors.paymentMethod}
            options={paymentMethodOptions.map((method) => ({
              label: method,
              value: method,
            }))}
            onChange={(e) => {
              setForm((prev) => ({ ...prev, paymentMethod: e.target.value }));
              if (errors.paymentMethod) setErrors((prev) => ({ ...prev, paymentMethod: undefined }));
            }}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="transaction-description" className="text-sm font-medium text-[#15232D] dark:text-[#E5EDF2]">
              Description <span className="text-xs font-normal text-[#334155] dark:text-[#A6B5C1]">(optional)</span>
            </label>
            <span className="text-xs font-mono tabular-nums text-[#334155] dark:text-[#A6B5C1]">
              {form.description.length}/500
            </span>
          </div>
          <textarea
            id="transaction-description"
            name="description"
            rows={3}
            maxLength={500}
            placeholder="Optional notes, invoice reference, or context..."
            value={form.description}
            onChange={(e) => {
              setForm((prev) => ({ ...prev, description: e.target.value }));
              if (errors.description) setErrors((prev) => ({ ...prev, description: undefined }));
            }}
            className={[
              'w-full bg-white text-sm text-[#15232D] placeholder:text-[#334155] dark:bg-[#0F1922] dark:text-[#F1F5F8] dark:placeholder:text-[#9AAAB7] rounded-[10px] border px-3.5 py-2.5 transition-colors duration-150 focus:outline-none focus:ring-2 resize-none',
              errors.description
                ? 'border-[#B42318] dark:border-[#F87171] focus:ring-[#B42318]/20 focus:border-[#B42318]'
                : 'border-[#E2E3DC] dark:border-[#2C4050] focus:ring-[#15232D]/15 dark:focus:ring-[#C5E3D2]/20 focus:border-[#15232D] dark:focus:border-[#C5E3D2]',
            ].join(' ')}
          />
          {errors.description ? (
            <p className="text-xs text-[#B42318] dark:text-[#FCA5A5]">{errors.description}</p>
          ) : null}
        </div>
      </form>
    </Modal>
  );
}
