import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  LogOut,
  Mail,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
  Trash2,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import {
  Button,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Modal,
  Select,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useFinance } from '../context/FinanceContext';
import { usePreferences } from '../context/PreferencesContext';
import { hasGoogleProvider, hasPasswordProvider } from '../lib/firebase';
import type { SupportedCurrency, ThemeMode, UserPreferences } from '../types/finance';
import { validateDisplayName, validateEmail } from '../utils/authValidation';
import { formatCurrency } from '../utils/finance';
import {
  SUPPORTED_CURRENCIES,
  validateDeleteConfirmation,
  validatePasswordChangeInput,
  validatePreferencesPayload,
} from '../utils/preferences';

function formatMemberDate(iso?: string): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(parsed);
}

interface ToggleSwitchRowProps {
  id: string;
  title: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onToggle: (next: boolean) => void;
}

function ToggleSwitchRow({
  id,
  title,
  description,
  checked,
  disabled = false,
  onToggle,
}: ToggleSwitchRowProps) {
  return (
    <div
      className={[
        'py-3.5 first:pt-0 last:pb-0 flex items-center justify-between gap-4',
        disabled ? 'opacity-60' : '',
      ].join(' ')}
    >
      <div className="min-w-0">
        <label
          htmlFor={id}
          className={[
            'text-sm font-medium text-[#15232D] dark:text-[#F1F5F8] block',
            disabled ? 'cursor-not-allowed' : 'cursor-pointer',
          ].join(' ')}
        >
          {title}
        </label>
        <p className="text-xs text-[#334155] dark:text-[#A6B5C1] mt-0.5 leading-relaxed">
          {description}
        </p>
      </div>

      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onToggle(!checked)}
        className={[
          'relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors duration-150',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#15232D] dark:focus-visible:outline-[#C5E3D2]',
          disabled ? 'cursor-not-allowed' : 'cursor-pointer',
          checked
            ? 'bg-[#164A31] dark:bg-[#49A377]'
            : 'bg-[#CFD1C8] dark:bg-[#2B4052]',
        ].join(' ')}
      >
        <span
          aria-hidden="true"
          className={[
            'pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-sm transform transition-transform duration-150',
            checked ? 'translate-x-5' : 'translate-x-0',
          ].join(' ')}
        />
      </button>
    </div>
  );
}

export function SettingsPage() {
  const navigate = useNavigate();
  const {
    user,
    profile,
    updateDisplayName,
    updateUserEmail,
    changePassword,
    deleteAccount,
    refreshProfile,
    logout,
  } = useAuth();
  const {
    preferences,
    profileTimestamps,
    loading: prefsLoading,
    saving: prefsSaving,
    error: prefsContextError,
    updatePreferences,
    setTheme,
  } = usePreferences();
  const { seedSampleData, seeding } = useFinance();

  const isPasswordAccount = hasPasswordProvider(user);
  const isGoogleAccount = hasGoogleProvider(user);
  const currentName = profile?.name ?? user?.displayName ?? '';
  const currentEmail = profile?.email ?? user?.email ?? '';
  const initials =
    currentName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || 'AM';
  const memberSince = formatMemberDate(profileTimestamps.createdAt);

  // Profile name state
  const [displayName, setDisplayName] = useState(currentName);
  const [nameError, setNameError] = useState<string | undefined>();
  const [nameSaved, setNameSaved] = useState(false);
  const [savingName, setSavingName] = useState(false);

  // Sync displayName when hydrated profile changes
  useEffect(() => {
    setDisplayName(currentName);
  }, [currentName]);

  // Email change state
  const [newEmail, setNewEmail] = useState('');
  const [emailPassword, setEmailPassword] = useState('');
  const [showEmailPassword, setShowEmailPassword] = useState(false);
  const [emailErrors, setEmailErrors] = useState<{
    newEmail?: string;
    password?: string;
    form?: string;
  }>({});
  const [emailSuccess, setEmailSuccess] = useState<string | null>(null);
  const [savingEmail, setSavingEmail] = useState(false);
  const [refreshingProfile, setRefreshingProfile] = useState(false);

  // Financial preferences state
  const [currencyDraft, setCurrencyDraft] = useState<SupportedCurrency>(preferences.currency);
  const [thresholdDraft, setThresholdDraft] = useState(String(preferences.budgetAlertThreshold));
  const [savingsTargetDraft, setSavingsTargetDraft] = useState(String(preferences.savingsRateTarget));
  const [monthStartDraft, setMonthStartDraft] = useState(String(preferences.monthStartDay));
  const [financialErrors, setFinancialErrors] = useState<Record<string, string>>({});
  const [financialSaved, setFinancialSaved] = useState(false);
  const [savingFinancial, setSavingFinancial] = useState(false);

  useEffect(() => {
    setCurrencyDraft(preferences.currency);
    setThresholdDraft(String(preferences.budgetAlertThreshold));
    setSavingsTargetDraft(String(preferences.savingsRateTarget));
    setMonthStartDraft(String(preferences.monthStartDay));
  }, [
    preferences.currency,
    preferences.budgetAlertThreshold,
    preferences.savingsRateTarget,
    preferences.monthStartDay,
  ]);

  const financialDirty =
    currencyDraft !== preferences.currency ||
    thresholdDraft !== String(preferences.budgetAlertThreshold) ||
    savingsTargetDraft !== String(preferences.savingsRateTarget) ||
    monthStartDraft !== String(preferences.monthStartDay);

  // Notification toggle feedback
  const [notifError, setNotifError] = useState<string | null>(null);
  const [notifSaved, setNotifSaved] = useState(false);

  // Password change state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [passwordErrors, setPasswordErrors] = useState<{
    currentPassword?: string;
    newPassword?: string;
    confirmPassword?: string;
    form?: string;
  }>({});
  const [passwordSuccess, setPasswordSuccess] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  // Sample ledger feedback
  const [seedMessage, setSeedMessage] = useState<string | null>(null);
  const [seedError, setSeedError] = useState<string | null>(null);

  // Delete account modal state
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [showDeletePassword, setShowDeletePassword] = useState(false);
  const [deleteErrors, setDeleteErrors] = useState<{
    confirmationText?: string;
    password?: string;
    form?: string;
  }>({});
  const [deletingAccount, setDeletingAccount] = useState(false);

  const handleSaveName = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNameSaved(false);
    const err = validateDisplayName(displayName);
    if (err) {
      setNameError(err);
      return;
    }

    setSavingName(true);
    setNameError(undefined);
    try {
      await updateDisplayName(displayName);
      setNameSaved(true);
      window.setTimeout(() => setNameSaved(false), 3500);
    } catch (updateErr) {
      setNameError(updateErr instanceof Error ? updateErr.message : 'Unable to save your name.');
    } finally {
      setSavingName(false);
    }
  };

  const handleUpdateEmail = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setEmailSuccess(null);
    const nextErrors: { newEmail?: string; password?: string; form?: string } = {};

    const emailErr = validateEmail(newEmail);
    if (emailErr) {
      nextErrors.newEmail = emailErr;
    } else if (newEmail.trim().toLowerCase() === currentEmail.trim().toLowerCase()) {
      nextErrors.newEmail = 'Enter a different email address from your current one.';
    }

    if (!emailPassword) {
      nextErrors.password = 'Enter your current password to authorize this email change.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setEmailErrors(nextErrors);
      return;
    }

    setSavingEmail(true);
    setEmailErrors({});
    try {
      await updateUserEmail(emailPassword, newEmail);
      setEmailSuccess(
        `Verification link sent to ${newEmail.trim().toLowerCase()}. Click the link in your inbox, then select Refresh Status.`,
      );
      setNewEmail('');
      setEmailPassword('');
    } catch (err) {
      setEmailErrors({
        form: err instanceof Error ? err.message : 'Unable to update email address.',
      });
    } finally {
      setSavingEmail(false);
    }
  };

  const handleRefreshProfile = async () => {
    setRefreshingProfile(true);
    try {
      await refreshProfile();
    } finally {
      setRefreshingProfile(false);
    }
  };

  const handleSelectTheme = async (mode: ThemeMode) => {
    if (preferences.theme === mode) return;
    try {
      await setTheme(mode);
    } catch {
      // Error surfaced via prefsContextError
    }
  };

  const handleSaveFinancialPreferences = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFinancialSaved(false);
    setFinancialErrors({});

    const validation = validatePreferencesPayload({
      currency: currencyDraft,
      budgetAlertThreshold: Number(thresholdDraft),
      savingsRateTarget: Number(savingsTargetDraft),
      monthStartDay: Number(monthStartDraft),
    });

    if (!validation.valid) {
      const next: Record<string, string> = {};
      for (const [key, value] of Object.entries(validation.errors)) {
        if (value) next[key] = value;
      }
      setFinancialErrors(next);
      return;
    }

    setSavingFinancial(true);
    try {
      await updatePreferences(validation.data);
      setFinancialSaved(true);
      window.setTimeout(() => setFinancialSaved(false), 3500);
    } catch (err) {
      setFinancialErrors({
        form: err instanceof Error ? err.message : 'Unable to save financial preferences.',
      });
    } finally {
      setSavingFinancial(false);
    }
  };

  const handleResetFinancialDraft = () => {
    setCurrencyDraft(preferences.currency);
    setThresholdDraft(String(preferences.budgetAlertThreshold));
    setSavingsTargetDraft(String(preferences.savingsRateTarget));
    setMonthStartDraft(String(preferences.monthStartDay));
    setFinancialErrors({});
    setFinancialSaved(false);
  };

  const handleToggleNotification = async (
    key: keyof Pick<
      UserPreferences,
      | 'inAppNotifications'
      | 'budgetAlertsEnabled'
      | 'categoryAlertsEnabled'
      | 'goalAlertsEnabled'
      | 'monthlyRemindersEnabled'
    >,
    nextValue: boolean,
  ) => {
    setNotifError(null);
    setNotifSaved(false);
    try {
      await updatePreferences({ [key]: nextValue });
      setNotifSaved(true);
      window.setTimeout(() => setNotifSaved(false), 2500);
    } catch (err) {
      setNotifError(
        err instanceof Error ? err.message : 'Unable to update notification preference.',
      );
    }
  };

  const handleChangePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPasswordSuccess(false);
    const check = validatePasswordChangeInput({
      currentPassword,
      newPassword,
      confirmPassword: confirmNewPassword,
    });

    if (!check.valid) {
      setPasswordErrors(check.errors);
      return;
    }

    setSavingPassword(true);
    setPasswordErrors({});
    try {
      await changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setPasswordSuccess(true);
      window.setTimeout(() => setPasswordSuccess(false), 5000);
    } catch (err) {
      setPasswordErrors({
        form: err instanceof Error ? err.message : 'Unable to change password.',
      });
    } finally {
      setSavingPassword(false);
    }
  };

  const handleLoadSample = async () => {
    setSeedMessage(null);
    setSeedError(null);
    try {
      await seedSampleData();
      setSeedMessage('Sample ledger added to your account.');
      window.setTimeout(() => setSeedMessage(null), 4000);
    } catch (err) {
      setSeedError(
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : 'Unable to load sample ledger right now.',
      );
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const openDeleteModal = () => {
    setDeleteConfirmText('');
    setDeletePassword('');
    setDeleteErrors({});
    setDeleteModalOpen(true);
  };

  const handleConfirmDeleteAccount = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const check = validateDeleteConfirmation({
      confirmationText: deleteConfirmText,
      requirePassword: isPasswordAccount,
      password: deletePassword,
    });

    if (!check.valid) {
      setDeleteErrors(check.errors);
      return;
    }

    setDeletingAccount(true);
    setDeleteErrors({});
    try {
      await deleteAccount(isPasswordAccount ? deletePassword : undefined);
      setDeleteModalOpen(false);
      navigate('/login', { replace: true });
    } catch (err) {
      setDeleteErrors({
        form: err instanceof Error ? err.message : 'Unable to delete your account.',
      });
    } finally {
      setDeletingAccount(false);
    }
  };

  const providerLabel =
    isPasswordAccount && isGoogleAccount
      ? 'Email & Google'
      : isGoogleAccount
        ? 'Google Account'
        : 'Email & Password';

  return (
    <div className="flex flex-col gap-6 max-w-5xl">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#334155] dark:text-[#A6B5C1] mb-1">
            Account & Personal Preferences
          </p>
          <h2 className="font-display text-2xl sm:text-[28px] font-semibold tracking-[-0.02em] text-[#15232D] dark:text-[#F1F5F8]">
            Profile & Settings
          </h2>
        </div>

        <Button
          variant="secondary"
          size="sm"
          leftIcon={<LogOut className="w-4 h-4" aria-hidden="true" />}
          onClick={() => void handleLogout()}
        >
          Sign Out
        </Button>
      </div>

      {user && !user.emailVerified ? (
        <div
          role="status"
          className="rounded-[14px] border border-[#E7D8B6] bg-[#FAF6EC] dark:border-[#4B3D22] dark:bg-[#2A2315] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#6D4F18] dark:text-[#E5C98E]"
        >
          <span>
            Verify your email address from your inbox to persist profile changes and financial preferences across sessions.
          </span>
          <Button
            variant="secondary"
            size="sm"
            disabled={refreshingProfile}
            onClick={() => void handleRefreshProfile()}
          >
            {refreshingProfile ? 'Checking...' : 'Refresh Status'}
          </Button>
        </div>
      ) : null}

      {prefsContextError ? (
        <div
          role="alert"
          className="rounded-[14px] border border-[#FECACA] bg-[#FEF2F2] dark:border-[#5D2A2D] dark:bg-[#2E181A] px-4 py-3 text-xs text-[#991B1B] dark:text-[#FCA5A5]"
        >
          {prefsContextError}
        </div>
      ) : null}

      {/* 1. User Profile */}
      <Card padding="md">
        <CardHeader>
          <div>
            <CardTitle>User Profile</CardTitle>
            <CardDescription>
              Manage your account identity, email address, and verification status.
            </CardDescription>
          </div>
          <Button
            variant="ghost"
            size="sm"
            leftIcon={
              <RefreshCw
                className={`w-3.5 h-3.5 ${refreshingProfile ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            }
            disabled={refreshingProfile}
            onClick={() => void handleRefreshProfile()}
          >
            Refresh
          </Button>
        </CardHeader>

        {/* Identity Summary Strip */}
        <div className="rounded-[12px] border border-[#E2E3DC] bg-[#F5F5F0]/70 dark:border-[#233442] dark:bg-[#0F1922] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3.5 min-w-0">
            <span
              aria-hidden="true"
              className="w-12 h-12 rounded-[12px] bg-[#15232D] text-[#C5E3D2] dark:bg-[#C5E3D2] dark:text-[#15232D] font-display text-base font-bold flex items-center justify-center shrink-0"
            >
              {initials}
            </span>
            <div className="min-w-0">
              <p className="font-display text-base font-semibold text-[#15232D] dark:text-[#F1F5F8] truncate">
                {currentName || 'Arthly Member'}
              </p>
              <p className="text-xs text-[#334155] dark:text-[#CAD6E0] truncate">
                {currentEmail || 'No email address'}
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#334155] dark:text-[#A6B5C1]">
                <span>{providerLabel}</span>
                {memberSince ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Member since {memberSince}</span>
                  </>
                ) : null}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {user?.emailVerified ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#164A31] dark:text-[#A6D9BE]">
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                Email Verified
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6D4F18] dark:text-[#E5C98E]">
                <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                Verification Pending
              </span>
            )}
          </div>
        </div>

        {/* Edit Name Form */}
        <form onSubmit={handleSaveName} className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end pb-6 border-b border-[#E2E3DC] dark:border-[#233442]" noValidate>
          <div className="md:col-span-6">
            <Input
              label="Full Name"
              autoComplete="name"
              placeholder="Your full name"
              value={displayName}
              error={nameError}
              onChange={(e) => {
                setDisplayName(e.target.value);
                if (nameError) setNameError(undefined);
                if (nameSaved) setNameSaved(false);
              }}
            />
          </div>
          <div className="md:col-span-6 flex items-center gap-3 md:pb-0.5">
            <Button
              type="submit"
              disabled={savingName || displayName.trim() === currentName.trim()}
            >
              {savingName ? 'Saving...' : 'Save Name'}
            </Button>
            {nameSaved ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#164A31] dark:text-[#A6D9BE]">
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                Name updated
              </span>
            ) : null}
          </div>
        </form>

        {/* Edit Email Form */}
        <div className="pt-6">
          <div className="flex items-center gap-2 mb-3">
            <Mail className="w-4 h-4 text-[#334155] dark:text-[#CAD6E0]" aria-hidden="true" />
            <h3 className="font-display text-sm font-semibold text-[#15232D] dark:text-[#F1F5F8]">
              Email Address
            </h3>
          </div>

          {isPasswordAccount ? (
            <form onSubmit={handleUpdateEmail} className="flex flex-col gap-4" noValidate>
              {emailErrors.form ? (
                <div
                  role="alert"
                  className="rounded-[10px] border border-[#FECACA] bg-[#FEF2F2] dark:border-[#5D2A2D] dark:bg-[#2E181A] px-3.5 py-2.5 text-xs text-[#991B1B] dark:text-[#FCA5A5]"
                >
                  {emailErrors.form}
                </div>
              ) : null}

              {emailSuccess ? (
                <div
                  role="status"
                  className="rounded-[10px] border border-[#C5E3D2] bg-[#EEF7F2] dark:border-[#244D3D] dark:bg-[#142B22] px-3.5 py-2.5 text-xs text-[#164A31] dark:text-[#A6D9BE]"
                >
                  {emailSuccess}
                </div>
              ) : null}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Input
                  label="New Email Address"
                  type="email"
                  autoComplete="email"
                  placeholder="new-email@example.com"
                  value={newEmail}
                  error={emailErrors.newEmail}
                  helperText="A confirmation link is sent before your email updates."
                  onChange={(e) => {
                    setNewEmail(e.target.value);
                    if (emailErrors.newEmail || emailErrors.form) {
                      setEmailErrors((prev) => ({ ...prev, newEmail: undefined, form: undefined }));
                    }
                  }}
                />

                <Input
                  label="Current Password"
                  type={showEmailPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Verify current password"
                  value={emailPassword}
                  error={emailErrors.password}
                  onChange={(e) => {
                    setEmailPassword(e.target.value);
                    if (emailErrors.password || emailErrors.form) {
                      setEmailErrors((prev) => ({ ...prev, password: undefined, form: undefined }));
                    }
                  }}
                  suffixNode={
                    <button
                      type="button"
                      onClick={() => setShowEmailPassword((prev) => !prev)}
                      aria-label={showEmailPassword ? 'Hide password' : 'Show password'}
                      className="text-[#334155] hover:text-[#15232D] dark:text-[#A6B5C1] dark:hover:text-[#F1F5F8] cursor-pointer"
                    >
                      {showEmailPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  }
                />
              </div>

              <div>
                <Button type="submit" variant="secondary" disabled={savingEmail}>
                  {savingEmail ? 'Sending Verification...' : 'Send Email Update Link'}
                </Button>
              </div>
            </form>
          ) : (
            <div className="rounded-[12px] border border-[#E2E3DC] bg-[#F5F5F0]/60 dark:border-[#233442] dark:bg-[#0F1922] px-4 py-3 text-xs text-[#334155] dark:text-[#CAD6E0]">
              Your email address (<span className="font-medium text-[#15232D] dark:text-[#F1F5F8]">{currentEmail}</span>) is managed directly by your Google account and cannot be modified here.
            </div>
          )}
        </div>
      </Card>

      {/* 2. Appearance */}
      <Card padding="md">
        <CardHeader>
          <div>
            <CardTitle>Appearance</CardTitle>
            <CardDescription>
              Choose between Light and Dark themes. Your preference applies across every screen and persists after refresh.
            </CardDescription>
          </div>
        </CardHeader>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <button
            type="button"
            aria-pressed={preferences.theme === 'light'}
            onClick={() => void handleSelectTheme('light')}
            className={[
              'text-left rounded-[14px] border p-4 transition-all cursor-pointer',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#15232D] dark:focus-visible:outline-[#C5E3D2]',
              preferences.theme === 'light'
                ? 'border-[#15232D] bg-[#F5F5F0]/60 ring-1 ring-[#15232D] dark:border-[#C5E3D2] dark:ring-[#C5E3D2] dark:bg-[#1A2B37]'
                : 'border-[#E2E3DC] bg-white hover:border-[#B4C2CD] dark:border-[#233442] dark:bg-[#0F1922] dark:hover:border-[#395367]',
            ].join(' ')}
          >
            <div
              aria-hidden="true"
              className="rounded-[10px] border border-[#E2E3DC] bg-[#F5F5F0] p-3 mb-3 flex gap-2.5 h-20"
            >
              <div className="w-8 rounded-[6px] bg-[#15232D] shrink-0" />
              <div className="flex-1 flex flex-col gap-2">
                <div className="h-3 rounded-[4px] bg-white border border-[#E2E3DC]" />
                <div className="flex-1 grid grid-cols-2 gap-1.5">
                  <div className="rounded-[4px] bg-white border border-[#E2E3DC]" />
                  <div className="rounded-[4px] bg-[#EEF7F2] border border-[#C5E3D2]" />
                </div>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sun className="w-4 h-4 text-[#6D4F18] dark:text-[#E5C98E]" aria-hidden="true" />
                <span className="font-display text-sm font-semibold text-[#15232D] dark:text-[#F1F5F8]">
                  Light Mode
                </span>
              </div>
              {preferences.theme === 'light' ? (
                <span className="text-xs font-semibold text-[#164A31] dark:text-[#A6D9BE]">
                  Active
                </span>
              ) : null}
            </div>
            <p className="mt-1 text-xs text-[#334155] dark:text-[#A6B5C1]">
              Warm ivory canvas with crisp white cards and navy accents.
            </p>
          </button>

          <button
            type="button"
            aria-pressed={preferences.theme === 'dark'}
            onClick={() => void handleSelectTheme('dark')}
            className={[
              'text-left rounded-[14px] border p-4 transition-all cursor-pointer',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#15232D] dark:focus-visible:outline-[#C5E3D2]',
              preferences.theme === 'dark'
                ? 'border-[#15232D] bg-[#F5F5F0]/60 ring-1 ring-[#15232D] dark:border-[#C5E3D2] dark:ring-[#C5E3D2] dark:bg-[#1A2B37]'
                : 'border-[#E2E3DC] bg-white hover:border-[#B4C2CD] dark:border-[#233442] dark:bg-[#0F1922] dark:hover:border-[#395367]',
            ].join(' ')}
          >
            <div
              aria-hidden="true"
              className="rounded-[10px] border border-[#233442] bg-[#0B1319] p-3 mb-3 flex gap-2.5 h-20"
            >
              <div className="w-8 rounded-[6px] bg-[#15232D] border border-[#233442] shrink-0" />
              <div className="flex-1 flex flex-col gap-2">
                <div className="h-3 rounded-[4px] bg-[#13202A] border border-[#233442]" />
                <div className="flex-1 grid grid-cols-2 gap-1.5">
                  <div className="rounded-[4px] bg-[#13202A] border border-[#233442]" />
                  <div className="rounded-[4px] bg-[#142B22] border border-[#244D3D]" />
                </div>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Moon className="w-4 h-4 text-[#15232D] dark:text-[#C5E3D2]" aria-hidden="true" />
                <span className="font-display text-sm font-semibold text-[#15232D] dark:text-[#F1F5F8]">
                  Dark Mode
                </span>
              </div>
              {preferences.theme === 'dark' ? (
                <span className="text-xs font-semibold text-[#164A31] dark:text-[#A6D9BE]">
                  Active
                </span>
              ) : null}
            </div>
            <p className="mt-1 text-xs text-[#334155] dark:text-[#A6B5C1]">
              Deep slate canvas calibrated for low-light focus and contrast.
            </p>
          </button>
        </div>
      </Card>

      {/* 3. Financial Preferences */}
      <Card padding="md">
        <CardHeader>
          <div>
            <CardTitle>Financial Preferences</CardTitle>
            <CardDescription>
              Configure your display currency, budget warning threshold, savings target, and monthly cycle start day.
            </CardDescription>
          </div>
          <span className="font-mono tabular-nums text-xs text-[#334155] dark:text-[#CAD6E0] shrink-0">
            Preview: {formatCurrency(1250.5, currencyDraft)}
          </span>
        </CardHeader>

        <form onSubmit={handleSaveFinancialPreferences} className="flex flex-col gap-5" noValidate>
          {financialErrors.form ? (
            <div
              role="alert"
              className="rounded-[10px] border border-[#FECACA] bg-[#FEF2F2] dark:border-[#5D2A2D] dark:bg-[#2E181A] px-3.5 py-2.5 text-xs text-[#991B1B] dark:text-[#FCA5A5]"
            >
              {financialErrors.form}
            </div>
          ) : null}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select
              label="Preferred Currency"
              value={currencyDraft}
              error={financialErrors.currency}
              options={SUPPORTED_CURRENCIES.map((item) => ({
                label: `${item.symbol} · ${item.label}`,
                value: item.code,
              }))}
              helperText="Updates formatting across dashboard, transactions, budgets, goals, and reports."
              onChange={(e) => {
                setCurrencyDraft(e.target.value as SupportedCurrency);
                setFinancialSaved(false);
                if (financialErrors.currency) {
                  setFinancialErrors((prev) => ({ ...prev, currency: '' }));
                }
              }}
            />

            <Input
              label="Budget Alert Threshold (%)"
              type="number"
              min="50"
              max="95"
              step="1"
              className="font-mono tabular-nums"
              value={thresholdDraft}
              error={financialErrors.budgetAlertThreshold}
              helperText="Triggers warning alerts between 50% and 95% utilization."
              onChange={(e) => {
                setThresholdDraft(e.target.value);
                setFinancialSaved(false);
                if (financialErrors.budgetAlertThreshold) {
                  setFinancialErrors((prev) => ({ ...prev, budgetAlertThreshold: '' }));
                }
              }}
            />

            <Input
              label="Monthly Savings Rate Target (%)"
              type="number"
              min="0"
              max="90"
              step="1"
              className="font-mono tabular-nums"
              value={savingsTargetDraft}
              error={financialErrors.savingsRateTarget}
              helperText="Personal benchmark for income retained (0% to 90%)."
              onChange={(e) => {
                setSavingsTargetDraft(e.target.value);
                setFinancialSaved(false);
                if (financialErrors.savingsRateTarget) {
                  setFinancialErrors((prev) => ({ ...prev, savingsRateTarget: '' }));
                }
              }}
            />

            <Input
              label="Monthly Cycle Start Day"
              type="number"
              min="1"
              max="28"
              step="1"
              className="font-mono tabular-nums"
              value={monthStartDraft}
              error={financialErrors.monthStartDay}
              helperText="Day of the month your budget cycle begins (1 to 28)."
              onChange={(e) => {
                setMonthStartDraft(e.target.value);
                setFinancialSaved(false);
                if (financialErrors.monthStartDay) {
                  setFinancialErrors((prev) => ({ ...prev, monthStartDay: '' }));
                }
              }}
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button type="submit" disabled={savingFinancial || prefsLoading || !financialDirty}>
              {savingFinancial ? 'Saving...' : 'Save Preferences'}
            </Button>
            {financialDirty ? (
              <Button variant="secondary" type="button" onClick={handleResetFinancialDraft}>
                Reset Changes
              </Button>
            ) : null}
            {financialSaved ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#164A31] dark:text-[#A6D9BE]">
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                Financial preferences saved
              </span>
            ) : null}
          </div>
        </form>

        <div className="mt-6 pt-5 border-t border-[#E2E3DC] dark:border-[#233442] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-[#15232D] dark:text-[#F1F5F8]">
              Sample Ledger Data
            </p>
            <p className="text-xs text-[#334155] dark:text-[#A6B5C1]">
              Populate example transactions, budgets, and savings goals to explore reports quickly.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {seedMessage ? (
              <span className="text-xs font-medium text-[#164A31] dark:text-[#A6D9BE]">
                {seedMessage}
              </span>
            ) : null}
            {seedError ? (
              <span className="text-xs font-medium text-[#B42318] dark:text-[#FCA5A5]">
                {seedError}
              </span>
            ) : null}
            <Button
              variant="secondary"
              size="sm"
              disabled={seeding}
              onClick={() => void handleLoadSample()}
            >
              {seeding ? 'Loading Sample...' : 'Load Sample Ledger'}
            </Button>
          </div>
        </div>
      </Card>

      {/* 4. Notification & Reminder Preferences */}
      <Card padding="md">
        <CardHeader>
          <div>
            <CardTitle>Notification & Reminder Preferences</CardTitle>
            <CardDescription>
              Control which automated budget alerts, savings goal milestones, and financial reminders are generated.
            </CardDescription>
          </div>
          {notifSaved ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#164A31] dark:text-[#A6D9BE] shrink-0">
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              Saved
            </span>
          ) : null}
        </CardHeader>

        {notifError ? (
          <div
            role="alert"
            className="mb-4 rounded-[10px] border border-[#FECACA] bg-[#FEF2F2] dark:border-[#5D2A2D] dark:bg-[#2E181A] px-3.5 py-2.5 text-xs text-[#991B1B] dark:text-[#FCA5A5]"
          >
            {notifError}
          </div>
        ) : null}

        <div className="divide-y divide-[#E2E3DC] dark:divide-[#233442]">
          <ToggleSwitchRow
            id="pref-in-app-notifications"
            title="In-App Notifications"
            description="Master toggle for generating and showing alerts inside your notification feed."
            checked={preferences.inAppNotifications}
            disabled={prefsSaving}
            onToggle={(next) => void handleToggleNotification('inAppNotifications', next)}
          />
          <ToggleSwitchRow
            id="pref-budget-alerts"
            title="Monthly Budget Alerts"
            description={`Warn when total monthly spending reaches ${preferences.budgetAlertThreshold}% or exceeds your limit.`}
            checked={preferences.budgetAlertsEnabled}
            disabled={prefsSaving || !preferences.inAppNotifications}
            onToggle={(next) => void handleToggleNotification('budgetAlertsEnabled', next)}
          />
          <ToggleSwitchRow
            id="pref-category-alerts"
            title="Category Budget Alerts"
            description="Notify when an individual spending category approaches or crosses its monthly cap."
            checked={preferences.categoryAlertsEnabled}
            disabled={prefsSaving || !preferences.inAppNotifications}
            onToggle={(next) => void handleToggleNotification('categoryAlertsEnabled', next)}
          />
          <ToggleSwitchRow
            id="pref-goal-alerts"
            title="Savings Goal Alerts"
            description="Celebrate progress milestones, completed goals, and approaching target dates."
            checked={preferences.goalAlertsEnabled}
            disabled={prefsSaving || !preferences.inAppNotifications}
            onToggle={(next) => void handleToggleNotification('goalAlertsEnabled', next)}
          />
          <ToggleSwitchRow
            id="pref-monthly-reminders"
            title="Monthly Financial Reminders"
            description="Receive periodic reminders to review spending, update goals, and check monthly summaries."
            checked={preferences.monthlyRemindersEnabled}
            disabled={prefsSaving || !preferences.inAppNotifications}
            onToggle={(next) => void handleToggleNotification('monthlyRemindersEnabled', next)}
          />
        </div>
      </Card>

      {/* 5. Account Security & Password */}
      <Card padding="md">
        <CardHeader>
          <div>
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#334155] dark:text-[#CAD6E0]" aria-hidden="true" />
              <CardTitle>Password & Account Security</CardTitle>
            </div>
            <CardDescription className="mt-1">
              Update your password securely via identity re-authentication. Passwords are never stored or sent to application logs.
            </CardDescription>
          </div>
        </CardHeader>

        {isPasswordAccount ? (
          <form onSubmit={handleChangePassword} className="flex flex-col gap-4" noValidate>
            {passwordErrors.form ? (
              <div
                role="alert"
                className="rounded-[10px] border border-[#FECACA] bg-[#FEF2F2] dark:border-[#5D2A2D] dark:bg-[#2E181A] px-3.5 py-2.5 text-xs text-[#991B1B] dark:text-[#FCA5A5]"
              >
                {passwordErrors.form}
              </div>
            ) : null}

            {passwordSuccess ? (
              <div
                role="status"
                className="rounded-[10px] border border-[#C5E3D2] bg-[#EEF7F2] dark:border-[#244D3D] dark:bg-[#142B22] px-3.5 py-2.5 text-xs text-[#164A31] dark:text-[#A6D9BE]"
              >
                Your password has been updated securely.
              </div>
            ) : null}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Input
                label="Current Password"
                type={showCurrentPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Enter current password"
                value={currentPassword}
                error={passwordErrors.currentPassword}
                onChange={(e) => {
                  setCurrentPassword(e.target.value);
                  if (passwordErrors.currentPassword || passwordErrors.form) {
                    setPasswordErrors((prev) => ({
                      ...prev,
                      currentPassword: undefined,
                      form: undefined,
                    }));
                  }
                }}
                suffixNode={
                  <button
                    type="button"
                    onClick={() => setShowCurrentPassword((prev) => !prev)}
                    aria-label={showCurrentPassword ? 'Hide current password' : 'Show current password'}
                    className="text-[#334155] hover:text-[#15232D] dark:text-[#A6B5C1] dark:hover:text-[#F1F5F8] cursor-pointer"
                  >
                    {showCurrentPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                }
              />

              <Input
                label="New Password"
                type={showNewPassword ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Min. 8 chars with number"
                value={newPassword}
                error={passwordErrors.newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  if (passwordErrors.newPassword || passwordErrors.form) {
                    setPasswordErrors((prev) => ({
                      ...prev,
                      newPassword: undefined,
                      form: undefined,
                    }));
                  }
                }}
                suffixNode={
                  <button
                    type="button"
                    onClick={() => setShowNewPassword((prev) => !prev)}
                    aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                    className="text-[#334155] hover:text-[#15232D] dark:text-[#A6B5C1] dark:hover:text-[#F1F5F8] cursor-pointer"
                  >
                    {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                }
              />

              <Input
                label="Confirm New Password"
                type={showConfirmPassword ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Re-enter new password"
                value={confirmNewPassword}
                error={passwordErrors.confirmPassword}
                onChange={(e) => {
                  setConfirmNewPassword(e.target.value);
                  if (passwordErrors.confirmPassword || passwordErrors.form) {
                    setPasswordErrors((prev) => ({
                      ...prev,
                      confirmPassword: undefined,
                      form: undefined,
                    }));
                  }
                }}
                suffixNode={
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                    className="text-[#334155] hover:text-[#15232D] dark:text-[#A6B5C1] dark:hover:text-[#F1F5F8] cursor-pointer"
                  >
                    {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                }
              />
            </div>

            <div>
              <Button type="submit" disabled={savingPassword}>
                {savingPassword ? 'Updating Password...' : 'Change Password'}
              </Button>
            </div>
          </form>
        ) : (
          <div className="rounded-[12px] border border-[#E2E3DC] bg-[#F5F5F0]/60 dark:border-[#233442] dark:bg-[#0F1922] px-4 py-3 text-xs text-[#334155] dark:text-[#CAD6E0]">
            You signed in with Google. Password and two-factor authentication settings are managed through your Google account security center.
          </div>
        )}
      </Card>

      {/* 6. Account Actions & Danger Zone */}
      <Card
        padding="md"
        className="border-[#FECACA] dark:border-[#5D2A2D]"
      >
        <CardHeader>
          <div>
            <CardTitle className="text-[#991B1B] dark:text-[#FCA5A5]">Danger Zone</CardTitle>
            <CardDescription>
              Sign out of this device or permanently delete your Arthly account and all financial records.
            </CardDescription>
          </div>
        </CardHeader>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="text-xs text-[#334155] dark:text-[#CAD6E0] max-w-xl leading-relaxed">
            Deleting your account permanently removes your profile, transactions, budgets, savings goals, contributions, and notifications. This action cannot be undone.
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<LogOut className="w-4 h-4" aria-hidden="true" />}
              onClick={() => void handleLogout()}
            >
              Sign Out
            </Button>
            <Button
              variant="danger"
              size="sm"
              leftIcon={<Trash2 className="w-4 h-4" aria-hidden="true" />}
              onClick={openDeleteModal}
            >
              Delete Account
            </Button>
          </div>
        </div>
      </Card>

      {/* Delete Account Confirmation Modal */}
      <Modal
        open={deleteModalOpen}
        onClose={() => {
          if (!deletingAccount) {
            setDeleteModalOpen(false);
          }
        }}
        title="Delete Account Permanently"
        description="This immediately erases your financial ledger, budgets, savings goals, notifications, and authentication profile."
        size="sm"
        footer={
          <>
            <Button
              variant="secondary"
              disabled={deletingAccount}
              onClick={() => setDeleteModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="delete-account-form"
              variant="danger"
              disabled={deletingAccount}
            >
              {deletingAccount ? 'Deleting Account...' : 'Permanently Delete'}
            </Button>
          </>
        }
      >
        <form
          id="delete-account-form"
          onSubmit={handleConfirmDeleteAccount}
          className="flex flex-col gap-4"
          noValidate
        >
          {deleteErrors.form ? (
            <div
              role="alert"
              className="rounded-[10px] border border-[#FECACA] bg-[#FEF2F2] dark:border-[#5D2A2D] dark:bg-[#2E181A] px-3.5 py-2.5 text-xs text-[#991B1B] dark:text-[#FCA5A5]"
            >
              {deleteErrors.form}
            </div>
          ) : null}

          <div className="rounded-[12px] border border-[#FECACA] bg-[#FEF2F2] dark:border-[#5D2A2D] dark:bg-[#2E181A] px-3.5 py-3 text-xs text-[#991B1B] dark:text-[#FCA5A5] leading-relaxed">
            You are about to permanently delete <span className="font-semibold">{currentEmail}</span> and all associated records.
          </div>

          <Input
            label="Type DELETE to confirm"
            placeholder="DELETE"
            autoComplete="off"
            value={deleteConfirmText}
            error={deleteErrors.confirmationText}
            onChange={(e) => {
              setDeleteConfirmText(e.target.value);
              if (deleteErrors.confirmationText || deleteErrors.form) {
                setDeleteErrors((prev) => ({
                  ...prev,
                  confirmationText: undefined,
                  form: undefined,
                }));
              }
            }}
          />

          {isPasswordAccount ? (
            <Input
              label="Current Password"
              type={showDeletePassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="Verify your password"
              value={deletePassword}
              error={deleteErrors.password}
              onChange={(e) => {
                setDeletePassword(e.target.value);
                if (deleteErrors.password || deleteErrors.form) {
                  setDeleteErrors((prev) => ({
                    ...prev,
                    password: undefined,
                    form: undefined,
                  }));
                }
              }}
              suffixNode={
                <button
                  type="button"
                  onClick={() => setShowDeletePassword((prev) => !prev)}
                  aria-label={showDeletePassword ? 'Hide password' : 'Show password'}
                  className="text-[#334155] hover:text-[#15232D] dark:text-[#A6B5C1] dark:hover:text-[#F1F5F8] cursor-pointer"
                >
                  {showDeletePassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              }
            />
          ) : (
            <p className="text-xs text-[#334155] dark:text-[#A6B5C1]">
              After confirming, Google will ask you to re-authenticate before your account is removed.
            </p>
          )}
        </form>
      </Modal>
    </div>
  );
}
