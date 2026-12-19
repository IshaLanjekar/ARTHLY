# Arthly Production Deployment Checklist & Maintenance Guide

> **Important Stack Note:** Arthly currently persists data in **Cloud Firestore** (`ai-studio-arthly-8a29210b-7086-454b-87c0-b4f7cfedd2e6`) with **Firebase Authentication**. It does **not** use Neon PostgreSQL or Prisma. The guides below cover deploying this exact codebase cleanly (plus how to add Vercel + Render split hosting).

---

## 1. Pre-Deployment Verification

- [x] Unit & API integration tests pass (`npx tsx --test src/utils/*.test.ts src/routes/*.test.ts`)
- [x] TypeScript check passes (`npm run lint`)
- [x] Firestore security rules pass ESLint (`npx eslint firestore.rules`)
- [x] Dependency security audit clean (`bun audit`)
- [x] Production bundle builds cleanly (`npm run build`)
- [x] `.env`, `service-account*.json`, and `*.pem` excluded via `.gitignore`
- [ ] Review and deploy latest `firestore.rules` to your Firebase project before inviting external users
- [ ] Verify Firebase Console **Authorized Domains** includes your final production domain(s) (Vercel / Render / custom domain)

---

## 2. Deployment Options

### Option A — Unified Single-Service Deployment (Recommended)
Deploy via **AI Studio Publish** or a single **Render Web Service** using `render.yaml`:
- Build command: `npm install && npm run build`
- Start command: `npm start` (`node server.ts`)
- Required env vars:
  - `NODE_ENV=production`
  - `PORT=3000` (Render sets automatically)
  - `APP_URL=https://<your-domain>`
- Because frontend and backend share the same origin, `CORS_ORIGINS` and `VITE_API_BASE_URL` remain blank.

### Option B — Split Hosting (Vercel Frontend + Render Backend)
1. **Backend (Render):**
   - Deploy repo using `render.yaml`.
   - Set `CORS_ORIGINS=https://<your-vercel-app>.vercel.app` (exact origin, no wildcard `*`).
   - Verify `https://<your-render-api>.onrender.com/api/health` returns `200 OK`.
2. **Frontend (Vercel):**
   - Import repo in Vercel (uses `vercel.json` for SPA rewrites & security headers).
   - Set `VITE_API_BASE_URL=https://<your-render-api>.onrender.com`.
   - Add `<your-vercel-app>.vercel.app` to Firebase Auth **Authorized Domains**.

### Future Option — Migrating to Neon PostgreSQL
If you decide later to migrate off Cloud Firestore to Neon PostgreSQL + Prisma:
1. Create a Neon database and set `DATABASE_URL` only on the server (never `VITE_`).
2. Model `users`, `transactions`, `budgets`, `goals`, `goal_contributions`, and `notifications` with foreign keys and parameterized queries.
3. Replace the Firestore REST clients in `src/routes/*.ts` and client calls in `src/context/*.tsx` with Prisma/API calls, keeping `requireAuth` and validation helpers intact.

---

## 3. Post-Deployment 11-Step User Journey QA

Run this end-to-end check on the deployed production URL with a test account (not yet executed against an authenticated live account in automated container testing):

1. **Register** a new account with email/password and verify email address.
2. **Login** and confirm redirect to Overview dashboard.
3. **Add income** transaction and verify dashboard totals update.
4. **Add expenses** across multiple categories and verify charts update.
5. **Set budgets** (monthly cap + category limit) and verify 80% / exceeded alerts trigger accurately.
6. **Create savings goals**, add a contribution, and verify progress + goal completion.
7. **View analytics** across Current Month, Previous Month, Current Year, and Custom Range.
8. **Receive notifications**, confirm no duplicates after refresh, mark read, and delete one.
9. **Update profile** (name, currency, theme Light ↔ Dark) and verify persistence after reload.
10. **Export financial history** (Transactions CSV + Monthly/Yearly/Income-Expense/Savings CSVs) and confirm clean formatting in Excel/Sheets.
11. **Logout and login again**; confirm session clears on logout and data persists on re-login.

---

## 4. Ongoing Maintenance Guide

- **Monthly dependency checks:** Run `bun audit` and `npx tsx --test src/utils/*.test.ts src/routes/*.test.ts` before merging updates.
- **Security rules hygiene:** Re-run `npx eslint firestore.rules` and redeploy rules whenever collection fields change. Keep `firebase-blueprint.json` in sync.
- **Firestore quota monitoring:** Watch Firebase Console daily read/write metrics (free tier resets midnight Pacific). Avoid unbounded queries or polling loops.
- **Backups & exports:** Encourage users to periodically download CSV backups via **History & Exports**. For production Firebase projects, consider enabling scheduled Firestore exports in Google Cloud.
- **Secrets rotation:** Rotate any server-side secret immediately if exposed and verify `.env` stays out of Git history.
