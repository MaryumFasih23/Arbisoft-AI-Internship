# Shared Expense Management Platform

A web application for recording shared costs in a group and seeing who owes whom. It is the Week 4 project of the Arbisoft AI Internship and is inspired by Splitwise. The full scope is in the [project scope document](Splitwise_Project_Scope%20document.pdf), and every request is described in the [API documentation](docs/api.md).

## Features

- Accounts with email confirmation, password recovery and sessions that can be ended at any time
- Groups with an owner, members, email invitations and a currency of their own
- Expenses split equally, by exact amounts or by percentages, without losing a single cent
- Balances per person, per group and in total, with suggestions for few repayments
- Settlements in full or in part, protected against paying a debt twice
- A history of every change, with the values before and after
- Reports by period, category and member, with a CSV export
- Screens for phones, tablets and computers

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
  src/lib          Money, pagination, email, logger and error types
  src/middleware   Login check, rate limits, request logging and error handling
  src/modules      One folder per feature: routes, controller, service, schemas
  scripts          Local mail catcher and load test
  tests            Unit and integration tests
frontend/
  src/app          Routes and page shell
  src/components   Shared interface components
  src/features     One folder per feature
  src/lib          API client and query configuration
deploy/            Docker Compose setup for a server
docs/              API documentation
e2e/               Playwright tests of the whole application
test-cases/        Calculation examples that the API and the frontend are both tested with
```

The frontend calls the API under `/api` on its own origin. Vite forwards those requests during development. In production the API serves the built frontend itself.

```mermaid
flowchart LR
  Browser["Browser<br/>React"] -->|HTTPS| Proxy["Caddy<br/>certificates"]
  Proxy --> API["Express<br/>API and built frontend"]
  API -->|Prisma| DB[(PostgreSQL)]
  API -->|SMTP| Mail["Mail server"]
```

Inside the API, a route checks access, a controller validates the request with Zod, and a service applies the rules in a database transaction.

## Getting started

You need [Node.js](https://nodejs.org) 22.12 or a later 22 version, and PostgreSQL. The project is tested with PostgreSQL 17 and 18.

1. Install the packages in the `week-04-splitwise` folder:

   ```sh
   npm install
   ```

2. Create the databases. The last two are only for tests:

   ```sh
   createdb -U postgres shared_expenses
   createdb -U postgres shared_expenses_test
   createdb -U postgres shared_expenses_e2e
   ```

3. Copy `backend/.env.example` to `backend/.env`. Enter your PostgreSQL user and password in the three database addresses, and a random `JWT_SECRET`. The file contains the command that generates one.

4. Create the tables, and optionally the demo data:

   ```sh
   npm run db:deploy -w backend
   npm run db:seed -w backend
   ```

5. Start the frontend, the API and the local mail catcher together:

   ```sh
   npm run dev
   ```

The application is at http://localhost:5173 and the emails it sends are at http://localhost:8025. The demo accounts are `amna@example.com`, `bilal@example.com` and `sara@example.com`, with the password `demo-password-123`.

To start the parts separately, use `npm run dev -w backend`, `npm run dev -w frontend` and `npm run mail -w backend`. After changing `schema.prisma`, `npm run db:migrate -w backend` creates a migration.

Safari does not keep secure cookies on `http://localhost`. Set `COOKIE_SECURE=false` in `backend/.env` to use it during development.

## Configuration

The backend reads these variables from its environment or from `backend/.env`. It checks them at startup and stops with a list of the invalid ones.

| Variable             | Required | Default       | Purpose                                                                     |
| -------------------- | -------- | ------------- | --------------------------------------------------------------------------- |
| `APP_URL`            | Yes      |               | Address of the application in the browser, used for links and origin checks |
| `DATABASE_URL`       | Yes      |               | PostgreSQL connection                                                       |
| `JWT_SECRET`         | Yes      |               | Signs access tokens, at least 32 characters                                 |
| `SMTP_URL`           | Yes      |               | Mail server, `smtp://` or `smtps://`                                        |
| `MAIL_FROM`          | Yes      |               | Sender of the emails                                                        |
| `NODE_ENV`           | No       | `development` | `production` on a server                                                    |
| `PORT`               | No       | `4000`        | Port of the API                                                             |
| `STATIC_DIR`         | No       |               | Folder of the built frontend, if the API should serve it                    |
| `TRUST_PROXY`        | No       | `0`           | Number of reverse proxies in front of the API                               |
| `COOKIE_SECURE`      | No       | `true`        | `false` only for plain HTTP during development                              |
| `DATABASE_POOL_SIZE` | No       | `10`          | Connections per API instance                                                |
| `RATE_LIMIT_FACTOR`  | No       | `1`           | Multiplies every rate limit                                                 |
| `LOG_LEVEL`          | No       | `info`        | `fatal`, `error`, `warn`, `info`, `debug`, `trace` or `silent`              |
| `TEST_DATABASE_URL`  | Tests    |               | Emptied by every run of the backend tests                                   |
| `E2E_DATABASE_URL`   | Tests    |               | Used by the end-to-end tests                                                |

The frontend needs no configuration, because it calls the API on its own address.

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

## Tests

| Command                        | Checks                                                                               |
| ------------------------------ | ------------------------------------------------------------------------------------ |
| `npm run lint`                 | ESLint, without any warnings                                                         |
| `npm run format:check`         | Prettier                                                                             |
| `npm run typecheck`            | TypeScript in every workspace                                                        |
| `npm test`                     | Unit, integration and component tests. The API tests use a real PostgreSQL database. |
| `npm run build`                | Production builds                                                                    |
| `npm run test:e2e`             | The production builds in Chromium, at desktop and phone size                         |
| `npm run test:browsers`        | The same in Firefox, Safari (WebKit) and Edge                                        |
| `npm run load-test -w backend` | The measurements above, in the database of `DATABASE_URL`                            |

`npm run test:coverage -w backend` and `npm run test:coverage -w frontend` report the coverage. Playwright downloads its browsers with `npx playwright install`.

GitHub Actions runs all of these for every pull request, except the load test. It also builds the Docker image, starts the setup below with HTTPS, and checks it with [deploy/check.sh](deploy/check.sh).

## Deployment

[deploy/compose.yaml](deploy/compose.yaml) runs the whole application on one server: PostgreSQL, the application, and Caddy, which gets and renews the HTTPS certificate.

1. Prepare a server with Docker, a domain whose DNS record points to it, open ports 80 and 443, and an account at an email provider that offers SMTP.
2. Copy `deploy/.env.example` to `deploy/.env` and fill in every value.
3. Start it, and repeat the command after `git pull` to update:

   ```sh
   docker compose -f deploy/compose.yaml up --build --detach --wait
   ```

- New migrations are applied before the application starts. If one fails, the application does not start.
- Docker restarts the containers after a crash or a reboot. `GET /api/health` also checks the database.
- Logs are JSON lines without passwords, tokens or cookies. Read them with `docker compose -f deploy/compose.yaml logs app`.
- When it stops, the application finishes the requests and emails in progress first.
- The database is not backed up automatically. This saves a copy:

  ```sh
  docker compose -f deploy/compose.yaml exec -T database pg_dump -U app shared_expenses > backup.sql
  ```

The `Dockerfile` also works on hosting services that run containers and provide HTTPS. Set the required variables, `TRUST_PROXY=1` and the health check path `/api/health`, and connect a PostgreSQL database. Apply migrations from one instance only if you start several at once.

## Known limitations

- Rate limits are counted per instance, as described under Authentication.
- An email that cannot be delivered is logged but not sent again automatically. People can request a new link.
- Currencies are never converted, so totals are shown separately for each one.
- Settlements record payments that were made elsewhere. The application moves no money.
