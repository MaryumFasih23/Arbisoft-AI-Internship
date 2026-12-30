# Shared Expense Management Platform

A web application for recording shared costs in a group and seeing who owes whom. It is the Week 4 project of the Arbisoft AI Internship and is inspired by Splitwise. The full scope is in the [project scope document](Splitwise_Project_Scope%20document.pdf).

## Stack

| Part     | Tools                                                                |
| -------- | -------------------------------------------------------------------- |
| Frontend | React, TypeScript, Vite, Tailwind CSS, React Router, TanStack Query  |
| Backend  | Node.js, Express, TypeScript, Zod, PostgreSQL, Prisma, Nodemailer    |
| Quality  | ESLint, Prettier, Jest, Supertest, React Testing Library, Playwright |

## Structure

```
backend/
  prisma           Schema, migrations and demo data
  src/config       Environment validation
  src/lib          Logger and error types
  src/middleware   Request logging and error handling
  src/modules      One folder per feature: routes, controller, service, schemas
  scripts          Local mail catcher
  tests            Unit and integration tests
frontend/
  src/app          Routes and page shell
  src/components   Shared interface components
  src/features     One folder per feature
  src/lib          API client and query configuration
e2e/               Playwright tests of the whole application
test-cases/        Calculation examples that the API and the frontend are both tested with
```

The frontend calls the API under `/api` on its own origin. Vite proxies those requests during development, and a reverse proxy does the same in production.

## Configuration

The backend validates its environment at startup and stops with a list of invalid variables. [backend/.env.example](backend/.env.example) describes each one.

## Authentication

- Passwords are hashed with Argon2id. Refresh, verification and reset tokens are stored as SHA-256 hashes.
- The access token lasts 10 minutes and stays in memory. The refresh token lasts 7 days in an HttpOnly, SameSite=Strict cookie that is sent only to `/api/auth`.
- Every refresh replaces the refresh token. If a replaced token is used again more than 10 seconds later, the session ends.
- Protected requests also check the session in the database, so logging out or resetting a password takes effect immediately.
- Requests to `/api/auth` must come from the address in `APP_URL`, which protects the cookie against cross-site requests.
- Registration, recovery and login answers do not reveal whether an email address has an account.
- Emailed links work once. Their token follows a `#`, so it never reaches a server log.

Rate limits are counted in the memory of each API instance. Running several instances needs a shared store, such as Redis, for `express-rate-limit`.

Emails are sent over the SMTP server in `SMTP_URL`. During development a small mail catcher receives them instead.

## Groups

| Action                                            | Owner          | Member |
| ------------------------------------------------- | -------------- | ------ |
| View the group, its members and activity          | Yes            | Yes    |
| Rename, invite, remove members, transfer, archive | Yes            | No     |
| Leave                                             | After transfer | Yes    |

- The API checks every permission. People outside a group get "not found", so they cannot learn that it exists.
- Changes to a group lock its row, so parallel requests are checked against current data.
- An invitation works only for the account with the invited email address. It expires after 7 days, and sending it again replaces the link.
- A person who returns gets their earlier membership back.
- Archived groups are read-only.

Leaving and removing a member require that member's balance to be zero. Archiving requires it for everyone.

## Expenses

| Action                | Creator | Owner | Other members |
| --------------------- | ------- | ----- | ------------- |
| View and add expenses | Yes     | Yes   | Yes           |
| Edit or void          | Yes     | Yes   | No            |

- Amounts are whole minor units everywhere. The API sends them as strings, because JSON numbers lose precision when they are large.
- Equal and percentage splits round down first. The remaining units go to the largest fractions, then by member ID, so the same input always gives the same shares and they add up exactly.
- The form previews the shares with the same calculation. The API calculates them again and never trusts the preview.
- Creating an expense needs a UUID in the `Idempotency-Key` header. Repeating a request returns the saved expense with status 200, and reusing its key for other details returns 409.
- Edits and voids send the `version` they are based on. If the expense has changed since, the API returns 409 instead of overwriting it.
- An expense, its shares and its history entry are saved in one transaction.

`backend/src/lib/currency.ts` lists the currencies whose smallest unit is not 1/100. The API returns it as `minorDigits`, so every browser formats amounts in the same way.

## Balances

`Net balance = expenses paid - expense shares + settlements sent - settlements received`

- Balances are never stored. One query adds up the active records of a group, so they cannot drift from the history. Voided records do not count.
- Every financial change is checked in its own transaction: the balances of the group must add up to zero, and people who have left must stay at zero. Otherwise it is undone.
- The dashboard shows the balance of every group, and adds up groups with the same currency only.
- Suggested repayments match the largest debt with the largest credit, using two priority queues. A group of n people needs at most n - 1 repayments, found in O(n log n). The result is not guaranteed to be the smallest possible number.

Reading a balance takes longer as a group collects records. With 2,000 expenses and 20,000 shares it took about 50 ms on a laptop. Storing running totals would be the next step for much larger groups.

## Settlements

A settlement records a repayment that was already made outside the application. No money is moved.

- Any member can record one, from a person who owes money to a person who is owed money. The amount can be anything up to the smaller of the two balances.
- The creator and the group owner can void a settlement. It stays in the history, and the debt becomes open again.
- The group row is locked while a repayment is checked and saved, so parallel requests cannot repay more than is owed. Expense changes use the same lock.
- `Idempotency-Key` works in the same way as for expenses.

## Activity history

Every change to a group, its members, invitations, expenses and settlements is recorded with the person, the action, the record, the time and the relevant values before and after.

- An entry is saved in the transaction of its change. If one of them fails, neither is kept.
- Refused changes and edits that change nothing are not recorded.
- Entries never contain email addresses, tokens or passwords. Only members can read them.

## Reports

A report shows the total spending of a group, the spending per category, and what each member paid and was allocated. PostgreSQL adds up the expenses, voided ones are left out, and settlements do not count as spending. The dates can be limited. The balances in a report are always those of today.

The same expenses can be exported as a CSV file. The API reads and sends them in batches, so an export of any size needs little memory. Text that a spreadsheet could run as a formula starts with an apostrophe.

- `GET /api/groups/:id/reports?from=&to=`
- `GET /api/groups/:id/export.csv?from=&to=`

## Performance

`npm run load-test -w backend` starts the production build, adds its own data and measures it with clients that never pause. These are the results of one run on a laptop (Intel i7-10510U, Node 22, PostgreSQL 18, 10 connections), where the clients, the API and the database shared the same processor:

| Request                                    | Clients | Requests per second | Median   | 95th percentile |
| ------------------------------------------ | ------- | ------------------- | -------- | --------------- |
| Expense list                               | 50      | 113                 | 394 ms   | 828 ms          |
| Balances of all own groups                 | 50      | 235                 | 208 ms   | 245 ms          |
| Recent activity                            | 50      | 181                 | 258 ms   | 393 ms          |
| Balances, group with 2,000 expenses        | 10      | 111                 | 84 ms    | 136 ms          |
| Report, group with 2,000 expenses          | 10      | 63                  | 149 ms   | 247 ms          |
| Add expenses in different groups           | 50      | 52                  | 836 ms   | 1,237 ms        |
| Add expenses, all in one group             | 10      | 29                  | 278 ms   | 571 ms          |
| Add expenses, all in one group, overloaded | 100     | 39                  | 2,434 ms | 2,644 ms        |

In the last row 160 expenses were saved and 124 requests were refused with 503. All 689 confirmed expenses were saved exactly once, and their shares added up. An earlier run on the same laptop was up to 80% faster, so the numbers describe one computer at one moment and not the capacity of a real installation.

- Changes to one group run one after the other, which limits a very busy group to a few dozen changes per second here. A change that waits 2 seconds for a connection or 4 seconds for its group is refused with 503 and saves nothing. Other groups are not locked, but they share the same connections.
- The API keeps no sessions in memory, so several instances can run side by side, except for the rate limits described above.
- `EXPLAIN ANALYZE` on 100,000 expenses and 190,000 shares confirmed that lists and balances use the existing indexes. Additional covering indexes were tried and not kept, because they made no clear difference.

## Database

The ten tables follow the ERD in the scope document. The main rules are enforced by PostgreSQL as well as the API:

- Amounts are stored as whole minor units in `BIGINT` columns and must be positive.
- A user has one membership per group. Leaving changes its status, so earlier expenses keep their member.
- Payers and settlement members are tied to the group by composite foreign keys.
- An email has at most one pending invitation per group.
- An idempotency key can be used once per user and group.
- Financial records are voided instead of deleted, and foreign keys block deleting anything they refer to.

`auth_sessions` has two columns that are not in the ERD, `previous_token_hash` and `rotated_at`. They let the API detect a refresh token that is used again after it was replaced. `expenses` and `settlements` have `request_hash`, which tells a repeated request from a different one with the same key.

The database cannot check that the member of an expense split belongs to the group of the expense, or that splits add up to the total. The expense service checks both.

Tests run against the separate database in `TEST_DATABASE_URL`. They refuse to start unless its name contains `test`.

## Errors

Every failed request returns the same shape. `fields` is present only for validation errors.

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "…", "fields": { "name": "…" } } }
```

## Checks

`npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test` and `npm run build` cover both workspaces. `npm run test:e2e` runs the production builds in Chromium, at desktop and phone size. GitHub Actions runs them for every pull request. `npm run test:browsers` repeats the end-to-end tests in Firefox, Safari (WebKit) and Edge.
