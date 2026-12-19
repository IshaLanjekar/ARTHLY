import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express, { type RequestHandler } from 'express';
import {
  createNotificationsRouter,
  deterministicNotificationId,
  type NotificationStoreClient,
} from './notifications.ts';
import type { AuthRequest } from '../middleware/auth.ts';
import type { AppNotification, Budget, SavingsGoal, Transaction } from '../types/finance.ts';
import { sortNotificationsDesc } from '../utils/notifications.ts';

function createMemoryHarness() {
  const notifications = new Map<string, { userId: string; notification: AppNotification }>();

  const transactionsByUser = new Map<string, Transaction[]>([
    [
      'uid-a',
      [
        {
          id: 'tx-1',
          title: 'Salary',
          amount: 5000,
          type: 'income',
          category: 'Salary',
          date: '2026-12-01',
          paymentMethod: 'Bank Transfer',
        },
        {
          id: 'tx-2',
          title: 'Groceries',
          amount: 850,
          type: 'expense',
          category: 'Food',
          date: '2026-12-10',
          paymentMethod: 'Credit Card',
        },
      ],
    ],
  ]);

  const budgetsByUser = new Map<string, Budget[]>([
    [
      'uid-a',
      [
        {
          id: 'b-month',
          kind: 'monthly',
          category: 'Monthly Overall',
          limit: 1000, // 850 / 1000 = 85% -> triggers 80% monthly alert once
          monthKey: '2026-12',
          period: 'December 2026',
        },
        {
          id: 'b-food',
          kind: 'category',
          category: 'Food',
          limit: 1000, // 850 / 1000 = 85% -> triggers category near exhausted alert once
          monthKey: '2026-12',
          period: 'December 2026',
        },
      ],
    ],
  ]);

  const goalsByUser = new Map<string, SavingsGoal[]>([
    [
      'uid-a',
      [
        {
          id: 'g-1',
          name: 'Laptop Fund',
          targetAmount: 1000,
          currentAmount: 1000,
          targetDate: '2027-01-15',
          status: 'completed',
        },
      ],
    ],
  ]);

  const mockAuth: RequestHandler = (req: AuthRequest, res, next) => {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const token = header.slice('Bearer '.length).trim();
    if (token === 'user-a') {
      req.user = {
        uid: 'uid-a',
        email: 'a@arthly.app',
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
        email: 'b@arthly.app',
        name: 'User B',
        emailVerified: true,
        authTime: 1,
      };
      next();
      return;
    }
    res.status(401).json({ error: 'Invalid token.' });
  };

  let seq = 1;
  const store: NotificationStoreClient = {
    async listNotificationsByUser(uid) {
      return sortNotificationsDesc(
        Array.from(notifications.values())
          .filter((entry) => entry.userId === uid)
          .map((entry) => entry.notification),
      );
    },
    async getNotificationById(id) {
      return notifications.get(id) ?? null;
    },
    async createNotification(uid, _token, payload) {
      const id = deterministicNotificationId(uid, payload.eventKey);
      const existing = notifications.get(id);
      if (existing) {
        return { notification: existing.notification, created: false };
      }
      const now = `2026-12-18T12:00:0${seq++}Z`;
      const created: AppNotification = {
        id,
        userId: uid,
        ...payload,
        createdAt: now,
        updatedAt: now,
      };
      notifications.set(id, { userId: uid, notification: created });
      return { notification: created, created: true };
    },
    async createNotificationsBatch(uid, token, payloads) {
      const created: AppNotification[] = [];
      for (const payload of payloads) {
        const res = await this.createNotification(uid, token, payload);
        if (res.created) created.push(res.notification);
      }
      return created;
    },
    async markNotificationRead(id, uid, _token, existingNotification) {
      const updated: AppNotification = {
        ...existingNotification,
        isRead: true,
        updatedAt: '2026-12-18T12:05:00Z',
      };
      notifications.set(id, { userId: uid, notification: updated });
      return updated;
    },
    async markAllNotificationsRead(uid, _token, unread) {
      return unread.map((item) => {
        const updated: AppNotification = {
          ...item,
          isRead: true,
          updatedAt: '2026-12-18T12:06:00Z',
        };
        notifications.set(item.id, { userId: uid, notification: updated });
        return updated;
      });
    },
    async removeNotification(id) {
      notifications.delete(id);
    },
    async loadUserFinancialState(uid) {
      return {
        transactions: transactionsByUser.get(uid) ?? [],
        budgets: budgetsByUser.get(uid) ?? [],
        goals: goalsByUser.get(uid) ?? [],
        notifications: await this.listNotificationsByUser(uid, ''),
      };
    },
  };

  const app = express();
  app.use(express.json());
  app.use(
    '/api/notifications',
    createNotificationsRouter({
      authMiddleware: mockAuth,
      store,
      getReferenceDate: () => new Date('2026-12-18T12:00:00Z'),
    }),
  );
  return app;
}

async function withServer(run: (baseUrl: string) => Promise<void>) {
  const app = createMemoryHarness();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  try {
    await run(`http://127.0.0.1:${port}/api/notifications`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test('enforces notification CRUD, duplicate prevention across sync refreshes, read state, and user isolation', async () => {
  await withServer(async (baseUrl) => {
    // 1. Unauthenticated request -> 401
    const unauth = await fetch(baseUrl);
    assert.equal(unauth.status, 401);

    // 2. First sync generates budget 80%, category near exhausted, goal completed, and monthly reminders
    const sync1Res = await fetch(`${baseUrl}/sync`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer user-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    assert.equal(sync1Res.status, 200);
    const sync1 = (await sync1Res.json()) as {
      createdCount: number;
      unreadCount: number;
      notifications: AppNotification[];
    };
    assert.ok(sync1.createdCount >= 4);
    assert.equal(sync1.unreadCount, sync1.notifications.length);
    const firstId = sync1.notifications[0].id;

    // 3. Repeated sync on dashboard refresh produces ZERO duplicates (createdCount === 0)
    const sync2Res = await fetch(`${baseUrl}/sync`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer user-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    assert.equal(sync2Res.status, 200);
    const sync2 = (await sync2Res.json()) as { createdCount: number; notifications: AppNotification[] };
    assert.equal(sync2.createdCount, 0);
    assert.equal(sync2.notifications.length, sync1.notifications.length);

    // 4. Direct POST with duplicate eventKey returns 409 Conflict
    const dupPostRes = await fetch(baseUrl, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer user-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        title: 'Duplicate 80% alert',
        message: 'Repeated 80% alert must be rejected.',
        type: 'budget_monthly_80',
        category: 'budget',
        eventKey: 'budget-monthly-80:2026-12',
      }),
    });
    assert.equal(dupPostRes.status, 409);

    // 5. User B cannot mark as read or delete User A's notification -> 403
    const crossRead = await fetch(`${baseUrl}/${firstId}/read`, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer user-b' },
    });
    assert.equal(crossRead.status, 403);

    const crossDel = await fetch(`${baseUrl}/${firstId}`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer user-b' },
    });
    assert.equal(crossDel.status, 403);

    // 6. Mark single notification as read
    const readOneRes = await fetch(`${baseUrl}/${firstId}/read`, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer user-a' },
    });
    assert.equal(readOneRes.status, 200);
    const readOneData = (await readOneRes.json()) as { notification: AppNotification };
    assert.equal(readOneData.notification.isRead, true);

    // 7. Mark all remaining notifications as read
    const readAllRes = await fetch(`${baseUrl}/read-all`, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer user-a' },
    });
    assert.equal(readAllRes.status, 200);
    const readAllData = (await readAllRes.json()) as {
      unreadCount: number;
      updatedCount: number;
    };
    assert.equal(readAllData.unreadCount, 0);
    assert.equal(readAllData.updatedCount, sync1.notifications.length - 1);

    // 8. Delete notification and confirm count drops
    const delRes = await fetch(`${baseUrl}/${firstId}`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer user-a' },
    });
    assert.equal(delRes.status, 200);

    const afterListRes = await fetch(baseUrl, {
      headers: { Authorization: 'Bearer user-a' },
    });
    const afterList = (await afterListRes.json()) as { notifications: AppNotification[] };
    assert.equal(afterList.notifications.length, sync1.notifications.length - 1);
  });
});
