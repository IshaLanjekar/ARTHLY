import { Router, type NextFunction, type RequestHandler, type Response } from 'express';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import type { UserPreferences, UserProfileSettings } from '../types/finance.ts';
import {
  DEFAULT_USER_PREFERENCES,
  normalizeUserPreferences,
  validatePreferencesPayload,
  validateProfileUpdatePayload,
} from '../utils/preferences.ts';

interface FirestoreValue {
  stringValue?: string;
  doubleValue?: number;
  integerValue?: string;
  booleanValue?: boolean;
  timestampValue?: string;
}

interface FirestoreDocument {
  name?: string;
  fields?: Record<string, FirestoreValue>;
}

export interface SettingsStoreClient {
  getProfile: (uid: string, bearerToken: string) => Promise<UserProfileSettings | null>;
  saveProfile: (
    uid: string,
    bearerToken: string,
    payload: { name: string; email: string },
    existing: UserProfileSettings | null,
  ) => Promise<UserProfileSettings>;
  savePreferences: (
    uid: string,
    bearerToken: string,
    fallbackIdentity: { name: string; email: string },
    updates: Partial<UserPreferences>,
    existing: UserProfileSettings | null,
  ) => Promise<UserProfileSettings>;
  deleteAccountData: (uid: string, bearerToken: string) => Promise<{ deletedDocuments: number }>;
}

function getStringField(fields: Record<string, FirestoreValue> | undefined, key: string): string {
  const value = fields?.[key];
  return typeof value?.stringValue === 'string' ? value.stringValue : '';
}

function getNumberField(
  fields: Record<string, FirestoreValue> | undefined,
  key: string,
): number | undefined {
  const value = fields?.[key];
  if (typeof value?.doubleValue === 'number') return value.doubleValue;
  if (typeof value?.integerValue === 'string') {
    const parsed = Number(value.integerValue);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function getBooleanField(
  fields: Record<string, FirestoreValue> | undefined,
  key: string,
): boolean | undefined {
  const value = fields?.[key];
  return typeof value?.booleanValue === 'boolean' ? value.booleanValue : undefined;
}

function getTimestampField(
  fields: Record<string, FirestoreValue> | undefined,
  key: string,
): string | undefined {
  const value = fields?.[key];
  return typeof value?.timestampValue === 'string' ? value.timestampValue : undefined;
}

export function decodeUserProfileDocument(
  doc: FirestoreDocument,
  fallbackUid = '',
): UserProfileSettings {
  const fields = doc.fields ?? {};
  const idFromPath = doc.name ? doc.name.split('/').pop() ?? '' : '';
  const uid = getStringField(fields, 'uid') || idFromPath || fallbackUid;

  const rawPreferences: Partial<UserPreferences> = {
    currency: getStringField(fields, 'currency') as UserPreferences['currency'],
    theme: getStringField(fields, 'theme') as UserPreferences['theme'],
    budgetAlertThreshold: getNumberField(fields, 'budgetAlertThreshold'),
    savingsRateTarget: getNumberField(fields, 'savingsRateTarget'),
    monthStartDay: getNumberField(fields, 'monthStartDay'),
    inAppNotifications: getBooleanField(fields, 'inAppNotifications'),
    budgetAlertsEnabled: getBooleanField(fields, 'budgetAlertsEnabled'),
    categoryAlertsEnabled: getBooleanField(fields, 'categoryAlertsEnabled'),
    goalAlertsEnabled: getBooleanField(fields, 'goalAlertsEnabled'),
    monthlyRemindersEnabled: getBooleanField(fields, 'monthlyRemindersEnabled'),
  };

  return {
    uid,
    name: getStringField(fields, 'name') || 'Arthly User',
    email: getStringField(fields, 'email'),
    preferences: normalizeUserPreferences(rawPreferences),
    createdAt: getTimestampField(fields, 'createdAt'),
    updatedAt: getTimestampField(fields, 'updatedAt'),
  };
}

function encodePreferencesFields(prefs: Partial<UserPreferences>): Record<string, FirestoreValue> {
  const fields: Record<string, FirestoreValue> = {};
  if (prefs.currency !== undefined) fields.currency = { stringValue: prefs.currency };
  if (prefs.theme !== undefined) fields.theme = { stringValue: prefs.theme };
  if (prefs.budgetAlertThreshold !== undefined) {
    fields.budgetAlertThreshold = { integerValue: String(Math.round(prefs.budgetAlertThreshold)) };
  }
  if (prefs.savingsRateTarget !== undefined) {
    fields.savingsRateTarget = { integerValue: String(Math.round(prefs.savingsRateTarget)) };
  }
  if (prefs.monthStartDay !== undefined) {
    fields.monthStartDay = { integerValue: String(Math.round(prefs.monthStartDay)) };
  }
  if (prefs.inAppNotifications !== undefined) {
    fields.inAppNotifications = { booleanValue: prefs.inAppNotifications };
  }
  if (prefs.budgetAlertsEnabled !== undefined) {
    fields.budgetAlertsEnabled = { booleanValue: prefs.budgetAlertsEnabled };
  }
  if (prefs.categoryAlertsEnabled !== undefined) {
    fields.categoryAlertsEnabled = { booleanValue: prefs.categoryAlertsEnabled };
  }
  if (prefs.goalAlertsEnabled !== undefined) {
    fields.goalAlertsEnabled = { booleanValue: prefs.goalAlertsEnabled };
  }
  if (prefs.monthlyRemindersEnabled !== undefined) {
    fields.monthlyRemindersEnabled = { booleanValue: prefs.monthlyRemindersEnabled };
  }
  return fields;
}

function createSettingsFirestoreClient(): SettingsStoreClient {
  const projectId = firebaseConfig.projectId;
  const databaseId = firebaseConfig.firestoreDatabaseId;
  const baseRoot = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${databaseId}`;
  const docBase = `projects/${projectId}/databases/${databaseId}/documents`;

  const parseError = async (res: globalThis.Response): Promise<Error> => {
    const text = await res.text();
    const err = new Error(`Firestore REST error (${res.status}): ${text}`);
    (err as Error & { status?: number; body?: string }).status = res.status;
    (err as Error & { status?: number; body?: string }).body = text;
    return err;
  };

  async function queryUserCollectionDocNames(
    collectionId: string,
    uid: string,
    bearerToken: string,
    limitCount = 200,
  ): Promise<string[]> {
    const res = await fetch(`${baseRoot}/documents:runQuery`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${bearerToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'userId' },
              op: 'EQUAL',
              value: { stringValue: uid },
            },
          },
          limit: limitCount,
        },
      }),
    });

    if (!res.ok) throw await parseError(res);

    const rows = (await res.json()) as Array<{ document?: FirestoreDocument }>;
    return rows
      .map((row) => row.document?.name)
      .filter((name): name is string => typeof name === 'string' && name.length > 0);
  }

  async function commitBatchDeletes(docNames: string[], bearerToken: string): Promise<number> {
    let deleted = 0;
    for (let i = 0; i < docNames.length; i += 200) {
      const chunk = docNames.slice(i, i + 200);
      const res = await fetch(`${baseRoot}/documents:commit`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${bearerToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          writes: chunk.map((name) => ({ delete: name })),
        }),
      });
      if (!res.ok) throw await parseError(res);
      deleted += chunk.length;
    }
    return deleted;
  }

  return {
    async getProfile(uid, bearerToken) {
      const res = await fetch(`${baseRoot}/documents/users/${uid}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${bearerToken}` },
      });
      if (res.status === 404) return null;
      if (!res.ok) throw await parseError(res);
      const doc = (await res.json()) as FirestoreDocument;
      return decodeUserProfileDocument(doc, uid);
    },

    async saveProfile(uid, bearerToken, payload, existing) {
      const namePath = `${docBase}/users/${uid}`;
      if (!existing) {
        const defaultPrefs = { ...DEFAULT_USER_PREFERENCES };
        const fields: Record<string, FirestoreValue> = {
          uid: { stringValue: uid },
          name: { stringValue: payload.name },
          email: { stringValue: payload.email },
          ...encodePreferencesFields(defaultPrefs),
        };
        const res = await fetch(`${baseRoot}/documents:commit`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${bearerToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            writes: [
              {
                update: { name: namePath, fields },
                currentDocument: { exists: false },
                updateTransforms: [
                  { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
                  { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
                ],
              },
            ],
          }),
        });
        if (!res.ok) throw await parseError(res);
        const commitData = (await res.json()) as { writeResults?: Array<{ updateTime?: string }> };
        const nowIso = commitData.writeResults?.[0]?.updateTime ?? new Date().toISOString();
        return {
          uid,
          name: payload.name,
          email: payload.email,
          preferences: defaultPrefs,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
      }

      const fields: Record<string, FirestoreValue> = {
        uid: { stringValue: uid },
        name: { stringValue: payload.name },
        email: { stringValue: payload.email },
        ...encodePreferencesFields(existing.preferences),
      };

      const res = await fetch(`${baseRoot}/documents:commit`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${bearerToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          writes: [
            {
              update: { name: namePath, fields },
              currentDocument: { exists: true },
              updateMask: { fieldPaths: ['name', 'email'] },
              updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
            },
          ],
        }),
      });
      if (!res.ok) throw await parseError(res);
      const commitData = (await res.json()) as { writeResults?: Array<{ updateTime?: string }> };
      const updatedAt = commitData.writeResults?.[0]?.updateTime ?? new Date().toISOString();
      return {
        ...existing,
        name: payload.name,
        email: payload.email,
        updatedAt,
      };
    },

    async savePreferences(uid, bearerToken, fallbackIdentity, updates, existing) {
      const namePath = `${docBase}/users/${uid}`;
      const mergedPrefs = normalizeUserPreferences({
        ...(existing?.preferences ?? DEFAULT_USER_PREFERENCES),
        ...updates,
      });

      if (!existing) {
        const safeName =
          fallbackIdentity.name.trim().length >= 2 ? fallbackIdentity.name.trim() : 'Arthly User';
        const fields: Record<string, FirestoreValue> = {
          uid: { stringValue: uid },
          name: { stringValue: safeName },
          email: { stringValue: fallbackIdentity.email },
          ...encodePreferencesFields(mergedPrefs),
        };
        const res = await fetch(`${baseRoot}/documents:commit`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${bearerToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            writes: [
              {
                update: { name: namePath, fields },
                currentDocument: { exists: false },
                updateTransforms: [
                  { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
                  { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
                ],
              },
            ],
          }),
        });
        if (!res.ok) throw await parseError(res);
        const commitData = (await res.json()) as { writeResults?: Array<{ updateTime?: string }> };
        const nowIso = commitData.writeResults?.[0]?.updateTime ?? new Date().toISOString();
        return {
          uid,
          name: safeName,
          email: fallbackIdentity.email,
          preferences: mergedPrefs,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
      }

      const updateFieldPaths = Object.keys(updates);
      const fields: Record<string, FirestoreValue> = {
        uid: { stringValue: uid },
        name: { stringValue: existing.name },
        email: { stringValue: existing.email || fallbackIdentity.email },
        ...encodePreferencesFields(mergedPrefs),
      };

      const res = await fetch(`${baseRoot}/documents:commit`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${bearerToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          writes: [
            {
              update: { name: namePath, fields },
              currentDocument: { exists: true },
              updateMask: { fieldPaths: updateFieldPaths },
              updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
            },
          ],
        }),
      });
      if (!res.ok) throw await parseError(res);
      const commitData = (await res.json()) as { writeResults?: Array<{ updateTime?: string }> };
      const updatedAt = commitData.writeResults?.[0]?.updateTime ?? new Date().toISOString();
      return {
        ...existing,
        preferences: mergedPrefs,
        updatedAt,
      };
    },

    async deleteAccountData(uid, bearerToken) {
      let deletedDocuments = 0;
      const collections = [
        'goalContributions',
        'notifications',
        'budgets',
        'goals',
        'transactions',
      ];

      for (const collectionId of collections) {
        while (true) {
          const docNames = await queryUserCollectionDocNames(collectionId, uid, bearerToken, 200);
          if (docNames.length === 0) break;
          deletedDocuments += await commitBatchDeletes(docNames, bearerToken);
          if (docNames.length < 200) break;
        }
      }

      const userRes = await fetch(`${baseRoot}/documents/users/${uid}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${bearerToken}` },
      });
      if (userRes.ok) {
        deletedDocuments += 1;
      } else if (userRes.status !== 404) {
        throw await parseError(userRes);
      }

      return { deletedDocuments };
    },
  };
}

function extractBearerToken(req: AuthRequest): string {
  const header = req.headers.authorization ?? '';
  return header.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : '';
}

function handleSettingsStoreError(res: Response, err: unknown, fallbackMessage: string) {
  const status = (err as { status?: number })?.status;
  if (status === 401) {
    res.status(401).json({ error: 'Authentication expired. Sign in again.' });
    return;
  }
  if (status === 403) {
    res.status(403).json({
      error: 'Access denied. Ensure your email address is verified and you own this account.',
    });
    return;
  }
  if (status === 404) {
    res.status(404).json({ error: 'User profile not found.' });
    return;
  }
  res.status(500).json({ error: fallbackMessage });
}

export function createSettingsRouter(options?: {
  authMiddleware?: RequestHandler;
  store?: SettingsStoreClient;
}): Router {
  const router = Router();
  const authMiddleware = options?.authMiddleware ?? (requireAuth as RequestHandler);
  const store = options?.store ?? createSettingsFirestoreClient();

  router.use(authMiddleware);

  router.get('/', async (req: AuthRequest, res) => {
    if (!req.user?.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    try {
      const token = extractBearerToken(req);
      const profile = await store.getProfile(req.user.uid, token);
      if (!profile) {
        res.json({
          profile: {
            uid: req.user.uid,
            name: req.user.name || 'Arthly User',
            email: req.user.email,
            preferences: { ...DEFAULT_USER_PREFERENCES },
          },
        });
        return;
      }

      res.json({
        profile: {
          uid: profile.uid,
          name: profile.name,
          email: profile.email || req.user.email,
          preferences: normalizeUserPreferences(profile.preferences),
          createdAt: profile.createdAt,
          updatedAt: profile.updatedAt,
        },
      });
    } catch (err) {
      handleSettingsStoreError(res, err, 'Unable to load profile and settings right now.');
    }
  });

  router.patch('/profile', async (req: AuthRequest, res) => {
    if (!req.user?.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!req.user.emailVerified) {
      res.status(403).json({ error: 'Verify your email address before updating your profile.' });
      return;
    }

    const validation = validateProfileUpdatePayload(req.body);
    if (!validation.valid) {
      const firstError = Object.values(validation.errors)[0] ?? 'Invalid profile data.';
      res.status(400).json({ error: firstError, errors: validation.errors });
      return;
    }

    const verifiedEmail = (req.user.email || '').trim().toLowerCase();
    if (
      validation.data.email &&
      verifiedEmail &&
      validation.data.email.toLowerCase() !== verifiedEmail
    ) {
      res.status(400).json({
        error: 'Verify your new email address via the confirmation link before syncing it.',
        errors: { email: 'Verify your new email address first.' },
      });
      return;
    }

    try {
      const token = extractBearerToken(req);
      const existing = await store.getProfile(req.user.uid, token);
      const saved = await store.saveProfile(
        req.user.uid,
        token,
        {
          name: validation.data.name,
          email: verifiedEmail || validation.data.email || existing?.email || '',
        },
        existing,
      );

      res.json({
        profile: {
          uid: saved.uid,
          name: saved.name,
          email: saved.email,
          preferences: normalizeUserPreferences(saved.preferences),
          createdAt: saved.createdAt,
          updatedAt: saved.updatedAt,
        },
      });
    } catch (err) {
      handleSettingsStoreError(res, err, 'Unable to update your profile right now.');
    }
  });

  router.patch('/preferences', async (req: AuthRequest, res) => {
    if (!req.user?.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!req.user.emailVerified) {
      res.status(403).json({ error: 'Verify your email address before saving preferences.' });
      return;
    }

    const validation = validatePreferencesPayload(req.body);
    if (!validation.valid) {
      const firstError = Object.values(validation.errors)[0] ?? 'Invalid preference values.';
      res.status(400).json({ error: firstError, errors: validation.errors });
      return;
    }

    try {
      const token = extractBearerToken(req);
      const existing = await store.getProfile(req.user.uid, token);
      const saved = await store.savePreferences(
        req.user.uid,
        token,
        {
          name: req.user.name || 'Arthly User',
          email: req.user.email || existing?.email || '',
        },
        validation.data,
        existing,
      );

      res.json({
        preferences: normalizeUserPreferences(saved.preferences),
        updatedAt: saved.updatedAt,
      });
    } catch (err) {
      handleSettingsStoreError(res, err, 'Unable to save preferences right now.');
    }
  });

  router.delete('/account', async (req: AuthRequest, res) => {
    if (!req.user?.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    try {
      const token = extractBearerToken(req);
      const result = await store.deleteAccountData(req.user.uid, token);
      res.json({ deleted: true, deletedDocuments: result.deletedDocuments });
    } catch (err) {
      handleSettingsStoreError(res, err, 'Unable to erase account data right now.');
    }
  });

  router.use((_err: unknown, _req: AuthRequest, res: Response, _next: NextFunction) => {
    res.status(500).json({ error: 'Unexpected settings service error.' });
  });

  return router;
}
