# Development notes

Notes I kept while building the Messenger app: what was built in which order, the decisions behind it, problems I hit, and the React and Redux concepts explained with this codebase as the example.

## Build log

Each step was a separate `task/*` branch merged into `feature/messenger-app`.

1. **messenger-setup**: Vite + React + TypeScript, ESLint and Prettier copied from week 1, LF line endings.
2. **message-schema**: `User` and `Message` types, seed `db.json`, ER diagram.
3. **json-server-setup**: JSON Server on port 3001 and `.env.development` pointing at it.
4. **api-integration**: `MessengerApi` contract, a Fetch client and a localStorage adapter.
5. **redux-setup**: store, users and messages slices, thunks, selectors, Provider and router.
6. **profile-selection**: SVG avatars, design tokens, shared components, profile page.
7. **chat-layout**: chat page, header, message list and bubble.
8. **message-alignment**: own messages on the right, day dividers, auto-scroll.
9. **send-messages**: composer with validation and keyboard shortcuts.
10. **edit-delete-messages**: inline editor and delete confirmation.
11. **error-handling**: banner for failed actions, retry for failed loads.
12. **testing**: Vitest setup, 43 tests and a CSV report.
13. **ui-refinement**: demo-mode label, page titles, message grouping, clearer 404s.
14. **ci-setup**: GitHub Actions running lint, format, typecheck, tests and build.
15. **documentation**: README, these notes and diagrams.

## Key decisions

### Fetch or Axios

I used **Fetch**. Axios adds automatic JSON parsing, interceptors, request timeouts and throwing on non-2xx responses. This app makes five simple requests, so the only things I needed were JSON parsing and an error on bad status codes. That is about fifteen lines in `request()` in `httpApi.ts`. Fetch is built into browsers and Node, takes `AbortSignal` for cancellation, and adds nothing to the bundle. Axios would make sense with many endpoints, shared auth headers, interceptors for token refresh, or upload progress events.

### Why the API sits behind an interface

`MessengerApi` in `src/api/messengerApi.ts` lists the five operations. Two classes of code implement it:

- `httpApi`: real HTTP to JSON Server, or later to any REST backend with the same routes.
- `localApi`: stores messages in `localStorage`, for GitHub Pages where no server can run.

The store gets the API through thunk middleware (`extraArgument`), so reducers and components never import a specific adapter. Changing backends means writing one new adapter. Tests pass their own `localApi` with known data, and spy on its methods to simulate failures.

### Single source of truth

- **Who is chatting** lives in the URL (`/chat/maryum`), not in Redux. Refreshing keeps the profile and the back button works, with nothing to keep in sync.
- **The partner** is derived as "the user who is not me" (`selectPartnerOf`).
- **Messages** are stored once, normalised by id. Each user's view is the same data with a different `isOwn` check, so switching profiles needs no new request.
- **"Edited"** is derived from `updatedAt` existing, not stored as a flag.
- **Drafts and edit mode** are local `useState`. No other component needs them, so putting them in Redux would only add actions.

### Pessimistic updates

The UI changes only after the server confirms. With a local server, the wait is unnoticeable, and the UI never shows a message the server rejected. If sending fails, the draft stays in the box and an error banner appears. Optimistic updates would feel faster on a slow network but need rollback logic.

### Hash routing and relative base

GitHub Pages serves static files only. With browser routing, refreshing `/chat/maryum` asks the server for a file that doesn't exist and returns 404. Hash routing (`/#/chat/maryum`) always loads `index.html`. `base: './'` makes asset URLs relative, so the build works under any repository sub-path.

### Things I left out on purpose

- No authentication: profile selection is the requirement.
- No live sync between tabs: it would need WebSockets or polling.
- No `React.memo`, virtualisation or pagination: with two users and a handful of messages, they would add code without a measurable gain.

## Challenges and fixes

- **StrictMode double effects.** In development React mounts, unmounts and remounts each component, so `fetchMessages` is dispatched twice and the first one is aborted. If the aborted request set `status = 'failed'`, the page would flash an error. The `rejected` reducer checks `action.meta.aborted` and resets to `idle` instead, and the second request finishes normally.
- **Duplicate requests.** Switching profiles remounts `ChatPage`. The thunk's `condition` skips the request when messages are already loaded.
- **Stray install.** My first `npm install` ran before `package.json` existed in the project folder, so npm used a `package.json` higher up the tree. I removed the packages it added and reinstalled in the project.
- **File encoding.** A script I used for an edit saved `ChatPage.tsx` in the Windows default encoding instead of UTF-8, and Vite refused to build it. Tests still passed, which is why the CI build step matters. Fixed by re-saving it as UTF-8.
- **Lint failure hidden by a pipe.** `npm run lint | tail` reported success because the exit code came from `tail`. I now run checks without piping their output.
- **Line endings.** `.gitattributes` forces LF so Prettier checks pass on Windows and in CI.
- **json-server v1.** It generates short string ids, and its 404 body is not useful to show users. `httpApi` turns a 404 into "This message no longer exists."

## Assistance used

I built this with Claude Code (an AI coding assistant) as a pair programmer. It helped plan the task breakdown, generate code and tests, check layouts with screenshots, and draft documentation. Every change was reviewed and checked with linting, type checks, tests and a production build before it was merged.

## How React works, using this app

### Rendering and the virtual DOM

A component is a function that returns a description of the UI. `MessageBubble` returns objects like `{ type: 'li', props: { className: 'message message--own', children: [...] } }`. These React elements are the "virtual DOM": cheap JavaScript objects, not real DOM nodes.

React keeps a tree of **fibers**, one per component instance. Each fiber holds that component's state, hooks and the last rendered output. When state changes, React calls the component function again to get a new element tree.

### Render phase and commit phase

1. **Render phase:** React calls component functions and compares the new elements to the previous ones. It is pure calculation with no DOM changes, so React can pause it, restart it, or throw it away. StrictMode calls components twice in development to catch impure code.
2. **Commit phase:** React applies the differences to the real DOM in one batch, attaches refs, then runs effects. `useLayoutEffect` runs before the browser paints; `useEffect` runs after.

When I send "Coffee?", the `sendMessage.fulfilled` action updates the store and `MessageList` re-renders. In the commit phase React inserts one `<li>`, and then the effect in `MessageList` scrolls to the bottom.

### Reconciliation and keys

Reconciliation is the diffing step. React compares element types at each position: same type means update the existing DOM node's attributes, different type means destroy it and create a new one. For lists it matches children by `key`. `MessageList` uses `message.id` as the key, so when a message is deleted from the middle, React removes exactly that `<li>` and keeps the others, including their local state (such as one that is in edit mode). Using the array index as the key would shift every later message into the wrong state.

### How the real DOM gets updated

React DOM only touches what changed. Editing a message to "Hello again" updates one text node and adds the " · Edited" span. The rest of the page keeps its DOM nodes, focus and scroll position. That is why the textarea in the composer keeps focus while messages appear above it.

### State snapshots

State is fixed for the duration of a render. In `MessageComposer`, `text` inside `sendDraft` is the value from the render in which the user pressed Enter. Calling `setText('')` does not change `text` in the running function; it schedules a new render where `text` is `''`. This is also why the draft is sent with the value the user saw.

### Batching

React groups state updates made in the same event or task into one re-render. In `sendDraft`, `setIsSending(false)` and `setText('')` run back to back after the `await` and cause a single render, not two. Since React 18 this applies to promises and timeouts as well, not just click handlers.

### When components re-render

A component re-renders when its own state changes, its parent re-renders, or a context or store value it subscribes to changes. With React Redux, `useAppSelector` compares the selected value with `===` after every dispatch and re-renders only when it differs. `selectConversation` is memoised with `createSelector`, so it returns the same array reference unless the messages actually changed. Without that, `filter` would return a new array on every dispatch and `MessageList` would re-render for unrelated actions such as dismissing an error.

### Lifecycle and hooks

Function components have three lifecycle moments: mount, update, unmount. They are expressed through effects:

- `App`: `useEffect(() => { const request = dispatch(fetchUsers()); return () => request.abort() }, [dispatch])` runs on mount and its cleanup runs on unmount. Mount, fetch, cancel on unmount.
- `ChatPage` does the same for messages and clears the error banner on unmount.
- `MessageList`: an effect depending on `messages.length` scrolls only when the count grows, not on edits.

Hooks used here:

| Hook                                | Where                      | Why                                                                                     |
| ----------------------------------- | -------------------------- | --------------------------------------------------------------------------------------- |
| `useState`                          | Composer, editor, bubble   | Draft text, sending flag, view/edit/confirm mode                                        |
| `useEffect`                         | App, ChatPage, MessageList | Fetching, cancelling, scrolling after commit                                            |
| `useRef`                            | MessageList, Composer      | Scroll container, previous count, focusing the input; changing a ref does not re-render |
| `useParams`                         | ChatPage                   | Read `userId` from the URL                                                              |
| `useAppSelector` / `useAppDispatch` | Pages and components       | Read from and write to the store                                                        |

Hooks must be called in the same order on every render because React stores them by position in a list on the fiber. That is why `MessageList` declares all its hooks before choosing which state to show.

## Redux

### Why Redux here

Users and messages are needed by several components on different routes, and survive profile switches without a refetch. Loading status, errors and CRUD results need one place to live. Redux gives a single store, predictable updates through pure reducers, and DevTools to inspect every change.

### Redux or Context

Context passes a value down the tree. Every consumer re-renders when the value changes, and there is no built-in pattern for async work, middleware or devtools. It fits rarely-changing values such as a theme. Redux subscriptions are per selector, so a component re-renders only when the slice of state it reads changes. Thunks, middleware and DevTools come built in. For an app this size Context with `useReducer` would also work; Redux was chosen because the assignment is about learning it, and the structure scales when features are added.

### Unidirectional data flow: one message, end to end

1. The user presses Enter in `MessageComposer`.
2. The component dispatches `sendMessage({ senderId, receiverId, content })`.
3. The thunk middleware sees a function, not a plain action, and runs it with `api` as an extra argument.
4. The thunk dispatches `messages/sendMessage/pending`, then calls `api.createMessage`, which POSTs to `/messages`.
5. On success it dispatches `messages/sendMessage/fulfilled` with the saved message.
6. `messagesSlice`'s reducer adds it with `messagesAdapter.addOne`.
7. The store notifies subscribers; `selectConversation` returns a new array.
8. `MessageList` re-renders, React commits one new `<li>`, and the effect scrolls down.

Data never flows back up: components read state through selectors and change it only by dispatching actions.

### Actions, dispatch, reducers, selectors

- **Action:** a plain object describing what happened, such as `{ type: 'messages/actionErrorDismissed' }`. `createSlice` generates action creators; `createAsyncThunk` generates `pending`, `fulfilled` and `rejected`.
- **Dispatch:** the only way to change state. `store.dispatch(action)` passes the action through middleware, then to the root reducer.
- **Reducer:** `(state, action) => newState`, pure and synchronous. `messagesReducer` handles loading, adding, editing and removing messages.
- **Selector:** a function that reads from state, such as `selectActionError` or the memoised `selectConversation`.

### Middleware

Middleware sits between `dispatch` and the reducers. `configureStore` adds three by default:

- **thunk:** lets thunks (functions) be dispatched; I configure it with `extraArgument: api`.
- **immutability check** (development only): throws if state is mutated outside a reducer.
- **serializability check** (development only): warns if non-serializable values such as Dates go into state, which is why timestamps are ISO strings.

### Immer: traditional versus Redux Toolkit updates

Without RTK, editing a message immutably looks like:

```ts
return {
  ...state,
  entities: {
    ...state.entities,
    [message.id]: { ...state.entities[message.id], ...message },
  },
}
```

With RTK, reducers are wrapped in Immer, so I can write `state.actionError = null` or call `messagesAdapter.upsertOne(state, message)`. Immer gives the reducer a draft proxy, records the changes, and produces a new object that shares every unchanged part with the old one. The result is still immutable, and the slice tests check that the previous state is not changed.

### Redux DevTools and state snapshots

`configureStore` connects to the Redux DevTools browser extension automatically. Each dispatched action appears in a list with the state before and after. Because reducers never mutate, each state is a complete snapshot, so you can jump back to before a message was deleted (time travel) or export the log to reproduce a bug.

### Normalised state with createEntityAdapter

Messages are stored as `{ ids: ['m1', 'm2'], entities: { m1: {...}, m2: {...} } }`. Looking up, updating or deleting by id is O(1) on `entities`, and `sortComparer` keeps `ids` ordered by `createdAt`.

## HTTP, REST and JSON Server

**REST** models data as resources at URLs (`/messages`, `/messages/m1`) and uses HTTP methods as verbs. The CRUD operations map to:

| CRUD   | Method | Here                         | Success status              |
| ------ | ------ | ---------------------------- | --------------------------- |
| Create | POST   | Send a message               | 201 Created                 |
| Read   | GET    | Load users and messages      | 200 OK                      |
| Update | PATCH  | Edit content and `updatedAt` | 200 OK                      |
| Delete | DELETE | Delete a message             | 200 OK (204 is also common) |

PATCH sends only the changed fields; PUT would replace the whole message. Error statuses the app handles: 404 Not Found (editing a message that was already deleted), 500 Internal Server Error, and network failures where there is no status at all because the server never answered.

**JSON Server** turns `db.json` into a REST API with no code, so the frontend can be built against real HTTP before a backend exists. Alternatives: MSW (intercepts requests in the browser, good for tests), Mirage, or a small Express server.

## Asynchronous JavaScript

`fetch` returns a Promise. `async/await` pauses the function without blocking the main thread, so the UI stays responsive while a request is in flight. `createAsyncThunk` wraps the promise and dispatches pending, fulfilled or rejected actions. Cancellation uses `AbortController`: RTK creates one per thunk call and passes its `signal` to `fetch`, and the effect cleanup calls `request.abort()` when the page unmounts.

## Memory and garbage collection

JavaScript frees objects that are no longer reachable. Things that keep objects reachable by mistake are the usual leaks: event listeners, intervals and in-flight requests that outlive the component. Here effects return cleanups that abort requests, and no global listeners or timers are created. When a message is deleted, `removeOne` drops it from `entities`; once no render holds the old state, it is collected. Immer's structural sharing means a new state copies only the changed path, not the whole tree.

## Time and space complexity

With _n_ messages:

| Operation                           | Cost                                              |
| ----------------------------------- | ------------------------------------------------- |
| Edit, delete in the reducer         | O(1) lookup by id, plus O(n) to rebuild `ids`     |
| Add in the reducer                  | O(n log n) at most, as the adapter re-sorts `ids` |
| `selectConversation`                | O(n) filter, run only when messages change        |
| Rendering the list                  | O(n) elements; reconciliation by key is O(n)      |
| `selectPartnerOf`, `selectUserById` | O(u) with u = 2 users                             |
| Storage                             | O(n) in the store and in `localStorage`           |

All of these are linear or better, which is fine for a conversation. With thousands of messages, the next steps would be pagination from the API and list virtualisation.

## Testing

- **Unit tests** check one piece in isolation: `messagesSlice.test.ts` calls the reducer with actions directly; `httpApi.test.ts` mocks `fetch` and checks URLs, methods, bodies and error messages.
- **Integration tests** render the real app with the real store and the localStorage adapter, then act like a user with `user-event`: `ChatPage.test.tsx` covers alignment for both users, sending, validation, editing, deleting, and loading and error states. `App.test.tsx` runs the whole flow: Maryum sends, switches to Ayesha, Ayesha replies, then the app is re-rendered from scratch to simulate a refresh.
- Tests find elements by role and label (`getByRole('button', { name: 'Send message' })`), like a user or screen reader would, so they survive markup refactors.
- Each test gets a fresh store and an empty `localStorage`, so they are independent and deterministic.
- `npm run test:report` writes `test-results/results.csv` with the file, test name, status and duration of every test.

## Scalability

What would change as the app grows:

- **More users and chats:** add a `conversations` resource and `conversationId` on messages; routes become `/chat/:conversationId`.
- **Real backend:** write an adapter for the same `MessengerApi` contract; components and slices stay the same.
- **Live updates:** a WebSocket listener that dispatches the same `fulfilled`-style actions when other users send.
- **Server caching:** RTK Query could replace the hand-written thunks with automatic caching and refetching.
- **Large histories:** cursor pagination in the API and a virtualised list.
