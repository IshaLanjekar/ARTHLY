import { Router, type NextFunction, type RequestHandler, type Response } from 'express';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import type { Transaction } from '../types/finance.ts';
import {
  buildAnalyticsReport,
  validateAnalyticsQueryParams,
} from '../utils/analytics.ts';

interface FirestoreValue {
  stringValue?: string;
  doubleValue?: number;
  integerValue?: string;
}

interface FirestoreDocument {
  name?: string;
  fields?: Record<string, FirestoreValue>;
}

export interface AnalyticsStoreClient {
  listTransactionsByUser: (uid: string, bearerToken: string) => Promise<Transaction[]>;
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

function createAnalyticsFirestoreClient(): AnalyticsStoreClient {
  const projectId = firebaseConfig.projectId;
  const databaseId = firebaseConfig.firestoreDatabaseId;
  const baseRoot = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${databaseId}`;

  return {
    async listTransactionsByUser(uid, bearerToken) {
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
            limit: 500,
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
        .map((row) => decodeTransactionDoc(row.document));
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
      error: 'Access denied. Ensure your account is authorized to view these financial reports.',
    });
    return;
  }
  res.status(500).json({ error: fallbackMessage });
}

export function createAnalyticsRouter(options?: {
  authMiddleware?: RequestHandler;
  store?: AnalyticsStoreClient;
  getReferenceDate?: () => Date;
}): Router {
  const router = Router();
  const authMiddleware = options?.authMiddleware ?? (requireAuth as RequestHandler);
  const store = options?.store ?? createAnalyticsFirestoreClient();
  const getReferenceDate = options?.getReferenceDate ?? (() => new Date());

  router.use(authMiddleware);

  router.get('/report', async (req: AuthRequest, res) => {
    if (!req.user?.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const validation = validateAnalyticsQueryParams({
      preset: req.query.preset,
      startDate: req.query.startDate,
      endDate: req.query.endDate,
      year: req.query.year,
    });

    if (!validation.valid) {
      res.status(400).json({ error: validation.error });
      return;
    }

    try {
      const token = extractBearerToken(req);
      const transactions = await store.listTransactionsByUser(req.user.uid, token);
      const report = buildAnalyticsReport(transactions, validation.data, getReferenceDate());
      res.json({ report });
    } catch (err) {
      handleStoreError(res, err, 'Unable to generate analytics report right now.');
    }
  });

  router.use((_err: unknown, _req: AuthRequest, res: Response, _next: NextFunction) => {
    res.status(500).json({ error: 'Unexpected analytics service error.' });
  });

  return router;
}
