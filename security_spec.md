# Arthly Security Rules Specification (Modules 2–9)

## Data Invariants
1. `/users/{userId}` belongs exclusively to `request.auth.uid == userId`; reads (`get`) are owner-only, `list` is forbidden, and `delete` is permitted strictly for owner self-deletion.
2. `/users/{userId}` supports optional validated preference fields (`currency`, `theme`, `budgetAlertThreshold`, `savingsRateTarget`, `monthStartDay`, `inAppNotifications`, `budgetAlertsEnabled`, `categoryAlertsEnabled`, `goalAlertsEnabled`, `monthlyRemindersEnabled`) and strictly binds any `email` change to `request.auth.token.email` (with `email_verified == true`).
3. `/transactions/{transactionId}`, `/budgets/{budgetId}`, `/goals/{goalId}`, `/goalContributions/{contributionId}`, and `/notifications/{notificationId}` belong strictly to `resource.data.userId == request.auth.uid`.
4. Every `allow list` query enforces `resource.data.userId == request.auth.uid` so cross-user queries are rejected at the rule layer.
5. `userId`, `uid`, and `createdAt` are immutable; timestamps (`createdAt`, `updatedAt`) must equal `request.time`; numeric limits and amounts are positive and bounded (`> 0` and `<= 100000000`, with goal `currentAmount >= 0 && <= 100000000`).
6. Budgets require `kind in ['monthly', 'category']`, `monthKey` matching `^\d{4}-(0[1-9]|1[0-2])$`, and positive finite `limit`.
7. Savings goals enforce `name` length `2..100`, valid `targetDate` (`YYYY-MM-DD`), optional `description` `<= 500` chars, and optional `status in ['active', 'completed']`.
8. Goal contributions require `amount > 0 && <= 100000000`, valid `date` (`YYYY-MM-DD`), optional `note` `<= 200` chars, and verified parent goal ownership (`exists()` + `get(...).data.userId == request.auth.uid`); contributions are immutable after creation (only delete is permitted for goal cleanup).
9. Notifications enforce `title` length `2..120`, `message` length `2..400`, `eventKey` length `2..140`, valid `type` and `category in ['budget', 'savings', 'reminder']`, boolean `isRead`, and strict update immutability on all fields except `isRead` and `updatedAt`.

## Adversarial Payloads ("Dirty Dozen")
1. Unauthenticated read/list on `/users/u_1`, `/notifications`, `/goals`, or `/goalContributions` -> `PERMISSION_DENIED`
2. Cross-user `get`, `update`, or `delete` on `/users/other_uid` -> `PERMISSION_DENIED`
3. Shadow field injection (`role: "admin"` or `passwordHash: "abc"`) on `/users/u_1` -> `PERMISSION_DENIED`
4. Spoofing another email (`email: "victim@example.com"` != `request.auth.token.email`) on `/users/u_1` -> `PERMISSION_DENIED`
5. Out-of-range preference values (`currency: "BTC"`, `theme: "neon"`, `budgetAlertThreshold: 200`, `monthStartDay: 35`) on `/users/u_1` -> `PERMISSION_DENIED`
6. Non-boolean alert toggle (`budgetAlertsEnabled: "true"`) on `/users/u_1` -> `PERMISSION_DENIED`
7. Blanket query `where('userId', '!=', uid)` on `/notifications` -> `PERMISSION_DENIED`
8. Cross-user `get`, `update`, or `delete` on `/notifications/other_user_notif` -> `PERMISSION_DENIED`
9. Unverified email (`email_verified: false`) attempting `/users/{uid}` write or notification create/update/delete -> `PERMISSION_DENIED`
10. Client-forged `createdAt` or `updatedAt` not equal to `request.time` -> `PERMISSION_DENIED`
11. Mutating immutable `uid`, `createdAt`, or notification `eventKey` during update -> `PERMISSION_DENIED`
12. Oversized `name` (`> 80` chars) or oversized document ID (`> 128` chars) -> `PERMISSION_DENIED`
