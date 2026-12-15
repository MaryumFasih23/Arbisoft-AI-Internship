# Messenger

A two-person messenger built for week 2 of the Arbisoft AI Internship. Pick Maryum or Ayesha, and the same conversation opens from that person's point of view: your messages sit on the right, theirs on the left. You can send, edit and delete your own messages, and everything persists across profile switches and page refreshes.

## Features

- Profile selection with illustrated avatars, no login needed
- One shared conversation, mirrored for each user
- Send, edit and delete your own messages, with inline confirmation for deletes
- Timestamps, day dividers, "Edited" labels and grouped consecutive messages
- Empty, loading and error states, with retry and a dismissible banner for failed actions
- Blocks empty and whitespace-only messages; Enter sends, Shift+Enter adds a line
- Scrolls to the newest message on load and after sending
- Responsive layout, keyboard accessible, respects reduced-motion settings

## Tech stack

| Area         | Choice                                                        |
| ------------ | ------------------------------------------------------------- |
| UI           | React 19, TypeScript, plain CSS                               |
| Build        | Vite                                                          |
| State        | Redux Toolkit, React Redux                                    |
| Routing      | React Router (hash routing for GitHub Pages)                  |
| Mock backend | JSON Server, with a localStorage adapter for static hosting   |
| HTTP         | Fetch API (no Axios; see [NOTES.md](NOTES.md#fetch-or-axios)) |
| Testing      | Vitest, React Testing Library, user-event, CSV reporter       |
| Quality      | ESLint, Prettier, TypeScript, GitHub Actions                  |

## Getting started

Requires Node.js 22 or later.

```bash
cd week-02-frontend
npm install

# Terminal 1: mock REST API on http://localhost:3001
npm run server

# Terminal 2: app on http://localhost:5173 (or the next free port)
npm run dev
```

In development the app reads `VITE_API_URL` from `.env.development` and talks to JSON Server. JSON Server writes changes back to `db.json`; run `git checkout db.json` to reset the seed conversation.

Without `VITE_API_URL` (for example the production build), the app switches to a localStorage demo adapter, seeded from `db.json`. The profile screen says when demo mode is active.

## Scripts

| Command                           | What it does                                   |
| --------------------------------- | ---------------------------------------------- |
| `npm run dev`                     | Start the Vite dev server                      |
| `npm run server`                  | Start JSON Server on port 3001                 |
| `npm run build`                   | Type-check and build to `dist/`                |
| `npm run preview`                 | Serve the production build                     |
| `npm run lint`                    | Run ESLint                                     |
| `npm run format` / `format:check` | Format with Prettier, or check formatting      |
| `npm run typecheck`               | Run the TypeScript compiler                    |
| `npm test`                        | Run all tests once                             |
| `npm run test:report`             | Run tests and write `test-results/results.csv` |

## REST API

| Method | Endpoint        | Used for                 |
| ------ | --------------- | ------------------------ |
| GET    | `/users`        | Load the two profiles    |
| GET    | `/messages`     | Load the conversation    |
| POST   | `/messages`     | Send a message           |
| PATCH  | `/messages/:id` | Edit a message's content |
| DELETE | `/messages/:id` | Delete a message         |

## Project structure

```text
week-02-frontend/
├── db.json                 Seed data for JSON Server and the demo adapter
├── docs/diagrams.md        ER and architecture diagrams
├── public/avatars/         SVG avatars for Maryum and Ayesha
├── src/
│   ├── api/                MessengerApi contract, Fetch client, localStorage adapter
│   ├── components/         Shared UI: Avatar, Loader, ErrorState
│   ├── features/
│   │   ├── messages/       messagesSlice and chat components
│   │   └── users/          usersSlice
│   ├── pages/              ProfilePage and ChatPage
│   ├── store/              Store setup and typed hooks
│   ├── test/               Test setup and render helper
│   ├── utils/              Date formatting
│   ├── types.ts            User and Message types
│   ├── App.tsx             Routes
│   └── main.tsx            Entry point
└── test-results/           CSV test report
```

The diagrams in [docs/diagrams.md](docs/diagrams.md) show the data model and how data flows through the app.

## Testing

43 tests across 8 files cover the API clients, reducers, thunks, selectors, both users' views, every CRUD action, validation, loading and error states, and a full two-user workflow that ends with a simulated page refresh. Components are tested through the real store and the localStorage adapter, with API failures mocked per test.

```bash
npm test
npm run test:report   # writes test-results/results.csv
```

## Deployment

The app is deployed to GitHub Pages by `.github/workflows/deploy-week-02.yml` whenever `week-02-frontend` changes on `feature/messenger-app` (or when the workflow is run manually).

Live demo: https://maryumfasih23.github.io/Arbisoft-AI-Internship/

- `base: './'` in `vite.config.ts` makes asset paths relative, so the build works under the repository sub-path.
- Hash routing (`/#/chat/maryum`) means refreshing any page still loads `index.html`.
- Pages cannot run JSON Server, so the deployed app uses the localStorage adapter: each visitor's messages are saved in their own browser.
- To use a hosted backend instead, set `VITE_API_URL` for the build step.

## Known limitations

- Messages are not synced live between two open tabs; a refresh picks up changes.
- In demo mode each browser keeps its own copy of the conversation.
- GET `/messages` returns every message, which is fine for two users; a real backend would filter by conversation and paginate.
