import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express, { type RequestHandler } from 'express';
import { createExportsRouter, type ExportsStoreClient } from './exports.ts';
import type { AuthRequest } from '../middleware/auth.ts';
import type { SavingsGoal, SupportedCurrency, Transaction } from '../types/finance.ts';

function createTestApp() {
  const txByUser = new Map<string, Transaction[]>([
    [
      'user-1',
      [
        {
          id: 'u1-1',
          title: 'Monthly Salary',
          amount: 6000,
          type: 'income',
          category: 'Salary',
          date: '2026-12-01',
          paymentMethod: 'Bank Transfer',
          description: 'Primary payroll',
        },
        {
          id: 'u1-2',
          title: '=SUM(A1:B2), Diner',
          amount: 85.25,
          type: 'expense',
          category: 'Food',
          date: '2026-12-06',
          paymentMethod: 'Credit Card',
          description: '+cmd|calc!A0',
        },
        {
          id: 'u1-3',
          title: 'November Rent',
          amount: 1500,
          type: 'expense',
          category: 'Rent',
          date: '2026-11-01',
          paymentMethod: 'Bank Transfer',
          description: 'Apartment lease',
        },
      ],
    ],
    [
      'user-2',
      [
        {
          id: 'u2-1',
          title: 'Confidential Bonus',
          amount: 50000,
          type: 'income',
          category: 'Business',
          date: '2026-12-10',
          paymentMethod: 'Bank Transfer',
          description: 'Do not leak',
        },
      ],
    ],
    ['user-empty', []],
  ]);

  const goalsByUser = new Map<string, SavingsGoal[]>([
    [
      'user-1',
      [
        {
          id: 'g-1',
          name: 'House Downpayment',
          targetAmount: 25000,
          currentAmount: 8200,
          targetDate: '2028-01-01',
          status: 'active',
        },
      ],
    ],
  ]);

  const currencyByUser = new Map<string, SupportedCurrency>([
    ['user-1', 'EUR'],
    ['user-2', 'USD'],
  ]);

  const fakeStore: ExportsStoreClient = {
    async listTransactionsByUser(uid) {
      return [...(txByUser.get(uid) ?? [])];
    },
    async listGoalsByUser(uid) {
      return [...(goalsByUser.get(uid) ?? [])];
    },
    async getUserCurrency(uid) {
      return currencyByUser.get(uid) ?? 'USD';
    },
  };

  const mockAuth: RequestHandler = (req: AuthRequest, res, next) => {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const token = header.slice('Bearer '.length).trim();
    const uidMap: Record<string, string> = {
      'token-u1': 'user-1',
      'token-u2': 'user-2',
      'token-empty': 'user-empty',
    };
    const uid = uidMap[token];
    if (!uid) {
      res.status(401).json({ error: 'Invalid token.' });
      return;
    }
    req.user = {
      uid,
      email: `${uid}@arthly.app`,
      name: uid,
      emailVerified: true,
      authTime: 1,
    };
    next();
  };

  const app = express();
  app.use(express.json());
  app.use(
    '/api/exports',
    createExportsRouter({
      authMiddleware: mockAuth,
      store: fakeStore,
      getReferenceDate: () => new Date('2026-12-18T12:00:00'),
    }),
  );
  return app;
}

async function withServer(run: (baseUrl: string) => Promise<void>) {
  const app = createTestApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  try {
    await run(`http://127.0.0.1:${port}/api/exports`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test('enforces auth, validation, user isolation, safe headers, and formula neutralization on export API', async () => {
  await withServer(async (baseUrl) => {
    // 1. Unauthenticated requests -> 401
    assert.equal((await fetch(`${baseUrl}/history`)).status, 401);
    assert.equal((await fetch(`${baseUrl}/csv`)).status, 401);

    // 2. Invalid query params -> 400
    assert.equal(
      (
        await fetch(`${baseUrl}/csv?preset=custom&startDate=2026-12-20&endDate=2026-12-01`, {
          headers: { Authorization: 'Bearer token-u1' },
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/csv?reportType=bogus`, {
          headers: { Authorization: 'Bearer token-u1' },
        })
      ).status,
      400,
    );

    // 3. History endpoint returns caller-scoped data + currency + reports
    const histRes = await fetch(`${baseUrl}/history?preset=all&userId=user-2`, {
      headers: { Authorization: 'Bearer token-u1' },
    });
    assert.equal(histRes.status, 200);
    const histData = (await histRes.json()) as {
      history: {
        currency: string;
        filteredCount: number;
        transactions: Transaction[];
        savingsSummary: { goalsSummary: { totalSaved: number } };
      };
    };
    assert.equal(histData.history.currency, 'EUR');
    assert.equal(histData.history.filteredCount, 3);
    assert.equal(histData.history.savingsSummary.goalsSummary.totalSaved, 8200);
    assert.ok(!histData.history.transactions.some((tx) => tx.title.includes('Confidential Bonus')));

    // 4. Transactions CSV download headers & formula neutralization
    const csvRes = await fetch(`${baseUrl}/csv?preset=current-month&reportType=transactions`, {
      headers: { Authorization: 'Bearer token-u1' },
    });
    assert.equal(csvRes.status, 200);
    assert.equal(csvRes.headers.get('content-type'), 'text/csv; charset=utf-8');
    assert.equal(csvRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(csvRes.headers.get('cache-control'), 'no-store');
    assert.match(csvRes.headers.get('content-disposition') ?? '', /^attachment; filename="arthly-transactions-.*\.csv"$/);
    assert.equal(csvRes.headers.get('x-export-row-count'), '2');

    const csvBytes = new Uint8Array(await csvRes.arrayBuffer());
    assert.deepEqual(Array.from(csvBytes.slice(0, 3)), [0xef, 0xbb, 0xbf]);
    const csvBody = new TextDecoder('utf-8', { ignoreBOM: true }).decode(csvBytes);
    assert.ok(csvBody.startsWith('\uFEFFDate,Title,Transaction Type,Category,Amount,Payment Method,Description'));
    assert.ok(csvBody.includes('"\'=SUM(A1:B2), Diner"'));
    assert.ok(csvBody.includes('"\'+cmd|calc!A0"'));
    assert.ok(!csvBody.includes('Confidential Bonus'));

    // 5. All 4 financial summary report CSV downloads succeed
    for (const reportType of [
      'monthly-summary',
      'yearly-summary',
      'income-expense',
      'savings-summary',
    ] as const) {
      const res = await fetch(`${baseUrl}/csv?preset=all&reportType=${reportType}`, {
        headers: { Authorization: 'Bearer token-u1' },
      });
      assert.equal(res.status, 200);
      const bytes = new Uint8Array(await res.arrayBuffer());
      assert.deepEqual(Array.from(bytes.slice(0, 3)), [0xef, 0xbb, 0xbf]);
      const body = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
      assert.ok(body.includes('(EUR)'));
      assert.ok(!body.includes('Confidential Bonus'));
    }

    // 6. Empty account downloads valid header-only CSV
    const emptyRes = await fetch(`${baseUrl}/csv?preset=current-month&reportType=transactions`, {
      headers: { Authorization: 'Bearer token-empty' },
    });
    assert.equal(emptyRes.status, 200);
    assert.equal(emptyRes.headers.get('x-export-row-count'), '0');
    const emptyBytes = new Uint8Array(await emptyRes.arrayBuffer());
    assert.deepEqual(Array.from(emptyBytes.slice(0, 3)), [0xef, 0xbb, 0xbf]);
    const emptyBody = new TextDecoder('utf-8', { ignoreBOM: true }).decode(emptyBytes);
    assert.equal(
      emptyBody,
      '\uFEFFDate,Title,Transaction Type,Category,Amount,Payment Method,Description',
    );
  });
});
