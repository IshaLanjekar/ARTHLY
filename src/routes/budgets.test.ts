import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express, { type RequestHandler } from 'express';
import { createBudgetsRouter } from './budgets.ts';
import type { AuthRequest } from '../middleware/auth.ts';
import type { Budget, Transaction } from '../types/finance.ts';

function createMemoryHarness() {
  const budgets = new Map<string, { userId: string; budget: Budget }>();
  const transactions: Array<{ userId: string; transaction: Transaction }> = [
    {
      userId: 'uid-a',
      transaction: {
        id: 'tx-1',
        title: 'Salary',
        amount: 5000,
        type: 'income',
        category: 'Food',
        date: '2026-12-10',
        paymentMethod: 'Bank Transfer',
      },
    },
    {
      userId: 'uid-a',
      transaction: {
        id: 'tx-2',
        title: 'Market',
        amount: 450,
        type: 'expense',
        category: 'Food',
        date: '2026-12-12',
        paymentMethod: 'Credit Card',
      },
    },
    {
      userId: 'uid-a',
      transaction: {
        id: 'tx-3',
        title: 'November Market',
        amount: 300,
        type: 'expense',
        category: 'Food',
        date: '2026-11-30',
        paymentMethod: 'Credit Card',
      },
    },
  ];
  let nextSeq = 1;

  const mockAuth: RequestHandler = (req: AuthRequest, res, next) => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const token = header.slice('Bearer '.length);
    if (token === 'user-a') {
      req.user = {
        uid: 'uid-a',
        email: 'a@example.com',
        name: 'User A',
        emailVerified: true,
        authTime: 1,
      };
      next();
      return;
    }
    if (token === 'user-b') {
      req.user = {
        uid: 'uid-b',
        email: 'b@example.com',
        name: 'User B',
        emailVerified: true,
        authTime: 1,
      };
      next();
      return;
    }
    res.status(401).json({ error: 'Invalid token.' });
  };

  const router = createBudgetsRouter({
    authMiddleware: mockAuth,
    store: {
      async listBudgetsByUser(uid) {
        return Array.from(budgets.values())
          .filter((entry) => entry.userId === uid)
          .map((entry) => entry.budget);
      },
      async listTransactionsByUser(uid) {
        return transactions
          .filter((entry) => entry.userId === uid)
          .map((entry) => entry.transaction);
      },
      async getBudgetById(id) {
        return budgets.get(id) ?? null;
      },
      async createBudget(uid, _token, payload) {
        const id = `bg_${nextSeq++}`;
        const created: Budget = {
          id,
          ...payload,
          createdAt: '2026-12-18T12:00:00Z',
          updatedAt: '2026-12-18T12:00:00Z',
        };
        budgets.set(id, { userId: uid, budget: created });
        return created;
      },
      async updateBudget(id, uid, _token, payload) {
        const existing = budgets.get(id);
        const updated: Budget = {
          id,
          ...payload,
          createdAt: existing?.budget.createdAt,
          updatedAt: '2026-12-18T12:05:00Z',
        };
        budgets.set(id, { userId: uid, budget: updated });
        return updated;
      },
      async removeBudget(id) {
        budgets.delete(id);
      },
    },
  });

  const app = express();
  app.use(express.json());
  app.use('/api/budgets', router);
  return app;
}

async function withServer(run: (baseUrl: string) => Promise<void>) {
  const app = createMemoryHarness();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  try {
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test('enforces budget CRUD, duplicate prevention, ownership checks, and expense-only overview calculations', async () => {
  await withServer(async (baseUrl) => {
    const unauth = await fetch(`${baseUrl}/api/budgets`);
    assert.equal(unauth.status, 401);

    const invalidLimit = await fetch(`${baseUrl}/api/budgets`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer user-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        kind: 'category',
        category: 'Food',
        limit: -100,
        monthKey: '2026-12',
      }),
    });
    assert.equal(invalidLimit.status, 400);

    // Create category budget for December 2026 ($500 limit; actual Dec expenses = $450 = 90% warning!)
    const createRes = await fetch(`${baseUrl}/api/budgets`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer user-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        kind: 'category',
        category: 'Food',
        limit: 500,
        monthKey: '2026-12',
      }),
    });
    assert.equal(createRes.status, 201);
    const createdJson = (await createRes.json()) as { budget: Budget };
    const budgetId = createdJson.budget.id;

    // Prevent duplicate active budget for same category & monthKey
    const dupRes = await fetch(`${baseUrl}/api/budgets`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer user-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        kind: 'category',
        category: 'Food',
        limit: 600,
        monthKey: '2026-12',
      }),
    });
    assert.equal(dupRes.status, 409);

    // Overview verifies income excluded & November expenses excluded -> $450 spent / $500 = 90% warning
    const overviewRes = await fetch(`${baseUrl}/api/budgets/overview?monthKey=2026-12`, {
      headers: { Authorization: 'Bearer user-a' },
    });
    assert.equal(overviewRes.status, 200);
    const overviewJson = (await overviewRes.json()) as {
      overview: { totalSpent: number; exactPercentage: number; alerts: Array<{ severity: string }> };
    };
    assert.equal(overviewJson.overview.totalSpent, 450);
    assert.equal(overviewJson.overview.exactPercentage, 90);
    assert.equal(overviewJson.overview.alerts.length, 1);
    assert.equal(overviewJson.overview.alerts[0].severity, 'warning');

    // User B cannot edit or delete User A's budget
    const forbiddenPut = await fetch(`${baseUrl}/api/budgets/${budgetId}`, {
      method: 'PUT',
      headers: {
        Authorization: 'Bearer user-b',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        kind: 'category',
        category: 'Food',
        limit: 900,
        monthKey: '2026-12',
      }),
    });
    assert.equal(forbiddenPut.status, 403);

    const forbiddenDelete = await fetch(`${baseUrl}/api/budgets/${budgetId}`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer user-b' },
    });
    assert.equal(forbiddenDelete.status, 403);

    // User A can update and delete
    const updateRes = await fetch(`${baseUrl}/api/budgets/${budgetId}`, {
      method: 'PUT',
      headers: {
        Authorization: 'Bearer user-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        kind: 'category',
        category: 'Food',
        limit: 400,
        monthKey: '2026-12',
      }),
    });
    assert.equal(updateRes.status, 200);
    const updatedJson = (await updateRes.json()) as { budget: Budget };
    assert.equal(updatedJson.budget.limit, 400);

    const deleteRes = await fetch(`${baseUrl}/api/budgets/${budgetId}`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer user-a' },
    });
    assert.equal(deleteRes.status, 200);
  });
});
