import { createApiApp } from '../src/app.ts';

/**
 * Vercel Serverless Function catch-all handler for all `/api/*` endpoints.
 * Reuses the exact same Express app, Firebase Bearer-token auth middleware,
 * Firestore REST routers, security headers, and CORS allowlist as `server.ts`.
 */
const app = createApiApp();

export default app;
