import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { SAMPLE_BUDGETS, SAMPLE_GOALS, SAMPLE_TRANSACTIONS } from '../data/seedData';
import { authFetch, db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { Budget, BudgetKind, SavingsGoal, Transaction } from '../types/finance';
import {
  formatMonthPeriodLabel,
  getCurrentMonthKey,
  parsePeriodToMonthKey,
  resolveBudgetKind,
  resolveBudgetMonthKey,
} from '../utils/finance';
import { useAuth } from './AuthContext';

export type TransactionWriteInput = Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'>;

export interface BudgetWriteInput {
  kind: BudgetKind;
  category: string;
  limit: number;
  monthKey: string;
}

interface FinanceContextValue {
  transactions: Transaction[];
  budgets: Budget[];
  goals: SavingsGoal[];
  loading: boolean;
  seeding: boolean;
  error: string | null;
  refreshData: () => Promise<void>;
  addTransaction: (tx: TransactionWriteInput) => Promise<void>;
  updateTransaction: (id: string, tx: TransactionWriteInput) => Promise<void>;
  deleteTransaction: (id: string) => Promise<void>;
  saveBudget: (budget: BudgetWriteInput, existingId?: string) => Promise<void>;
  deleteBudget: (id: string) => Promise<void>;
  addGoal: (goal: Omit<SavingsGoal, 'id'>) => Promise<void>;
  contributeToGoal: (id: string, amount: number) => Promise<void>;
  seedSampleData: () => Promise<void>;
}

const FinanceContext = createContext<FinanceContextValue | null>(null);

function sortTransactionsDesc(list: Transaction[]): Transaction[] {
  return [...list].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
}

function getFriendlyFirestoreMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('permission-denied') || raw.includes('Missing or insufficient permissions')) {
    return 'Your account does not have permission to access these records. Verify your email address and try again.';
  }
  if (raw.includes('offline') || raw.includes('unavailable')) {
    return 'Unable to reach Cloud Firestore. Check your connection and retry.';
  }
  return 'Unable to load your financial records right now. Please try again.';
}

function extractIsoTimestamp(value: unknown): string | undefined {
  if (
    value &&
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as { toDate: () => Date }).toDate === 'function'
  ) {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  return typeof value === 'string' ? value : undefined;
}

export function FinanceProvider({ children }: { children: ReactNode }) {
  const { user, authReady } = useAuth();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [goals, setGoals] = useState<SavingsGoal[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [seeding, setSeeding] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const refreshData = useCallback(async () => {
    if (!authReady) return;

    if (!user) {
      setTransactions([]);
      setBudgets([]);
      setGoals([]);
      setError(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const txQuery = query(
        collection(db, 'transactions'),
        where('userId', '==', user.uid),
        limit(100),
      );
      const budgetQuery = query(
        collection(db, 'budgets'),
        where('userId', '==', user.uid),
        limit(100),
      );
      const goalQuery = query(
        collection(db, 'goals'),
        where('userId', '==', user.uid),
        limit(100),
      );

      const [txSnap, budgetSnap, goalSnap] = await Promise.all([
        getDocs(txQuery).catch((err) => handleFirestoreError(err, OperationType.LIST, 'transactions')),
        getDocs(budgetQuery).catch((err) => handleFirestoreError(err, OperationType.LIST, 'budgets')),
        getDocs(goalQuery).catch((err) => handleFirestoreError(err, OperationType.LIST, 'goals')),
      ]);

      const loadedTransactions: Transaction[] = txSnap.docs.map((docSnap) => {
        const data = docSnap.data();
        const rawTitle = typeof data.title === 'string' ? data.title : '';
        const rawDescription = typeof data.description === 'string' ? data.description : '';
        const rawPaymentMethod = typeof data.paymentMethod === 'string' ? data.paymentMethod : '';
        const rawAccount = typeof data.account === 'string' ? data.account : '';

        return {
          id: docSnap.id,
          title: rawTitle || rawDescription || 'Untitled transaction',
          amount: Number(data.amount ?? 0),
          type: data.type === 'income' ? 'income' : 'expense',
          category: String(data.category ?? ''),
          date: String(data.date ?? ''),
          paymentMethod: rawPaymentMethod || rawAccount || 'Bank Transfer',
          description: rawTitle ? rawDescription : '',
          createdAt: extractIsoTimestamp(data.createdAt),
          updatedAt: extractIsoTimestamp(data.updatedAt),
        };
      });

      const fallbackMonth = getCurrentMonthKey();
      const loadedBudgets: Budget[] = budgetSnap.docs.map((docSnap) => {
        const data = docSnap.data();
        const category = String(data.category ?? '');
        const period = String(data.period ?? '');
        const rawMonthKey = typeof data.monthKey === 'string' ? data.monthKey : '';
        const monthKey = rawMonthKey || parsePeriodToMonthKey(period) || fallbackMonth;
        const kind = resolveBudgetKind({
          kind: data.kind === 'monthly' ? 'monthly' : 'category',
          category,
        });

        return {
          id: docSnap.id,
          kind,
          category,
          limit: Number(data.limit ?? 0),
          monthKey,
          period: period || formatMonthPeriodLabel(monthKey),
          createdAt: extractIsoTimestamp(data.createdAt),
          updatedAt: extractIsoTimestamp(data.updatedAt),
        };
      });

      const loadedGoals: SavingsGoal[] = goalSnap.docs.map((docSnap) => {
        const data = docSnap.data();
        return {
          id: docSnap.id,
          name: String(data.name ?? ''),
          targetAmount: Number(data.targetAmount ?? 0),
          currentAmount: Number(data.currentAmount ?? 0),
          targetDate: String(data.targetDate ?? ''),
        };
      });

      setTransactions(sortTransactionsDesc(loadedTransactions));
      setBudgets(loadedBudgets);
      setGoals(loadedGoals);
    } catch (err) {
      setError(getFriendlyFirestoreMessage(err));
    } finally {
      setLoading(false);
    }
  }, [authReady, user]);

  useEffect(() => {
    void refreshData();
  }, [refreshData]);

  const requireVerifiedUser = () => {
    if (!user) {
      throw new Error('You must be signed in to update your ledger.');
    }
    if (!user.emailVerified) {
      throw new Error('Verify your email address before saving financial records.');
    }
    return user;
  };

  const validateTransactionOnServer = async (
    tx: TransactionWriteInput,
  ): Promise<TransactionWriteInput> => {
    const response = await authFetch('/api/transactions/validate', {
      method: 'POST',
      body: JSON.stringify(tx),
    });
    const text = await response.text();
    let payload: {
      valid?: boolean;
      error?: string;
      transaction?: TransactionWriteInput;
    } = {};
    try {
      payload = text ? JSON.parse(text) : {};
    } catch {
      // JSON parse fallback
    }
    if (!response.ok || !payload.valid || !payload.transaction) {
      throw new Error(payload.error ?? (text ? text : `Transaction validation failed (status ${response.status}).`));
    }
    return payload.transaction;
  };

  const validateBudgetOnServer = async (
    budget: BudgetWriteInput,
  ): Promise<{
    kind: BudgetKind;
    category: string;
    limit: number;
    monthKey: string;
    period: string;
  }> => {
    const response = await authFetch('/api/budgets/validate', {
      method: 'POST',
      body: JSON.stringify(budget),
    });
    const text = await response.text();
    let payload: {
      valid?: boolean;
      error?: string;
      budget?: {
        kind: BudgetKind;
        category: string;
        limit: number;
        monthKey: string;
        period: string;
      };
    } = {};
    try {
      payload = text ? JSON.parse(text) : {};
    } catch {
      // JSON parse fallback
    }
    if (!response.ok || !payload.valid || !payload.budget) {
      throw new Error(payload.error ?? (text ? text : `Budget validation failed (status ${response.status}).`));
    }
    return payload.budget;
  };

  const addTransaction = async (tx: TransactionWriteInput) => {
    const activeUser = requireVerifiedUser();
    const normalized = await validateTransactionOnServer(tx);

    try {
      const ref = await addDoc(collection(db, 'transactions'), {
        userId: activeUser.uid,
        title: normalized.title,
        amount: normalized.amount,
        type: normalized.type,
        category: normalized.category,
        date: normalized.date,
        paymentMethod: normalized.paymentMethod,
        description: normalized.description ?? '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const nowIso = new Date().toISOString();
      const created: Transaction = {
        ...normalized,
        id: ref.id,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      setTransactions((prev) => sortTransactionsDesc([created, ...prev]));
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'transactions');
    }
  };

  const updateTransaction = async (id: string, tx: TransactionWriteInput) => {
    requireVerifiedUser();
    const normalized = await validateTransactionOnServer(tx);
    const path = `transactions/${id}`;

    try {
      await updateDoc(doc(db, 'transactions', id), {
        title: normalized.title,
        amount: normalized.amount,
        type: normalized.type,
        category: normalized.category,
        date: normalized.date,
        paymentMethod: normalized.paymentMethod,
        description: normalized.description ?? '',
        account: deleteField(),
        updatedAt: serverTimestamp(),
      });

      const nowIso = new Date().toISOString();
      setTransactions((prev) =>
        sortTransactionsDesc(
          prev.map((item) =>
            item.id === id
              ? {
                  ...item,
                  ...normalized,
                  updatedAt: nowIso,
                }
              : item,
          ),
        ),
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const deleteTransaction = async (id: string) => {
    requireVerifiedUser();
    const path = `transactions/${id}`;
    try {
      await deleteDoc(doc(db, 'transactions', id));
      setTransactions((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const saveBudget = async (budget: BudgetWriteInput, existingId?: string) => {
    const activeUser = requireVerifiedUser();
    const normalized = await validateBudgetOnServer(budget);

    // Prevent duplicate active budgets for the same kind, category, and monthKey
    const existing = existingId
      ? budgets.find((item) => item.id === existingId)
      : budgets.find(
          (item) =>
            resolveBudgetKind(item) === normalized.kind &&
            resolveBudgetMonthKey(item) === normalized.monthKey &&
            item.category.trim().toLowerCase() === normalized.category.trim().toLowerCase(),
        );

    const nowIso = new Date().toISOString();

    if (existing) {
      const path = `budgets/${existing.id}`;
      try {
        await updateDoc(doc(db, 'budgets', existing.id), {
          limit: normalized.limit,
          kind: normalized.kind,
          monthKey: normalized.monthKey,
          period: normalized.period,
          updatedAt: serverTimestamp(),
        });
        setBudgets((prev) =>
          prev.map((item) =>
            item.id === existing.id
              ? {
                  ...item,
                  limit: normalized.limit,
                  kind: normalized.kind,
                  monthKey: normalized.monthKey,
                  period: normalized.period,
                  updatedAt: nowIso,
                }
              : item,
          ),
        );
        return;
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    }

    try {
      const ref = await addDoc(collection(db, 'budgets'), {
        userId: activeUser.uid,
        kind: normalized.kind,
        category: normalized.category,
        limit: normalized.limit,
        monthKey: normalized.monthKey,
        period: normalized.period,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setBudgets((prev) => [
        ...prev,
        {
          id: ref.id,
          ...normalized,
          createdAt: nowIso,
          updatedAt: nowIso,
        },
      ]);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'budgets');
    }
  };

  const deleteBudget = async (id: string) => {
    requireVerifiedUser();
    const path = `budgets/${id}`;
    try {
      await deleteDoc(doc(db, 'budgets', id));
      setBudgets((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const addGoal = async (goal: Omit<SavingsGoal, 'id'>) => {
    const activeUser = requireVerifiedUser();
    try {
      const ref = await addDoc(collection(db, 'goals'), {
        userId: activeUser.uid,
        name: goal.name,
        targetAmount: goal.targetAmount,
        currentAmount: goal.currentAmount,
        targetDate: goal.targetDate,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setGoals((prev) => [...prev, { ...goal, id: ref.id }]);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'goals');
    }
  };

  const contributeToGoal = async (id: string, amount: number) => {
    requireVerifiedUser();
    if (!Number.isFinite(amount) || amount <= 0) return;

    const target = goals.find((item) => item.id === id);
    if (!target) return;

    const nextAmount = Math.round((target.currentAmount + amount) * 100) / 100;
    const path = `goals/${id}`;
    try {
      await updateDoc(doc(db, 'goals', id), {
        currentAmount: nextAmount,
        updatedAt: serverTimestamp(),
      });
      setGoals((prev) =>
        prev.map((item) => (item.id === id ? { ...item, currentAmount: nextAmount } : item)),
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const seedSampleData = async () => {
    const activeUser = requireVerifiedUser();
    if (seeding) return;

    setSeeding(true);
    setError(null);
    try {
      const batch = writeBatch(db);
      const createdTransactions: Transaction[] = [];
      const createdBudgets: Budget[] = [];
      const createdGoals: SavingsGoal[] = [];
      const nowIso = new Date().toISOString();

      for (const tx of SAMPLE_TRANSACTIONS) {
        const ref = doc(collection(db, 'transactions'));
        batch.set(ref, {
          userId: activeUser.uid,
          title: tx.title,
          amount: tx.amount,
          type: tx.type,
          category: tx.category,
          date: tx.date,
          paymentMethod: tx.paymentMethod,
          description: tx.description ?? '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        createdTransactions.push({
          ...tx,
          id: ref.id,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }

      for (const budget of SAMPLE_BUDGETS) {
        const monthKey = budget.monthKey ?? getCurrentMonthKey();
        const kind = resolveBudgetKind(budget);
        const existing = budgets.find(
          (b) =>
            resolveBudgetKind(b) === kind &&
            resolveBudgetMonthKey(b) === monthKey &&
            b.category.toLowerCase() === budget.category.toLowerCase(),
        );
        if (!existing) {
          const ref = doc(collection(db, 'budgets'));
          batch.set(ref, {
            userId: activeUser.uid,
            kind,
            category: budget.category,
            limit: budget.limit,
            monthKey,
            period: budget.period,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          createdBudgets.push({
            ...budget,
            id: ref.id,
            kind,
            monthKey,
            createdAt: nowIso,
            updatedAt: nowIso,
          });
        }
      }

      for (const goal of SAMPLE_GOALS) {
        const ref = doc(collection(db, 'goals'));
        batch.set(ref, {
          userId: activeUser.uid,
          name: goal.name,
          targetAmount: goal.targetAmount,
          currentAmount: goal.currentAmount,
          targetDate: goal.targetDate,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        createdGoals.push({ ...goal, id: ref.id });
      }

      await batch.commit();
      setTransactions((prev) => sortTransactionsDesc([...createdTransactions, ...prev]));
      setBudgets((prev) => [...prev, ...createdBudgets]);
      setGoals((prev) => [...prev, ...createdGoals]);
    } catch (err) {
      setError(getFriendlyFirestoreMessage(err));
      handleFirestoreError(err, OperationType.WRITE, 'sample_ledger');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <FinanceContext.Provider
      value={{
        transactions,
        budgets,
        goals,
        loading,
        seeding,
        error,
        refreshData,
        addTransaction,
        updateTransaction,
        deleteTransaction,
        saveBudget,
        deleteBudget,
        addGoal,
        contributeToGoal,
        seedSampleData,
      }}
    >
      {children}
    </FinanceContext.Provider>
  );
}

export function useFinance(): FinanceContextValue {
  const ctx = useContext(FinanceContext);
  if (!ctx) {
    throw new Error('useFinance must be used inside a FinanceProvider');
  }
  return ctx;
}
