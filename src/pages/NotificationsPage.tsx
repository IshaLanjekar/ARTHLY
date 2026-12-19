import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CalendarClock,
  Check,
  CheckCheck,
  RefreshCw,
  Target,
  Trash2,
} from 'lucide-react';
import { Button, Card, CardDescription, CardHeader, CardTitle } from '../components/ui';
import { useNotifications } from '../context/NotificationsContext';
import type { AppNotification, NotificationCategory } from '../types/finance';
import { formatNotificationTimestamp } from '../utils/notifications';

type NotificationFilter = 'all' | 'unread' | NotificationCategory;

const FILTER_TABS: Array<{ value: NotificationFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'unread', label: 'Unread' },
  { value: 'budget', label: 'Budgets' },
  { value: 'savings', label: 'Savings Goals' },
  { value: 'reminder', label: 'Reminders' },
];

function getCategoryLabel(category: NotificationCategory): string {
  switch (category) {
    case 'budget':
      return 'Budget Alert';
    case 'savings':
      return 'Savings Goal';
    case 'reminder':
    default:
      return 'Financial Reminder';
  }
}

function NotificationIcon({ item }: { item: AppNotification }) {
  if (item.category === 'budget') {
    const isExceeded = item.type === 'budget_monthly_exceeded';
    return (
      <span
        aria-hidden="true"
        className={[
          'w-9 h-9 rounded-[10px] flex items-center justify-center shrink-0',
          isExceeded
            ? 'bg-[#FEF2F2] text-[#B42318] dark:bg-[#2E181A] dark:text-[#FCA5A5]'
            : 'bg-[#FAF6EC] text-[#6D4F18] dark:bg-[#2A2315] dark:text-[#E5C98E]',
        ].join(' ')}
      >
        <AlertTriangle className="w-4 h-4" />
      </span>
    );
  }

  if (item.category === 'savings') {
    return (
      <span
        aria-hidden="true"
        className="w-9 h-9 rounded-[10px] bg-[#EEF7F2] text-[#164A31] dark:bg-[#142B22] dark:text-[#A6D9BE] flex items-center justify-center shrink-0"
      >
        <Target className="w-4 h-4" />
      </span>
    );
  }

  return (
    <span
      aria-hidden="true"
      className="w-9 h-9 rounded-[10px] bg-[#F5F5F0] text-[#15232D] dark:bg-[#0F1922] dark:text-[#CAD6E0] flex items-center justify-center shrink-0"
    >
      <CalendarClock className="w-4 h-4" />
    </span>
  );
}

export function NotificationsPage() {
  const {
    notifications,
    unreadCount,
    loading,
    syncing,
    error,
    syncNotifications,
    markAsRead,
    markAllAsRead,
    deleteNotification,
  } = useNotifications();

  const [filter, setFilter] = useState<NotificationFilter>('all');
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);

  const filteredNotifications = useMemo(() => {
    return notifications.filter((item) => {
      if (filter === 'unread') return !item.isRead;
      if (filter === 'budget' || filter === 'savings' || filter === 'reminder') {
        return item.category === filter;
      }
      return true;
    });
  }, [notifications, filter]);

  const handleMarkRead = async (id: string) => {
    setActionError(null);
    setBusyId(id);
    try {
      await markAsRead(id);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to mark notification as read.');
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkAllRead = async () => {
    setActionError(null);
    setMarkingAll(true);
    try {
      await markAllAsRead();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to mark all as read.');
    } finally {
      setMarkingAll(false);
    }
  };

  const handleDelete = async (id: string) => {
    setActionError(null);
    setBusyId(id);
    try {
      await deleteNotification(id);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to delete notification.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#334155] dark:text-[#A6B5C1] mb-1 font-mono tabular-nums">
            {unreadCount} unread · {notifications.length} total alerts
          </p>
          <h2 className="font-display text-2xl sm:text-[28px] font-semibold tracking-[-0.02em] text-[#15232D] dark:text-[#F1F5F8]">
            Notifications & Reminders
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="secondary"
            size="sm"
            leftIcon={
              <RefreshCw
                className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            }
            disabled={syncing || loading}
            onClick={() => void syncNotifications()}
          >
            {syncing ? 'Checking...' : 'Check Alerts'}
          </Button>

          <Button
            variant="primary"
            size="sm"
            leftIcon={<CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />}
            disabled={unreadCount === 0 || markingAll}
            onClick={() => void handleMarkAllRead()}
          >
            {markingAll ? 'Updating...' : 'Mark All Read'}
          </Button>
        </div>
      </div>

      {/* Category & Read Status Filter Tabs */}
      <div
        role="tablist"
        aria-label="Filter notifications"
        className="inline-flex flex-wrap items-center gap-1.5 rounded-[12px] border border-[#E2E3DC] bg-white dark:border-[#233442] dark:bg-[#13202A] p-1 self-start"
      >
        {FILTER_TABS.map((tab) => {
          const active = filter === tab.value;
          return (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setFilter(tab.value)}
              className={[
                'px-3.5 py-1.5 rounded-[9px] text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                active
                  ? 'bg-[#15232D] text-white dark:bg-[#C5E3D2] dark:text-[#15232D]'
                  : 'text-[#334155] hover:bg-[#F5F5F0] hover:text-[#15232D] dark:text-[#CAD6E0] dark:hover:bg-[#1A2B37] dark:hover:text-[#F1F5F8]',
              ].join(' ')}
            >
              {tab.label}
              {tab.value === 'unread' && unreadCount > 0 ? ` (${unreadCount})` : ''}
            </button>
          );
        })}
      </div>

      {error || actionError ? (
        <div
          role="alert"
          className="rounded-[14px] border border-[#FECACA] bg-[#FEF2F2] dark:border-[#5D2A2D] dark:bg-[#2E181A] px-4 py-3 flex items-center justify-between gap-3 text-xs text-[#991B1B] dark:text-[#FCA5A5]"
        >
          <span>{actionError ?? error}</span>
          <Button variant="secondary" size="sm" onClick={() => void syncNotifications()}>
            Retry
          </Button>
        </div>
      ) : null}

      {/* Notification List */}
      <Card padding="none">
        <div className="px-6 pt-5 pb-4 border-b border-[#E2E3DC] dark:border-[#233442]">
          <CardHeader>
            <div>
              <CardTitle>Activity Feed</CardTitle>
              <CardDescription>
                Deduplicated budget thresholds, savings milestones, and monthly reminders
              </CardDescription>
            </div>
          </CardHeader>
        </div>

        {loading ? (
          <div className="p-6 space-y-3" aria-busy="true">
            <div className="h-16 rounded-[12px] bg-[#ECECE5] dark:bg-[#1E303F] animate-pulse" />
            <div className="h-16 rounded-[12px] bg-[#ECECE5] dark:bg-[#1E303F] animate-pulse" />
            <div className="h-16 rounded-[12px] bg-[#ECECE5] dark:bg-[#1E303F] animate-pulse" />
          </div>
        ) : filteredNotifications.length === 0 ? (
          <div className="p-10 text-center flex flex-col items-center">
            <span
              aria-hidden="true"
              className="w-11 h-11 rounded-[12px] bg-[#F5F5F0] text-[#334155] dark:bg-[#0F1922] dark:text-[#A6B5C1] flex items-center justify-center mb-3"
            >
              <Bell className="w-5 h-5" />
            </span>
            <p className="text-sm font-medium text-[#15232D] dark:text-[#F1F5F8]">
              {filter === 'unread'
                ? 'All caught up — no unread notifications'
                : 'No notifications in this view'}
            </p>
            <p className="mt-1 text-xs text-[#334155] dark:text-[#A6B5C1] max-w-md">
              Alerts appear automatically when budgets cross 80%, savings goals reach milestones or approach target dates, and monthly reminders trigger.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-[#E2E3DC] dark:divide-[#233442]">
            {filteredNotifications.map((item) => {
              const isBusy = busyId === item.id;
              return (
                <li
                  key={item.id}
                  className={[
                    'px-6 py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4 transition-colors',
                    !item.isRead
                      ? 'bg-[#EEF7F2]/45 dark:bg-[#142B22]/70'
                      : 'bg-white hover:bg-[#F5F5F0]/50 dark:bg-[#13202A] dark:hover:bg-[#1A2B37]/50',
                  ].join(' ')}
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <NotificationIcon item={item} />

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <p
                          className={[
                            'text-sm text-[#15232D] dark:text-[#F1F5F8]',
                            !item.isRead ? 'font-semibold' : 'font-medium',
                          ].join(' ')}
                        >
                          {item.title}
                        </p>
                        {!item.isRead ? (
                          <span className="text-xs font-semibold text-[#164A31] dark:text-[#A6D9BE]">
                            Unread
                          </span>
                        ) : null}
                      </div>

                      <p className="mt-1 text-xs text-[#334155] dark:text-[#CAD6E0] leading-relaxed">
                        {item.message}
                      </p>

                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#334155] dark:text-[#A6B5C1]">
                        <span>{getCategoryLabel(item.category)}</span>
                        <span aria-hidden="true">·</span>
                        <time
                          dateTime={item.createdAt}
                          className="font-mono tabular-nums"
                        >
                          {formatNotificationTimestamp(item.createdAt)}
                        </time>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 sm:pt-0.5">
                    {!item.isRead ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        leftIcon={<Check className="w-3.5 h-3.5" aria-hidden="true" />}
                        disabled={isBusy}
                        onClick={() => void handleMarkRead(item.id)}
                      >
                        Mark read
                      </Button>
                    ) : null}

                    <button
                      type="button"
                      disabled={isBusy}
                      aria-label={`Delete notification: ${item.title}`}
                      title="Delete notification"
                      onClick={() => void handleDelete(item.id)}
                      className="inline-flex items-center justify-center w-8 h-8 rounded-[8px] text-[#334155] hover:text-[#B42318] hover:bg-[#FEF3F2] dark:text-[#A6B5C1] dark:hover:text-[#FCA5A5] dark:hover:bg-[#3A1E21] transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
