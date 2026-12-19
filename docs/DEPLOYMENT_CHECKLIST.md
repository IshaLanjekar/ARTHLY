# Arthly Production Deployment Checklist & Maintenance Guide (Vercel Only)

> **Active Architecture:** Unified **Vercel** deployment hosting both the **React 19 + Vite** frontend (`dist/`) and all **`/api/*` Serverless Functions** (`api/index.ts`), backed by **Firebase Authentication** and **Cloud Firestore** (`ai-studio-arthly-8a29210b-7086-454b-87c0-b4f7cfedd2e6`). No Render or separate backend server is required.

---

## 1. Pre-Deployment Verification

- [x] Shared Express API factory (`src/app.ts`) reused by both `server.ts` (local dev) and `api/index.ts` (Vercel serverless)
- [x] `firebase-admin.ts` uses `with { type: 'json' }` for Node.js 22 native ESM compatibility
- [x] `vercel.json` routes `/api` and `/api/(.*)` to `/api/index` before the SPA fallback rewrite
- [x] Unit & API integration tests pass (`npx tsx --test src/utils/*.test.ts src/routes/*.test.ts`)
- [x] TypeScript check passes (`npm run lint`)
- [x] Production bundle builds cleanly (`npm run build`)
- [x] `.env`, `service-account*.json`, and `*.pem` excluded via `.gitignore`
- [ ] Deploy latest `firestore.rules` to your Firebase project before inviting external users
- [ ] Add your production Vercel domain (`<your-app>.vercel.app` and any custom domain) to **Firebase Console → Authentication → Settings → Authorized domains**

---

## 2. Vercel Deployment Steps

1. Push your repository to GitHub (confirm `.env` is **not** committed).
2. In the **Vercel Dashboard**, click **Add New → Project** and import your GitHub repo.
3. Confirm settings match `vercel.json`:
   - **Framework Preset:** Vite (or Other)
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
4. **Environment Variables** (Project Settings → Environment Variables):
   - `NODE_ENV` = `production` *(recommended)*
   - `APP_URL` = `https://<your-app>.vercel.app` *(optional)*
   - Leave `CORS_ORIGINS` **unset** (same-origin frontend & `/api/*` do not need CORS; only set exact comma-separated origins if an external origin must call `/api/*`).
   - Leave `VITE_API_BASE_URL` **unset** (frontend calls relative `/api/*` on the same Vercel deployment).
5. Click **Deploy**.
6. Verify `https://<your-app>.vercel.app/api/health` returns `200 OK` JSON (`{"status":"ok","runtime":"vercel-serverless",...}`).

---

## 3. Post-Deployment 11-Step User Journey QA

Run this end-to-end check on the deployed Vercel URL with a test account:

1. **Register** a new account with email/password and verify email address.
2. **Login** and confirm redirect to Overview dashboard.
3. **Add income** transaction and verify `/api/transactions/validate` returns `200` JSON and dashboard totals update.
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

- **Dependency checks:** Run `bun audit` and `npx tsx --test src/utils/*.test.ts src/routes/*.test.ts` before merging updates.
- **Security rules hygiene:** Re-run `npx eslint firestore.rules` and redeploy rules whenever collection fields change. Keep `firebase-blueprint.json` in sync.
- **Firestore quota monitoring:** Watch Firebase Console daily read/write metrics (free tier resets midnight Pacific).
- **Backups & exports:** Encourage users to periodically download CSV backups via **History & Exports**.
- **Secrets rotation:** Never prefix server-only secrets with `VITE_`; rotate immediately if exposed.
