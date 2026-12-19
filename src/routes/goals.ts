import crypto from 'node:crypto';
import { Router, type NextFunction, type RequestHandler, type Response } from 'express';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import type { GoalContribution, GoalStoredStatus, SavingsGoal } from '../types/finance.ts';
import {
  calculateGoalProgress,
  calculateGoalsSummary,
  roundCurrency,
  validateServerContributionPayload,
  validateServerGoalPayload,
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

export interface GoalStoreClient {
  listGoalsByUser: (uid: string, bearerToken: string) => Promise<SavingsGoal[]>;
  getGoalById: (
    id: string,
    bearerToken: string,
  ) => Promise<{ userId: string; goal: SavingsGoal } | null>;
  listContributionsByGoal: (
    uid: string,
    goalId: string,
    bearerToken: string,
  ) => Promise<GoalContribution[]>;
  createGoal: (
    uid: string,
    bearerToken: string,
    payload: Omit<SavingsGoal, 'id' | 'createdAt' | 'updatedAt'>,
  ) => Promise<SavingsGoal>;
  updateGoal: (
    id: string,
    uid: string,
    bearerToken: string,
    payload: Omit<SavingsGoal, 'id' | 'createdAt' | 'updatedAt'>,
  ) => Promise<SavingsGoal>;
  addContributionAndUpdateGoal: (
    goalId: string,
    uid: string,
    bearerToken: string,
    contribution: Omit<GoalContribution, 'id' | 'goalId' | 'createdAt'>,
    nextGoalState: Omit<SavingsGoal, 'id' | 'createdAt' | 'updatedAt'>,
  ) => Promise<{ goal: SavingsGoal; contribution: GoalContribution }>;
  removeGoalWithContributions: (
    goalId: string,
    uid: string,
    bearerToken: string,
  ) => Promise<void>;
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

function decodeGoalDoc(doc: FirestoreDocument): { userId: string; goal: SavingsGoal } {
  const fields = doc.fields ?? {};
  const id = doc.name ? doc.name.split('/').pop() ?? '' : '';
  const rawStatus = getStringField(fields, 'status');
  const status: GoalStoredStatus = rawStatus === 'completed' ? 'completed' : 'active';

  return {
    userId: getStringField(fields, 'userId'),
    goal: {
      id,
      name: getStringField(fields, 'name'),
      targetAmount: getNumberField(fields, 'targetAmount'),
      currentAmount: getNumberField(fields, 'currentAmount'),
      targetDate: getStringField(fields, 'targetDate'),
      description: getStringField(fields, 'description'),
      status,
      createdAt: getTimestampField(fields, 'createdAt'),
      updatedAt: getTimestampField(fields, 'updatedAt'),
    },
  };
}

function decodeContributionDoc(doc: FirestoreDocument): GoalContribution {
  const fields = doc.fields ?? {};
  const id = doc.name ? doc.name.split('/').pop() ?? '' : '';
  return {
    id,
    goalId: getStringField(fields, 'goalId'),
    amount: getNumberField(fields, 'amount'),
    date: getStringField(fields, 'date'),
    note: getStringField(fields, 'note'),
    createdAt: getTimestampField(fields, 'createdAt'),
  };
}

function sortContributionsDesc(list: GoalContribution[]): GoalContribution[] {
  return [...list].sort(
    (a, b) =>
      b.date.localeCompare(a.date) ||
      (b.createdAt ?? '').localeCompare(a.createdAt ?? '') ||
      b.id.localeCompare(a.id),
  );
}

function createGoalFirestoreClient(): GoalStoreClient {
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

  async function runUserQuery(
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

    if (!res.ok) throw await parseError(res);

    const rows = (await res.json()) as Array<{ document?: FirestoreDocument }>;
    return rows
      .filter((row): row is { document: FirestoreDocument } => Boolean(row.document))
      .map((row) => row.document);
  }

  return {
    async listGoalsByUser(uid, bearerToken) {
      const docs = await runUserQuery('goals', uid, bearerToken);
      return docs.map((d) => decodeGoalDoc(d).goal);
    },

    async getGoalById(id, bearerToken) {
      const res = await fetch(`${baseRoot}/documents/goals/${id}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${bearerToken}` },
      });
      if (res.status === 404) return null;
      if (!res.ok) throw await parseError(res);
      const doc = (await res.json()) as FirestoreDocument;
      return decodeGoalDoc(doc);
    },

    async listContributionsByGoal(uid, goalId, bearerToken) {
      const docs = await runUserQuery('goalContributions', uid, bearerToken);
      return sortContributionsDesc(
        docs.map(decodeContributionDoc).filter((item) => item.goalId === goalId),
      );
    },

    async createGoal(uid, bearerToken, payload) {
      const id = crypto.randomBytes(10).toString('hex');
      const name = `${docBase}/goals/${id}`;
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
                  name: { stringValue: payload.name },
                  targetAmount: { doubleValue: payload.targetAmount },
                  currentAmount: { doubleValue: payload.currentAmount },
                  targetDate: { stringValue: payload.targetDate },
                  description: { stringValue: payload.description ?? '' },
                  status: { stringValue: payload.status ?? 'active' },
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

    async updateGoal(id, uid, bearerToken, payload) {
      const name = `${docBase}/goals/${id}`;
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
                  name: { stringValue: payload.name },
                  targetAmount: { doubleValue: payload.targetAmount },
                  currentAmount: { doubleValue: payload.currentAmount },
                  targetDate: { stringValue: payload.targetDate },
                  description: { stringValue: payload.description ?? '' },
                  status: { stringValue: payload.status ?? 'active' },
                },
              },
              updateMask: {
                fieldPaths: [
                  'name',
                  'targetAmount',
                  'currentAmount',
                  'targetDate',
                  'description',
                  'status',
                ],
              },
              updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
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

    async addContributionAndUpdateGoal(goalId, uid, bearerToken, contribution, nextGoalState) {
      const contributionId = crypto.randomBytes(10).toString('hex');
      const goalDocName = `${docBase}/goals/${goalId}`;
      const contributionDocName = `${docBase}/goalContributions/${contributionId}`;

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
                name: goalDocName,
                fields: {
                  userId: { stringValue: uid },
                  name: { stringValue: nextGoalState.name },
                  targetAmount: { doubleValue: nextGoalState.targetAmount },
                  currentAmount: { doubleValue: nextGoalState.currentAmount },
                  targetDate: { stringValue: nextGoalState.targetDate },
                  description: { stringValue: nextGoalState.description ?? '' },
                  status: { stringValue: nextGoalState.status ?? 'active' },
                },
              },
              updateMask: {
                fieldPaths: ['currentAmount', 'status'],
              },
              updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
            },
            {
              update: {
                name: contributionDocName,
                fields: {
                  userId: { stringValue: uid },
                  goalId: { stringValue: goalId },
                  amount: { doubleValue: contribution.amount },
                  date: { stringValue: contribution.date },
                  note: { stringValue: contribution.note ?? '' },
                },
              },
              updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
            },
          ],
        }),
      });

      if (!res.ok) throw await parseError(res);
      const commitData = (await res.json()) as { writeResults?: Array<{ updateTime?: string }> };
      const timestamp = commitData.writeResults?.[0]?.updateTime ?? new Date().toISOString();

      return {
        goal: {
          id: goalId,
          ...nextGoalState,
          updatedAt: timestamp,
        },
        contribution: {
          id: contributionId,
          goalId,
          ...contribution,
          createdAt: timestamp,
        },
      };
    },

    async removeGoalWithContributions(goalId, uid, bearerToken) {
      const contributions = await this.listContributionsByGoal(uid, goalId, bearerToken);
      const writes = [
        { delete: `${docBase}/goals/${goalId}` },
        ...contributions.map((item) => ({
          delete: `${docBase}/goalContributions/${item.id}`,
        })),
      ];

      const res = await fetch(`${baseRoot}/documents:commit`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${bearerToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ writes }),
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
      error: 'Access denied. Ensure your email is verified and you own this savings goal.',
    });
    return;
  }
  if (status === 404) {
    res.status(404).json({ error: 'Savings goal not found.' });
    return;
  }
  res.status(500).json({ error: fallbackMessage });
}

export function createGoalsRouter(options?: {
  authMiddleware?: RequestHandler;
  store?: GoalStoreClient;
}): Router {
  const router = Router();
  const authMiddleware = options?.authMiddleware ?? (requireAuth as RequestHandler);
  const store = options?.store ?? createGoalFirestoreClient();

  router.use(authMiddleware);

  router.post('/validate', (req: AuthRequest, res) => {
    const validation = validateServerGoalPayload(req.body);
    if (!validation.valid) {
      const firstError = Object.values(validation.errors)[0] ?? 'Invalid savings goal details.';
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
      goal: validation.data,
    });
  });

  router.post('/validate-contribution', (req: AuthRequest, res) => {
    const validation = validateServerContributionPayload(req.body);
    if (!validation.valid) {
      const firstError = Object.values(validation.errors)[0] ?? 'Invalid contribution details.';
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
      contribution: validation.data,
    });
  });

  router.get('/', async (req: AuthRequest, res) => {
    if (!req.user?.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    try {
      const token = extractBearerToken(req);
      const allGoals = await store.listGoalsByUser(req.user.uid, token);
      const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : 'all';

      const goals =
        statusFilter && statusFilter !== 'all'
          ? allGoals.filter((goal) => calculateGoalProgress(goal).status === statusFilter)
          : allGoals;

      const summary = calculateGoalsSummary(allGoals);
      res.json({ goals, summary });
    } catch (err) {
      handleStoreError(res, err, 'Unable to load savings goals right now.');
    }
  });

  router.get('/:id/contributions', async (req: AuthRequest, res) => {
    const goalId = req.params.id;
    if (!VALID_DOC_ID_REGEX.test(goalId)) {
      res.status(400).json({ error: 'Invalid savings goal ID.' });
      return;
    }
    if (!req.user?.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    try {
      const token = extractBearerToken(req);
      const existing = await store.getGoalById(goalId, token);
      if (!existing) {
        res.status(404).json({ error: 'Savings goal not found.' });
        return;
      }
      if (existing.userId !== req.user.uid) {
        res.status(403).json({ error: 'You do not have permission to view this goal.' });
        return;
      }

      const contributions = await store.listContributionsByGoal(req.user.uid, goalId, token);
      res.json({ contributions });
    } catch (err) {
      handleStoreError(res, err, 'Unable to load contribution history right now.');
    }
  });

  router.post('/', async (req: AuthRequest, res) => {
    if (!req.user?.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!req.user.emailVerified) {
      res.status(403).json({ error: 'Verify your email address before saving goals.' });
      return;
    }

    const validation = validateServerGoalPayload(req.body);
    if (!validation.valid) {
      const firstError = Object.values(validation.errors)[0] ?? 'Invalid savings goal payload.';
      res.status(400).json({ error: firstError, errors: validation.errors });
      return;
    }

    try {
      const token = extractBearerToken(req);
      const created = await store.createGoal(req.user.uid, token, validation.data);
      res.status(201).json({ goal: created });
    } catch (err) {
      handleStoreError(res, err, 'Unable to create savings goal right now.');
    }
  });

  router.put('/:id', async (req: AuthRequest, res) => {
    const id = req.params.id;
    if (!VALID_DOC_ID_REGEX.test(id)) {
      res.status(400).json({ error: 'Invalid savings goal ID.' });
      return;
    }
    if (!req.user?.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!req.user.emailVerified) {
      res.status(403).json({ error: 'Verify your email address before updating goals.' });
      return;
    }

    const validation = validateServerGoalPayload(req.body);
    if (!validation.valid) {
      const firstError = Object.values(validation.errors)[0] ?? 'Invalid savings goal payload.';
      res.status(400).json({ error: firstError, errors: validation.errors });
      return;
    }

    try {
      const token = extractBearerToken(req);
      const existing = await store.getGoalById(id, token);
      if (!existing) {
        res.status(404).json({ error: 'Savings goal not found.' });
        return;
      }
      if (existing.userId !== req.user.uid) {
        res.status(403).json({ error: 'You do not have permission to edit this savings goal.' });
        return;
      }

      const updated = await store.updateGoal(id, req.user.uid, token, validation.data);
      res.json({
        goal: {
          ...updated,
          createdAt: existing.goal.createdAt,
        },
      });
    } catch (err) {
      handleStoreError(res, err, 'Unable to update savings goal right now.');
    }
  });

  router.patch('/:id/complete', async (req: AuthRequest, res) => {
    const id = req.params.id;
    if (!VALID_DOC_ID_REGEX.test(id)) {
      res.status(400).json({ error: 'Invalid savings goal ID.' });
      return;
    }
    if (!req.user?.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!req.user.emailVerified) {
      res.status(403).json({ error: 'Verify your email address before updating goals.' });
      return;
    }

    const desiredStatus: GoalStoredStatus =
      req.body?.status === 'active' ? 'active' : 'completed';

    try {
      const token = extractBearerToken(req);
      const existing = await store.getGoalById(id, token);
      if (!existing) {
        res.status(404).json({ error: 'Savings goal not found.' });
        return;
      }
      if (existing.userId !== req.user.uid) {
        res.status(403).json({ error: 'You do not have permission to update this savings goal.' });
        return;
      }

      const nextStatus: GoalStoredStatus =
        existing.goal.currentAmount >= existing.goal.targetAmount ? 'completed' : desiredStatus;

      const updated = await store.updateGoal(id, req.user.uid, token, {
        name: existing.goal.name,
        targetAmount: existing.goal.targetAmount,
        currentAmount: existing.goal.currentAmount,
        targetDate: existing.goal.targetDate,
        description: existing.goal.description ?? '',
        status: nextStatus,
      });

      res.json({
        goal: {
          ...updated,
          createdAt: existing.goal.createdAt,
        },
      });
    } catch (err) {
      handleStoreError(res, err, 'Unable to update goal completion status right now.');
    }
  });

  router.post('/:id/contributions', async (req: AuthRequest, res) => {
    const id = req.params.id;
    if (!VALID_DOC_ID_REGEX.test(id)) {
      res.status(400).json({ error: 'Invalid savings goal ID.' });
      return;
    }
    if (!req.user?.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!req.user.emailVerified) {
      res.status(403).json({ error: 'Verify your email address before adding contributions.' });
      return;
    }

    const validation = validateServerContributionPayload(req.body);
    if (!validation.valid) {
      const firstError = Object.values(validation.errors)[0] ?? 'Invalid contribution payload.';
      res.status(400).json({ error: firstError, errors: validation.errors });
      return;
    }

    try {
      const token = extractBearerToken(req);
      const existing = await store.getGoalById(id, token);
      if (!existing) {
        res.status(404).json({ error: 'Savings goal not found.' });
        return;
      }
      if (existing.userId !== req.user.uid) {
        res.status(403).json({
          error: 'You do not have permission to contribute to this savings goal.',
        });
        return;
      }

      const currentProgress = calculateGoalProgress(existing.goal);
      if (currentProgress.completed) {
        res.status(409).json({
          error: 'This goal is already completed and cannot accept additional contributions.',
        });
        return;
      }

      const nextAmount = roundCurrency(existing.goal.currentAmount + validation.data.amount);
      if (nextAmount > 100_000_000) {
        res.status(400).json({ error: 'Goal balance cannot exceed $100,000,000.' });
        return;
      }

      const nextStatus: GoalStoredStatus =
        nextAmount >= existing.goal.targetAmount ? 'completed' : 'active';

      const result = await store.addContributionAndUpdateGoal(
        id,
        req.user.uid,
        token,
        validation.data,
        {
          name: existing.goal.name,
          targetAmount: existing.goal.targetAmount,
          currentAmount: nextAmount,
          targetDate: existing.goal.targetDate,
          description: existing.goal.description ?? '',
          status: nextStatus,
        },
      );

      res.status(201).json({
        goal: {
          ...result.goal,
          createdAt: existing.goal.createdAt,
        },
        contribution: result.contribution,
      });
    } catch (err) {
      handleStoreError(res, err, 'Unable to record contribution right now.');
    }
  });

  router.delete('/:id', async (req: AuthRequest, res) => {
    const id = req.params.id;
    if (!VALID_DOC_ID_REGEX.test(id)) {
      res.status(400).json({ error: 'Invalid savings goal ID.' });
      return;
    }
    if (!req.user?.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!req.user.emailVerified) {
      res.status(403).json({ error: 'Verify your email address before deleting goals.' });
      return;
    }

    try {
      const token = extractBearerToken(req);
      const existing = await store.getGoalById(id, token);
      if (!existing) {
        res.status(404).json({ error: 'Savings goal not found.' });
        return;
      }
      if (existing.userId !== req.user.uid) {
        res.status(403).json({ error: 'You do not have permission to delete this savings goal.' });
        return;
      }

      await store.removeGoalWithContributions(id, req.user.uid, token);
      res.json({ deleted: true, id });
    } catch (err) {
      handleStoreError(res, err, 'Unable to delete savings goal right now.');
    }
  });

  router.use((_err: unknown, _req: AuthRequest, res: Response, _next: NextFunction) => {
    res.status(500).json({ error: 'Unexpected savings goal service error.' });
  });

  return router;
}
