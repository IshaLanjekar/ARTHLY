import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { onAuthStateChanged, updateProfile, type User } from 'firebase/auth';
import {
  auth,
  authFetch,
  changeAccountPassword,
  deleteAuthenticatedAccount,
  registerUserWithEmail,
  signInUserWithEmail,
  signInUserWithGoogle,
  signOutUser,
  syncVerifiedUserProfile,
  updateAccountEmail,
  type UserProfileRecord,
} from '../lib/firebase';
import { mapAuthErrorCode } from '../utils/authValidation';

interface BackendSessionUser {
  uid: string;
  email: string;
  name: string;
  emailVerified: boolean;
  authTime: number;
}

interface AuthContextValue {
  user: User | null;
  profile: UserProfileRecord | null;
  backendSession: BackendSessionUser | null;
  authReady: boolean;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (params: { name: string; email: string; password: string }) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  updateDisplayName: (name: string) => Promise<void>;
  updateUserEmail: (currentPassword: string, newEmail: string) => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  deleteAccount: (currentPassword?: string) => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfileRecord | null>(null);
  const [backendSession, setBackendSession] = useState<BackendSessionUser | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const hydrateAuthenticatedUser = useCallback(async (firebaseUser: User, overrideName?: string) => {
    try {
      const response = await authFetch('/api/auth/me');
      if (response.ok) {
        const data = (await response.json()) as { user?: BackendSessionUser };
        if (data.user) {
          setBackendSession(data.user);
        }
      }
    } catch {
      // Backend verification failed or offline; profile state stays guarded
    }

    try {
      const synced = await syncVerifiedUserProfile(firebaseUser, overrideName);
      setProfile(synced);
    } catch {
      setProfile({
        uid: firebaseUser.uid,
        name: overrideName ?? firebaseUser.displayName ?? firebaseUser.email?.split('@')[0] ?? 'Arthly Member',
        email: firebaseUser.email ?? '',
      });
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        await hydrateAuthenticatedUser(nextUser);
      } else {
        setProfile(null);
        setBackendSession(null);
      }
      setAuthReady(true);
    });

    return unsubscribe;
  }, [hydrateAuthenticatedUser]);

  const loginWithEmail = async (email: string, password: string) => {
    try {
      const signedIn = await signInUserWithEmail(email, password);
      await hydrateAuthenticatedUser(signedIn);
    } catch (error) {
      throw new Error(mapAuthErrorCode(error));
    }
  };

  const registerWithEmail = async (params: { name: string; email: string; password: string }) => {
    try {
      const created = await registerUserWithEmail(params);
      await hydrateAuthenticatedUser(created, params.name.trim());
    } catch (error) {
      throw new Error(mapAuthErrorCode(error));
    }
  };

  const loginWithGoogle = async () => {
    try {
      const signedIn = await signInUserWithGoogle();
      await hydrateAuthenticatedUser(signedIn);
    } catch (error) {
      throw new Error(mapAuthErrorCode(error));
    }
  };

  const logout = async () => {
    await signOutUser();
    setUser(null);
    setProfile(null);
    setBackendSession(null);
  };

  const updateDisplayName = async (name: string) => {
    if (!auth.currentUser) {
      throw new Error('You must be signed in to update your profile.');
    }

    const trimmed = name.trim();
    const res = await authFetch('/api/settings/profile', {
      method: 'PATCH',
      body: JSON.stringify({ name: trimmed }),
    });
    const payload = (await res.json()) as {
      profile?: UserProfileRecord;
      error?: string;
    };

    if (!res.ok) {
      throw new Error(payload.error ?? 'Failed to update profile name.');
    }

    const savedName = payload.profile?.name ?? trimmed;
    await updateProfile(auth.currentUser, { displayName: savedName });
    const synced = await syncVerifiedUserProfile(auth.currentUser, savedName);
    setProfile(synced);
  };

  const updateUserEmail = async (currentPassword: string, newEmail: string) => {
    if (!auth.currentUser) {
      throw new Error('You must be signed in to change your email.');
    }
    try {
      await updateAccountEmail(auth.currentUser, currentPassword, newEmail);
    } catch (error) {
      throw new Error(mapAuthErrorCode(error));
    }
  };

  const changePassword = async (currentPassword: string, newPassword: string) => {
    if (!auth.currentUser) {
      throw new Error('You must be signed in to change your password.');
    }
    try {
      await changeAccountPassword(auth.currentUser, currentPassword, newPassword);
    } catch (error) {
      throw new Error(mapAuthErrorCode(error));
    }
  };

  const deleteAccount = async (currentPassword?: string) => {
    if (!auth.currentUser) {
      throw new Error('You must be signed in to delete your account.');
    }
    try {
      await deleteAuthenticatedAccount(auth.currentUser, currentPassword);
      setUser(null);
      setProfile(null);
      setBackendSession(null);
    } catch (error) {
      throw new Error(mapAuthErrorCode(error));
    }
  };

  const refreshProfile = async () => {
    if (!auth.currentUser) return;
    await auth.currentUser.reload();
    setUser(auth.currentUser);
    await hydrateAuthenticatedUser(auth.currentUser);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        backendSession,
        authReady,
        loginWithEmail,
        registerWithEmail,
        loginWithGoogle,
        logout,
        updateDisplayName,
        updateUserEmail,
        changePassword,
        deleteAccount,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider');
  }
  return ctx;
}
