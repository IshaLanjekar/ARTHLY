import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express, { type RequestHandler } from 'express';
import { createTransactionsRouter } from './transactions.ts';
import type { AuthRequest } from '../middleware/auth.ts';
import type { Transaction } from '../types/finance.ts';

function createMemoryHarness() {
  const records = new Map<string, { userId: string; transaction: Transaction }>();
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
    if (token === 'unverified') {
      req.user = {
        uid: 'uid-u',
        email: 'u@example.com',
        name: 'Unverified',
        emailVerified: false,
        authTime: 1,
      };
      next();
      return;
    }
    res.status(401).json({ error: 'Invalid token.' });
  };

  const router = createTransactionsRouter({
    authMiddleware: mockAuth,
    store: {
      async listByUser(uid) {
        return Array.from(records.values())
          .filter((entry) => entry.userId === uid)
          .map((entry) => entry.transaction);
      },
      async getById(id) {
        const found = records.get(id);
        return found ? { ...found, hasLegacyAccount: false } : null;
      },
      async create(uid, _token, payload) {
        const id = `tx_${nextSeq++}`;
        const created: Transaction = {
          id,
          ...payload,
          createdAt: '2026-12-18T12:00:00Z',
          updatedAt: '2026-12-18T12:00:00Z',
        };
        records.set(id, { userId: uid, transaction: created });
        return created;
      },
      async update(id, uid, _token, payload) {
        const existing = records.get(id);
        const updated: Transaction = {
          id,
          ...payload,
          createdAt: existing?.transaction.createdAt,
          updatedAt: '2026-12-18T12:05:00Z',
        };
        records.set(id, { userId: uid, transaction: updated });
        return updated;
      },
      async remove(id) {
        records.delete(id);
      },
    },
  });

  const app = express();
  app.use(express.json());
  app.use('/api/transactions', router);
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

test('rejects unauthenticated requests and enforces CRUD ownership isolation', async () => {
  await withServer(async (baseUrl) => {
    const unauth = await fetch(`${baseUrl}/api/transactions`);
    assert.equal(unauth.status, 401);

    const invalidCreate = await fetch(`${baseUrl}/api/transactions`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer user-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        title: 'Bad Entry',
        amount: -20,
        type: 'crypto',
        category: 'Food',
        date: '2026-12-18',
        paymentMethod: 'Cash',
      }),
    });
    assert.equal(invalidCreate.status, 400);

    const unverifiedCreate = await fetch(`${baseUrl}/api/transactions`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer unverified',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        title: 'Coffee',
        amount: 4.5,
        type: 'expense',
        category: 'Food',
        date: '2026-12-18',
        paymentMethod: 'Cash',
      }),
    });
    assert.equal(unverifiedCreate.status, 403);

    const createRes = await fetch(`${baseUrl}/api/transactions`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer user-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        title: 'Studio Rent',
        amount: 1800,
        type: 'expense',
        category: 'Rent',
        date: '2026-12-01',
        paymentMethod: 'Bank Transfer',
        description: 'Monthly office space',
      }),
    });
    assert.equal(createRes.status, 201);
    const createdJson = (await createRes.json()) as { transaction: Transaction };
    const txId = createdJson.transaction.id;
    assert.equal(createdJson.transaction.amount, 1800);

    // User B cannot view, edit, or delete User A's transaction
    const forbiddenGet = await fetch(`${baseUrl}/api/transactions/${txId}`, {
      headers: { Authorization: 'Bearer user-b' },
    });
    assert.equal(forbiddenGet.status, 403);

    const forbiddenPut = await fetch(`${baseUrl}/api/transactions/${txId}`, {
      method: 'PUT',
      headers: {
        Authorization: 'Bearer user-b',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        title: 'Hacked',
        amount: 1,
        type: 'expense',
        category: 'Other',
        date: '2026-12-01',
        paymentMethod: 'Cash',
      }),
    });
    assert.equal(forbiddenPut.status, 403);

    const forbiddenDelete = await fetch(`${baseUrl}/api/transactions/${txId}`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer user-b' },
    });
    assert.equal(forbiddenDelete.status, 403);

    // User A can list, get, update, and delete
    const listRes = await fetch(`${baseUrl}/api/transactions?category=Rent`, {
      headers: { Authorization: 'Bearer user-a' },
    });
    assert.equal(listRes.status, 200);
    const listJson = (await listRes.json()) as { transactions: Transaction[] };
    assert.equal(listJson.transactions.length, 1);

    const updateRes = await fetch(`${baseUrl}/api/transactions/${txId}`, {
      method: 'PUT',
      headers: {
        Authorization: 'Bearer user-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        title: 'Studio Rent Updated',
        amount: 1850.5,
        type: 'expense',
        category: 'Rent',
        date: '2026-12-01',
        paymentMethod: 'Bank Transfer',
        description: 'Updated lease amount',
      }),
    });
    assert.equal(updateRes.status, 200);
    const updatedJson = (await updateRes.json()) as { transaction: Transaction };
    assert.equal(updatedJson.transaction.title, 'Studio Rent Updated');
    assert.equal(updatedJson.transaction.amount, 1850.5);

    const deleteRes = await fetch(`${baseUrl}/api/transactions/${txId}`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer user-a' },
    });
    assert.equal(deleteRes.status, 200);

    const afterDeleteRes = await fetch(`${baseUrl}/api/transactions/${txId}`, {
      headers: { Authorization: 'Bearer user-a' },
    });
    assert.equal(afterDeleteRes.status, 404);
  });
});
