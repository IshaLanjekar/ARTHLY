import express, { type NextFunction, type Request, type Response } from 'express';
import { requireAuth, type AuthRequest } from './middleware/auth.ts';
import { createAnalyticsRouter } from './routes/analytics.ts';
import { createBudgetsRouter } from './routes/budgets.ts';
import { createExportsRouter } from './routes/exports.ts';
import { createGoalsRouter } from './routes/goals.ts';
import { createNotificationsRouter } from './routes/notifications.ts';
import { createSettingsRouter } from './routes/settings.ts';
import { createTransactionsRouter } from './routes/transactions.ts';
import { validateDisplayName } from './utils/authValidation.ts';
import {
  getSecurityHeaders,
  isOriginAllowed,
  parseAllowedOrigins,
} from './utils/httpSecurity.ts';

export interface CreateApiAppOptions {
  /** Override NODE_ENV detection (defaults to process.env.NODE_ENV === 'production'). */
  isProd?: boolean;
  /** Override CORS_ORIGINS list (defaults to process.env.CORS_ORIGINS). */
  corsOrigins?: string;
}

/**
 * Shared Express API application used by both local/Node hosting (`server.ts`)
 * and Vercel Serverless Functions (`api/index.ts`).
 *
 * Mounts security headers, strict CORS allowlist, safe JSON body parsing,
 * Firebase Bearer-token auth middleware, all `/api/*` routers, and clean
 * JSON 400/404/500 error handlers.
 */
export function createApiApp(options: CreateApiAppOptions = {}): express.Express {
  const app = express();
  const isProd = options.isProd ?? (process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL));
  const allowedOrigins = parseAllowedOrigins(options.corsOrigins ?? process.env.CORS_ORIGINS);
  const securityHeaders = getSecurityHeaders(isProd);

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Security headers (omits X-Frame-Options to preserve embedded preview compatibility)
  app.use((_req, res, next) => {
    for (const [key, value] of Object.entries(securityHeaders)) {
      res.setHeader(key, value);
    }
    next();
  });

  // Strict allowlist CORS (same-origin requests work automatically without CORS_ORIGINS)
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && isOriginAllowed(origin, allowedOrigins)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization,Content-Type');
      res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition,X-Export-Row-Count');
      res.setHeader('Access-Control-Max-Age', '600');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // Safely parse JSON bodies; avoid re-reading already-parsed streams on serverless runtimes
  const jsonParser = express.json({ limit: '100kb' });
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.body !== undefined && req.method !== 'GET' && req.method !== 'HEAD') {
      next();
      return;
    }
    jsonParser(req, res, next);
  });

  // Return clean JSON error on malformed request JSON instead of HTML stack traces
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (
      err instanceof SyntaxError &&
      typeof err === 'object' &&
      err !== null &&
      'status' in err &&
      (err as { status?: number }).status === 400
    ) {
      res.status(400).json({ error: 'Invalid JSON request body.' });
      return;
    }
    next(err);
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      runtime: process.env.VERCEL ? 'vercel-serverless' : 'node',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthRequest, res) => {
    res.json({ user: req.user });
  });

  app.post('/api/auth/validate-profile', requireAuth, (req: AuthRequest, res) => {
    const rawName = typeof req.body?.name === 'string' ? req.body.name : '';
    const nameError = validateDisplayName(rawName);
    if (nameError) {
      res.status(400).json({ error: nameError });
      return;
    }

    res.json({
      valid: true,
      name: rawName.trim(),
      uid: req.user?.uid,
    });
  });

  app.use('/api/transactions', createTransactionsRouter());
  app.use('/api/budgets', createBudgetsRouter());
  app.use('/api/goals', createGoalsRouter());
  app.use('/api/analytics', createAnalyticsRouter());
  app.use('/api/exports', createExportsRouter());
  app.use('/api/notifications', createNotificationsRouter());
  app.use('/api/settings', createSettingsRouter());

  // Return JSON 404 for unknown API paths rather than HTML SPA fallback
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Fallback JSON 500 handler for /api/* routes (prevents empty/HTML error responses)
  app.use('/api', (_err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    res.status(500).json({ error: 'An unexpected server error occurred.' });
  });

  return app;
}
