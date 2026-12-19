import { Router, type NextFunction, type RequestHandler, type Response } from 'express';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import type { GoalStoredStatus, SavingsGoal, SupportedCurrency, Transaction } from '../types/finance.ts';
import {
  buildExportCsvResult,
  buildHistoryExportPayload,
  validateExportQueryParams,
} from '../utils/exports.ts';
import { normalizeUserPreferences } from '../utils/preferences.ts';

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

export interface ExportsStoreClient {
  listTransactionsByUser: (uid: string, bearerToken: string) => Promise<Transaction[]>;
  listGoalsByUser: (uid: string, bearerToken: string) => Promise<SavingsGoal[]>;
  getUserCurrency: (uid: string, bearerToken: string) => Promise<SupportedCurrency>;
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

function getTimestampField(
  fields: Record<string, FirestoreValue> | undefined,
  key: string,
): string | undefined {
  const value = fields?.[key];
  return typeof value?.timestampValue === 'string' ? value.timestampValue : undefined;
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
    createdAt: getTimestampField(fields, 'createdAt'),
    updatedAt: getTimestampField(fields, 'updatedAt'),
  };
}

function decodeGoalDoc(doc: FirestoreDocument): SavingsGoal {
  const fields = doc.fields ?? {};
  const id = doc.name ? doc.name.split('/').pop() ?? '' : '';
  const rawStatus = getStringField(fields, 'status');
  const status: GoalStoredStatus = rawStatus === 'completed' ? 'completed' : 'active';

  return {
    id,
    name: getStringField(fields, 'name'),
    targetAmount: getNumberField(fields, 'targetAmount'),
    currentAmount: getNumberField(fields, 'currentAmount'),
    targetDate: getStringField(fields, 'targetDate'),
    description: getStringField(fields, 'description'),
    status,
    createdAt: getTimestampField(fields, 'createdAt'),
    updatedAt: getTimestampField(fields, 'updatedAt'),
  };
}

function createExportsFirestoreClient(): ExportsStoreClient {
  const projectId = firebaseConfig.projectId;
  const databaseId = firebaseConfig.firestoreDatabaseId;
  const baseRoot = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${databaseId}`;

  async function runUserQuery(
    collectionId: string,
    uid: string,
    bearerToken: string,
    limit: number,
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
          limit,
        },
      }),
    });

    if (!res.ok) {
      const text = await res.text();
      const err = new Error(`Firestore REST error (${res.status}): ${text}`);
      (err as Error & { status?: number }).status = res.status;
      throw err;
    }

    const rows = (await res.json()) as Array<{ document?: FirestoreDocument }>;
    return rows
      .filter((row): row is { document: FirestoreDocument } => Boolean(row.document))
      .map((row) => row.document);
  }

  return {
    async listTransactionsByUser(uid, bearerToken) {
      const docs = await runUserQuery('transactions', uid, bearerToken, 1000);
      return docs.map(decodeTransactionDoc);
    },

    async listGoalsByUser(uid, bearerToken) {
      const docs = await runUserQuery('goals', uid, bearerToken, 200);
      return docs.map(decodeGoalDoc);
    },

    async getUserCurrency(uid, bearerToken) {
      const res = await fetch(`${baseRoot}/documents/users/${uid}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${bearerToken}` },
      });
      if (res.status === 404) return 'USD';
      if (!res.ok) return 'USD';
      const doc = (await res.json()) as FirestoreDocument;
      return normalizeUserPreferences({
        currency: getStringField(doc.fields, 'currency') as SupportedCurrency,
      }).currency;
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
      error: 'Access denied. Ensure your account is authorized to export these records.',
    });
    return;
  }
  res.status(500).json({ error: fallbackMessage });
}

export function createExportsRouter(options?: {
  authMiddleware?: RequestHandler;
  store?: ExportsStoreClient;
  getReferenceDate?: () => Date;
}): Router {
  const router = Router();
  const authMiddleware = options?.authMiddleware ?? (requireAuth as RequestHandler);
  const store = options?.store ?? createExportsFirestoreClient();
  const getReferenceDate = options?.getReferenceDate ?? (() => new Date());

  router.use(authMiddleware);

  router.get('/history', async (req: AuthRequest, res) => {
    if (!req.user?.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const validation = validateExportQueryParams({
      preset: req.query.preset,
      startDate: req.query.startDate,
      endDate: req.query.endDate,
      month: req.query.month,
      year: req.query.year,
      type: req.query.type,
      category: req.query.category,
      search: req.query.search,
      reportType: req.query.reportType,
    });

    if (!validation.valid) {
      res.status(400).json({ error: validation.error });
      return;
    }

    try {
      const token = extractBearerToken(req);
      const [transactions, goals, currency] = await Promise.all([
        store.listTransactionsByUser(req.user.uid, token),
        store.listGoalsByUser(req.user.uid, token),
        store.getUserCurrency(req.user.uid, token),
      ]);

      const history = buildHistoryExportPayload(
        transactions,
        goals,
        validation.data,
        currency,
        getReferenceDate(),
      );

      res.json({ history });
    } catch (err) {
      handleStoreError(res, err, 'Unable to load financial history right now.');
    }
  });

  router.get('/csv', async (req: AuthRequest, res) => {
    if (!req.user?.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const validation = validateExportQueryParams({
      preset: req.query.preset,
      startDate: req.query.startDate,
      endDate: req.query.endDate,
      month: req.query.month,
      year: req.query.year,
      type: req.query.type,
      category: req.query.category,
      search: req.query.search,
      reportType: req.query.reportType,
    });

    if (!validation.valid) {
      res.status(400).json({ error: validation.error });
      return;
    }

    try {
      const token = extractBearerToken(req);
      const [transactions, goals, currency] = await Promise.all([
        store.listTransactionsByUser(req.user.uid, token),
        store.listGoalsByUser(req.user.uid, token),
        store.getUserCurrency(req.user.uid, token),
      ]);

      const payload = buildHistoryExportPayload(
        transactions,
        goals,
        validation.data,
        currency,
        getReferenceDate(),
      );

      const { csv, filename, rowCount } = buildExportCsvResult(payload, validation.data.reportType);

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Export-Row-Count', String(rowCount));
      res.status(200).send(csv);
    } catch (err) {
      handleStoreError(res, err, 'Unable to generate CSV export right now.');
    }
  });

  router.use((_err: unknown, _req: AuthRequest, res: Response, _next: NextFunction) => {
    res.status(500).json({ error: 'Unexpected export service error.' });
  });

  return router;
}
