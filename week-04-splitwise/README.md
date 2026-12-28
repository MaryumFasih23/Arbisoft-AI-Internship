# Shared Expense Management Platform

A web application for recording shared costs in a group and seeing who owes whom. It is the Week 4 project of the Arbisoft AI Internship and is inspired by Splitwise. The full scope is in the [project scope document](Splitwise_Project_Scope%20document.pdf).

## Stack

| Part     | Tools                                                               |
| -------- | ------------------------------------------------------------------- |
| Frontend | React, TypeScript, Vite, Tailwind CSS, React Router, TanStack Query |
| Backend  | Node.js, Express, TypeScript, Zod                                   |
| Quality  | ESLint, Prettier, Jest, Supertest, React Testing Library            |

## Structure

```
backend/
  src/config       Environment validation
  src/lib          Logger and error types
  src/middleware   Request logging and error handling
  src/modules      One folder per feature: routes, controller, service, schemas
  tests            Unit and integration tests
frontend/
  src/app          Routes and page shell
  src/components   Shared interface components
  src/features     One folder per feature
  src/lib          API client and query configuration
```

The frontend calls the API under `/api` on its own origin. Vite proxies those requests during development, and a reverse proxy does the same in production.

## Configuration

The backend validates its environment at startup and stops with a list of invalid variables. [backend/.env.example](backend/.env.example) describes each one.

## Errors

Every failed request returns the same shape. `fields` is present only for validation errors.

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "…", "fields": { "name": "…" } } }
```

## Checks

`npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test` and `npm run build` cover both workspaces. GitHub Actions runs them for every pull request.
