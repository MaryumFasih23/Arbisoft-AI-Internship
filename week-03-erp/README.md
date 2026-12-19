# Arbisoft ERP

Backend for a role-based ERP system (admin, staff, customer), built as a modular monolith with
FastAPI, PostgreSQL, SQLAlchemy 2.0 (async), Alembic and Pydantic.

## Tech stack

| Concern | Choice |
| --- | --- |
| Web framework | FastAPI on Uvicorn (ASGI) |
| Database | PostgreSQL 15+ via asyncpg |
| ORM and migrations | SQLAlchemy 2.0 (async) and Alembic |
| Configuration | pydantic-settings, validated at startup |
| Quality | Ruff (lint and format), mypy (strict), pytest |

## Project structure

```
app/
  api/          # HTTP layer: routers, request dependencies
  core/         # configuration, logging, middleware, error handling
  db/           # declarative base, engine, connection pool and session factory
  models/       # SQLAlchemy ORM models (one module per aggregate)
  schemas/      # Pydantic request and response models
  main.py       # application factory
migrations/     # Alembic migration scripts
tests/
  unit/         # fast tests without I/O
  integration/  # tests against a real PostgreSQL database
```

## Getting started

### Prerequisites

- Python 3.12+
- PostgreSQL 15+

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
or invalid. `.env` is git-ignored and must never be committed.

### Database migrations

```bash
alembic upgrade head                              # apply all migrations
alembic revision --autogenerate -m "describe change"  # create a migration, then review it
alembic downgrade -1                              # roll back the latest migration
```

The initial migration also seeds the `admin`, `staff` and `customer` roles.

### Running the API

```bash
uvicorn app.main:create_app --factory --reload
```

Interactive API docs are served at `http://localhost:8000/docs` outside production.

| Endpoint | Purpose |
| --- | --- |
| `GET /health/live` | Liveness: the process is serving requests (no dependencies checked) |
| `GET /health/ready` | Readiness: the database responds within the configured timeout |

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
        varchar email UK "lower-case enforced"
        varchar password_hash
        varchar full_name
        smallint role_id FK
        boolean is_active
        smallint failed_login_attempts
        timestamptz locked_until
        timestamptz last_login_at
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
        date attendance_date "UK with user_id"
        uuid session_id FK "nullable"
        timestamptz marked_at
    }
    customer_logins {
        bigint id PK
        uuid user_id FK
        date login_date "UK with user_id"
        boolean is_first_login "unique per user when true"
        uuid session_id FK "nullable"
        timestamptz first_logged_in_at
    }
```

Key decisions:

- **Current role plus history.** `users.role_id` holds the current role for a single indexed lookup
  on each request. `role_assignments` is an append-only log (previous role, new role, actor,
  timestamp) written in the same transaction as every role change.
- **History is preserved.** Foreign keys from history tables (`role_assignments`, `attendance`,
  `customer_logins`) use `ON DELETE RESTRICT`. Sessions are operational data and cascade with
  their user; history rows keep their data with `session_id` set to `NULL` when a session is purged.
- **Duplicates are impossible, not just unlikely.** `UNIQUE (user_id, attendance_date)` and
  `UNIQUE (user_id, login_date)` let concurrent instances insert with `ON CONFLICT DO NOTHING`.
  A partial unique index allows exactly one `is_first_login` row per customer.
- **Bounded growth.** `customer_logins` stores one row per customer per day rather than every
  login, so daily unique-customer counts are index range scans.
- **Indexes follow query patterns:** active sessions per user (partial index on
  `revoked_at IS NULL`), expired-session purge (`expires_at`), daily statistics (`attendance_date`,
  `login_date`), inactive-user cleanup (`last_login_at`) and per-user role history.
- **Integrity in the database.** Check constraints enforce lower-case emails, non-blank names,
  consistent revocation fields, valid revocation reasons and idle expiry within absolute expiry.
- All timestamps are `TIMESTAMPTZ` and every connection runs with `timezone = UTC`.

## Testing and quality checks

Integration tests need an empty PostgreSQL database; the suite builds the schema through the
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

GitHub Actions runs linting, type checking and the test suite on every pull request.
