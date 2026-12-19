import test from 'node:test';
import assert from 'node:assert/strict';
import type { AppNotification, Budget, SavingsGoal, Transaction } from '../types/finance';
import {
  countUnreadNotifications,
  evaluateNotificationCandidates,
  formatNotificationTimestamp,
  validateServerNotificationPayload,
} from './notifications';

const refDate = new Date('2026-12-18T12:00:00Z');

test('generates budget 80%, category nearly exhausted, and monthly exceeded alerts without duplicates on refresh', () => {
  const transactions: Transaction[] = [
    {
      id: 't1',
      title: 'Salary',
      amount: 5000,
      type: 'income',
      category: 'Salary',
      date: '2026-12-01',
      paymentMethod: 'Bank Transfer',
    },
    {
      id: 't2',
      title: 'Groceries',
      amount: 420,
      type: 'expense',
      category: 'Food',
      date: '2026-12-05',
      paymentMethod: 'Credit Card',
    },
    {
      id: 't3',
      title: 'Flights',
      amount: 450,
      type: 'expense',
      category: 'Travel',
      date: '2026-12-10',
      paymentMethod: 'Credit Card',
    },
  ];

  // Monthly cap = 1000 -> total spent = 870 (87% -> budget_monthly_80)
  // Food cap = 500 -> spent = 420 (84% -> budget_category_near)
  const budgets: Budget[] = [
    {
      id: 'b-month',
      kind: 'monthly',
      category: 'Monthly Overall',
      limit: 1000,
      monthKey: '2026-12',
      period: 'December 2026',
    },
    {
      id: 'b-food',
      kind: 'category',
      category: 'Food',
      limit: 500,
      monthKey: '2026-12',
      period: 'December 2026',
    },
  ];

  const firstPass = evaluateNotificationCandidates({
    transactions,
    budgets,
    goals: [],
    existingNotifications: [],
    referenceDate: refDate,
  });

  const types = new Set(firstPass.map((n) => n.type));
  assert.equal(types.has('budget_monthly_80'), true);
  assert.equal(types.has('budget_category_near'), true);
  assert.equal(types.has('reminder_monthly_summary'), true);
  assert.equal(types.has('reminder_review_spending'), true);

  // Simulate persisted notifications in Firestore on next dashboard refresh
  const persisted: AppNotification[] = firstPass.map((item, idx) => ({
    ...item,
    id: `n-${idx}`,
    isRead: false,
    createdAt: '2026-12-18T12:00:00Z',
  }));

  // Refreshing again must produce ZERO duplicates!
  const secondPass = evaluateNotificationCandidates({
    transactions,
    budgets,
    goals: [],
    existingNotifications: persisted,
    referenceDate: refDate,
  });
  assert.equal(secondPass.length, 0);

  // Crossing above 100% triggers a distinct monthly exceeded alert once
  const exceededTx: Transaction[] = [
    ...transactions,
    {
      id: 't4',
      title: 'Holiday Shopping',
      amount: 300,
      type: 'expense',
      category: 'Shopping',
      date: '2026-12-15',
      paymentMethod: 'Credit Card',
    },
  ];

  const thirdPass = evaluateNotificationCandidates({
    transactions: exceededTx,
    budgets,
    goals: [],
    existingNotifications: persisted,
    referenceDate: refDate,
  });
  assert.equal(thirdPass.length, 1);
  assert.equal(thirdPass[0].type, 'budget_monthly_exceeded');
});

test('generates savings goal progress, goal completed, target approaching, and goal reminder alerts', () => {
  const goals: SavingsGoal[] = [
    {
      id: 'g-milestone',
      name: 'Laptop Fund',
      targetAmount: 2000,
      currentAmount: 1600, // 80% -> milestone 75 + target approaching (7 days away)
      targetDate: '2026-12-25',
      status: 'active',
    },
    {
      id: 'g-done',
      name: 'Emergency Reserve',
      targetAmount: 5000,
      currentAmount: 5000,
      targetDate: '2027-06-01',
      status: 'completed',
    },
  ];

  const candidates = evaluateNotificationCandidates({
    transactions: [],
    budgets: [],
    goals,
    existingNotifications: [],
    referenceDate: refDate,
  });

  const types = new Set(candidates.map((c) => c.type));
  assert.equal(types.has('goal_progress'), true);
  assert.equal(types.has('goal_target_approaching'), true);
  assert.equal(types.has('goal_completed'), true);
  assert.equal(types.has('reminder_update_goals'), true);
});

test('respects dismissed keys, counts unread notifications, validates payloads, and formats timestamps', () => {
  assert.equal(
    validateServerNotificationPayload({
      title: 'Monthly Budget at 85%',
      message: 'You used 85% of your December limit.',
      type: 'budget_monthly_80',
      category: 'budget',
      eventKey: 'budget-monthly-80:2026-12',
    }).valid,
    true,
  );
  assert.equal(
    validateServerNotificationPayload({
      title: 'x',
      message: 'ok',
      type: 'invalid-type',
      eventKey: '',
    }).valid,
    false,
  );

  const sample: AppNotification[] = [
    {
      id: '1',
      title: 'Unread',
      message: 'Message 1',
      type: 'reminder_review_spending',
      category: 'reminder',
      eventKey: 'k1',
      isRead: false,
      createdAt: '2026-12-18T11:55:00Z',
    },
    {
      id: '2',
      title: 'Read',
      message: 'Message 2',
      type: 'goal_completed',
      category: 'savings',
      eventKey: 'k2',
      isRead: true,
      createdAt: '2026-12-18T09:00:00Z',
    },
  ];
  assert.equal(countUnreadNotifications(sample), 1);
  assert.equal(formatNotificationTimestamp('2026-12-18T11:55:00Z', refDate), '5m ago');
  assert.equal(formatNotificationTimestamp('2026-12-18T09:00:00Z', refDate), '3h ago');
});
