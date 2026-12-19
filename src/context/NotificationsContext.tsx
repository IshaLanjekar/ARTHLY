import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { authFetch } from '../lib/firebase';
import type { AppNotification } from '../types/finance';
import { countUnreadNotifications, sortNotificationsDesc } from '../utils/notifications';
import { useAuth } from './AuthContext';
import { useFinance } from './FinanceContext';
import { usePreferences } from './PreferencesContext';

interface NotificationsContextValue {
  notifications: AppNotification[];
  unreadCount: number;
  loading: boolean;
  syncing: boolean;
  error: string | null;
  refreshNotifications: () => Promise<void>;
  syncNotifications: () => Promise<void>;
  markAsRead: (id: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  deleteNotification: (id: string) => Promise<void>;
}

const NotificationsContext = createContext<NotificationsContextValue | null>(null);

function getDismissedStorageKey(uid: string): string {
  return `arthly:dismissed-notifications:${uid}`;
}

function readDismissedKeys(uid: string): string[] {
  try {
    const raw = window.localStorage.getItem(getDismissedStorageKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((v): v is string => typeof v === 'string').slice(-100)
      : [];
  } catch {
    return [];
  }
}

function rememberDismissedKey(uid: string, eventKey: string): void {
  if (!eventKey) return;
  try {
    const existing = new Set(readDismissedKeys(uid));
    existing.add(eventKey);
    const bounded = Array.from(existing).slice(-100);
    window.localStorage.setItem(getDismissedStorageKey(uid), JSON.stringify(bounded));
  } catch {
    // Ignore storage quota errors
  }
}

export function NotificationsProvider({ children }: { children: ReactNode }) {
  const { user, authReady } = useAuth();
  const { transactions, budgets, goals, loading: ledgerLoading } = useFinance();
  const { preferences } = usePreferences();

  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const lastSignatureRef = useRef<string>('');

  const ledgerSignature = useMemo(() => {
    const txPart = transactions
      .map((t) => `${t.id}:${t.amount}:${t.type}:${t.date}:${t.category}`)
      .join('|');
    const budgetPart = budgets
      .map((b) => `${b.id}:${b.limit}:${b.monthKey ?? b.period}:${b.category}`)
      .join('|');
    const goalPart = goals
      .map((g) => `${g.id}:${g.currentAmount}:${g.targetAmount}:${g.targetDate}:${g.status ?? 'active'}`)
      .join('|');
    const prefPart = [
      preferences.currency,
      preferences.budgetAlertThreshold,
      preferences.inAppNotifications,
      preferences.budgetAlertsEnabled,
      preferences.categoryAlertsEnabled,
      preferences.goalAlertsEnabled,
      preferences.monthlyRemindersEnabled,
    ].join(':');
    return `${user?.uid ?? ''}::${prefPart}::${txPart}::${budgetPart}::${goalPart}`;
  }, [user?.uid, preferences, transactions, budgets, goals]);

  const refreshNotifications = useCallback(async () => {
    if (!authReady) return;
    if (!user) {
      setNotifications([]);
      setError(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/notifications', { method: 'GET' });
      const data = (await res.json()) as {
        notifications?: AppNotification[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error ?? 'Unable to load notifications.');
      }
      setNotifications(sortNotificationsDesc(data.notifications ?? []));
    } catch (err) {
      setError(
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : 'Unable to load notifications right now.',
      );
    } finally {
      setLoading(false);
    }
  }, [authReady, user]);

  const syncNotifications = useCallback(async () => {
    if (!authReady || !user) return;
    if (!user.emailVerified) {
      await refreshNotifications();
      return;
    }

    setSyncing(true);
    setError(null);
    try {
      const dismissedKeys = readDismissedKeys(user.uid);
      const res = await authFetch('/api/notifications/sync', {
        method: 'POST',
        body: JSON.stringify({ dismissedKeys }),
      });
      const data = (await res.json()) as {
        notifications?: AppNotification[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error ?? 'Unable to evaluate notifications.');
      }
      setNotifications(sortNotificationsDesc(data.notifications ?? []));
    } catch (err) {
      setError(
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : 'Unable to update notifications right now.',
      );
    } finally {
      setSyncing(false);
      setLoading(false);
    }
  }, [authReady, user, refreshNotifications]);

  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      lastSignatureRef.current = '';
      setNotifications([]);
      setError(null);
      setLoading(false);
      return;
    }
    if (ledgerLoading) return;
    if (lastSignatureRef.current === ledgerSignature) return;

    lastSignatureRef.current = ledgerSignature;
    void syncNotifications();
  }, [authReady, user, ledgerLoading, ledgerSignature, syncNotifications]);

  const markAsRead = async (id: string) => {
    const target = notifications.find((item) => item.id === id);
    if (!target || target.isRead) return;

    const res = await authFetch(`/api/notifications/${id}/read`, {
      method: 'PATCH',
    });
    const data = (await res.json()) as {
      notification?: AppNotification;
      error?: string;
    };
    if (!res.ok || !data.notification) {
      throw new Error(data.error ?? 'Unable to mark notification as read.');
    }

    setNotifications((prev) =>
      sortNotificationsDesc(
        prev.map((item) => (item.id === id ? data.notification! : item)),
      ),
    );
  };

  const markAllAsRead = async () => {
    const unread = notifications.some((item) => !item.isRead);
    if (!unread) return;

    const res = await authFetch('/api/notifications/read-all', {
      method: 'PATCH',
    });
    const data = (await res.json()) as {
      notifications?: AppNotification[];
      error?: string;
    };
    if (!res.ok) {
      throw new Error(data.error ?? 'Unable to mark all notifications as read.');
    }

    if (data.notifications) {
      setNotifications(sortNotificationsDesc(data.notifications));
    } else {
      setNotifications((prev) => prev.map((item) => ({ ...item, isRead: true })));
    }
  };

  const deleteNotification = async (id: string) => {
    const target = notifications.find((item) => item.id === id);
    if (user && target?.eventKey) {
      rememberDismissedKey(user.uid, target.eventKey);
    }

    const res = await authFetch(`/api/notifications/${id}`, {
      method: 'DELETE',
    });
    const data = (await res.json()) as { deleted?: boolean; error?: string };
    if (!res.ok || !data.deleted) {
      throw new Error(data.error ?? 'Unable to delete notification.');
    }

    setNotifications((prev) => prev.filter((item) => item.id !== id));
  };

  const unreadCount = useMemo(
    () => countUnreadNotifications(notifications),
    [notifications],
  );

  return (
    <NotificationsContext.Provider
      value={{
        notifications,
        unreadCount,
        loading,
        syncing,
        error,
        refreshNotifications,
        syncNotifications,
        markAsRead,
        markAllAsRead,
        deleteNotification,
      }}
    >
      {children}
    </NotificationsContext.Provider>
  );
}

export function useNotifications(): NotificationsContextValue {
  const ctx = useContext(NotificationsContext);
  if (!ctx) {
    throw new Error('useNotifications must be used inside a NotificationsProvider');
  }
  return ctx;
}
