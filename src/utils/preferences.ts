import type { SupportedCurrency, ThemeMode, UserPreferences } from '../types/finance.ts';
import {
  validateDisplayName,
  validateEmail,
  validatePasswordForRegistration,
} from './authValidation.ts';

export interface CurrencyMeta {
  code: SupportedCurrency;
  label: string;
  symbol: string;
}

export const SUPPORTED_CURRENCIES: readonly CurrencyMeta[] = [
  { code: 'USD', label: 'US Dollar (USD)', symbol: '$' },
  { code: 'EUR', label: 'Euro (EUR)', symbol: '€' },
  { code: 'GBP', label: 'British Pound (GBP)', symbol: '£' },
  { code: 'INR', label: 'Indian Rupee (INR)', symbol: '₹' },
  { code: 'CAD', label: 'Canadian Dollar (CAD)', symbol: 'CA$' },
  { code: 'AUD', label: 'Australian Dollar (AUD)', symbol: 'A$' },
  { code: 'JPY', label: 'Japanese Yen (JPY)', symbol: '¥' },
] as const;

export const SUPPORTED_CURRENCY_CODES: readonly SupportedCurrency[] = SUPPORTED_CURRENCIES.map(
  (c) => c.code,
);

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  currency: 'USD',
  theme: 'light',
  budgetAlertThreshold: 80,
  savingsRateTarget: 20,
  monthStartDay: 1,
  inAppNotifications: true,
  budgetAlertsEnabled: true,
  categoryAlertsEnabled: true,
  goalAlertsEnabled: true,
  monthlyRemindersEnabled: true,
};

export function isSupportedCurrency(value: unknown): value is SupportedCurrency {
  return typeof value === 'string' && SUPPORTED_CURRENCY_CODES.includes(value as SupportedCurrency);
}

export function isValidThemeMode(value: unknown): value is ThemeMode {
  return value === 'light' || value === 'dark';
}

export function getCurrencySymbol(currency: string = 'USD'): string {
  const match = SUPPORTED_CURRENCIES.find((item) => item.code === currency);
  return match?.symbol ?? '$';
}

export function normalizeUserPreferences(input?: Partial<UserPreferences> | null): UserPreferences {
  if (!input || typeof input !== 'object') {
    return { ...DEFAULT_USER_PREFERENCES };
  }

  const threshold = Number(input.budgetAlertThreshold);
  const savingsTarget = Number(input.savingsRateTarget);
  const startDay = Number(input.monthStartDay);

  return {
    currency: isSupportedCurrency(input.currency)
      ? input.currency
      : DEFAULT_USER_PREFERENCES.currency,
    theme: isValidThemeMode(input.theme) ? input.theme : DEFAULT_USER_PREFERENCES.theme,
    budgetAlertThreshold:
      Number.isFinite(threshold) && threshold >= 50 && threshold <= 95
        ? Math.round(threshold)
        : DEFAULT_USER_PREFERENCES.budgetAlertThreshold,
    savingsRateTarget:
      Number.isFinite(savingsTarget) && savingsTarget >= 0 && savingsTarget <= 90
        ? Math.round(savingsTarget)
        : DEFAULT_USER_PREFERENCES.savingsRateTarget,
    monthStartDay:
      Number.isFinite(startDay) && startDay >= 1 && startDay <= 28
        ? Math.round(startDay)
        : DEFAULT_USER_PREFERENCES.monthStartDay,
    inAppNotifications:
      typeof input.inAppNotifications === 'boolean'
        ? input.inAppNotifications
        : DEFAULT_USER_PREFERENCES.inAppNotifications,
    budgetAlertsEnabled:
      typeof input.budgetAlertsEnabled === 'boolean'
        ? input.budgetAlertsEnabled
        : DEFAULT_USER_PREFERENCES.budgetAlertsEnabled,
    categoryAlertsEnabled:
      typeof input.categoryAlertsEnabled === 'boolean'
        ? input.categoryAlertsEnabled
        : DEFAULT_USER_PREFERENCES.categoryAlertsEnabled,
    goalAlertsEnabled:
      typeof input.goalAlertsEnabled === 'boolean'
        ? input.goalAlertsEnabled
        : DEFAULT_USER_PREFERENCES.goalAlertsEnabled,
    monthlyRemindersEnabled:
      typeof input.monthlyRemindersEnabled === 'boolean'
        ? input.monthlyRemindersEnabled
        : DEFAULT_USER_PREFERENCES.monthlyRemindersEnabled,
  };
}

export type PreferencesValidationResult =
  | { valid: true; data: Partial<UserPreferences> }
  | { valid: false; errors: Partial<Record<keyof UserPreferences | 'form', string>> };

export function validatePreferencesPayload(payload: unknown): PreferencesValidationResult {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { valid: false, errors: { form: 'Invalid preferences payload.' } };
  }

  const record = payload as Record<string, unknown>;
  const errors: Partial<Record<keyof UserPreferences | 'form', string>> = {};
  const data: Partial<UserPreferences> = {};

  if ('currency' in record) {
    if (!isSupportedCurrency(record.currency)) {
      errors.currency = 'Select a supported currency (USD, EUR, GBP, INR, CAD, AUD, or JPY).';
    } else {
      data.currency = record.currency;
    }
  }

  if ('theme' in record) {
    if (!isValidThemeMode(record.theme)) {
      errors.theme = 'Theme must be light or dark.';
    } else {
      data.theme = record.theme;
    }
  }

  if ('budgetAlertThreshold' in record) {
    const val = Number(record.budgetAlertThreshold);
    if (!Number.isFinite(val) || !Number.isInteger(val) || val < 50 || val > 95) {
      errors.budgetAlertThreshold = 'Budget alert threshold must be between 50% and 95%.';
    } else {
      data.budgetAlertThreshold = val;
    }
  }

  if ('savingsRateTarget' in record) {
    const val = Number(record.savingsRateTarget);
    if (!Number.isFinite(val) || !Number.isInteger(val) || val < 0 || val > 90) {
      errors.savingsRateTarget = 'Savings target rate must be between 0% and 90%.';
    } else {
      data.savingsRateTarget = val;
    }
  }

  if ('monthStartDay' in record) {
    const val = Number(record.monthStartDay);
    if (!Number.isFinite(val) || !Number.isInteger(val) || val < 1 || val > 28) {
      errors.monthStartDay = 'Billing cycle start day must be between 1 and 28.';
    } else {
      data.monthStartDay = val;
    }
  }

  const booleanKeys: Array<
    keyof Pick<
      UserPreferences,
      | 'inAppNotifications'
      | 'budgetAlertsEnabled'
      | 'categoryAlertsEnabled'
      | 'goalAlertsEnabled'
      | 'monthlyRemindersEnabled'
    >
  > = [
    'inAppNotifications',
    'budgetAlertsEnabled',
    'categoryAlertsEnabled',
    'goalAlertsEnabled',
    'monthlyRemindersEnabled',
  ];

  for (const key of booleanKeys) {
    if (key in record) {
      if (typeof record[key] !== 'boolean') {
        errors[key] = 'Preference toggle must be true or false.';
      } else {
        data[key] = record[key] as boolean;
      }
    }
  }

  if (Object.keys(errors).length === 0 && Object.keys(data).length === 0) {
    errors.form = 'Provide at least one preference field to update.';
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  return { valid: true, data };
}

export type ProfileUpdateValidationResult =
  | { valid: true; data: { name: string; email?: string } }
  | { valid: false; errors: Partial<Record<'name' | 'email' | 'form', string>> };

export function validateProfileUpdatePayload(payload: unknown): ProfileUpdateValidationResult {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { valid: false, errors: { form: 'Invalid profile payload.' } };
  }

  const record = payload as Record<string, unknown>;
  const errors: Partial<Record<'name' | 'email' | 'form', string>> = {};

  const rawName = typeof record.name === 'string' ? record.name : '';
  const nameError = validateDisplayName(rawName);
  if (nameError) {
    errors.name = nameError;
  }

  let normalizedEmail: string | undefined;
  if ('email' in record && record.email !== undefined && record.email !== null && record.email !== '') {
    const rawEmail = typeof record.email === 'string' ? record.email : '';
    const emailError = validateEmail(rawEmail);
    if (emailError) {
      errors.email = emailError;
    } else {
      normalizedEmail = rawEmail.trim().toLowerCase();
    }
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    data: {
      name: rawName.trim(),
      ...(normalizedEmail ? { email: normalizedEmail } : {}),
    },
  };
}

export interface PasswordChangeInput {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

export function validatePasswordChangeInput(input: PasswordChangeInput): {
  valid: boolean;
  errors: Partial<Record<keyof PasswordChangeInput, string>>;
} {
  const errors: Partial<Record<keyof PasswordChangeInput, string>> = {};

  if (!input.currentPassword) {
    errors.currentPassword = 'Enter your current password to verify your identity.';
  }

  const newErr = validatePasswordForRegistration(input.newPassword);
  if (newErr) {
    errors.newPassword = newErr;
  } else if (input.currentPassword && input.newPassword === input.currentPassword) {
    errors.newPassword = 'New password must be different from your current password.';
  }

  if (!input.confirmPassword) {
    errors.confirmPassword = 'Confirm your new password.';
  } else if (input.newPassword !== input.confirmPassword) {
    errors.confirmPassword = 'New passwords do not match.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validateDeleteConfirmation(params: {
  confirmationText: string;
  requirePassword: boolean;
  password: string;
}): {
  valid: boolean;
  errors: Partial<Record<'confirmationText' | 'password', string>>;
} {
  const errors: Partial<Record<'confirmationText' | 'password', string>> = {};

  if (params.confirmationText.trim().toUpperCase() !== 'DELETE') {
    errors.confirmationText = 'Type DELETE to confirm permanent account deletion.';
  }

  if (params.requirePassword && !params.password) {
    errors.password = 'Enter your current password to authorize account deletion.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}
