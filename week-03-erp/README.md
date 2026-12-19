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
  db/           # engine, connection pool and session factory
  schemas/      # Pydantic request and response models
  main.py       # application factory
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

### Running the API

```bash
uvicorn app.main:create_app --factory --reload
```

Interactive API docs are served at `http://localhost:8000/docs` outside production.

| Endpoint | Purpose |
| --- | --- |
| `GET /health/live` | Liveness: the process is serving requests (no dependencies checked) |
| `GET /health/ready` | Readiness: the database responds within the configured timeout |

## Testing and quality checks

Integration tests need an empty PostgreSQL database:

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
