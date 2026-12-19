import crypto from 'node:crypto';
import { Router, type NextFunction, type RequestHandler, type Response } from 'express';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import type { Budget, Transaction } from '../types/finance.ts';
import {
  buildBudgetHistory,
  calculateMonthlyBudgetOverview,
  getCurrentMonthKey,
  parsePeriodToMonthKey,
  resolveBudgetKind,
  resolveBudgetMonthKey,
  validateServerBudgetPayload,
} from '../utils/finance.ts';

const VALID_DOC_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

interface FirestoreValue {
  stringValue?: string;
  doubleValue?: number;
  integerValue?: string;
  timestampValue?: string;
}

interface FirestoreDocument {
  name?: string;
  fields?: Record<string, FirestoreValue>;
}

interface BudgetStoreClient {
  listBudgetsByUser: (uid: string, bearerToken: string) => Promise<Budget[]>;
  listTransactionsByUser: (uid: string, bearerToken: string) => Promise<Transaction[]>;
  getBudgetById: (id: string, bearerToken: string) => Promise<{ userId: string; budget: Budget } | null>;
  createBudget: (
    uid: string,
    bearerToken: string,
    payload: Omit<Budget, 'id' | 'createdAt' | 'updatedAt'>,
  ) => Promise<Budget>;
  updateBudget: (
    id: string,
    uid: string,
    bearerToken: string,
    payload: Omit<Budget, 'id' | 'createdAt' | 'updatedAt'>,
  ) => Promise<Budget>;
  removeBudget: (id: string, bearerToken: string) => Promise<void>;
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

function getTimestampField(fields: Record<string, FirestoreValue> | undefined, key: string): string | undefined {
  const value = fields?.[key];
  return typeof value?.timestampValue === 'string' ? value.timestampValue : undefined;
}

function decodeBudgetDoc(doc: FirestoreDocument): { userId: string; budget: Budget } {
  const fields = doc.fields ?? {};
  const id = doc.name ? doc.name.split('/').pop() ?? '' : '';
  const period = getStringField(fields, 'period');
  const rawMonthKey = getStringField(fields, 'monthKey');
  const category = getStringField(fields, 'category');
  const rawKind = getStringField(fields, 'kind');
  const monthKey =
    rawMonthKey || parsePeriodToMonthKey(period) || getCurrentMonthKey();

  return {
    userId: getStringField(fields, 'userId'),
    budget: {
      id,
      kind: resolveBudgetKind({ kind: rawKind === 'monthly' ? 'monthly' : 'category', category }),
      category,
      limit: getNumberField(fields, 'limit'),
      monthKey,
      period,
      createdAt: getTimestampField(fields, 'createdAt'),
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

function createBudgetFirestoreClient(): BudgetStoreClient {
  const projectId = firebaseConfig.projectId;
  const databaseId = firebaseConfig.firestoreDatabaseId;
  const baseRoot = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${databaseId}`;
  const docBase = `projects/${projectId}/databases/${databaseId}/documents`;

  const parseError = async (res: globalThis.Response): Promise<Error> => {
    const text = await res.text();
    const err = new Error(`Firestore REST error (${res.status}): ${text}`);
    (err as Error & { status?: number }).status = res.status;
    return err;
  };

  async function runUserCollectionQuery(
    collectionId: string,
    uid: string,
    bearerToken: string,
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
          limit: 100,
        },
      }),
    });

    if (!res.ok) {
      throw await parseError(res);
    }

    const rows = (await res.json()) as Array<{ document?: FirestoreDocument }>;
    return rows
      .filter((row): row is { document: FirestoreDocument } => Boolean(row.document))
      .map((row) => row.document);
  }

  return {
    async listBudgetsByUser(uid, bearerToken) {
      const docs = await runUserCollectionQuery('budgets', uid, bearerToken);
      return docs.map((d) => decodeBudgetDoc(d).budget);
    },

    async listTransactionsByUser(uid, bearerToken) {
      const docs = await runUserCollectionQuery('transactions', uid, bearerToken);
      return docs.map(decodeTransactionDoc);
    },

    async getBudgetById(id, bearerToken) {
      const res = await fetch(`${baseRoot}/documents/budgets/${id}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${bearerToken}` },
      });
      if (res.status === 404) return null;
      if (!res.ok) throw await parseError(res);
      const doc = (await res.json()) as FirestoreDocument;
      return decodeBudgetDoc(doc);
    },

    async createBudget(uid, bearerToken, payload) {
      const id = crypto.randomBytes(10).toString('hex');
      const name = `${docBase}/budgets/${id}`;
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
                fields: {
                  userId: { stringValue: uid },
                  kind: { stringValue: payload.kind ?? 'category' },
                  category: { stringValue: payload.category },
                  limit: { doubleValue: payload.limit },
                  monthKey: { stringValue: payload.monthKey ?? getCurrentMonthKey() },
                  period: { stringValue: payload.period },
                },
              },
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
      const timestamp = commitData.writeResults?.[0]?.updateTime ?? new Date().toISOString();
      return {
        id,
        ...payload,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
    },

    async updateBudget(id, uid, bearerToken, payload) {
      const name = `${docBase}/budgets/${id}`;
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
                fields: {
                  userId: { stringValue: uid },
                  kind: { stringValue: payload.kind ?? 'category' },
                  category: { stringValue: payload.category },
                  limit: { doubleValue: payload.limit },
                  monthKey: { stringValue: payload.monthKey ?? getCurrentMonthKey() },
                  period: { stringValue: payload.period },
                },
              },
              updateMask: {
                fieldPaths: ['limit', 'kind', 'monthKey', 'period'],
              },
              updateTransforms: [
                { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
              ],
            },
          ],
        }),
      });

      if (!res.ok) throw await parseError(res);
      const commitData = (await res.json()) as { writeResults?: Array<{ updateTime?: string }> };
      const updatedAt = commitData.writeResults?.[0]?.updateTime ?? new Date().toISOString();
      return {
        id,
        ...payload,
        updatedAt,
      };
    },

    async removeBudget(id, bearerToken) {
      const res = await fetch(`${baseRoot}/documents/budgets/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${bearerToken}` },
      });
      if (!res.ok) throw await parseError(res);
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
      error: 'Access denied. Ensure your email is verified and you own this budget.',
    });
    return;
  }
  if (status === 404) {
    res.status(404).json({ error: 'Budget not found.' });
    return;
  }
  res.status(500).json({ error: fallbackMessage });
}

export function createBudgetsRouter(options?: {
  authMiddleware?: RequestHandler;
  store?: BudgetStoreClient;
}): Router {
  const router = Router();
  const authMiddleware = options?.authMiddleware ?? (requireAuth as RequestHandler);
  const store = options?.store ?? createBudgetFirestoreClient();

  router.use(authMiddleware);

  router.post('/validate', (req: AuthRequest, res) => {
    const validation = validateServerBudgetPayload(req.body);
    if (!validation.valid) {
      const firstError = Object.values(validation.errors)[0] ?? 'Invalid budget details.';
      res.status(400).json({
        valid: false,
        error: firstError,
        errors: validation.errors,
      });
      return;
    }

    res.json({
      valid: true,
      uid: req.user?.uid,
      budget: validation.data,
    });
  });

  router.get('/', async (req: AuthRequest, res) => {
    if (!req.user?.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    try {
      const token = extractBearerToken(req);
      const all = await store.listBudgetsByUser(req.user.uid, token);
      const monthKey = typeof req.query.monthKey === 'string' ? req.query.monthKey.trim() : '';
      const budgets = monthKey
        ? all.filter((b) => resolveBudgetMonthKey(b) === monthKey)
        : all;

      res.json({ budgets });
    } catch (err) {
      handleStoreError(res, err, 'Unable to load budgets right now.');
    }
  });

  router.get('/overview', async (req: AuthRequest, res) => {
    if (!req.user?.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    try {
      const token = extractBearerToken(req);
      const [budgets, transactions] = await Promise.all([
        store.listBudgetsByUser(req.user.uid, token),
        store.listTransactionsByUser(req.user.uid, token),
      ]);

      const rawMonthKey = typeof req.query.monthKey === 'string' ? req.query.monthKey.trim() : '';
      const monthKey = /^\d{4}-(0[1-9]|1[0-2])$/.test(rawMonthKey)
        ? rawMonthKey
        : getCurrentMonthKey();

      const overview = calculateMonthlyBudgetOverview(budgets, transactions, monthKey);
      const history = buildBudgetHistory(budgets, transactions);
      res.json({ overview, history });
    } catch (err) {
      handleStoreError(res, err, 'Unable to compute budget overview right now.');
    }
  });

  router.post('/', async (req: AuthRequest, res) => {
    if (!req.user?.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!req.user.emailVerified) {
      res.status(403).json({ error: 'Verify your email address before saving budgets.' });
      return;
    }

    const validation = validateServerBudgetPayload(req.body);
    if (!validation.valid) {
      const firstError = Object.values(validation.errors)[0] ?? 'Invalid budget payload.';
      res.status(400).json({ error: firstError, errors: validation.errors });
      return;
    }

    try {
      const token = extractBearerToken(req);
      const existingList = await store.listBudgetsByUser(req.user.uid, token);
      const duplicate = existingList.find(
        (b) =>
          resolveBudgetKind(b) === validation.data.kind &&
          resolveBudgetMonthKey(b) === validation.data.monthKey &&
          b.category.trim().toLowerCase() === validation.data.category.trim().toLowerCase(),
      );

      if (duplicate) {
        res.status(409).json({
          error: `An active budget for ${validation.data.category} in ${validation.data.period} already exists. Edit the existing budget instead.`,
          existingId: duplicate.id,
        });
        return;
      }

      const created = await store.createBudget(req.user.uid, token, validation.data);
      res.status(201).json({ budget: created });
    } catch (err) {
      handleStoreError(res, err, 'Unable to create budget right now.');
    }
  });

  router.put('/:id', async (req: AuthRequest, res) => {
    const id = req.params.id;
    if (!VALID_DOC_ID_REGEX.test(id)) {
      res.status(400).json({ error: 'Invalid budget ID.' });
      return;
    }
    if (!req.user?.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!req.user.emailVerified) {
      res.status(403).json({ error: 'Verify your email address before updating budgets.' });
      return;
    }

    const validation = validateServerBudgetPayload(req.body);
    if (!validation.valid) {
      const firstError = Object.values(validation.errors)[0] ?? 'Invalid budget payload.';
      res.status(400).json({ error: firstError, errors: validation.errors });
      return;
    }

    try {
      const token = extractBearerToken(req);
      const existing = await store.getBudgetById(id, token);
      if (!existing) {
        res.status(404).json({ error: 'Budget not found.' });
        return;
      }
      if (existing.userId !== req.user.uid) {
        res.status(403).json({ error: 'You do not have permission to edit this budget.' });
        return;
      }

      // Enforce category immutability per Firestore rules
      const payloadToSave = {
        ...validation.data,
        category: existing.budget.category,
      };

      const updated = await store.updateBudget(id, req.user.uid, token, payloadToSave);
      res.json({
        budget: {
          ...updated,
          createdAt: existing.budget.createdAt,
        },
      });
    } catch (err) {
      handleStoreError(res, err, 'Unable to update budget right now.');
    }
  });

  router.delete('/:id', async (req: AuthRequest, res) => {
    const id = req.params.id;
    if (!VALID_DOC_ID_REGEX.test(id)) {
      res.status(400).json({ error: 'Invalid budget ID.' });
      return;
    }
    if (!req.user?.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!req.user.emailVerified) {
      res.status(403).json({ error: 'Verify your email address before deleting budgets.' });
      return;
    }

    try {
      const token = extractBearerToken(req);
      const existing = await store.getBudgetById(id, token);
      if (!existing) {
        res.status(404).json({ error: 'Budget not found.' });
        return;
      }
      if (existing.userId !== req.user.uid) {
        res.status(403).json({ error: 'You do not have permission to delete this budget.' });
        return;
      }

      await store.removeBudget(id, token);
      res.json({ deleted: true, id });
    } catch (err) {
      handleStoreError(res, err, 'Unable to delete budget right now.');
    }
  });

  router.use((_err: unknown, _req: AuthRequest, res: Response, _next: NextFunction) => {
    res.status(500).json({ error: 'Unexpected budget service error.' });
  });

  return router;
}
