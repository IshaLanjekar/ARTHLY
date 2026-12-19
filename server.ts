import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { createAnalyticsRouter } from './src/routes/analytics.ts';
import { createBudgetsRouter } from './src/routes/budgets.ts';
import { createExportsRouter } from './src/routes/exports.ts';
import { createGoalsRouter } from './src/routes/goals.ts';
import { createNotificationsRouter } from './src/routes/notifications.ts';
import { createSettingsRouter } from './src/routes/settings.ts';
import { createTransactionsRouter } from './src/routes/transactions.ts';
import { validateDisplayName } from './src/utils/authValidation.ts';
import {
  getSecurityHeaders,
  isOriginAllowed,
  parseAllowedOrigins,
} from './src/utils/httpSecurity.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT ?? 3000);
  const isProd = process.env.NODE_ENV === 'production';
  const allowedOrigins = parseAllowedOrigins(process.env.CORS_ORIGINS);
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

  // Strict allowlist CORS for optional split-origin deployments (e.g. Vercel + Render)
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

  app.use(express.json({ limit: '100kb' }));

  // Return clean JSON error on malformed request JSON instead of HTML stack traces
  app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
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
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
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

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use((_err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(500).json({ error: 'An unexpected server error occurred.' });
  });

  app.listen(port, '0.0.0.0', () => {
    console.log(`Arthly server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Arthly server:', err);
  process.exit(1);
});
