# TaskFlow

A small task manager built for Week 1 of the Arbisoft AI Internship. It is a single-page React app for creating, filtering, completing and deleting tasks, with a dashboard that summarises them. It is meant to grow a REST backend in Week 2 and authentication in Week 3.

## Features

- Dashboard with total, pending and completed counts
- Task list with an All / Pending / Completed filter kept in the URL (`/tasks?status=pending`)
- Mark tasks as completed and delete them
- Task form with title, description, priority and an optional due date, validated on the client
- Initial tasks loaded from the DummyJSON API, with loading, error (with retry) and empty states
- Shared layout, navigation and a 404 page for unknown routes
- Keyboard-friendly, labelled form fields with errors announced to screen readers

## Tech stack

| Tool                                   | Why                                                                        |
| -------------------------------------- | -------------------------------------------------------------------------- |
| React 19 + TypeScript                  | Component model plus type safety for the task model and props              |
| Vite                                   | Fast dev server and build with almost no configuration                     |
| React Router                           | Client-side routing with a shared layout through nested routes             |
| React Context                          | Enough for one shared task list; no need for a state library at this size  |
| Fetch API                              | Built into the browser, so no HTTP client dependency                       |
| Plain CSS                              | A handful of styles does not justify a UI framework                        |
| ESLint + Prettier                      | Linting and consistent formatting; `eslint-config-prettier` avoids clashes |
| Vitest + React Testing Library + jsdom | Shares Vite's config and tests components the way a user uses them         |

## Project structure

```
src/
  api/tasks.ts            HTTP calls and mapping API data to the Task model
  components/             Layout, TaskForm, TaskItem, LoadStatus
  context/
    tasks.ts              Task context and the useTasks hook
    TaskProvider.tsx      Task state, initial fetch and task actions
  pages/                  Dashboard, Tasks, NewTask, NotFound
  utils/validate.ts       Task validation rules
  test/setup.ts           Test environment setup
  types.ts                Task, TaskInput and Priority types
  App.tsx                 Route definitions
  main.tsx                Entry point
```

Tests sit next to the code they cover (`*.test.ts(x)`). `csv-reporter.ts` in the project root writes the CSV test report.

## Getting started

Requires Node.js 22.13 or newer (CI uses Node 22).

```bash
cd week-01-frontend
npm install
npm run dev
```

Then open http://localhost:5173.

## Scripts

| Command                | Description                          |
| ---------------------- | ------------------------------------ |
| `npm run dev`          | Start the dev server                 |
| `npm run build`        | Type-check and build for production  |
| `npm run preview`      | Serve the production build           |
| `npm run typecheck`    | Run the TypeScript compiler only     |
| `npm run lint`         | Run ESLint                           |
| `npm run format`       | Format all files with Prettier       |
| `npm run format:check` | Check formatting without changing it |
| `npm test`             | Run the tests once                   |
| `npm run test:watch`   | Run the tests in watch mode          |

## Testing

```bash
npm test
```

There are 17 tests. They cover the validation rules and their limits, the API request and its error handling, form validation and submission, rendering and actions of a single task, and the full app with a mocked `fetch`: loading and filtering tasks, a failed request with retry, the empty state, the 404 page, and creating, completing and deleting a task while the dashboard counts stay in sync.

`npm run test:report` also writes the results to `test-results/results.csv` (file, test name, status and duration), which opens in Excel or Google Sheets.

GitHub Actions runs lint, the format check, the tests and the build on every push and pull request that touches this folder.

## Limitations

- DummyJSON is a mock API and does not save anything. Created, completed and deleted tasks live in memory and are lost on reload.
- Only the first 10 todos are fetched. They have no description, priority or due date, so they get an empty description and medium priority.
- No editing of existing tasks, no authentication and no persistence.

## Backend integration

All HTTP code is in `src/api/tasks.ts`, and components only talk to the `useTasks` hook. Moving to the Week 2 backend should mean:

1. Pointing `BASE_URL` at the new API (ideally through a `VITE_API_URL` environment variable).
2. Adding `createTask`, `updateTask` and `deleteTask` functions next to `getTasks`.
3. Calling them from the actions in `TaskProvider` and updating state from the responses.

`validateTask` is a plain function, so the same rules can be shared with or mirrored on the server.
