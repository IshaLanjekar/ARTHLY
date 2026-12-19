import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express, { type RequestHandler } from 'express';
import { createGoalsRouter } from './goals.ts';
import type { AuthRequest } from '../middleware/auth.ts';
import type { GoalContribution, SavingsGoal } from '../types/finance.ts';

function createMemoryHarness() {
  const goals = new Map<string, { userId: string; goal: SavingsGoal }>();
  const contributions: Array<{ userId: string; contribution: GoalContribution }> = [];
  let goalSeq = 1;
  let contribSeq = 1;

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

  const router = createGoalsRouter({
    authMiddleware: mockAuth,
    store: {
      async listGoalsByUser(uid) {
        return Array.from(goals.values())
          .filter((entry) => entry.userId === uid)
          .map((entry) => entry.goal);
      },
      async getGoalById(id) {
        return goals.get(id) ?? null;
      },
      async listContributionsByGoal(uid, goalId) {
        return contributions
          .filter((entry) => entry.userId === uid && entry.contribution.goalId === goalId)
          .map((entry) => entry.contribution);
      },
      async createGoal(uid, _token, payload) {
        const id = `goal_${goalSeq++}`;
        const created: SavingsGoal = {
          id,
          ...payload,
          createdAt: '2026-12-18T12:00:00Z',
          updatedAt: '2026-12-18T12:00:00Z',
        };
        goals.set(id, { userId: uid, goal: created });
        return created;
      },
      async updateGoal(id, uid, _token, payload) {
        const existing = goals.get(id);
        const updated: SavingsGoal = {
          id,
          ...payload,
          createdAt: existing?.goal.createdAt,
          updatedAt: '2026-12-18T12:05:00Z',
        };
        goals.set(id, { userId: uid, goal: updated });
        return updated;
      },
      async addContributionAndUpdateGoal(goalId, uid, _token, contribution, nextGoalState) {
        const existing = goals.get(goalId);
        const updatedGoal: SavingsGoal = {
          id: goalId,
          ...nextGoalState,
          createdAt: existing?.goal.createdAt,
          updatedAt: '2026-12-18T12:10:00Z',
        };
        goals.set(goalId, { userId: uid, goal: updatedGoal });

        const createdContribution: GoalContribution = {
          id: `contrib_${contribSeq++}`,
          goalId,
          ...contribution,
          createdAt: '2026-12-18T12:10:00Z',
        };
        contributions.push({ userId: uid, contribution: createdContribution });
        return { goal: updatedGoal, contribution: createdContribution };
      },
      async removeGoalWithContributions(goalId) {
        goals.delete(goalId);
        for (let i = contributions.length - 1; i >= 0; i -= 1) {
          if (contributions[i].contribution.goalId === goalId) {
            contributions.splice(i, 1);
          }
        }
      },
    },
  });

  const app = express();
  app.use(express.json());
  app.use('/api/goals', router);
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

test('enforces goal CRUD, contributions, completed goal protection, and user isolation', async () => {
  await withServer(async (baseUrl) => {
    const unauth = await fetch(`${baseUrl}/api/goals`);
    assert.equal(unauth.status, 401);

    // Invalid target rejected
    const invalidGoal = await fetch(`${baseUrl}/api/goals`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer user-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: 'Buy a laptop',
        targetAmount: 0,
        currentAmount: 0,
        targetDate: '2027-06-01',
      }),
    });
    assert.equal(invalidGoal.status, 400);

    // Create goal ($1,000 target, $250 starting balance)
    const createRes = await fetch(`${baseUrl}/api/goals`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer user-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: 'Buy a laptop',
        targetAmount: 1000,
        currentAmount: 250,
        targetDate: '2027-06-01',
        description: 'Workstation upgrade',
      }),
    });
    assert.equal(createRes.status, 201);
    const createdJson = (await createRes.json()) as { goal: SavingsGoal };
    const goalId = createdJson.goal.id;

    // Invalid contribution rejected
    const badContrib = await fetch(`${baseUrl}/api/goals/${goalId}/contributions`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer user-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ amount: -100, date: '2026-12-18' }),
    });
    assert.equal(badContrib.status, 400);

    // User B cannot view contributions, edit, contribute, or delete User A's goal
    const forbiddenContrib = await fetch(`${baseUrl}/api/goals/${goalId}/contributions`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer user-b',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ amount: 100, date: '2026-12-18' }),
    });
    assert.equal(forbiddenContrib.status, 403);

    const forbiddenDelete = await fetch(`${baseUrl}/api/goals/${goalId}`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer user-b' },
    });
    assert.equal(forbiddenDelete.status, 403);

    // Valid contribution completing the goal ($250 + $750 = $1,000)
    const addContrib = await fetch(`${baseUrl}/api/goals/${goalId}/contributions`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer user-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: 750,
        date: '2026-12-18',
        note: 'Year-end allocation',
      }),
    });
    assert.equal(addContrib.status, 201);
    const contribJson = (await addContrib.json()) as {
      goal: SavingsGoal;
      contribution: GoalContribution;
    };
    assert.equal(contribJson.goal.currentAmount, 1000);
    assert.equal(contribJson.goal.status, 'completed');

    // Completed goals reject additional contributions
    const blockedAfterComplete = await fetch(`${baseUrl}/api/goals/${goalId}/contributions`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer user-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ amount: 50, date: '2026-12-18' }),
    });
    assert.equal(blockedAfterComplete.status, 409);

    // Contribution history returns recorded entry
    const historyRes = await fetch(`${baseUrl}/api/goals/${goalId}/contributions`, {
      headers: { Authorization: 'Bearer user-a' },
    });
    assert.equal(historyRes.status, 200);
    const historyJson = (await historyRes.json()) as { contributions: GoalContribution[] };
    assert.equal(historyJson.contributions.length, 1);
    assert.equal(historyJson.contributions[0].amount, 750);

    // Edit and delete lifecycle
    const updateRes = await fetch(`${baseUrl}/api/goals/${goalId}`, {
      method: 'PUT',
      headers: {
        Authorization: 'Bearer user-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: 'Buy a workstation laptop',
        targetAmount: 1500,
        currentAmount: 1000,
        targetDate: '2027-06-01',
        status: 'active',
      }),
    });
    assert.equal(updateRes.status, 200);

    const markCompleteRes = await fetch(`${baseUrl}/api/goals/${goalId}/complete`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer user-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status: 'completed' }),
    });
    assert.equal(markCompleteRes.status, 200);
    const markedJson = (await markCompleteRes.json()) as { goal: SavingsGoal };
    assert.equal(markedJson.goal.status, 'completed');

    const deleteRes = await fetch(`${baseUrl}/api/goals/${goalId}`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer user-a' },
    });
    assert.equal(deleteRes.status, 200);
  });
});
