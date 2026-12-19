import crypto from 'node:crypto';
import { Router, type NextFunction, type RequestHandler, type Response } from 'express';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import type {
  AppNotification,
  Budget,
  NotificationCategory,
  NotificationType,
  SavingsGoal,
  Transaction,
  UserPreferences,
} from '../types/finance.ts';
import { decodeUserProfileDocument } from './settings.ts';
import {
  formatMonthPeriodLabel,
  getCurrentMonthKey,
  parsePeriodToMonthKey,
  resolveBudgetKind,
} from '../utils/finance.ts';
import {
  countUnreadNotifications,
  evaluateNotificationCandidates,
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_TYPES,
  sortNotificationsDesc,
  validateServerNotificationPayload,
} from '../utils/notifications.ts';

const VALID_DOC_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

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

export interface NotificationStoreClient {
  listNotificationsByUser: (uid: string, bearerToken: string) => Promise<AppNotification[]>;
  getNotificationById: (
    id: string,
    bearerToken: string,
  ) => Promise<{ userId: string; notification: AppNotification } | null>;
  createNotification: (
    uid: string,
    bearerToken: string,
    payload: Omit<AppNotification, 'id' | 'createdAt' | 'updatedAt'>,
  ) => Promise<{ notification: AppNotification; created: boolean }>;
  createNotificationsBatch: (
    uid: string,
    bearerToken: string,
    payloads: Array<Omit<AppNotification, 'id' | 'createdAt' | 'updatedAt'>>,
  ) => Promise<AppNotification[]>;
  markNotificationRead: (
    id: string,
    uid: string,
    bearerToken: string,
    existingNotification: AppNotification,
  ) => Promise<AppNotification>;
  markAllNotificationsRead: (
    uid: string,
    bearerToken: string,
    unreadNotifications: AppNotification[],
  ) => Promise<AppNotification[]>;
  removeNotification: (id: string, bearerToken: string) => Promise<void>;
  loadUserFinancialState: (
    uid: string,
    bearerToken: string,
  ) => Promise<{
    transactions: Transaction[];
    budgets: Budget[];
    goals: SavingsGoal[];
    notifications: AppNotification[];
    preferences?: UserPreferences;
  }>;
}

export function deterministicNotificationId(uid: string, eventKey: string): string {
  const hash = crypto
    .createHash('sha256')
    .update(`${uid}:${eventKey}`)
    .digest('hex')
    .slice(0, 24);
  return `ntf_${hash}`;
}

function getStringField(fields: Record<string, FirestoreValue> | undefined, key: string): string {
  const value = fields?.[key];
  return typeof value?.stringValue === 'string' ? value.stringValue : '';
}

function getNumberField(fields: Record<string, FirestoreValue> | undefined, key: string): number {
  const value = fields?.[key];
  if (typeof value?.doubleValue === 'number') return value.doubleValue;
  if (typeof value?.integerValue === 'string') return Number(value.integerValue);
  return 0;
}

function getBooleanField(fields: Record<string, FirestoreValue> | undefined, key: string): boolean {
  return fields?.[key]?.booleanValue === true;
}

function getTimestampField(
  fields: Record<string, FirestoreValue> | undefined,
  key: string,
): string | undefined {
  const value = fields?.[key];
  return typeof value?.timestampValue === 'string' ? value.timestampValue : undefined;
}

function decodeNotificationDoc(doc: FirestoreDocument): {
  userId: string;
  notification: AppNotification;
} {
  const fields = doc.fields ?? {};
  const id = doc.name ? doc.name.split('/').pop() ?? '' : '';
  const rawType = getStringField(fields, 'type');
  const rawCategory = getStringField(fields, 'category');
  const type: NotificationType = NOTIFICATION_TYPES.includes(rawType as NotificationType)
    ? (rawType as NotificationType)
    : 'system';
  const category: NotificationCategory = NOTIFICATION_CATEGORIES.includes(
    rawCategory as NotificationCategory,
  )
    ? (rawCategory as NotificationCategory)
    : 'reminder';

  const userId = getStringField(fields, 'userId');
  const createdAt = getTimestampField(fields, 'createdAt') ?? new Date().toISOString();

  return {
    userId,
    notification: {
      id,
      userId,
      title: getStringField(fields, 'title'),
      message: getStringField(fields, 'message'),
      type,
      category,
      eventKey: getStringField(fields, 'eventKey'),
      isRead: getBooleanField(fields, 'isRead'),
      createdAt,
      updatedAt: getTimestampField(fields, 'updatedAt'),
    },
  };
}

function decodeTransactionDoc(doc: FirestoreDocument): Transaction {
  const fields = doc.fields ?? {};
  const id = doc.name ? doc.name.split('/').pop() ?? '' : '';
  const rawTitle = getStringField(fields, 'title');
  const rawDescription = getStringField(fields, 'description');
  const rawPaymentMethod = getStringField(fields, 'paymentMethod');
  const rawAccount = getStringField(fields, 'account');
  const rawType = getStringField(fields, 'type');

  return {
    id,
    title: rawTitle || rawDescription || 'Untitled transaction',
    amount: getNumberField(fields, 'amount'),
    type: rawType === 'income' ? 'income' : 'expense',
    category: getStringField(fields, 'category'),
    date: getStringField(fields, 'date'),
    paymentMethod: rawPaymentMethod || rawAccount || 'Bank Transfer',
    description: rawTitle ? rawDescription : '',
  };
}

function decodeBudgetDoc(doc: FirestoreDocument): Budget {
  const fields = doc.fields ?? {};
  const id = doc.name ? doc.name.split('/').pop() ?? '' : '';
  const period = getStringField(fields, 'period');
  const rawMonthKey = getStringField(fields, 'monthKey');
  const category = getStringField(fields, 'category');
  const rawKind = getStringField(fields, 'kind');
  const monthKey = rawMonthKey || parsePeriodToMonthKey(period) || getCurrentMonthKey();

  return {
    id,
    kind: resolveBudgetKind({ kind: rawKind === 'monthly' ? 'monthly' : 'category', category }),
    category,
    limit: getNumberField(fields, 'limit'),
    monthKey,
    period: period || formatMonthPeriodLabel(monthKey),
  };
}

function decodeGoalDoc(doc: FirestoreDocument): SavingsGoal {
  const fields = doc.fields ?? {};
  const id = doc.name ? doc.name.split('/').pop() ?? '' : '';
  const rawStatus = getStringField(fields, 'status');
  return {
    id,
    name: getStringField(fields, 'name'),
    targetAmount: getNumberField(fields, 'targetAmount'),
    currentAmount: getNumberField(fields, 'currentAmount'),
    targetDate: getStringField(fields, 'targetDate'),
    description: getStringField(fields, 'description'),
    status: rawStatus === 'completed' ? 'completed' : 'active',
    createdAt: getTimestampField(fields, 'createdAt'),
    updatedAt: getTimestampField(fields, 'updatedAt'),
  };
}

function buildNotificationFirestoreFields(
  uid: string,
  payload: Omit<AppNotification, 'id' | 'createdAt' | 'updatedAt'>,
): Record<string, FirestoreValue> {
  return {
    userId: { stringValue: uid },
    title: { stringValue: payload.title },
    message: { stringValue: payload.message },
    type: { stringValue: payload.type },
    category: { stringValue: payload.category },
    eventKey: { stringValue: payload.eventKey },
    isRead: { booleanValue: Boolean(payload.isRead) },
  };
}

function createNotificationFirestoreClient(): NotificationStoreClient {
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

  async function runUserQuery(
    collectionId: string,
    uid: string,
    bearerToken: string,
    limitCount = 100,
  ): Promise<FirestoreDocument[]> {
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
      .filter((row): row is { document: FirestoreDocument } => Boolean(row.document))
      .map((row) => row.document);
  }

  return {
    async listNotificationsByUser(uid, bearerToken) {
      const docs = await runUserQuery('notifications', uid, bearerToken, 100);
      return sortNotificationsDesc(docs.map((d) => decodeNotificationDoc(d).notification));
    },

    async getNotificationById(id, bearerToken) {
      const res = await fetch(`${baseRoot}/documents/notifications/${id}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${bearerToken}` },
      });
      if (res.status === 404) return null;
      if (!res.ok) throw await parseError(res);
      const doc = (await res.json()) as FirestoreDocument;
      return decodeNotificationDoc(doc);
    },

    async createNotification(uid, bearerToken, payload) {
      const id = deterministicNotificationId(uid, payload.eventKey);
      const name = `${docBase}/notifications/${id}`;
      const res = await fetch(`${baseRoot}/documents:commit`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${bearerToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          writes: [
            {
              update: {
                name,
                fields: buildNotificationFirestoreFields(uid, payload),
              },
              currentDocument: { exists: false },
              updateTransforms: [
                { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
                { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
              ],
            },
          ],
        }),
      });

      if (res.status === 409) {
        const existing = await this.getNotificationById(id, bearerToken);
        if (existing) {
          return { notification: existing.notification, created: false };
        }
      }

      if (!res.ok) {
        const err = await parseError(res);
        if ((err as { status?: number }).status === 400 && String(err.message).includes('ALREADY_EXISTS')) {
          const existing = await this.getNotificationById(id, bearerToken);
          if (existing) {
            return { notification: existing.notification, created: false };
          }
        }
        throw err;
      }

      const commitData = (await res.json()) as { writeResults?: Array<{ updateTime?: string }> };
      const timestamp = commitData.writeResults?.[0]?.updateTime ?? new Date().toISOString();
      return {
        created: true,
        notification: {
          id,
          userId: uid,
          ...payload,
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      };
    },

    async createNotificationsBatch(uid, bearerToken, payloads) {
      if (payloads.length === 0) return [];
      const created: AppNotification[] = [];
      const writes = payloads.map((payload) => {
        const id = deterministicNotificationId(uid, payload.eventKey);
        return {
          id,
          payload,
          write: {
            update: {
              name: `${docBase}/notifications/${id}`,
              fields: buildNotificationFirestoreFields(uid, payload),
            },
            currentDocument: { exists: false },
            updateTransforms: [
              { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
              { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
            ],
          },
        };
      });

      const res = await fetch(`${baseRoot}/documents:commit`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${bearerToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ writes: writes.map((w) => w.write) }),
      });

      if (res.ok) {
        const commitData = (await res.json()) as { writeResults?: Array<{ updateTime?: string }> };
        writes.forEach((item, idx) => {
          const timestamp = commitData.writeResults?.[idx]?.updateTime ?? new Date().toISOString();
          created.push({
            id: item.id,
            userId: uid,
            ...item.payload,
            createdAt: timestamp,
            updatedAt: timestamp,
          });
        });
        return created;
      }

      // If a concurrent request already created one of the deterministic doc IDs,
      // safely create remaining items individually so zero duplicates occur.
      const err = await parseError(res);
      if (err.message.includes('ALREADY_EXISTS') || (err as { status?: number }).status === 409) {
        for (const payload of payloads) {
          const result = await this.createNotification(uid, bearerToken, payload);
          if (result.created) {
            created.push(result.notification);
          }
        }
        return created;
      }

      throw err;
    },

    async markNotificationRead(id, uid, bearerToken, existingNotification) {
      const name = `${docBase}/notifications/${id}`;
      const res = await fetch(`${baseRoot}/documents:commit`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${bearerToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          writes: [
            {
              update: {
                name,
                fields: buildNotificationFirestoreFields(uid, {
                  ...existingNotification,
                  isRead: true,
                }),
              },
              updateMask: {
                fieldPaths: ['isRead'],
              },
              updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
            },
          ],
        }),
      });

      if (!res.ok) throw await parseError(res);
      const commitData = (await res.json()) as { writeResults?: Array<{ updateTime?: string }> };
      const updatedAt = commitData.writeResults?.[0]?.updateTime ?? new Date().toISOString();
      return {
        ...existingNotification,
        isRead: true,
        updatedAt,
      };
    },

    async markAllNotificationsRead(uid, bearerToken, unreadNotifications) {
      if (unreadNotifications.length === 0) return [];

      const writes = unreadNotifications.map((item) => ({
        update: {
          name: `${docBase}/notifications/${item.id}`,
          fields: buildNotificationFirestoreFields(uid, {
            ...item,
            isRead: true,
          }),
        },
        updateMask: {
          fieldPaths: ['isRead'],
        },
        updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
      }));

      const res = await fetch(`${baseRoot}/documents:commit`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${bearerToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ writes }),
      });

      if (!res.ok) throw await parseError(res);
      const commitData = (await res.json()) as { writeResults?: Array<{ updateTime?: string }> };
      return unreadNotifications.map((item, idx) => ({
        ...item,
        isRead: true,
        updatedAt: commitData.writeResults?.[idx]?.updateTime ?? new Date().toISOString(),
      }));
    },

    async removeNotification(id, bearerToken) {
      const res = await fetch(`${baseRoot}/documents/notifications/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${bearerToken}` },
      });
      if (!res.ok) throw await parseError(res);
    },

    async loadUserFinancialState(uid, bearerToken) {
      const [txDocs, budgetDocs, goalDocs, notificationDocs, userRes] = await Promise.all([
        runUserQuery('transactions', uid, bearerToken, 200),
        runUserQuery('budgets', uid, bearerToken, 100),
        runUserQuery('goals', uid, bearerToken, 100),
        runUserQuery('notifications', uid, bearerToken, 100),
        fetch(`${baseRoot}/documents/users/${uid}`, {
          method: 'GET',
          headers: { Authorization: `Bearer ${bearerToken}` },
        }).catch(() => null),
      ]);

      let preferences: UserPreferences | undefined;
      if (userRes && userRes.ok) {
        const userDoc = (await userRes.json()) as FirestoreDocument;
        preferences = decodeUserProfileDocument(userDoc, uid).preferences;
      }

      return {
        transactions: txDocs.map(decodeTransactionDoc),
        budgets: budgetDocs.map(decodeBudgetDoc),
        goals: goalDocs.map(decodeGoalDoc),
        notifications: sortNotificationsDesc(
          notificationDocs.map((d) => decodeNotificationDoc(d).notification),
        ),
        preferences,
      };
    },
  };
}

function extractBearerToken(req: AuthRequest): string {
  const header = req.headers.authorization ?? '';
  return header.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : '';
}

function handleStoreError(res: Response, err: unknown, fallbackMessage: string) {
  const status = (err as { status?: number })?.status;
  if (status === 401) {
    res.status(401).json({ error: 'Authentication expired. Sign in again.' });
    return;
  }
  if (status === 403) {
    res.status(403).json({
      error: 'Access denied. Ensure your email is verified and you own this notification.',
    });
    return;
  }
  if (status === 404) {
    res.status(404).json({ error: 'Notification not found.' });
    return;
  }
  res.status(500).json({ error: fallbackMessage });
}

export function createNotificationsRouter(options?: {
  authMiddleware?: RequestHandler;
  store?: NotificationStoreClient;
  getReferenceDate?: () => Date;
}): Router {
  const router = Router();
  const authMiddleware = options?.authMiddleware ?? (requireAuth as RequestHandler);
  const store = options?.store ?? createNotificationFirestoreClient();
  const getReferenceDate = options?.getReferenceDate ?? (() => new Date());

  router.use(authMiddleware);

  router.get('/', async (req: AuthRequest, res) => {
    if (!req.user?.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    try {
      const token = extractBearerToken(req);
      const all = await store.listNotificationsByUser(req.user.uid, token);
      const unreadCount = countUnreadNotifications(all);

      const categoryFilter =
        typeof req.query.category === 'string' ? req.query.category.trim() : '';
      const unreadOnly = req.query.unreadOnly === 'true';

      const notifications = all.filter((item) => {
        if (unreadOnly && item.isRead) return false;
        if (
          categoryFilter &&
          NOTIFICATION_CATEGORIES.includes(categoryFilter as NotificationCategory) &&
          item.category !== categoryFilter
        ) {
          return false;
        }
        return true;
      });

      res.json({ notifications, unreadCount });
    } catch (err) {
      handleStoreError(res, err, 'Unable to load notifications right now.');
    }
  });

  router.post('/sync', async (req: AuthRequest, res) => {
    if (!req.user?.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!req.user.emailVerified) {
      res.status(403).json({ error: 'Verify your email address before syncing alerts.' });
      return;
    }

    const rawDismissed = Array.isArray(req.body?.dismissedKeys)
      ? req.body.dismissedKeys
          .filter((item: unknown): item is string => typeof item === 'string' && item.trim().length > 0)
          .slice(0, 100)
      : [];

    try {
      const token = extractBearerToken(req);
      const state = await store.loadUserFinancialState(req.user.uid, token);

      const candidates = evaluateNotificationCandidates({
        transactions: state.transactions,
        budgets: state.budgets,
        goals: state.goals,
        existingNotifications: state.notifications,
        dismissedKeys: rawDismissed,
        referenceDate: getReferenceDate(),
        preferences: state.preferences,
      });

      const newlyCreated =
        candidates.length > 0
          ? await store.createNotificationsBatch(
              req.user.uid,
              token,
              candidates.map((c) => ({
                ...c,
                isRead: false,
              })),
            )
          : [];

      const merged = sortNotificationsDesc([...newlyCreated, ...state.notifications]);
      const dedupedById = new Map<string, AppNotification>();
      for (const item of merged) {
        if (!dedupedById.has(item.id)) {
          dedupedById.set(item.id, item);
        }
      }
      const finalNotifications = sortNotificationsDesc(Array.from(dedupedById.values()));

      res.json({
        createdCount: newlyCreated.length,
        notifications: finalNotifications,
        unreadCount: countUnreadNotifications(finalNotifications),
      });
    } catch (err) {
      handleStoreError(res, err, 'Unable to evaluate notifications right now.');
    }
  });

  router.post('/', async (req: AuthRequest, res) => {
    if (!req.user?.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!req.user.emailVerified) {
      res.status(403).json({ error: 'Verify your email address before creating notifications.' });
      return;
    }

    const validation = validateServerNotificationPayload(req.body);
    if (!validation.valid) {
      const firstError = Object.values(validation.errors)[0] ?? 'Invalid notification payload.';
      res.status(400).json({ error: firstError, errors: validation.errors });
      return;
    }

    try {
      const token = extractBearerToken(req);
      const existing = await store.listNotificationsByUser(req.user.uid, token);
      const duplicate = existing.find((item) => item.eventKey === validation.data.eventKey);
      if (duplicate) {
        res.status(409).json({
          error: 'An alert for this triggering event already exists.',
          existingId: duplicate.id,
        });
        return;
      }

      const result = await store.createNotification(req.user.uid, token, validation.data);
      if (!result.created) {
        res.status(409).json({
          error: 'An alert for this triggering event already exists.',
          existingId: result.notification.id,
        });
        return;
      }

      res.status(201).json({ notification: result.notification });
    } catch (err) {
      handleStoreError(res, err, 'Unable to create notification right now.');
    }
  });

  router.patch('/read-all', async (req: AuthRequest, res) => {
    if (!req.user?.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!req.user.emailVerified) {
      res.status(403).json({ error: 'Verify your email address before updating notifications.' });
      return;
    }

    try {
      const token = extractBearerToken(req);
      const all = await store.listNotificationsByUser(req.user.uid, token);
      const unread = all.filter((item) => !item.isRead);
      const updated = await store.markAllNotificationsRead(req.user.uid, token, unread);

      const updatedMap = new Map(updated.map((item) => [item.id, item]));
      const merged = sortNotificationsDesc(
        all.map((item) => updatedMap.get(item.id) ?? item),
      );

      res.json({
        updatedCount: unread.length,
        notifications: merged,
        unreadCount: 0,
      });
    } catch (err) {
      handleStoreError(res, err, 'Unable to mark notifications as read right now.');
    }
  });

  router.patch('/:id/read', async (req: AuthRequest, res) => {
    const id = req.params.id;
    if (!VALID_DOC_ID_REGEX.test(id)) {
      res.status(400).json({ error: 'Invalid notification ID.' });
      return;
    }
    if (!req.user?.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!req.user.emailVerified) {
      res.status(403).json({ error: 'Verify your email address before updating notifications.' });
      return;
    }

    try {
      const token = extractBearerToken(req);
      const existing = await store.getNotificationById(id, token);
      if (!existing) {
        res.status(404).json({ error: 'Notification not found.' });
        return;
      }
      if (existing.userId !== req.user.uid) {
        res.status(403).json({ error: 'You do not have permission to update this notification.' });
        return;
      }

      if (existing.notification.isRead) {
        res.json({ notification: existing.notification });
        return;
      }

      const updated = await store.markNotificationRead(
        id,
        req.user.uid,
        token,
        existing.notification,
      );
      res.json({ notification: updated });
    } catch (err) {
      handleStoreError(res, err, 'Unable to mark notification as read right now.');
    }
  });

  router.delete('/:id', async (req: AuthRequest, res) => {
    const id = req.params.id;
    if (!VALID_DOC_ID_REGEX.test(id)) {
      res.status(400).json({ error: 'Invalid notification ID.' });
      return;
    }
    if (!req.user?.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!req.user.emailVerified) {
      res.status(403).json({ error: 'Verify your email address before deleting notifications.' });
      return;
    }

    try {
      const token = extractBearerToken(req);
      const existing = await store.getNotificationById(id, token);
      if (!existing) {
        res.status(404).json({ error: 'Notification not found.' });
        return;
      }
      if (existing.userId !== req.user.uid) {
        res.status(403).json({ error: 'You do not have permission to delete this notification.' });
        return;
      }

      await store.removeNotification(id, token);
      res.json({ deleted: true, id });
    } catch (err) {
      handleStoreError(res, err, 'Unable to delete notification right now.');
    }
  });

  router.use((_err: unknown, _req: AuthRequest, res: Response, _next: NextFunction) => {
    res.status(500).json({ error: 'Unexpected notifications service error.' });
  });

  return router;
}
