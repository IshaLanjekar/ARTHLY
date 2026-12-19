import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import express, { type NextFunction, type Response } from 'express';
import type { AuthRequest } from '../middleware/auth.ts';
import type { UserPreferences, UserProfileSettings } from '../types/finance.ts';
import { DEFAULT_USER_PREFERENCES, normalizeUserPreferences } from '../utils/preferences.ts';
import { createSettingsRouter, type SettingsStoreClient } from './settings.ts';

function createInMemorySettingsStore(initialProfiles?: UserProfileSettings[]) {
  const profiles = new Map<string, UserProfileSettings>();
  const userCollections = new Map<string, number>();

  for (const profile of initialProfiles ?? []) {
    profiles.set(profile.uid, profile);
    userCollections.set(profile.uid, 5);
  }

  const store: SettingsStoreClient = {
    async getProfile(uid) {
      return profiles.get(uid) ?? null;
    },

    async saveProfile(uid, _token, payload, existing) {
      const now = '2026-04-20T12:00:00.000Z';
      const saved: UserProfileSettings = existing
        ? {
            ...existing,
            name: payload.name,
            email: payload.email,
            updatedAt: now,
          }
        : {
            uid,
            name: payload.name,
            email: payload.email,
            preferences: { ...DEFAULT_USER_PREFERENCES },
            createdAt: now,
            updatedAt: now,
          };
      profiles.set(uid, saved);
      return saved;
    },

    async savePreferences(uid, _token, fallbackIdentity, updates, existing) {
      const now = '2026-04-20T12:30:00.000Z';
      const merged = normalizeUserPreferences({
        ...(existing?.preferences ?? DEFAULT_USER_PREFERENCES),
        ...updates,
      });
      const saved: UserProfileSettings = existing
        ? {
            ...existing,
            preferences: merged,
            updatedAt: now,
          }
        : {
            uid,
            name: fallbackIdentity.name,
            email: fallbackIdentity.email,
            preferences: merged,
            createdAt: now,
            updatedAt: now,
          };
      profiles.set(uid, saved);
      return saved;
    },

    async deleteAccountData(uid) {
      const docs = (userCollections.get(uid) ?? 0) + (profiles.has(uid) ? 1 : 0);
      profiles.delete(uid);
      userCollections.delete(uid);
      return { deletedDocuments: docs };
    },
  };

  return { store, profiles, userCollections };
}

function createTestAuthMiddleware() {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (token === 'user-a') {
      req.user = {
        uid: 'uid_user_a',
        email: 'alex@example.com',
        name: 'Alex Morgan',
        emailVerified: true,
        authTime: 1700000000,
      };
      next();
      return;
    }
    if (token === 'user-b') {
      req.user = {
        uid: 'uid_user_b',
        email: 'sam@example.com',
        name: 'Sam Patel',
        emailVerified: true,
        authTime: 1700000000,
      };
      next();
      return;
    }
    if (token === 'unverified') {
      req.user = {
        uid: 'uid_unverified',
        email: 'pending@example.com',
        name: 'Pending User',
        emailVerified: false,
        authTime: 1700000000,
      };
      next();
      return;
    }
    res.status(401).json({ error: 'Invalid token.' });
  };
}

async function withServer(
  store: SettingsStoreClient,
  fn: (baseUrl: string) => Promise<void>,
): Promise<void> {
  const app = express();
  app.use(express.json());
  app.use(
    '/api/settings',
    createSettingsRouter({
      authMiddleware: createTestAuthMiddleware(),
      store,
    }),
  );

  const server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}/api/settings`;

  try {
    await fn(baseUrl);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
}

test('rejects unauthenticated access to settings endpoints with 401', async () => {
  const { store } = createInMemorySettingsStore();
  await withServer(store, async (baseUrl) => {
    const resGet = await fetch(baseUrl);
    assert.equal(resGet.status, 401);

    const resPrefs = await fetch(`${baseUrl}/preferences`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ theme: 'dark' }),
    });
    assert.equal(resPrefs.status, 401);
  });
});

test('gets profile, validates and updates name/preferences, and isolates users', async () => {
  const { store } = createInMemorySettingsStore([
    {
      uid: 'uid_user_a',
      name: 'Alex Morgan',
      email: 'alex@example.com',
      preferences: { ...DEFAULT_USER_PREFERENCES },
    },
    {
      uid: 'uid_user_b',
      name: 'Sam Patel',
      email: 'sam@example.com',
      preferences: { ...DEFAULT_USER_PREFERENCES, currency: 'EUR', theme: 'dark' },
    },
  ]);

  await withServer(store, async (baseUrl) => {
    const getRes = await fetch(baseUrl, {
      headers: { Authorization: 'Bearer user-a' },
    });
    assert.equal(getRes.status, 200);
    const getData = (await getRes.json()) as { profile: UserProfileSettings };
    assert.equal(getData.profile.name, 'Alex Morgan');
    assert.equal(getData.profile.preferences.currency, 'USD');

    // Reject invalid profile name
    const badProfileRes = await fetch(`${baseUrl}/profile`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer user-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ name: 'A' }),
    });
    assert.equal(badProfileRes.status, 400);

    // Reject mismatched unverified email overwrite
    const mismatchEmailRes = await fetch(`${baseUrl}/profile`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer user-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ name: 'Alex Updated', email: 'spoof@example.com' }),
    });
    assert.equal(mismatchEmailRes.status, 400);

    // Valid name update
    const goodProfileRes = await fetch(`${baseUrl}/profile`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer user-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ name: 'Alex Rivera' }),
    });
    assert.equal(goodProfileRes.status, 200);
    const goodProfileData = (await goodProfileRes.json()) as { profile: UserProfileSettings };
    assert.equal(goodProfileData.profile.name, 'Alex Rivera');

    // Reject invalid preferences
    const badPrefsRes = await fetch(`${baseUrl}/preferences`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer user-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ currency: 'BTC', budgetAlertThreshold: 99 }),
    });
    assert.equal(badPrefsRes.status, 400);

    // Save valid financial, theme, and notification preferences
    const goodPrefsRes = await fetch(`${baseUrl}/preferences`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer user-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        currency: 'INR',
        theme: 'dark',
        budgetAlertThreshold: 85,
        monthlyRemindersEnabled: false,
      }),
    });
    assert.equal(goodPrefsRes.status, 200);
    const goodPrefsData = (await goodPrefsRes.json()) as { preferences: UserPreferences };
    assert.equal(goodPrefsData.preferences.currency, 'INR');
    assert.equal(goodPrefsData.preferences.theme, 'dark');
    assert.equal(goodPrefsData.preferences.budgetAlertThreshold, 85);
    assert.equal(goodPrefsData.preferences.monthlyRemindersEnabled, false);

    // Ensure user B stays untouched
    const userBRes = await fetch(baseUrl, {
      headers: { Authorization: 'Bearer user-b' },
    });
    const userBData = (await userBRes.json()) as { profile: UserProfileSettings };
    assert.equal(userBData.profile.name, 'Sam Patel');
    assert.equal(userBData.profile.preferences.currency, 'EUR');
  });
});

test('blocks unverified users from profile/preference edits and deletes only caller account data', async () => {
  const { store, profiles } = createInMemorySettingsStore([
    {
      uid: 'uid_user_a',
      name: 'Alex Morgan',
      email: 'alex@example.com',
      preferences: { ...DEFAULT_USER_PREFERENCES },
    },
    {
      uid: 'uid_user_b',
      name: 'Sam Patel',
      email: 'sam@example.com',
      preferences: { ...DEFAULT_USER_PREFERENCES },
    },
  ]);

  await withServer(store, async (baseUrl) => {
    const unverifiedRes = await fetch(`${baseUrl}/preferences`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer unverified',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ theme: 'dark' }),
    });
    assert.equal(unverifiedRes.status, 403);

    const deleteRes = await fetch(`${baseUrl}/account`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer user-a' },
    });
    assert.equal(deleteRes.status, 200);
    const deleteData = (await deleteRes.json()) as {
      deleted: boolean;
      deletedDocuments: number;
    };
    assert.equal(deleteData.deleted, true);
    assert.equal(deleteData.deletedDocuments, 6);

    assert.equal(profiles.has('uid_user_a'), false);
    assert.equal(profiles.has('uid_user_b'), true);
  });
});
