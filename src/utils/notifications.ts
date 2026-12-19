import type {
  AppNotification,
  Budget,
  NotificationCategory,
  NotificationType,
  SavingsGoal,
  Transaction,
  UserPreferences,
} from '../types/finance.ts';
import {
  buildCategoryExpenseBreakdown,
  calculateGoalProgress,
  calculateMonthlyBudgetOverview,
  formatCurrency,
  formatMonthPeriodLabel,
  getCurrentMonthKey,
  getMonthlyExpenses,
} from './finance.ts';
import { normalizeUserPreferences } from './preferences.ts';

export const NOTIFICATION_TYPES: readonly NotificationType[] = [
  'budget_monthly_80',
  'budget_category_near',
  'budget_monthly_exceeded',
  'goal_progress',
  'goal_completed',
  'goal_target_approaching',
  'reminder_monthly_summary',
  'reminder_review_spending',
  'reminder_update_goals',
  'system',
] as const;

export const NOTIFICATION_CATEGORIES: readonly NotificationCategory[] = [
  'budget',
  'savings',
  'reminder',
] as const;

export interface NotificationCandidate {
  title: string;
  message: string;
  type: NotificationType;
  category: NotificationCategory;
  eventKey: string;
}

export interface EvaluateNotificationsInput {
  transactions: Transaction[];
  budgets: Budget[];
  goals: SavingsGoal[];
  existingNotifications: AppNotification[];
  dismissedKeys?: Iterable<string>;
  preferences?: Partial<UserPreferences>;
  referenceDate?: Date;
}

function getLocalTodayIso(referenceDate: Date = new Date()): string {
  const year = referenceDate.getFullYear();
  const month = String(referenceDate.getMonth() + 1).padStart(2, '0');
  const day = String(referenceDate.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function diffCalendarDays(fromIsoDate: string, toIsoDate: string): number | null {
  const isoRegex = /^\d{4}-\d{2}-\d{2}$/;
  if (!isoRegex.test(fromIsoDate) || !isoRegex.test(toIsoDate)) return null;
  const [fy, fm, fd] = fromIsoDate.split('-').map(Number);
  const [ty, tm, td] = toIsoDate.split('-').map(Number);
  const fromUtc = Date.UTC(fy, fm - 1, fd);
  const toUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((toUtc - fromUtc) / (24 * 60 * 60 * 1000));
}

export function evaluateNotificationCandidates({
  transactions,
  budgets,
  goals,
  existingNotifications,
  dismissedKeys = [],
  preferences,
  referenceDate = new Date(),
}: EvaluateNotificationsInput): NotificationCandidate[] {
  const prefs = normalizeUserPreferences(preferences);
  if (!prefs.inAppNotifications) {
    return [];
  }

  const threshold = prefs.budgetAlertThreshold;
  const fmt = (amount: number) => formatCurrency(amount, prefs.currency);

  const knownKeys = new Set<string>();
  for (const item of existingNotifications) {
    if (item.eventKey) knownKeys.add(item.eventKey);
  }
  for (const key of dismissedKeys) {
    if (key) knownKeys.add(key);
  }

  const candidates: NotificationCandidate[] = [];
  const pushIfNew = (candidate: NotificationCandidate) => {
    if (knownKeys.has(candidate.eventKey)) return;
    knownKeys.add(candidate.eventKey);
    candidates.push(candidate);
  };

  const monthKey = getCurrentMonthKey(referenceDate);
  const periodLabel = formatMonthPeriodLabel(monthKey);
  const todayIso = getLocalTodayIso(referenceDate);

  // 1. Budget notifications (expense-only, strict YYYY-MM boundary)
  const budgetOverview = calculateMonthlyBudgetOverview(budgets, transactions, monthKey);
  if (prefs.budgetAlertsEnabled && budgetOverview.monthlyBudget && budgetOverview.monthlyProgress) {
    const progress = budgetOverview.monthlyProgress;
    const limit = budgetOverview.monthlyBudget.limit;
    if (progress.spent > limit) {
      pushIfNew({
        title: 'Monthly Budget Exceeded',
        message: `You have spent ${fmt(progress.spent)} against your ${fmt(limit)} ${periodLabel} monthly budget (${progress.exactPercentage}% used).`,
        type: 'budget_monthly_exceeded',
        category: 'budget',
        eventKey: `budget-monthly-exceeded:${monthKey}`,
      });
    } else if (progress.exactPercentage >= threshold) {
      pushIfNew({
        title: `${threshold}% of Monthly Budget Used`,
        message: `Your ${periodLabel} spending has reached ${progress.exactPercentage}% (${fmt(progress.spent)} of ${fmt(limit)}).`,
        type: 'budget_monthly_80',
        category: 'budget',
        eventKey: `budget-monthly-${threshold}:${monthKey}`,
      });
    }
  }

  if (prefs.categoryAlertsEnabled) {
    for (const { budget, progress } of budgetOverview.categoryBudgets) {
      const normalizedCategory = budget.category.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');
      if (progress.spent > budget.limit) {
        pushIfNew({
          title: `${budget.category} Budget Exceeded`,
          message: `${budget.category} expenses reached ${fmt(progress.spent)} on a ${fmt(budget.limit)} ${periodLabel} limit.`,
          type: 'budget_category_near',
          category: 'budget',
          eventKey: `budget-category-exceeded:${monthKey}:${normalizedCategory}`,
        });
      } else if (progress.exactPercentage >= threshold) {
        pushIfNew({
          title: `${budget.category} Budget Nearly Exhausted`,
          message: `${progress.exactPercentage}% of your ${budget.category} budget is used (${fmt(progress.remaining)} left in ${periodLabel}).`,
          type: 'budget_category_near',
          category: 'budget',
          eventKey: `budget-category-near:${monthKey}:${normalizedCategory}`,
        });
      }
    }
  }

  // 2. Savings goal notifications
  let activeGoalsCount = 0;
  for (const goal of goals) {
    const progress = calculateGoalProgress(goal, referenceDate);

    if (progress.completed) {
      if (prefs.goalAlertsEnabled) {
        pushIfNew({
          title: `Goal Completed: ${goal.name}`,
          message: `Congratulations — you reached ${fmt(goal.currentAmount)} of your ${fmt(goal.targetAmount)} target for ${goal.name}.`,
          type: 'goal_completed',
          category: 'savings',
          eventKey: `goal-completed:${goal.id}`,
        });
      }
      continue;
    }

    activeGoalsCount += 1;

    if (!prefs.goalAlertsEnabled) continue;

    const milestone =
      progress.exactPercentage >= 90
        ? 90
        : progress.exactPercentage >= 75
          ? 75
          : progress.exactPercentage >= 50
            ? 50
            : null;

    if (milestone !== null) {
      pushIfNew({
        title: `Savings Milestone: ${goal.name}`,
        message: `${goal.name} is ${progress.exactPercentage}% funded (${fmt(progress.remaining)} remaining to target).`,
        type: 'goal_progress',
        category: 'savings',
        eventKey: `goal-progress:${goal.id}:${milestone}`,
      });
    }

    const daysRemaining = diffCalendarDays(todayIso, goal.targetDate);
    if (daysRemaining !== null && daysRemaining >= 0 && daysRemaining <= 14) {
      const dayLabel =
        daysRemaining === 0
          ? 'due today'
          : daysRemaining === 1
            ? 'due tomorrow'
            : `due in ${daysRemaining} days`;
      pushIfNew({
        title: `Target Date Approaching: ${goal.name}`,
        message: `Your target date (${goal.targetDate}) is ${dayLabel} with ${fmt(progress.remaining)} remaining.`,
        type: 'goal_target_approaching',
        category: 'savings',
        eventKey: `goal-target:${goal.id}:${goal.targetDate}`,
      });
    }
  }

  // 3. Financial reminders (once per calendar month)
  if (prefs.monthlyRemindersEnabled) {
    const monthTxs = transactions.filter((tx) => tx.date.slice(0, 7) === monthKey);
    if (monthTxs.length > 0) {
      let monthIncome = 0;
      for (const tx of monthTxs) {
        if (tx.type === 'income') monthIncome += tx.amount;
      }
      const monthExpenses = getMonthlyExpenses(monthTxs, monthKey);
      const netSavings = Math.round((monthIncome - monthExpenses) * 100) / 100;

      pushIfNew({
        title: `${periodLabel} Financial Summary`,
        message: `${periodLabel} snapshot: ${fmt(monthIncome)} income, ${fmt(monthExpenses)} expenses, and ${fmt(netSavings)} net cash flow.`,
        type: 'reminder_monthly_summary',
        category: 'reminder',
        eventKey: `reminder-monthly-summary:${monthKey}`,
      });

      if (monthExpenses > 0) {
        const breakdown = buildCategoryExpenseBreakdown(monthTxs, monthKey);
        const topCat = breakdown[0];
        const topDetail = topCat
          ? ` Top category so far: ${topCat.category} (${fmt(topCat.amount)}).`
          : '';
        pushIfNew({
          title: 'Reminder: Review Monthly Spending',
          message: `Take a moment to review your ${periodLabel} expenses (${fmt(monthExpenses)} recorded).${topDetail}`,
          type: 'reminder_review_spending',
          category: 'reminder',
          eventKey: `reminder-review-spending:${monthKey}`,
        });
      }
    }

    if (activeGoalsCount > 0) {
      pushIfNew({
        title: 'Reminder: Update Savings Goals',
        message: `You have ${activeGoalsCount} active savings ${activeGoalsCount === 1 ? 'goal' : 'goals'} in progress. Log a contribution to stay on schedule.`,
        type: 'reminder_update_goals',
        category: 'reminder',
        eventKey: `reminder-update-goals:${monthKey}`,
      });
    }
  }

  return candidates;
}

export interface NormalizedNotificationPayload {
  title: string;
  message: string;
  type: NotificationType;
  category: NotificationCategory;
  eventKey: string;
  isRead: boolean;
}

export type ServerNotificationValidationResult =
  | { valid: true; data: NormalizedNotificationPayload }
  | {
      valid: false;
      errors: Partial<Record<'title' | 'message' | 'type' | 'category' | 'eventKey', string>>;
    };

export function validateServerNotificationPayload(
  payload: unknown,
): ServerNotificationValidationResult {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { valid: false, errors: { message: 'Invalid notification payload.' } };
  }

  const record = payload as Record<string, unknown>;
  const errors: Partial<Record<'title' | 'message' | 'type' | 'category' | 'eventKey', string>> =
    {};

  const title = typeof record.title === 'string' ? record.title.trim() : '';
  if (!title || title.length < 2) {
    errors.title = 'Notification title must be at least 2 characters.';
  } else if (title.length > 120) {
    errors.title = 'Notification title must be 120 characters or fewer.';
  }

  const message = typeof record.message === 'string' ? record.message.trim() : '';
  if (!message || message.length < 2) {
    errors.message = 'Notification message must be at least 2 characters.';
  } else if (message.length > 400) {
    errors.message = 'Notification message must be 400 characters or fewer.';
  }

  const rawType = typeof record.type === 'string' ? record.type.trim() : 'system';
  if (!NOTIFICATION_TYPES.includes(rawType as NotificationType)) {
    errors.type = 'Invalid notification type.';
  }

  const inferredCategory: NotificationCategory = rawType.startsWith('budget_')
    ? 'budget'
    : rawType.startsWith('goal_')
      ? 'savings'
      : 'reminder';

  const rawCategory =
    typeof record.category === 'string' && record.category.trim()
      ? record.category.trim()
      : inferredCategory;

  if (!NOTIFICATION_CATEGORIES.includes(rawCategory as NotificationCategory)) {
    errors.category = 'Notification category must be budget, savings, or reminder.';
  }

  const eventKey = typeof record.eventKey === 'string' ? record.eventKey.trim() : '';
  if (!eventKey || eventKey.length < 2) {
    errors.eventKey = 'Notification eventKey is required.';
  } else if (eventKey.length > 140) {
    errors.eventKey = 'Notification eventKey must be 140 characters or fewer.';
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    data: {
      title,
      message,
      type: rawType as NotificationType,
      category: rawCategory as NotificationCategory,
      eventKey,
      isRead: Boolean(record.isRead),
    },
  };
}

export function sortNotificationsDesc(list: AppNotification[]): AppNotification[] {
  return [...list].sort(
    (a, b) =>
      b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id),
  );
}

export function countUnreadNotifications(list: AppNotification[]): number {
  let count = 0;
  for (const item of list) {
    if (!item.isRead) count += 1;
  }
  return count;
}

export function formatNotificationTimestamp(
  isoString: string,
  referenceDate: Date = new Date(),
): string {
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return 'Recent';

  const diffMs = referenceDate.getTime() - parsed.getTime();
  if (diffMs >= 0 && diffMs < 60_000) return 'Just now';
  if (diffMs >= 60_000 && diffMs < 3_600_000) {
    return `${Math.floor(diffMs / 60_000)}m ago`;
  }
  if (diffMs >= 3_600_000 && diffMs < 86_400_000) {
    return `${Math.floor(diffMs / 3_600_000)}h ago`;
  }

  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(parsed);
}
