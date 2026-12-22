# Arbisoft ERP

Role-based ERP system for admins, staff and customers: a modular-monolith API (FastAPI, PostgreSQL)
and a single-page React frontend.

## Features

- **Admins** create and manage users, assign roles, review role history and attendance, and see
  customer and attendance statistics.
- **Staff** see their session and attendance, which is recorded automatically after 30 continuous
  minutes.
- **Customers** see their account; their logins feed the statistics.
- **Sessions** end after 10 minutes without a refresh and can be revoked at any time.
- **Cleanup** removes accounts without activity for seven days, once a day, and keeps their history.
  It deactivates staff who logged in the previous day but were active for less than 10 minutes, and
  deletes sessions 30 days after they expired. It can also be run by hand at any time.

## Tech stack

| Concern | Choice |
| --- | --- |
| Web framework | FastAPI on Uvicorn (ASGI) |
| Database | PostgreSQL 15+ via asyncpg |
| ORM and migrations | SQLAlchemy 2.0 (async) and Alembic |
| Configuration | pydantic-settings, validated at startup |
| Frontend | React 19, TypeScript (strict), Vite, TanStack Query |
| Quality | Ruff, mypy (strict), pytest; ESLint, Vitest, React Testing Library; Playwright and axe |

## Architecture

```mermaid
flowchart LR
    browser["Browser: React single page"] -->|"HTTPS, same origin"| proxy["Web server: static files, /api proxy"]
    proxy --> api["FastAPI: api > services > repositories"]
    api --> db[("PostgreSQL")]
    scheduler["Cleanup scheduler: separate process"] --> db
```

- **One deployable backend in layers.** Routes validate input and check the role, services hold the use
  case and own the transaction, repositories hold the SQL. Dependencies point in that direction only.
- **All shared state is in PostgreSQL**: sessions, lockouts, throttling and job coordination. API
  processes hold none, so any of them can answer any request.
- **One page.** The role from the server selects the admin, staff or customer section of the same page;
  there is no client-side routing.

## Project structure

```
app/
  api/          # HTTP layer: routers, request dependencies, role-based permissions
  core/         # configuration, logging, middleware, errors, password hashing, JWT
  db/           # declarative base, engine, connection pool and session factory
  models/       # SQLAlchemy ORM models (one module per aggregate)
  repositories/ # SQL queries, returning lightweight immutable records
  schemas/      # Pydantic request and response models
  services/     # use cases and transaction boundaries (authentication, admin bootstrap)
  jobs/         # processes that run beside the API: the daily cleanup
  main.py       # application factory
migrations/     # Alembic migration scripts
scripts/        # operational tooling (load testing)
tests/
  unit/         # fast tests without I/O
  integration/  # tests against a real PostgreSQL database
frontend/src/
  api/          # HTTP client, endpoints, error types, query cache settings
  auth/         # session manager: tokens, refresh, expiry, sign-out across tabs
  components/   # reusable UI: fields, dialogs, tables, chart
  features/     # login, admin, staff, customer and account sections
  hooks/ utils/ types/ config/
frontend/e2e/   # browser tests of the complete system
```

## Getting started

### Prerequisites

- Python 3.12+
- PostgreSQL 15+
- Node.js 22.12+

### Installation

```bash
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -e ".[dev]"
```

### Configuration

```bash
cp .env.example .env
```

Edit `.env` and set every value. The application refuses to start if a required value is missing
or invalid (for example a JWT secret shorter than 32 characters, an admin password shorter than
12 characters, or an access-token lifetime longer than the session idle timeout). `.env` is
git-ignored and must never be committed.

On startup every instance ensures the administrator from `ADMIN_EMAIL` / `ADMIN_PASSWORD` exists.
This is idempotent and safe with many instances; an existing account is never modified, so change
its details through the API rather than the environment. That account is flagged as the
**primary admin**: nobody can demote or deactivate it, and only it can edit its own details.

### Database migrations

```bash
alembic upgrade head                              # apply all migrations
alembic revision --autogenerate -m "describe change"  # create a migration, then review it
alembic downgrade -1                              # roll back the latest migration
```

The initial migration also seeds the `admin`, `staff` and `customer` roles.

### Using Neon

Any PostgreSQL URL works, including the one from [Neon](https://neon.com) as provided. `neon.ts` describes
the Neon project; connect your own once with `neon link`, then:

```bash
npm install          # only needed for neon.ts
neon env pull        # writes DATABASE_URL to .env
alembic upgrade head
```

- The application connects to Neon directly even if the URL names the pooled address. It has its own
  pool, and the pooler does not support the timeouts and the advisory lock it relies on.
- Connections are encrypted and the server's certificate is verified.
- Run the API in the same region as the database. A request needs several round trips, so from Pakistan
  to `us-east-2` (about 265 ms each) it took 1.6 to 2.7 seconds.
- An idle database sleeps and takes a few seconds to wake. Raise `DB_CONNECT_TIMEOUT_SECONDS` and
  `DB_READINESS_TIMEOUT_SECONDS` if connecting times out.

### Running the API

```bash
uvicorn app.main:create_app --factory --reload
```

### Running the frontend

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` and sign in with `ADMIN_EMAIL` and `ADMIN_PASSWORD`. Vite forwards
`/api` to `http://localhost:8000`; set `API_PROXY_TARGET` to use another address.

For production, run `npm run build`, serve `frontend/dist` over HTTPS and forward `/api` to the API
from the **same origin**, which keeps the refresh cookie first-party and needs no CORS settings. With
nginx, for example:

```nginx
location / {
    root /srv/erp/dist;
    try_files $uri /index.html;
    add_header Content-Security-Policy "default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
    add_header X-Content-Type-Options nosniff;
    add_header Referrer-Policy no-referrer;
    add_header Strict-Transport-Security "max-age=31536000";
}
location /api/ {
    proxy_pass http://127.0.0.1:8000;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

### Running the cleanup

```bash
python -m app.jobs.cleanup schedule   # keep running; cleans up at the configured time
python -m app.jobs.cleanup run        # clean up once, now (ad hoc)
```

Both commands run the same job. To schedule it with cron instead of the `schedule` process:

```cron
0 2 * * * cd /srv/erp && .venv/bin/python -m app.jobs.cleanup run >> /var/log/erp-cleanup.log 2>&1
```

The command exits with 1 if the run failed. See [Inactive-user cleanup](#inactive-user-cleanup) for the
rules it follows.

### Deployment notes

Behind a reverse proxy, add `--proxy-headers --forwarded-allow-ips=<proxy ip>` so client IP
addresses recorded on sessions are correct. This matters for login throttling too: without it every
user appears to come from the proxy and shares one limit.

Interactive API docs are served at `http://localhost:8000/docs` outside production.

| Endpoint | Purpose |
| --- | --- |
| `GET /health/live` | Liveness: the process is serving requests (no dependencies checked) |
| `GET /health/ready` | Readiness: the database responds within the configured timeout |
| `POST /api/v1/auth/login` | Exchange email and password for an access and refresh token |
| `POST /api/v1/auth/refresh` | Rotate the refresh token and extend the session |
| `POST /api/v1/auth/logout` | Revoke the current session |
| `POST /api/v1/auth/logout-all` | Revoke every session of the current user |
| `GET /api/v1/auth/me` | Current user and role |
| `GET /api/v1/auth/session` | When the current session started and will end |
| `POST /api/v1/users` | Admin: create a user with a role |
| `GET /api/v1/users` | Admin: list users; filter by `role`, `is_active`, `search` |
| `GET /api/v1/users/{id}` | Admin: view a user |
| `PATCH /api/v1/users/{id}` | Admin: update email or full name |
| `PUT /api/v1/users/{id}/role` | Admin: assign a role |
| `PUT /api/v1/users/{id}/status` | Admin: activate or deactivate an account |
| `GET /api/v1/users/{id}/role-history` | Admin: every role the user has held |
| `GET /api/v1/attendance` | Admin: attendance; filter by `search`, `employee_id`, `date_from`, `date_to` |
| `GET /api/v1/attendance/me` | Staff: today's attendance and when this session becomes eligible |
| `GET /api/v1/analytics/customers` | Admin: total logins, unique and new customers, per day and overall |
| `GET /api/v1/analytics/attendance` | Admin: attendance records and employees, per day and overall |

List endpoints accept `limit` (1-100, default 20) and `offset`, and return
`{"items", "total", "limit", "offset"}`.

Errors share one envelope: `{"error": {"code", "message", "request_id", "details?"}}`.

## Authentication

- **Passwords** are hashed with Argon2id in a worker thread, with a concurrency limit that caps
  memory use. Logins for unknown emails still run a hash so timing does not reveal which
  accounts exist; all credential failures return the same `401`.
- **Brute-force protection:** after `MAX_FAILED_LOGIN_ATTEMPTS` consecutive failures the account
  is locked for `ACCOUNT_LOCKOUT_SECONDS`, enforced atomically in the database. Independently, a client
  address with `LOGIN_THROTTLE_MAX_FAILURES` failed logins across all accounts within
  `LOGIN_THROTTLE_WINDOW_SECONDS` receives `429`. All instances share both counts.
- **Tokens:** short-lived JWT access tokens (default 5 minutes) and JWT refresh tokens, signed
  with HMAC and validated for signature, expiry, issuer, audience, type and required claims.
  Tokens carry identity only; the role is read from the database on each request.
- **Server-side sessions:** each login creates an `auth_sessions` row. Every authenticated request
  checks, in one indexed query, that the session is not revoked or expired and the user is active,
  so logout, deactivation and role changes take effect on the next request.
- **10-minute idle expiry:** a session expires `SESSION_IDLE_TIMEOUT_SECONDS` after login or the
  last successful refresh. Refreshing slides the window forward, capped by
  `SESSION_ABSOLUTE_LIFETIME_SECONDS`.
- **Refresh token rotation:** each refresh issues a new refresh token through a single
  compare-and-swap `UPDATE`, so concurrent refreshes have exactly one winner. Losers within
  `REFRESH_REUSE_GRACE_SECONDS` receive `409` and the session stays valid; replaying an old
  refresh token after that revokes the whole session (token theft detection).
- **Authorisation:** `require_roles(RoleName.ADMIN, ...)` builds a reusable dependency that
  returns `403` for other roles.

### Browser sessions

- **Refresh token:** a login with `use_cookie: true` puts it in an `HttpOnly`, `Secure`,
  `SameSite=Strict` cookie limited to `/api/v1/auth`, so scripts never see it. Cookie refreshes also
  require an `X-Requested-With` header as a second defence against cross-site requests.
- **Access token:** kept in memory only and sent as a bearer token. Nothing is stored in
  `localStorage`. Reloading the page resumes the session from the cookie.
- **Only activity extends a session.** The frontend refreshes when the user interacts with the page
  (at most once every 2 minutes) or when a request they caused needs a new access token. There is no
  periodic refresh, so an unattended page expires; the session therefore ends 8 to 10 minutes after
  the last interaction. A warning appears in the final minute.
- **Attendance** follows the same rule: a member of staff who leaves the page unattended for longer
  than the idle timeout starts again from zero.
- **One refresh at a time:** requests share one refresh, tabs coordinate through the Web Locks API,
  and a refused request is retried once at most. Signing out in one tab signs out all tabs.
- **Reloading is safe.** A refresh outlives the page that started it, so its new cookie is not lost.
- **The server decides.** Roles only select what the page shows; every endpoint checks the role in
  the database.

## User and role management

- **Role changes are atomic.** One transaction locks the user row, closes the active history
  entry, opens the new one, updates the user and revokes their sessions. Concurrent changes to
  the same user run one after the other; repeating an assignment changes nothing.
- **No outdated permissions.** After a role change or deactivation every existing session stops
  working and the user must log in again. A login racing with either change waits for the same
  row lock, so it cannot slip a session past the revocation.
- **History** entries carry the role, previous role, responsible admin (null for the system) and
  the period the role was active: `assigned_at` (activation) to `deactivated_at` (null while
  active).
- **There is no delete endpoint.** Accounts are deactivated, which preserves their history.
- `search` matches any part of the email or full name through a trigram index (`pg_trgm`, created
  by the migrations; the database owner may create it without superuser rights).

## Employee attendance

Staff earn one attendance record per day after 30 continuous minutes (`ATTENDANCE_THRESHOLD_SECONDS`)
in one authenticated session. Nobody marks it manually and there are no per-user timers.

**How it works.** Each authenticated request and each token refresh already reads the session row.
The same query also reports whether the session belongs to staff, started at least 30 minutes ago
(database clock) and has no record for its day. Only then does an `INSERT ... ON CONFLICT DO
NOTHING` run, so normal requests cost no extra query and any number of instances can do this safely.

**Assumptions**

- *Continuous* means one session that never lapsed: a refresh keeps the original start time, while
  expiry (10 minutes without a refresh), logout, deactivation or a role change ends the period. The
  next login starts from zero, and separate sessions are never added together.
- Attendance needs evidence of activity at or after the 30-minute mark: a request or a refresh. A
  client that stays signed in refreshes at least every 10 minutes, so the record appears within one
  refresh interval. A session that goes silent before the mark does not count.
- With several sessions open, the first one to qualify earns the day's record.
- Days follow `BUSINESS_TIMEZONE`. The day is the one on which the 30-minute mark was reached, so a
  session started at 23:45 counts for the next day. One session earns at most one record.

## Customer analytics

Every successful customer login adds one `customer_logins` row in the login transaction. Creating
an account, failed logins and token refreshes are not logins.

| Figure | Meaning |
| --- | --- |
| `total_logins` | Every successful login |
| `unique_customers` | Distinct customers who logged in, however often |
| `new_customers` | Customers whose first-ever login falls in the period |

Both reports accept `date_from` and `date_to` (inclusive, at most 366 days; default: the last 30
days) and return `{"timezone", "date_from", "date_to", "summary", "days"}`. `days` lists every day,
with zeros where nothing happened. `summary` covers the whole range: a customer active on three
days counts once, so its unique count is not the sum of the daily ones.

- **One query per report.** PostgreSQL aggregates days and range together with `GROUPING SETS`;
  the application never loads individual logins.
- **First logins cannot be double-counted.** Logins of one account run one at a time behind the
  user row lock, and a partial unique index allows a single first login per customer.
- **History is stable.** Recorded figures are never updated and reports do not look at current roles, so role
  changes do not alter past figures.

**Assumptions**

- *New* means the first login as a customer. Someone who returns to the customer role after another
  role is not new again; logins made under other roles are not customer logins.
- `BUSINESS_TIMEZONE` is applied when a login or attendance is recorded. Choose it before going live:
  changing it later affects new records only.

## Inactive-user cleanup

Each run has two steps. First, a user without activity for `INACTIVE_USER_THRESHOLD_DAYS` (default 7)
is removed. Then [staff with too little activity](#low-activity-staff) on the previous business day are
deactivated.

- **Activity** is the latest of: account creation, reactivation by an admin, login, and session
  refresh. Any other request can follow the last of these by `ACCESS_TOKEN_TTL_SECONDS` at most,
  so it does not need separate tracking.
- **Boundary:** exactly seven days without activity counts as inactive; one microsecond less does not.
  All comparisons use the UTC database clock.
- **Never logged in:** the seven days start when the account is created.
- **Deactivated accounts** are removed by the same rule.
- **The primary admin** is never removed. The query excludes it and a check constraint forbids it.

### Removal is a soft deletion

The assignment asks for inactive users to be deleted. Attendance, customer logins and role history
refer to their user, and past figures must stay correct, so deleting the row would destroy records
that have to be kept. Instead, removal sets `users.deleted_at`, deactivates the account and revokes
its sessions in one transaction. A removed user:

- cannot log in, and existing tokens stop working immediately;
- is missing from user lists and cannot be viewed, edited or reactivated through the API;
- still appears by name in attendance and role history, and still counts in past statistics;
- frees the email address, so a returning person gets a new account with its own history.

There is no permanent deletion. Personal data of removed users is therefore retained; if a retention
policy requires erasure, the name and email of the row can be anonymised without affecting history.

### Low-activity staff

A staff member who logged in on the previous business day but was active for less than
`STAFF_MIN_DAILY_ACTIVITY_MINUTES` (default 10) in total that day is deactivated, exactly as an admin
would: the account stays visible, its sessions are revoked, and an admin can reactivate it.

- **Previous business day:** the last calendar day in `BUSINESS_TIMEZONE` that ended before the
  scheduled time, or before the moment of a manual run.
- **Logged in:** at least one session started during that day. Staff who did not log in are not
  checked; seven days without a login lead to removal instead.
- **Activity** is the time between a session's login and its last refresh, the span in which the
  server saw it in use, clipped to the day. A session that began the evening before counts from
  midnight. Sessions open at the same time are merged, so two tabs do not double the time.
- **Boundary:** exactly 10 minutes is enough; one microsecond less is not.
- **Changed since:** a user who was created, reactivated or given a new role since the day began is
  skipped, so the job never overrides an admin's decision with activity from before it.
- **The primary admin** is never deactivated: the query only selects staff, and a check constraint
  forbids it.
- **History is kept:** nothing is deleted. Sessions stay (revoked as `user_deactivated`), and so do
  attendance and role history. Each run stores the day it checked and how many staff it deactivated,
  and logs the IDs of the deactivated users.

### Old sessions

The same process deletes sessions `SESSION_RETENTION_DAYS` (default 30) after they expired, in batches
of `CLEANUP_BATCH_SIZE`, along with ended login-throttle windows. Attendance and customer logins keep
their data and only lose the link to the session. The retention must not be shorter than
`INACTIVE_USER_THRESHOLD_DAYS`, because the last refresh of a session counts as activity.

### Scheduling

The job is a separate process, so API workers never run it. `schedule` acts at `CLEANUP_TIME_UTC`
(default 02:00) and every `CLEANUP_INTERVAL_HOURS` (default 24). A time missed while no scheduler was
up is caught up at the next start. An external scheduler such as cron can call `run` instead.

- **One execution per scheduled time:** any number of schedulers may run. Each scheduled time is a
  unique row in `cleanup_runs`, and a PostgreSQL advisory lock prevents overlapping runs; it is
  released automatically if the process dies, and another attempt then takes over.
- **Bounded batches:** `CLEANUP_BATCH_SIZE` users (default 500) per transaction, found through an
  index. After a failure the finished batches stay, the current one is rolled back, and the scheduler
  tries again after `CLEANUP_RETRY_SECONDS`.
- **A user who becomes active is kept:** a login locks the user row. The cleanup skips locked rows and
  re-checks a row that changed; a login that arrives after the removal is refused.
- **Repeatable:** removed and deactivated users are never selected again, so running it twice changes
  nothing. A manual run can be repeated at any time; only scheduled times are limited to one run.
- **Audit:** every run is stored with its status, cut-off, checked day and counts, and logged as
  structured JSON with `trigger` set to `scheduled` or `manual`.

Existing accounts get a full seven days from the migration that introduces the cleanup.

## Database design

```mermaid
erDiagram
    roles ||--o{ users : "current role"
    users ||--o{ role_assignments : "role history"
    roles ||--o{ role_assignments : "assigned / previous role"
    users |o--o{ role_assignments : "assigned by"
    users ||--o{ auth_sessions : "logs in"
    users ||--o{ attendance : "attends"
    users ||--o{ customer_logins : "logs in (customer)"
    auth_sessions |o--o{ attendance : "qualifying session"
    auth_sessions |o--o{ customer_logins : "login session"

    roles {
        smallint id PK
        varchar name UK
        varchar description
        timestamptz created_at
    }
    users {
        uuid id PK
        varchar email "lower-case, unique among existing users"
        varchar password_hash
        varchar full_name
        smallint role_id FK
        boolean is_active
        boolean is_primary_admin "at most one"
        smallint failed_login_attempts
        timestamptz locked_until
        timestamptz last_login_at
        timestamptz activated_at "creation or last reactivation"
        timestamptz deleted_at "null while the account exists"
        timestamptz created_at
        timestamptz updated_at
    }
    role_assignments {
        bigint id PK
        uuid user_id FK
        smallint role_id FK
        smallint previous_role_id FK "nullable"
        uuid assigned_by_id FK "nullable = system"
        timestamptz assigned_at
        timestamptz deactivated_at "null = active, one per user"
    }
    auth_sessions {
        uuid id PK
        uuid user_id FK
        uuid refresh_token_jti
        uuid previous_refresh_token_jti
        timestamptz created_at
        timestamptz last_refreshed_at
        timestamptz expires_at "idle expiry"
        timestamptz absolute_expires_at
        timestamptz revoked_at
        varchar revoked_reason
        varchar user_agent
        inet ip_address
    }
    attendance {
        bigint id PK
        uuid user_id FK
        date attendance_date "business day, UK with user_id"
        uuid session_id FK "nullable"
        timestamptz marked_at
    }
    customer_logins {
        bigint id PK
        uuid user_id FK
        timestamptz logged_in_at
        date login_date "business day"
        boolean is_first_login "unique per user when true"
        uuid session_id FK "nullable"
    }
    login_throttles {
        inet client PK "IPv6 addresses by /64 network"
        timestamptz window_started_at
        integer failures
    }
    cleanup_runs {
        bigint id PK
        timestamptz scheduled_for UK "null for manual runs"
        varchar status "running, completed, failed"
        timestamptz inactive_since
        integer removed_users
        date activity_date "business day checked for low activity"
        integer deactivated_staff
        timestamptz started_at
        timestamptz finished_at
        varchar error_type
    }
```

Key decisions:

- **Current role plus history.** `users.role_id` holds the current role for a single indexed lookup
  on each request. `role_assignments` is an append-only log (previous role, new role, actor,
  timestamp) written in the same transaction as every role change.
- **One active role.** A partial unique index allows a single `role_assignments` row without
  `deactivated_at` per user, so role periods cannot overlap.
- **Primary admin.** A check constraint keeps it active and in the admin role, and a partial unique
  index allows only one, whatever the application does.
- **Removed users stay as rows.** `deleted_at` marks them, emails are unique among existing accounts
  only (partial index), and a check constraint keeps a removed account inactive.
- **History is preserved.** Foreign keys from history tables (`role_assignments`, `attendance`,
  `customer_logins`) use `ON DELETE RESTRICT`. Sessions are operational data and cascade with
  their user; history rows keep their data with `session_id` set to `NULL` when a session is purged.
- **Duplicates are impossible, not just unlikely.** `UNIQUE (user_id, attendance_date)`
  lets concurrent instances insert with `ON CONFLICT DO NOTHING`. A partial unique
  index allows exactly one `is_first_login` row per customer.
- **Covering index for statistics.** The `customer_logins` index on `(login_date, user_id)` includes
  `is_first_login`, so reports read only the index entries of the requested days.
- **Indexes follow query patterns:** active sessions per user (partial index on
  `revoked_at IS NULL`), deletion of old sessions (`expires_at`, and references to a session), daily statistics (`attendance_date`,
  `login_date`), inactive-user cleanup (latest sign-in, and last refresh per user), logins of a day for
  the low-activity check (`created_at`) and per-user role history.
- **Integrity in the database.** Check constraints enforce lower-case emails, non-blank names,
  consistent revocation fields, valid revocation reasons and idle expiry within absolute expiry.
- All timestamps are `TIMESTAMPTZ` and every connection runs with `timezone = UTC`.

## Testing and quality checks

Frontend:

```bash
cd frontend
npm run lint
npm test
npm run build
```

Backend integration tests need an empty PostgreSQL database; the suite builds the schema through the
Alembic migrations and verifies that the models and migrations do not drift:

```bash
createdb erp_test
export TEST_DATABASE_URL=postgresql+asyncpg://postgres:postgres@localhost:5432/erp_test
pytest --cov
```

```bash
ruff check .
ruff format --check .
mypy app tests
```

End-to-end tests drive a real browser against the real API and database, for all three roles. Time is
simulated: the browser clock is moved forward and timestamps in the database are moved back. The
database name must end in `_e2e`, because the suite deletes data. Run them with the Python virtual
environment active:

```bash
createdb erp_e2e
cd frontend
npx playwright install chromium
npm run test:e2e     # E2E_DATABASE_URL overrides postgresql://postgres:postgres@localhost:5432/erp_e2e
```

They cover user creation, role changes, attendance, statistics, session expiry, several tabs, the
cleanup, keyboard use, WCAG 2.1 AA rules (axe) and layouts of 1280 and 360 pixels.

GitHub Actions runs every check above on each pull request.

### Load testing

`scripts/load_test.py` fires concurrent requests at a running server and reports throughput and
latency percentiles. Run it against a local or staging instance only:

```bash
python scripts/load_test.py --base-url http://127.0.0.1:8000 \
    --email admin@example.com --password '<admin password>' --concurrency 50 --requests 3000
```

**Environment:** a development laptop (Intel i7-10510U, 4 cores, 16 GB, Windows 11) running one Uvicorn
worker, PostgreSQL 18 and the load generator together. **Dataset:** 50,500 users, 303,000 sessions,
1,000,000 customer logins, 128,000 attendance records. **Concurrency:** 50 clients. Second of two
consecutive runs, production Argon2 settings:

| Operation | Requests | Throughput | Mean | p95 | Errors |
| --- | --- | --- | --- | --- | --- |
| Log in | 100 | 14 req/s | 2.7 s | 3.6 s | 0% |
| Authenticated request (`/auth/me`) | 600 | 95 req/s | 497 ms | 1.5 s | 0% |
| Refresh a token | 100 | 109 req/s | 403 ms | 739 ms | 0% |
| List and search users | 300 | 87 req/s | 531 ms | 1.4 s | 0% |
| List attendance | 300 | 99 req/s | 464 ms | 1.3 s | 0% |
| Customer statistics (30 days) | 300 | 56 req/s | 822 ms | 2.2 s | 0% |
| Readiness probe | 600 | 97 req/s | 493 ms | 1.5 s | 0% |

- **The bottleneck is the machine, not the queries.** The readiness probe, which only runs `SELECT 1`, is
  as slow as an authenticated request: 50 clients queue for one worker that shares the CPU with
  everything else. Results varied by up to about 40% between runs.
- **Logins are limited on purpose:** Argon2id (64 MiB, 3 iterations), at most four hashes at a time per
  process.
- **Database:** the session check on each request takes about 0.1 ms, and the 30-day customer report
  (82,000 logins) about 40 ms through an index-only scan. A full year (1,000,000 logins) takes about 1 s.
- **Connection pool:** at most 20 connections were open, which is the configured limit
  (`DB_POOL_SIZE` + `DB_MAX_OVERFLOW`), and 2 were busy on average. No request timed out waiting for one.
- **Memory:** 84 MB at start, 361 MB while hashing four passwords, 100 MB and 99 MB after the first and
  second run, so nothing accumulates.
- **Cleanup:** removing 10,000 users took 3.1 seconds in 20 batches; repeating the run took 31 ms and
  changed nothing. With 10,000 staff and 300,000 sessions, checking the 3,298 staff who logged in the
  previous day and deactivating 440 of them took 0.6 seconds; the query itself took 72 ms.

These figures describe one machine and are not a capacity claim. Scale by running more workers or
instances behind a load balancer.

## Known limitations

- The low-activity check can count up to 2 minutes less than a person actually spent, because the page
  reports activity at most every 2 minutes. It never counts more.
- An unattended page signs out 8 to 10 minutes after the last interaction, because activity is reported
  to the server at most every 2 minutes.
- Attendance shows that a session stayed active, not that somebody was working.
- Someone who knows an email address can lock that account for `ACCOUNT_LOCKOUT_SECONDS` by failing to
  log in on purpose.
- Users cannot change or reset their password, and a removed account cannot be restored through the API.
