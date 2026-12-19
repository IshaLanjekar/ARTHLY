# Arthly — Personal Finance Management Platform

Arthly is a full-stack personal finance platform for tracking income and expenses, managing monthly and category budgets, funding savings goals, analyzing financial trends, receiving proactive reminders, customizing preferences, and exporting financial history safely.

> **Architecture Note:** This implementation uses **React 19 + Vite + Express + TypeScript** backed by **Firebase Authentication** and **Cloud Firestore** (enforced by hardened `firestore.rules`). All API routes verify Firebase ID tokens and query data strictly scoped to the signed-in user's UID.

---

## Features

- **Authentication & Account Security** — Email/password registration, Google sign-in, email verification gating, protected routes, persistent sessions, password change, email update verification, and confirmed account deletion.
- **Financial Dashboard** — Summary cards (total income, expenses, available balance, total savings), Chart.js visualizations (income vs. expenses, monthly spending, category breakdown), recent transactions, budget status, and a daily rotating motivational financial quote.
- **Income & Expense Management** — Full CRUD with server-side validation, search, category/type/date-range filters, and sorting by date or amount.
- **Budget Management** — Monthly spending cap and category-wise limits, progress bars, 80% warning and exceeded alerts, top spending categories, and historical month views.
- **Savings Goals** — Goal creation, editing, target dates, completion tracking, contribution history ledger, and portfolio progress summary.
- **Analytics & Reports** — Period filters (current month, previous month, current year, custom range), month-over-month comparison, Chart.js spending & savings trends, category share analysis, and 12-month yearly breakdown.
- **Notifications & Reminders** — Duplicate-free budget alerts, savings goal milestones, monthly financial reminders, unread badge count, mark read / mark all read, and delete actions.
- **Profile & Settings** — Profile updates, preferred currency (`USD`, `EUR`, `GBP`, `INR`, `CAD`, `AUD`, `JPY`), Light & Dark mode persistence, notification toggles, password change, logout, and confirmed account deletion.
- **History & Exports** — Historical transaction explorer with month/year, type, category, and search filters; downloadable UTF-8 CSV exports for transactions and all 4 financial summary reports; spreadsheet formula neutralization; and print-to-PDF layout.

---

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React 19, TypeScript, Vite, React Router 7, Tailwind CSS v4, Chart.js, Lucide React |
| Backend | Node.js, Express 4, TypeScript (`tsx` in dev, `api/index.ts` Vercel Serverless Function in prod) |
| Hosting | Unified **Vercel** deployment (static `dist/` SPA + `/api/*` serverless function) |
| Auth & Database | Firebase Authentication (ID tokens), Cloud Firestore (`firestore.rules` + `firebase-blueprint.json`) |
| Testing & QA | Node built-in test runner (`node:test` + `tsx`), `@firebase/eslint-plugin-security-rules`, TypeScript (`tsc --noEmit`), `bun audit` |

---

## Project Structure

```text
├── api/
│   └── index.ts                     # Vercel Serverless Function entrypoint for all /api/* routes
├── server.ts                        # Local dev/Node Express entry point (mounts shared src/app.ts)
├── firestore.rules                  # Hardened per-user Cloud Firestore security rules
├── firebase-blueprint.json          # Schema definitions and collection mappings
├── firebase-applet-config.json      # Public Firebase Web SDK configuration
├── vercel.json                      # Vercel build, /api/* serverless rewrites, SPA fallback & headers
├── .env.example                     # Environment variable template (no secrets)
├── docs/
│   ├── API.md                       # Complete REST API documentation
│   ├── DEPLOYMENT_CHECKLIST.md      # Vercel deploy, QA journey & maintenance runbook
│   └── arthly.postman_collection.json # Importable Postman v2.1 API collection
└── src/
    ├── app.ts                       # Shared Express API factory used by server.ts and api/index.ts
    ├── App.tsx                      # React Router routes & providers
    ├── context/                     # Auth, Finance, Notifications, Preferences contexts
    ├── lib/                         # Firebase Web SDK & Admin token verifier
    ├── middleware/                  # Express Bearer token verification (requireAuth)
    ├── routes/                      # Modular API routers + HTTP integration tests
    ├── utils/                       # Validation, calculations, CSV security + unit tests
    ├── components/                  # Layout, modals, charts, dashboard, analytics, UI
    └── pages/                       # Overview, Transactions, Budgets, Goals, Analytics, History, Notifications, Settings, Auth
```

---

## Getting Started Locally

### Prerequisites
- Node.js 22+
- A Firebase project with Authentication (Email/Password and/or Google) and Cloud Firestore enabled.

### Installation

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables
cp .env.example .env

# 3. Start the development server (runs Express + Vite middleware on port 3000)
npm run dev
```

Open `http://localhost:3000` in your browser.

---

## Environment Variables

Copy `.env.example` to `.env` and fill in values as needed. **Never commit `.env` files, service account keys, or private credentials.**

| Variable | Side | Required | Description |
|---|---|---|---|
| `APP_URL` | Server | Optional | Public URL where the app is hosted |
| `PORT` | Server | Optional | Express listening port (default: `3000`) |
| `NODE_ENV` | Server | Prod | Set to `production` to serve built `dist/` and enable HSTS |
| `CORS_ORIGINS` | Server | Split-origin | Comma-separated exact frontend origins allowed to call `/api/*` (never `*`) |
| `VITE_API_BASE_URL` | Client | Split-origin | Public backend URL when hosting frontend separately (leave blank for same-origin) |
| `GEMINI_API_KEY` | Server | Optional | Reserved for optional AI Studio runtime features |

---

## Testing & Verification Commands

```bash
# Run all unit and HTTP API integration tests
npx tsx --test src/utils/*.test.ts src/routes/*.test.ts

# TypeScript static type check
npm run lint

# Lint Firestore security rules
npx eslint firestore.rules

# Production frontend bundle build
npm run build

# Dependency security audit (with bun.lock)
bun audit
```

---

## API & Postman Documentation

- Full endpoint documentation: [`docs/API.md`](docs/API.md)
- Postman collection (v2.1): [`docs/arthly.postman_collection.json`](docs/arthly.postman_collection.json)
- Production deployment & maintenance checklist: [`docs/DEPLOYMENT_CHECKLIST.md`](docs/DEPLOYMENT_CHECKLIST.md)

---

## Security Safeguards

- **Token Verification & Isolation:** Every protected API endpoint verifies Firebase ID tokens server-side and restricts queries to `userId == req.user.uid`.
- **Database Rules:** `firestore.rules` enforces default-deny, strict schema validation, owner-only access, email verification for mutations, and immutable ownership/timestamp fields.
- **Input & Error Safety:** All payloads, date ranges, document IDs, and query filters are validated server-side; malformed JSON and unexpected errors return safe JSON messages without stack traces.
- **CSV Export Protection:** Text cells are neutralized against spreadsheet formula injection (`=`, `+`, `-`, `@`, tab, carriage return, or leading spaces before them), properly quoted, and served with `nosniff` and `no-store`.
- **HTTP Headers & CORS:** `X-Powered-By` is disabled, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, and production HSTS are set, and cross-origin access uses an explicit origin allowlist (never `*`).

---

## Deployment (Vercel Only — Frontend + Backend)

Arthly deploys as a **single unified Vercel project** serving both the React SPA (`dist/`) and all `/api/*` endpoints via the serverless function at `api/index.ts` (backed by Firebase Authentication and Cloud Firestore):

1. Import the GitHub repository into Vercel.
2. Vercel automatically detects `vercel.json`:
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
   - **API Routes:** `/api` and `/api/(.*)` rewrite to `/api/index`
   - **SPA Fallback:** All other routes rewrite to `/index.html`
3. Set `NODE_ENV=production` in Vercel Project Settings (leave `CORS_ORIGINS` and `VITE_API_BASE_URL` unset for same-origin hosting).
4. Add your production Vercel domain (`<your-app>.vercel.app`) to **Firebase Console → Authentication → Settings → Authorized domains**.
5. Deploy `firestore.rules` to your Firebase project.

See [`docs/DEPLOYMENT_CHECKLIST.md`](docs/DEPLOYMENT_CHECKLIST.md) for the full deployment checklist, 11-step user journey QA, and ongoing maintenance runbook.
