# Arthly REST API Documentation

All protected endpoints require a valid Firebase ID token in the `Authorization` header:

```http
Authorization: Bearer <FIREBASE_ID_TOKEN>
```

Error responses use JSON format (`{ "error": "Human-readable message" }`) with standard HTTP status codes (`400`, `401`, `403`, `404`, `409`, `500`).

---

## Health & Authentication

### `GET /api/health`
Public liveness check.
- **Response `200`**: `{ "status": "ok", "timestamp": "2026-12-19T00:00:00.000Z" }`

### `GET /api/auth/me`
Protected. Returns the verified caller's decoded Firebase identity.
- **Response `200`**: `{ "user": { "uid", "email", "name", "emailVerified", "authTime" } }`

### `POST /api/auth/validate-profile`
Protected. Validates a display name update payload.
- **Body**: `{ "name": "Alex Morgan" }`
- **Response `200`**: `{ "valid": true, "name": "Alex Morgan", "uid": "..." }`

---

## Transactions (`/api/transactions`)

| Method | Path | Auth | Description |
|---|---|---|---|
| `POST` | `/api/transactions/validate` | Bearer | Validate & normalize a transaction payload |
| `GET` | `/api/transactions` | Bearer | List caller's transactions (filters: `search`, `type`, `category`, `dateFrom`, `dateTo`, `sortBy`) |
| `POST` | `/api/transactions` | Bearer + Verified | Create a new income or expense transaction |
| `PUT` | `/api/transactions/:id` | Bearer + Verified | Update an owned transaction |
| `DELETE` | `/api/transactions/:id` | Bearer + Verified | Delete an owned transaction |

**Transaction Payload Fields:** `title` (2–120 chars), `amount` (> 0, <= 100,000,000), `type` (`income` | `expense`), `category` (1–60 chars), `date` (`YYYY-MM-DD`), `paymentMethod` (1–80 chars), `description` (optional, <= 500 chars).

---

## Budgets (`/api/budgets`)

| Method | Path | Auth | Description |
|---|---|---|---|
| `POST` | `/api/budgets/validate` | Bearer | Validate & normalize a monthly or category budget |
| `GET` | `/api/budgets` | Bearer | List budgets + computed overview & history (`monthKey=YYYY-MM`) |
| `POST` | `/api/budgets` | Bearer + Verified | Create a monthly or category budget |
| `PUT` | `/api/budgets/:id` | Bearer + Verified | Update an owned budget limit |
| `DELETE` | `/api/budgets/:id` | Bearer + Verified | Delete an owned budget |

---

## Savings Goals (`/api/goals`)

| Method | Path | Auth | Description |
|---|---|---|---|
| `POST` | `/api/goals/validate` | Bearer | Validate a goal payload |
| `POST` | `/api/goals/validate-contribution` | Bearer | Validate a contribution payload |
| `GET` | `/api/goals` | Bearer | List caller's goals + portfolio summary (`status` filter optional) |
| `GET` | `/api/goals/:id/contributions` | Bearer | List contribution history for an owned goal |
| `POST` | `/api/goals` | Bearer + Verified | Create a savings goal |
| `PUT` | `/api/goals/:id` | Bearer + Verified | Update an owned savings goal |
| `PATCH` | `/api/goals/:id/complete` | Bearer + Verified | Toggle completion status |
| `POST` | `/api/goals/:id/contributions` | Bearer + Verified | Atomically record contribution & update balance |
| `DELETE` | `/api/goals/:id` | Bearer + Verified | Delete goal and associated contributions |

---

## Analytics (`/api/analytics`)

### `GET /api/analytics/report`
Protected. Calculates summaries, category spending, monthly trends, month-over-month comparison, and yearly report from real database records.
- **Query Params**: `preset` (`current-month` | `previous-month` | `current-year` | `custom`), `startDate` (`YYYY-MM-DD`), `endDate` (`YYYY-MM-DD`), `year` (`2000–2100`).

---

## Notifications (`/api/notifications`)

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/notifications` | Bearer | List notifications + unread count |
| `POST` | `/api/notifications/sync` | Bearer + Verified | Reconcile budget, goal & reminder alerts without duplicates |
| `PATCH` | `/api/notifications/:id/read` | Bearer + Verified | Mark one notification as read |
| `PATCH` | `/api/notifications/read-all` | Bearer + Verified | Mark all notifications as read |
| `DELETE` | `/api/notifications/:id` | Bearer + Verified | Delete a notification |

---

## Profile & Settings (`/api/settings`)

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/settings` | Bearer | Get authenticated user's profile and preferences |
| `PATCH` | `/api/settings/profile` | Bearer + Verified | Update display name (email sync requires verified token match) |
| `PATCH` | `/api/settings/preferences` | Bearer + Verified | Update currency, theme, thresholds, and notification toggles |
| `DELETE` | `/api/settings/account` | Bearer | Erase all caller-owned Firestore documents across all collections |

---

## Financial History & Exports (`/api/exports`)

### `GET /api/exports/history`
Protected. Returns filtered transaction history plus Monthly, Yearly, Income/Expense Breakdown, and Savings summaries.

### `GET /api/exports/csv`
Protected. Streams a formula-safe, RFC 4180, UTF-8 BOM CSV file with `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, `Cache-Control: no-store`, and `X-Export-Row-Count`.

- **Query Params**:
  - `reportType`: `transactions` | `monthly-summary` | `yearly-summary` | `income-expense` | `savings-summary`
  - `preset`: `current-month` | `previous-month` | `current-year` | `month-year` | `custom` | `all`
  - `startDate` / `endDate`: required when `preset=custom` (`YYYY-MM-DD`, `startDate <= endDate`)
  - `month`: `1–12` (optional for `month-year`)
  - `year`: `2000–2100`
  - `type`: `all` | `income` | `expense`
  - `category`: optional string (<= 60 chars)
  - `search`: optional string (<= 120 chars)
