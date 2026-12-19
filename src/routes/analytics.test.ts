import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express, { type RequestHandler } from 'express';
import { createAnalyticsRouter, type AnalyticsStoreClient } from './analytics.ts';
import type { AuthRequest } from '../middleware/auth.ts';
import type { Transaction } from '../types/finance.ts';

function createTestApp() {
  const txByUser = new Map<string, Transaction[]>([
    [
      'user-1',
      [
        {
          id: 'u1-1',
          title: 'Payroll Deposit',
          amount: 5000,
          type: 'income',
          category: 'Salary',
          date: '2026-12-01',
          paymentMethod: 'Bank Transfer',
        },
        {
          id: 'u1-2',
          title: 'Groceries',
          amount: 320,
          type: 'expense',
          category: 'Food',
          date: '2026-12-07',
          paymentMethod: 'Credit Card',
        },
        {
          id: 'u1-3',
          title: 'November Flight',
          amount: 480,
          type: 'expense',
          category: 'Travel',
          date: '2026-11-12',
          paymentMethod: 'Credit Card',
        },
        {
          id: 'u1-4',
          title: 'November Salary',
          amount: 4800,
          type: 'income',
          category: 'Salary',
          date: '2026-11-01',
          paymentMethod: 'Bank Transfer',
        },
      ],
    ],
    [
      'user-2',
      [
        {
          id: 'u2-1',
          title: 'Other User Secret Income',
          amount: 99999,
          type: 'income',
          category: 'Business',
          date: '2026-12-10',
          paymentMethod: 'Bank Transfer',
        },
      ],
    ],
  ]);

  const fakeStore: AnalyticsStoreClient = {
    async listTransactionsByUser(uid) {
      return [...(txByUser.get(uid) ?? [])];
    },
  };

  const mockAuth: RequestHandler = (req: AuthRequest, res, next) => {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const token = header.slice('Bearer '.length).trim();
    if (token === 'token-user-1') {
      req.user = {
        uid: 'user-1',
        email: 'one@arthly.app',
        name: 'User One',
        emailVerified: true,
        authTime: 1,
      };
      next();
      return;
    }
    if (token === 'token-user-2') {
      req.user = {
        uid: 'user-2',
        email: 'two@arthly.app',
        name: 'User Two',
        emailVerified: true,
        authTime: 1,
      };
      next();
      return;
    }
    res.status(401).json({ error: 'Invalid token.' });
  };

  const app = express();
  app.use(express.json());
  app.use(
    '/api/analytics',
    createAnalyticsRouter({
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
    await run(`http://127.0.0.1:${port}/api/analytics`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test('enforces authentication, user isolation, query validation, and accurate analytics report generation', async () => {
  await withServer(async (baseUrl) => {
    // 1. Unauthenticated request -> 401
    const unauthRes = await fetch(`${baseUrl}/report`);
    assert.equal(unauthRes.status, 401);

    // 2. Invalid preset or reversed custom range -> 400
    const badPresetRes = await fetch(`${baseUrl}/report?preset=quarter`, {
      headers: { Authorization: 'Bearer token-user-1' },
    });
    assert.equal(badPresetRes.status, 400);

    const badRangeRes = await fetch(
      `${baseUrl}/report?preset=custom&startDate=2026-12-20&endDate=2026-12-01`,
      { headers: { Authorization: 'Bearer token-user-1' } },
    );
    assert.equal(badRangeRes.status, 400);

    // 3. Valid current-month report -> only user-1 December transactions
    const decRes = await fetch(`${baseUrl}/report?preset=current-month`, {
      headers: { Authorization: 'Bearer token-user-1' },
    });
    assert.equal(decRes.status, 200);
    const decData = (await decRes.json()) as {
      report: {
        summary: { totalIncome: number; totalExpenses: number; netSavings: number };
        highestSpendingCategory: { category: string; amount: number } | null;
        yearlyReport: { totalIncome: number; totalExpenses: number; totalSavings: number };
        monthComparison: { expenseDelta: number };
      };
    };
    assert.equal(decData.report.summary.totalIncome, 5000);
    assert.equal(decData.report.summary.totalExpenses, 320);
    assert.equal(decData.report.summary.netSavings, 4680);
    assert.equal(decData.report.highestSpendingCategory?.category, 'Food');
    assert.equal(decData.report.monthComparison.expenseDelta, -160);
    assert.equal(decData.report.yearlyReport.totalIncome, 9800);
    assert.equal(decData.report.yearlyReport.totalExpenses, 800);
    assert.equal(decData.report.yearlyReport.totalSavings, 9000);

    // 4. User-2 only sees user-2 data (strict user isolation)
    const u2Res = await fetch(`${baseUrl}/report?preset=current-month`, {
      headers: { Authorization: 'Bearer token-user-2' },
    });
    assert.equal(u2Res.status, 200);
    const u2Data = (await u2Res.json()) as {
      report: { summary: { totalIncome: number; totalExpenses: number } };
    };
    assert.equal(u2Data.report.summary.totalIncome, 99999);
    assert.equal(u2Data.report.summary.totalExpenses, 0);
  });
});
