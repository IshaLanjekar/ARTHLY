import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  EmailAuthProvider,
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  deleteUser,
  getAuth,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
  verifyBeforeUpdateEmail,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { resolveApiUrl } from '../utils/httpSecurity';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const googleProvider = new GoogleAuthProvider();

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('User must be signed in.');
  }

  const token = await user.getIdToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const apiBaseUrl = import.meta.env.VITE_API_BASE_URL as string | undefined;
  return fetch(resolveApiUrl(input, apiBaseUrl), { ...init, headers });
}

export interface UserProfileRecord {
  uid: string;
  name: string;
  email: string;
}

export async function syncVerifiedUserProfile(
  user: User,
  overrideName?: string,
): Promise<UserProfileRecord | null> {
  const displayName = (overrideName ?? user.displayName ?? user.email?.split('@')[0] ?? 'Arthly Member').trim();
  const safeName = displayName.length >= 2 ? displayName.slice(0, 80) : 'Arthly Member';
  const email = user.email ?? '';

  if (!user.emailVerified || !email) {
    return {
      uid: user.uid,
      name: safeName,
      email,
    };
  }

  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);

  try {
    const snap = await getDocFromServer(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        name: safeName,
        email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return { uid: user.uid, name: safeName, email };
    }

    const existingData = snap.data();
    const resolvedName = overrideName ? safeName : String(existingData.name || safeName);
    const updateFields: Record<string, unknown> = {};
    if (overrideName && overrideName !== existingData.name) {
      updateFields.name = resolvedName;
    }
    if (email && email !== existingData.email) {
      updateFields.email = email;
    }
    if (Object.keys(updateFields).length > 0) {
      updateFields.updatedAt = serverTimestamp();
      await updateDoc(ref, updateFields);
    }
    return {
      uid: user.uid,
      name: resolvedName,
      email: email || String(existingData.email || ''),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function registerUserWithEmail(params: {
  name: string;
  email: string;
  password: string;
}): Promise<User> {
  const credential = await createUserWithEmailAndPassword(
    auth,
    params.email.trim(),
    params.password,
  );
  await updateProfile(credential.user, { displayName: params.name.trim() });
  await sendEmailVerification(credential.user);
  return credential.user;
}

export async function signInUserWithEmail(email: string, password: string): Promise<User> {
  const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
  return credential.user;
}

export async function signInUserWithGoogle(): Promise<User> {
  const credential = await signInWithPopup(auth, googleProvider);
  return credential.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export function hasPasswordProvider(user: User | null): boolean {
  if (!user) return false;
  return user.providerData.some((provider) => provider.providerId === 'password');
}

export function hasGoogleProvider(user: User | null): boolean {
  if (!user) return false;
  return user.providerData.some((provider) => provider.providerId === 'google.com');
}

export async function reauthenticateCurrentUser(
  user: User,
  currentPassword?: string,
): Promise<void> {
  if (hasPasswordProvider(user) && user.email) {
    if (!currentPassword) {
      throw new Error('Enter your current password to continue.');
    }
    const credential = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, credential);
    return;
  }

  if (hasGoogleProvider(user)) {
    await reauthenticateWithPopup(user, googleProvider);
    return;
  }

  throw new Error('Unable to verify your sign-in method.');
}

export async function updateAccountEmail(
  user: User,
  currentPassword: string,
  newEmail: string,
): Promise<void> {
  await reauthenticateCurrentUser(user, currentPassword);
  await verifyBeforeUpdateEmail(user, newEmail.trim().toLowerCase());
}

export async function changeAccountPassword(
  user: User,
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  await reauthenticateCurrentUser(user, currentPassword);
  await updatePassword(user, newPassword);
}

export async function deleteAuthenticatedAccount(
  user: User,
  currentPassword?: string,
): Promise<void> {
  await reauthenticateCurrentUser(user, currentPassword);

  const res = await authFetch('/api/settings/account', { method: 'DELETE' });
  const data = (await res.json()) as { deleted?: boolean; error?: string };
  if (!res.ok || !data.deleted) {
    throw new Error(data.error ?? 'Failed to remove user financial records.');
  }

  try {
    window.localStorage.removeItem(`arthly:dismissed-notifications:${user.uid}`);
  } catch {
    // Ignore storage errors
  }

  await deleteUser(user);
}
