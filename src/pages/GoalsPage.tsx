import { useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { Button, Card, Input, Modal } from '../components/ui';
import { useFinance } from '../context/FinanceContext';
import { usePreferences } from '../context/PreferencesContext';
import { calculateGoalProgress, formatCurrency } from '../utils/finance';
import { getCurrencySymbol } from '../utils/preferences';

export function GoalsPage() {
  const { preferences } = usePreferences();
  const currency = preferences.currency;
  const currencySymbol = getCurrencySymbol(currency);
  const { goals, loading, error, refreshData, addGoal, contributeToGoal } = useFinance();
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [targetAmount, setTargetAmount] = useState('');
  const [targetDate, setTargetDate] = useState('2027-12-31');
  const [errors, setErrors] = useState<{ name?: string; targetAmount?: string; form?: string }>({});
  const [submitting, setSubmitting] = useState(false);
  const [contributingId, setContributingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors: { name?: string; targetAmount?: string; form?: string } = {};

    if (!name.trim() || name.trim().length < 2) {
      nextErrors.name = 'Enter a goal name.';
    }
    const parsedTarget = Number(targetAmount);
    if (!targetAmount.trim() || !Number.isFinite(parsedTarget) || parsedTarget <= 0) {
      nextErrors.targetAmount = 'Target amount must be greater than zero.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    try {
      await addGoal({
        name: name.trim(),
        targetAmount: Math.round(parsedTarget * 100) / 100,
        currentAmount: 0,
        targetDate,
      });
      setName('');
      setTargetAmount('');
      setErrors({});
      setModalOpen(false);
    } catch (err) {
      setErrors({
        form:
          err instanceof Error && !err.message.startsWith('{')
            ? err.message
            : 'Unable to create savings goal right now.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleContribute = async (goalId: string) => {
    setActionError(null);
    setContributingId(goalId);
    try {
      await contributeToGoal(goalId, 250);
    } catch (err) {
      setActionError(
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : 'Unable to deposit to savings goal right now.',
      );
    } finally {
      setContributingId(null);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#334155] dark:text-[#A6B5C1] mb-1">Long-Term Reserves</p>
          <h2 className="font-display text-2xl sm:text-[28px] font-semibold tracking-[-0.02em] text-[#15232D] dark:text-[#F1F5F8]">
            Savings Goals
          </h2>
        </div>

        <Button
          variant="sage"
          leftIcon={<Plus className="w-4 h-4" aria-hidden="true" />}
          onClick={() => setModalOpen(true)}
        >
          New Savings Goal
        </Button>
      </div>

      {error || actionError ? (
        <div
          role="alert"
          className="rounded-[14px] border border-[#FECACA] bg-[#FEF2F2] dark:border-[#5D2A2D] dark:bg-[#2E181A] px-4 py-3 flex items-center justify-between gap-3 text-xs text-[#991B1B] dark:text-[#FCA5A5]"
        >
          <span>{actionError ?? error}</span>
          {error ? (
            <Button variant="secondary" size="sm" onClick={() => void refreshData()}>
              Retry
            </Button>
          ) : null}
        </div>
      ) : null}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4" aria-busy="true">
          <div className="h-48 rounded-[16px] bg-[#ECECE5] dark:bg-[#1E303F] animate-pulse" />
          <div className="h-48 rounded-[16px] bg-[#ECECE5] dark:bg-[#1E303F] animate-pulse" />
        </div>
      ) : goals.length === 0 ? (
        <Card padding="lg" className="text-center">
          <p className="text-sm font-medium text-[#15232D] dark:text-[#F1F5F8]">No savings goals created yet</p>
          <p className="mt-1 text-xs text-[#334155] dark:text-[#A6B5C1]">
            Set a reserve milestone and track your progress toward long-term targets.
          </p>
          <div className="mt-4">
            <Button variant="sage" size="sm" onClick={() => setModalOpen(true)}>
              New Savings Goal
            </Button>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {goals.map((goal) => {
            const progress = calculateGoalProgress(goal);
            return (
              <Card key={goal.id} padding="md" className="flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-display text-base font-semibold text-[#15232D] dark:text-[#F1F5F8]">
                        {goal.name}
                      </h3>
                      <p className="text-xs text-[#334155] dark:text-[#A6B5C1] mt-0.5 font-mono tabular-nums">
                        Target date: {goal.targetDate}
                      </p>
                    </div>
                    <span className="font-mono tabular-nums text-xs font-semibold text-[#164A31] dark:text-[#A6D9BE]">
                      {progress.percentage}%
                    </span>
                  </div>

                  <div className="mt-5">
                    <div className="flex items-baseline justify-between text-sm">
                      <span className="font-mono tabular-nums font-semibold text-[#15232D] dark:text-[#F1F5F8]">
                        {formatCurrency(goal.currentAmount, currency)}
                      </span>
                      <span className="font-mono tabular-nums text-xs text-[#334155] dark:text-[#A6B5C1]">
                        Goal {formatCurrency(goal.targetAmount, currency)}
                      </span>
                    </div>

                    <div className="mt-2 h-2.5 rounded-full bg-[#EEF7F2] dark:bg-[#142B22] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#164A31] dark:bg-[#49A377]"
                        style={{ width: `${progress.percentage}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="mt-5 pt-4 border-t border-[#E2E3DC] dark:border-[#233442] flex items-center justify-between gap-3">
                  <span className="text-xs text-[#334155] dark:text-[#CAD6E0] font-mono tabular-nums">
                    {progress.completed
                      ? 'Goal reached'
                      : `${formatCurrency(progress.remaining, currency)} remaining`}
                  </span>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={progress.completed || contributingId === goal.id}
                    onClick={() => void handleContribute(goal.id)}
                  >
                    {contributingId === goal.id ? 'Saving...' : `+${currencySymbol}250 Deposit`}
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => {
          setErrors({});
          setModalOpen(false);
        }}
        title="New Savings Goal"
        description="Define a dedicated reserve target and timeline."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" form="goal-form" disabled={submitting}>
              {submitting ? 'Creating...' : 'Create Goal'}
            </Button>
          </>
        }
      >
        <form id="goal-form" onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
          {errors.form ? (
            <div
              role="alert"
              className="rounded-[10px] border border-[#FECACA] bg-[#FEF2F2] dark:border-[#5D2A2D] dark:bg-[#2E181A] px-3.5 py-2.5 text-xs text-[#991B1B] dark:text-[#FCA5A5]"
            >
              {errors.form}
            </div>
          ) : null}
          <Input
            label="Goal Name"
            placeholder="e.g., Home Renovation Fund"
            value={name}
            error={errors.name}
            onChange={(e) => {
              setName(e.target.value);
              if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }));
            }}
          />
          <Input
            label="Target Amount"
            type="number"
            min="0"
            step="50"
            placeholder="5000.00"
            prefixNode={currencySymbol}
            className="font-mono tabular-nums"
            value={targetAmount}
            error={errors.targetAmount}
            onChange={(e) => {
              setTargetAmount(e.target.value);
              if (errors.targetAmount) setErrors((prev) => ({ ...prev, targetAmount: undefined }));
            }}
          />
          <Input
            label="Target Date"
            type="date"
            className="font-mono tabular-nums"
            value={targetDate}
            onChange={(e) => setTargetDate(e.target.value)}
          />
        </form>
      </Modal>
    </div>
  );
}
