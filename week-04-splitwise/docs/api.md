# API

Every address starts with `/api`. Requests and responses are JSON, except the CSV export and responses with status 204, which are empty.

## Conventions

- **Authentication:** send `Authorization: Bearer <accessToken>`. Requests marked "public" do not need it.
- **Money:** amounts are strings of whole minor units, such as `"150050"` for 1,500.50 PKR. `minorDigits` says how many digits follow the decimal point. The largest amount is `"1000000000000"`.
- **Dates:** days are `YYYY-MM-DD`, from 2000 until today. Points in time are ISO 8601 in UTC.
- **Members:** `memberId`, `payerId`, `fromId` and `toId` are IDs of group members, not of users.
- **Lists:** `?limit=` takes 1 to 50 (default 20). A response is `{ "items": [], "nextCursor": null }`. Send `nextCursor` as `?cursor=` to get the next page.
- **Repeated requests:** adding an expense or a settlement needs a new UUID in the `Idempotency-Key` header. Repeating the request with the same key returns the saved record with status 200.

## Authentication

All of these are public and use `POST`. The `Origin` header must be the address in `APP_URL`, which browsers send by themselves.

| Address                     | Body                           | Response                                 |
| --------------------------- | ------------------------------ | ---------------------------------------- |
| `/auth/register`            | `email, displayName, password` | 202, and an email with a link            |
| `/auth/verify`              | `token`                        | 204                                      |
| `/auth/resend-verification` | `email`                        | 202                                      |
| `/auth/login`               | `email, password`              | `{ accessToken, user }` and a cookie     |
| `/auth/refresh`             | none, uses the cookie          | `{ accessToken, user }` and a new cookie |
| `/auth/logout`              | none, uses the cookie          | 204                                      |
| `/auth/forgot-password`     | `email`                        | 202, and an email if the account exists  |
| `/auth/reset-password`      | `token, password`              | 204, and every session of the user ends  |

A password has 10 to 128 characters. The access token lasts 10 minutes, so call `/auth/refresh` when a request returns 401.

## Profile

| Request     | Body          | Response                                |
| ----------- | ------------- | --------------------------------------- |
| `GET /me`   |               | `{ id, email, displayName, createdAt }` |
| `PATCH /me` | `displayName` | The same                                |

## Groups

| Request                                     | Who                  | Body or query    | Response           |
| ------------------------------------------- | -------------------- | ---------------- | ------------------ |
| `GET /groups`                               | Everyone             | `?archived=true` | List of own groups |
| `POST /groups`                              | Everyone             | `name, currency` | 201, group         |
| `GET /groups/:groupId`                      | Member               |                  | Group              |
| `PATCH /groups/:groupId`                    | Owner                | `name`           | Group              |
| `POST /groups/:groupId/archive`             | Owner                |                  | Group              |
| `POST /groups/:groupId/transfer-owner`      | Owner                | `memberId`       | 204                |
| `GET /groups/:groupId/members`              | Member               |                  | List of members    |
| `DELETE /groups/:groupId/members/:memberId` | Owner, or the member |                  | 204                |
| `GET /groups/:groupId/activity`             | Member               |                  | List of entries    |

`currency` is an ISO 4217 code such as `PKR` and cannot be changed later. Archiving, leaving and removing need settled balances.

```json
{
  "id": "…",
  "name": "Apartment 12",
  "currency": "PKR",
  "minorDigits": 2,
  "isOwner": true,
  "memberCount": 3,
  "archivedAt": null,
  "createdAt": "2026-12-28T18:42:48.768Z"
}
```

A member is `{ id, displayName, email, isOwner, isYou, joinedAt }`.

## Invitations

| Request                              | Who                | Body    | Response                                               |
| ------------------------------------ | ------------------ | ------- | ------------------------------------------------------ |
| `GET /groups/:groupId/invites`       | Owner              |         | List of open invitations                               |
| `POST /groups/:groupId/invites`      | Owner              | `email` | 201, `{ id, email, status, expiresAt }`                |
| `POST /invites/:invitationId/resend` | Owner              |         | The invitation. The earlier link stops working.        |
| `DELETE /invites/:invitationId`      | Owner              |         | 204                                                    |
| `GET /invites/:token`                | Public             |         | `{ email, status, expiresAt, groupName, inviterName }` |
| `POST /invites/:token/accept`        | The invited person |         | `{ groupId }`                                          |
| `POST /invites/:token/decline`       | The invited person |         | `{ groupId }`                                          |

## Expenses

| Request                          | Who              | Body or query                                         | Response           |
| -------------------------------- | ---------------- | ----------------------------------------------------- | ------------------ |
| `GET /groups/:groupId/expenses`  | Member           | `?from=&to=&category=`                                | List, shortened    |
| `POST /groups/:groupId/expenses` | Member           | Expense, with `Idempotency-Key`                       | 201, expense       |
| `GET /expenses/:expenseId`       | Member           |                                                       | Expense            |
| `PATCH /expenses/:expenseId`     | Creator or owner | The complete expense and the `version` it is based on | Expense            |
| `DELETE /expenses/:expenseId`    | Creator or owner | `?version=`                                           | The voided expense |

```json
{
  "description": "Groceries",
  "amountMinor": "150050",
  "category": "Groceries",
  "expenseDate": "2026-12-20",
  "note": null,
  "payerId": "…",
  "splitType": "PERCENTAGE",
  "participants": [
    { "memberId": "…", "basisPoints": 7000 },
    { "memberId": "…", "basisPoints": 3000 }
  ]
}
```

| `splitType`  | Each participant has    | Rule                          |
| ------------ | ----------------------- | ----------------------------- |
| `EQUAL`      | `memberId`              |                               |
| `EXACT`      | `memberId, amountMinor` | They add up to the amount     |
| `PERCENTAGE` | `memberId, basisPoints` | They add up to 10000, or 100% |

Categories: Food, Groceries, Housing, Utilities, Transport, Travel, Shopping, Entertainment, Health, Other.

A response contains the details above without `payerId` and `participants`, and also:

```json
{
  "id": "…",
  "version": 1,
  "payer": { "id": "…", "displayName": "Amna" },
  "shares": [
    { "member": { "id": "…", "displayName": "Amna" }, "amountMinor": "105035", "basisPoints": 7000 }
  ],
  "creatorName": "Amna",
  "createdAt": "2026-12-20T10:15:00.000Z",
  "voidedAt": null,
  "canChange": true
}
```

Items of the list have `id, description, category, amountMinor, expenseDate, payer, yourShareMinor, voidedAt`.

## Balances

`GET /groups/:groupId/balances` is for members. A positive `netMinor` means that the member is owed money.

```json
{
  "members": [
    {
      "id": "…",
      "displayName": "Amna",
      "isYou": true,
      "paidMinor": "1250050",
      "shareMinor": "446684",
      "sentMinor": "0",
      "receivedMinor": "50000",
      "netMinor": "753366"
    }
  ],
  "repayments": [{ "fromId": "…", "toId": "…", "amountMinor": "446683" }]
}
```

`GET /balances` adds up your own balances per currency, and lists them by group:

```json
{
  "items": [
    {
      "currency": "PKR",
      "minorDigits": 2,
      "owedMinor": "753366",
      "owesMinor": "0",
      "netMinor": "753366"
    }
  ],
  "groups": { "<groupId>": "753366" }
}
```

## Settlements

| Request                             | Who              | Body                                                              | Response              |
| ----------------------------------- | ---------------- | ----------------------------------------------------------------- | --------------------- |
| `GET /groups/:groupId/settlements`  | Member           |                                                                   | List                  |
| `POST /groups/:groupId/settlements` | Member           | `fromId, toId, amountMinor, paidAt, note`, with `Idempotency-Key` | 201, settlement       |
| `DELETE /settlements/:settlementId` | Creator or owner |                                                                   | The voided settlement |

A settlement is `{ id, from, to, amountMinor, paidAt, note, creatorName, createdAt, voidedAt, canVoid }`. `from` and `to` are `{ id, displayName }`.

## Reports

Both are for members and accept `?from=&to=`.

- `GET /groups/:groupId/reports` returns `{ totalMinor, expenseCount, categories, members }`. A category is `{ category, amountMinor, count }`. A member is `{ id, displayName, isActive, isYou, paidMinor, shareMinor, netMinor }`, where `netMinor` is the balance of today.
- `GET /groups/:groupId/export.csv` returns the same expenses as a file.

## Activity and health

- `GET /activity` lists the changes in all of your groups. An entry is `{ id, groupId, groupName, currency, minorDigits, actorName, entityType, entityId, action, beforeData, afterData, createdAt }`.
- `GET /health` is public. It returns `{ "status": "ok" }`, or 503 if the database cannot be reached.

## Errors

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "…", "fields": { "name": "…" } } }
```

`fields` is present only for `VALIDATION_ERROR`. The messages are written for users.

| Status | Codes                                                                                                                                                                                                                                                                                                                                    |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 400    | `VALIDATION_ERROR`, `INVALID_JSON`, `INVALID_TOKEN`, `INVALID_SPLIT`, `NOT_A_MEMBER`, `IDEMPOTENCY_KEY_REQUIRED`                                                                                                                                                                                                                         |
| 401    | `UNAUTHORIZED`, `INVALID_CREDENTIALS`                                                                                                                                                                                                                                                                                                    |
| 403    | `FORBIDDEN`, `EMAIL_NOT_VERIFIED`, `INVITATION_FOR_OTHER_EMAIL`                                                                                                                                                                                                                                                                          |
| 404    | `NOT_FOUND`, also for groups of other people                                                                                                                                                                                                                                                                                             |
| 409    | `VERSION_CONFLICT`, `EXPENSE_VOIDED`, `SETTLEMENT_VOIDED`, `GROUP_ARCHIVED`, `BALANCE_NOT_ZERO`, `FORMER_MEMBER_BALANCE`, `NOTHING_TO_SETTLE`, `SETTLEMENT_TOO_LARGE`, `IDEMPOTENCY_KEY_REUSED`, `OWNER_CANNOT_LEAVE`, `ALREADY_OWNER`, `ALREADY_MEMBER`, `ALREADY_INVITED`, `INVITATION_CLOSED`, `INVITATION_EXPIRED`, `ALREADY_EXISTS` |
| 413    | `PAYLOAD_TOO_LARGE`, above 100 kB                                                                                                                                                                                                                                                                                                        |
| 429    | `TOO_MANY_REQUESTS`                                                                                                                                                                                                                                                                                                                      |
| 500    | `INTERNAL_ERROR`. The details are only in the server log.                                                                                                                                                                                                                                                                                |
| 503    | `BUSY`. Nothing was saved, so the request can be repeated.                                                                                                                                                                                                                                                                               |

## Rate limits

| Requests                          | Limit                                                   |
| --------------------------------- | ------------------------------------------------------- |
| All                               | 300 per minute and address                              |
| Failed logins                     | 10 per email and address, 50 per address, in 15 minutes |
| Forms that send an email          | 5 per email and address, 20 per address, in 15 minutes  |
| Failed links                      | 20 per address in 15 minutes                            |
| Sending and resending invitations | 30 per user and hour                                    |
| CSV exports                       | 30 per user in 15 minutes                               |
