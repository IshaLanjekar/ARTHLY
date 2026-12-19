import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { authFetch } from '../lib/firebase';
import type { SupportedCurrency, ThemeMode, UserPreferences, UserProfileSettings } from '../types/finance';
import { setActiveCurrency } from '../utils/finance';
import {
  DEFAULT_USER_PREFERENCES,
  isSupportedCurrency,
  isValidThemeMode,
  normalizeUserPreferences,
} from '../utils/preferences';
import { useAuth } from './AuthContext';

const THEME_STORAGE_KEY = 'arthly:theme';
const CURRENCY_STORAGE_KEY = 'arthly:currency';

function readStoredTheme(): ThemeMode {
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isValidThemeMode(raw) ? raw : DEFAULT_USER_PREFERENCES.theme;
  } catch {
    return DEFAULT_USER_PREFERENCES.theme;
  }
}

function readStoredCurrency(): SupportedCurrency {
  try {
    const raw = window.localStorage.getItem(CURRENCY_STORAGE_KEY);
    return isSupportedCurrency(raw) ? raw : DEFAULT_USER_PREFERENCES.currency;
  } catch {
    return DEFAULT_USER_PREFERENCES.currency;
  }
}

function persistLocalPreferences(prefs: UserPreferences): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, prefs.theme);
    window.localStorage.setItem(CURRENCY_STORAGE_KEY, prefs.currency);
  } catch {
    // Ignore storage errors
  }
}

function applyDocumentTheme(theme: ThemeMode): void {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('dark', theme === 'dark');
}

interface PreferencesContextValue {
  preferences: UserPreferences;
  profileTimestamps: { createdAt?: string; updatedAt?: string };
  loading: boolean;
  saving: boolean;
  error: string | null;
  refreshPreferences: () => Promise<void>;
  updatePreferences: (partial: Partial<UserPreferences>) => Promise<UserPreferences>;
  setTheme: (theme: ThemeMode) => Promise<void>;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const { user, authReady } = useAuth();

  const [preferences, setPreferences] = useState<UserPreferences>(() => {
    const initial: UserPreferences = {
      ...DEFAULT_USER_PREFERENCES,
      theme: readStoredTheme(),
      currency: readStoredCurrency(),
    };
    setActiveCurrency(initial.currency);
    applyDocumentTheme(initial.theme);
    return initial;
  });

  const [profileTimestamps, setProfileTimestamps] = useState<{
    createdAt?: string;
    updatedAt?: string;
  }>({});
  const [loading, setLoading] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    applyDocumentTheme(preferences.theme);
    setActiveCurrency(preferences.currency);
    persistLocalPreferences(preferences);
  }, [preferences]);

  const refreshPreferences = useCallback(async () => {
    if (!authReady) return;
    if (!user) {
      setProfileTimestamps({});
      setError(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/settings', { method: 'GET' });
      const data = (await res.json()) as {
        profile?: UserProfileSettings;
        error?: string;
      };
      if (!res.ok || !data.profile) {
        throw new Error(data.error ?? 'Unable to load settings.');
      }

      const normalized = normalizeUserPreferences(data.profile.preferences);
      setPreferences(normalized);
      setProfileTimestamps({
        createdAt: data.profile.createdAt,
        updatedAt: data.profile.updatedAt,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load settings.');
    } finally {
      setLoading(false);
    }
  }, [authReady, user]);

  useEffect(() => {
    if (!authReady) return;
    void refreshPreferences();
  }, [authReady, user, refreshPreferences]);

  const updatePreferences = useCallback(
    async (partial: Partial<UserPreferences>): Promise<UserPreferences> => {
      const previous = preferences;
      const optimistic = normalizeUserPreferences({ ...preferences, ...partial });
      setPreferences(optimistic);
      setError(null);

      if (!user || !user.emailVerified) {
        return optimistic;
      }

      setSaving(true);
      try {
        const res = await authFetch('/api/settings/preferences', {
          method: 'PATCH',
          body: JSON.stringify(partial),
        });
        const data = (await res.json()) as {
          preferences?: UserPreferences;
          updatedAt?: string;
          error?: string;
        };
        if (!res.ok || !data.preferences) {
          throw new Error(data.error ?? 'Failed to save preferences.');
        }
        const normalized = normalizeUserPreferences(data.preferences);
        setPreferences(normalized);
        if (data.updatedAt) {
          setProfileTimestamps((prev) => ({ ...prev, updatedAt: data.updatedAt }));
        }
        return normalized;
      } catch (err) {
        setPreferences(previous);
        const msg = err instanceof Error ? err.message : 'Failed to save preferences.';
        setError(msg);
        throw new Error(msg);
      } finally {
        setSaving(false);
      }
    },
    [preferences, user],
  );

  const setTheme = useCallback(
    async (theme: ThemeMode) => {
      await updatePreferences({ theme });
    },
    [updatePreferences],
  );

  return (
    <PreferencesContext.Provider
      value={{
        preferences,
        profileTimestamps,
        loading,
        saving,
        error,
        refreshPreferences,
        updatePreferences,
        setTheme,
      }}
    >
      {children}
    </PreferencesContext.Provider>
  );
}

export function usePreferences(): PreferencesContextValue {
  const ctx = useContext(PreferencesContext);
  if (!ctx) {
    throw new Error('usePreferences must be used inside a PreferencesProvider');
  }
  return ctx;
}
