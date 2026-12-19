import test from 'node:test';
import assert from 'node:assert/strict';
import { formatCurrency } from './finance';
import { evaluateNotificationCandidates } from './notifications';
import {
  DEFAULT_USER_PREFERENCES,
  getCurrencySymbol,
  normalizeUserPreferences,
  validateDeleteConfirmation,
  validatePasswordChangeInput,
  validatePreferencesPayload,
  validateProfileUpdatePayload,
} from './preferences';

test('validatePreferencesPayload accepts valid financial, theme, and notification settings', () => {
  const result = validatePreferencesPayload({
    currency: 'EUR',
    theme: 'dark',
    budgetAlertThreshold: 85,
    savingsRateTarget: 25,
    monthStartDay: 5,
    inAppNotifications: true,
    budgetAlertsEnabled: true,
    categoryAlertsEnabled: false,
    goalAlertsEnabled: true,
    monthlyRemindersEnabled: false,
  });

  assert.equal(result.valid, true);
  if (result.valid) {
    assert.equal(result.data.currency, 'EUR');
    assert.equal(result.data.theme, 'dark');
    assert.equal(result.data.budgetAlertThreshold, 85);
    assert.equal(result.data.categoryAlertsEnabled, false);
  }
});

test('validatePreferencesPayload rejects unsupported currencies, invalid themes, and out-of-range thresholds', () => {
  const result = validatePreferencesPayload({
    currency: 'BTC',
    theme: 'midnight',
    budgetAlertThreshold: 120,
    savingsRateTarget: -5,
    monthStartDay: 31,
    inAppNotifications: 'yes',
  });

  assert.equal(result.valid, false);
  if (!result.valid) {
    assert.ok(result.errors.currency);
    assert.ok(result.errors.theme);
    assert.ok(result.errors.budgetAlertThreshold);
    assert.ok(result.errors.savingsRateTarget);
    assert.ok(result.errors.monthStartDay);
    assert.ok(result.errors.inAppNotifications);
  }
});

test('validateProfileUpdatePayload validates display name and optional email', () => {
  const bad = validateProfileUpdatePayload({ name: 'A', email: 'not-an-email' });
  assert.equal(bad.valid, false);
  if (!bad.valid) {
    assert.ok(bad.errors.name);
    assert.ok(bad.errors.email);
  }

  const good = validateProfileUpdatePayload({ name: '  Isha Lanjekar ', email: 'ISHA@EXAMPLE.COM ' });
  assert.equal(good.valid, true);
  if (good.valid) {
    assert.equal(good.data.name, 'Isha Lanjekar');
    assert.equal(good.data.email, 'isha@example.com');
  }
});

test('validatePasswordChangeInput enforces current password, strength, difference, and match', () => {
  const mismatch = validatePasswordChangeInput({
    currentPassword: 'OldPassword1',
    newPassword: 'OldPassword1',
    confirmPassword: 'Different1',
  });
  assert.equal(mismatch.valid, false);
  assert.ok(mismatch.errors.newPassword);
  assert.ok(mismatch.errors.confirmPassword);

  const valid = validatePasswordChangeInput({
    currentPassword: 'OldPassword1',
    newPassword: 'NewSecurePassword9',
    confirmPassword: 'NewSecurePassword9',
  });
  assert.equal(valid.valid, true);
});

test('validateDeleteConfirmation requires DELETE phrase and password when required', () => {
  const missing = validateDeleteConfirmation({
    confirmationText: 'remove',
    requirePassword: true,
    password: '',
  });
  assert.equal(missing.valid, false);
  assert.ok(missing.errors.confirmationText);
  assert.ok(missing.errors.password);

  const ok = validateDeleteConfirmation({
    confirmationText: 'delete',
    requirePassword: false,
    password: '',
  });
  assert.equal(ok.valid, true);
});

test('currency symbol and multi-currency formatting work cleanly', () => {
  assert.equal(getCurrencySymbol('EUR'), '€');
  assert.equal(getCurrencySymbol('INR'), '₹');
  assert.match(formatCurrency(1250, 'EUR'), /€1,250\.00/);
  assert.match(formatCurrency(1250, 'JPY'), /¥1,250/);
  assert.deepEqual(normalizeUserPreferences(null), DEFAULT_USER_PREFERENCES);
});

test('evaluateNotificationCandidates respects notification preference toggles and custom threshold', () => {
  const baseInput = {
    referenceDate: new Date('2026-12-18T12:00:00'),
    existingNotifications: [],
    transactions: [
      {
        id: 't1',
        title: 'Salary',
        amount: 5000,
        type: 'income' as const,
        category: 'Salary',
        date: '2026-12-01',
        paymentMethod: 'Bank Transfer',
      },
      {
        id: 't2',
        title: 'Groceries',
        amount: 750,
        type: 'expense' as const,
        category: 'Food',
        date: '2026-12-10',
        paymentMethod: 'Card',
      },
    ],
    budgets: [
      {
        id: 'b1',
        kind: 'monthly' as const,
        category: 'Monthly Overall',
        limit: 1000,
        monthKey: '2026-12',
        period: 'December 2026',
      },
    ],
    goals: [
      {
        id: 'g1',
        name: 'Emergency Fund',
        targetAmount: 1000,
        currentAmount: 600,
        targetDate: '2026-12-25',
      },
    ],
  };

  // Master switch off produces zero notifications
  const muted = evaluateNotificationCandidates({
    ...baseInput,
    preferences: { inAppNotifications: false },
  });
  assert.equal(muted.length, 0);

  // Lower threshold to 70% triggers monthly budget warning at 75% spend, and disables reminders
  const custom = evaluateNotificationCandidates({
    ...baseInput,
    preferences: {
      currency: 'EUR',
      budgetAlertThreshold: 70,
      budgetAlertsEnabled: true,
      monthlyRemindersEnabled: false,
      goalAlertsEnabled: false,
    },
  });
  assert.equal(custom.length, 1);
  assert.equal(custom[0].type, 'budget_monthly_80');
  assert.match(custom[0].message, /€750\.00/);
});
