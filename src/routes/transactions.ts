import crypto from 'node:crypto';
import { Router, type NextFunction, type RequestHandler, type Response } from 'express';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, PAYMENT_METHODS } from '../data/financeConstants.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import type { Transaction, TransactionSortOption, TransactionType } from '../types/finance.ts';
import {
  filterAndSortTransactions,
  validateServerTransactionPayload,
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

interface FirestoreStoreClient {
  listByUser: (uid: string, bearerToken: string) => Promise<Transaction[]>;
  getById: (id: string, bearerToken: string) => Promise<{ userId: string; transaction: Transaction; hasLegacyAccount: boolean } | null>;
  create: (uid: string, bearerToken: string, payload: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'>) => Promise<Transaction>;
  update: (id: string, uid: string, bearerToken: string, payload: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'>, hasLegacyAccount: boolean) => Promise<Transaction>;
  remove: (id: string, bearerToken: string) => Promise<void>;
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

function decodeFirestoreDoc(doc: FirestoreDocument): {
  userId: string;
  transaction: Transaction;
  hasLegacyAccount: boolean;
} {
  const fields = doc.fields ?? {};
  const id = doc.name ? doc.name.split('/').pop() ?? '' : '';
  const rawTitle = getStringField(fields, 'title');
  const rawDescription = getStringField(fields, 'description');
  const rawPaymentMethod = getStringField(fields, 'paymentMethod');
  const rawAccount = getStringField(fields, 'account');
  const rawType = getStringField(fields, 'type');

  return {
    userId: getStringField(fields, 'userId'),
    hasLegacyAccount: Boolean(rawAccount),
    transaction: {
      id,
      title: rawTitle || rawDescription || 'Untitled transaction',
      amount: getNumberField(fields, 'amount'),
      type: rawType === 'income' ? 'income' : 'expense',
      category: getStringField(fields, 'category'),
      date: getStringField(fields, 'date'),
      paymentMethod: rawPaymentMethod || rawAccount || 'Bank Transfer',
      description: rawTitle ? rawDescription : '',
      createdAt: getTimestampField(fields, 'createdAt'),
      updatedAt: getTimestampField(fields, 'updatedAt'),
    },
  };
}

function createFirestoreRestClient(): FirestoreStoreClient {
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

  return {
    async listByUser(uid, bearerToken) {
      const res = await fetch(`${baseRoot}/documents:runQuery`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${bearerToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: 'transactions' }],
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
        .map((row) => decodeFirestoreDoc(row.document).transaction);
    },

    async getById(id, bearerToken) {
      const res = await fetch(`${baseRoot}/documents/transactions/${id}`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${bearerToken}`,
        },
      });

      if (res.status === 404) {
        return null;
      }
      if (!res.ok) {
        throw await parseError(res);
      }

      const doc = (await res.json()) as FirestoreDocument;
      return decodeFirestoreDoc(doc);
    },

    async create(uid, bearerToken, payload) {
      const id = crypto.randomBytes(10).toString('hex');
      const name = `${docBase}/transactions/${id}`;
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
                  title: { stringValue: payload.title },
                  amount: { doubleValue: payload.amount },
                  type: { stringValue: payload.type },
                  category: { stringValue: payload.category },
                  date: { stringValue: payload.date },
                  paymentMethod: { stringValue: payload.paymentMethod },
                  description: { stringValue: payload.description ?? '' },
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

      if (!res.ok) {
        throw await parseError(res);
      }

      const commitData = (await res.json()) as { writeResults?: Array<{ updateTime?: string }> };
      const timestamp = commitData.writeResults?.[0]?.updateTime ?? new Date().toISOString();
      return {
        id,
        ...payload,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
    },

    async update(id, uid, bearerToken, payload, hasLegacyAccount) {
      const name = `${docBase}/transactions/${id}`;
      const fieldPaths = [
        'title',
        'amount',
        'type',
        'category',
        'date',
        'paymentMethod',
        'description',
        ...(hasLegacyAccount ? ['account'] : []),
      ];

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
                  title: { stringValue: payload.title },
                  amount: { doubleValue: payload.amount },
                  type: { stringValue: payload.type },
                  category: { stringValue: payload.category },
                  date: { stringValue: payload.date },
                  paymentMethod: { stringValue: payload.paymentMethod },
                  description: { stringValue: payload.description ?? '' },
                },
              },
              updateMask: { fieldPaths },
              updateTransforms: [
                { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
              ],
            },
          ],
        }),
      });

      if (!res.ok) {
        throw await parseError(res);
      }

      const commitData = (await res.json()) as { writeResults?: Array<{ updateTime?: string }> };
      const updatedAt = commitData.writeResults?.[0]?.updateTime ?? new Date().toISOString();
      return {
        id,
        ...payload,
        updatedAt,
      };
    },

    async remove(id, bearerToken) {
      const res = await fetch(`${baseRoot}/documents/transactions/${id}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${bearerToken}`,
        },
      });

      if (!res.ok) {
        throw await parseError(res);
      }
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
      error: 'Access denied. Ensure your email is verified and you own this transaction.',
    });
    return;
  }
  if (status === 404) {
    res.status(404).json({ error: 'Transaction not found.' });
    return;
  }
  res.status(500).json({ error: fallbackMessage });
}

export function createTransactionsRouter(options?: {
  authMiddleware?: RequestHandler;
  store?: FirestoreStoreClient;
}): Router {
  const router = Router();
  const authMiddleware = options?.authMiddleware ?? (requireAuth as RequestHandler);
  const store = options?.store ?? createFirestoreRestClient();

  router.use(authMiddleware);

  router.get('/categories', (_req, res) => {
    res.json({
      incomeCategories: INCOME_CATEGORIES,
      expenseCategories: EXPENSE_CATEGORIES,
      paymentMethods: PAYMENT_METHODS,
    });
  });

  router.post('/validate', (req: AuthRequest, res) => {
    const validation = validateServerTransactionPayload(req.body);
    if (!validation.valid) {
      const firstError = Object.values(validation.errors)[0] ?? 'Invalid transaction details.';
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
      transaction: validation.data,
    });
  });

  router.get('/', async (req: AuthRequest, res) => {
    if (!req.user?.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    try {
      const token = extractBearerToken(req);
      const all = await store.listByUser(req.user.uid, token);
      const rawType = typeof req.query.type === 'string' ? req.query.type : 'all';
      const type: 'all' | TransactionType =
        rawType === 'income' || rawType === 'expense' ? rawType : 'all';
      const search = typeof req.query.search === 'string' ? req.query.search : '';
      const category = typeof req.query.category === 'string' ? req.query.category : 'all';
      const dateFrom = typeof req.query.dateFrom === 'string' ? req.query.dateFrom : '';
      const dateTo = typeof req.query.dateTo === 'string' ? req.query.dateTo : '';
      const rawSort = typeof req.query.sortBy === 'string' ? req.query.sortBy : 'date-desc';
      const sortBy: TransactionSortOption =
        rawSort === 'date-asc' || rawSort === 'amount-desc' || rawSort === 'amount-asc'
          ? rawSort
          : 'date-desc';

      const transactions = filterAndSortTransactions(all, {
        search,
        type,
        category,
        dateFrom,
        dateTo,
        sortBy,
      });

      res.json({ transactions });
    } catch (err) {
      handleStoreError(res, err, 'Unable to load transactions right now.');
    }
  });

  router.get('/:id', async (req: AuthRequest, res) => {
    const id = req.params.id;
    if (!VALID_DOC_ID_REGEX.test(id)) {
      res.status(400).json({ error: 'Invalid transaction ID.' });
      return;
    }

    if (!req.user?.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    try {
      const token = extractBearerToken(req);
      const record = await store.getById(id, token);
      if (!record) {
        res.status(404).json({ error: 'Transaction not found.' });
        return;
      }
      if (record.userId !== req.user.uid) {
        res.status(403).json({ error: 'You do not have permission to view this transaction.' });
        return;
      }

      res.json({ transaction: record.transaction });
    } catch (err) {
      handleStoreError(res, err, 'Unable to retrieve transaction details.');
    }
  });

  router.post('/', async (req: AuthRequest, res) => {
    if (!req.user?.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!req.user.emailVerified) {
      res.status(403).json({ error: 'Verify your email address before adding transactions.' });
      return;
    }

    const validation = validateServerTransactionPayload(req.body);
    if (!validation.valid) {
      const firstError = Object.values(validation.errors)[0] ?? 'Invalid transaction payload.';
      res.status(400).json({ error: firstError, errors: validation.errors });
      return;
    }

    try {
      const token = extractBearerToken(req);
      const created = await store.create(req.user.uid, token, validation.data);
      res.status(201).json({ transaction: created });
    } catch (err) {
      handleStoreError(res, err, 'Unable to create transaction right now.');
    }
  });

  router.put('/:id', async (req: AuthRequest, res) => {
    const id = req.params.id;
    if (!VALID_DOC_ID_REGEX.test(id)) {
      res.status(400).json({ error: 'Invalid transaction ID.' });
      return;
    }
    if (!req.user?.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!req.user.emailVerified) {
      res.status(403).json({ error: 'Verify your email address before editing transactions.' });
      return;
    }

    const validation = validateServerTransactionPayload(req.body);
    if (!validation.valid) {
      const firstError = Object.values(validation.errors)[0] ?? 'Invalid transaction payload.';
      res.status(400).json({ error: firstError, errors: validation.errors });
      return;
    }

    try {
      const token = extractBearerToken(req);
      const existing = await store.getById(id, token);
      if (!existing) {
        res.status(404).json({ error: 'Transaction not found.' });
        return;
      }
      if (existing.userId !== req.user.uid) {
        res.status(403).json({ error: 'You do not have permission to edit this transaction.' });
        return;
      }

      const updated = await store.update(
        id,
        req.user.uid,
        token,
        validation.data,
        existing.hasLegacyAccount,
      );
      res.json({
        transaction: {
          ...updated,
          createdAt: existing.transaction.createdAt,
        },
      });
    } catch (err) {
      handleStoreError(res, err, 'Unable to update transaction right now.');
    }
  });

  router.delete('/:id', async (req: AuthRequest, res) => {
    const id = req.params.id;
    if (!VALID_DOC_ID_REGEX.test(id)) {
      res.status(400).json({ error: 'Invalid transaction ID.' });
      return;
    }
    if (!req.user?.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!req.user.emailVerified) {
      res.status(403).json({ error: 'Verify your email address before deleting transactions.' });
      return;
    }

    try {
      const token = extractBearerToken(req);
      const existing = await store.getById(id, token);
      if (!existing) {
        res.status(404).json({ error: 'Transaction not found.' });
        return;
      }
      if (existing.userId !== req.user.uid) {
        res.status(403).json({ error: 'You do not have permission to delete this transaction.' });
        return;
      }

      await store.remove(id, token);
      res.json({ deleted: true, id });
    } catch (err) {
      handleStoreError(res, err, 'Unable to delete transaction right now.');
    }
  });

  router.use((_err: unknown, _req: AuthRequest, res: Response, _next: NextFunction) => {
    res.status(500).json({ error: 'Unexpected transaction service error.' });
  });

  return router;
}
