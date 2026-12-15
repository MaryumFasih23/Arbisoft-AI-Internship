# Week 02 – Messenger Application

## 1. API Layer Integration

I want to keep the API implementation separate from the UI and state management.

The purpose of `messengerApi.ts` is to define a common API contract, while `httpApi.ts` handles HTTP requests and `localApi.ts` provides an alternative implementation for environments where JSON Server is unavailable.

Review these files and connect them through `api/index.ts` so that the appropriate implementation is selected based on the environment. The components and Redux slices should not need to know which implementation is being used.

Keep the return types consistent across both implementations and avoid duplicating logic unnecessarily.

## 2. Connecting Redux with the UI

The application has two separate Redux slices: `usersSlice.ts` for user-related state and `messagesSlice.ts` for message-related state.

Connect both slices through `store.ts` and use the typed hooks from `hooks.ts` in `ProfilePage.tsx` and `ChatPage.tsx`.

The selected user should be accessible throughout the application without passing it through multiple components as props. However, temporary UI state, such as the message currently being typed, should remain local to the relevant component.

Make sure there is no unnecessary duplication of state between Redux and React components.

## 3. Message Alignment and User Switching

The same conversation should be displayed differently depending on the currently selected user.

Instead of storing message alignment as part of the message data, derive it by comparing the sender ID with the active user ID.

When Maryum is selected, her messages should appear on the right and Ayesha's on the left. Switching to Ayesha should reverse the alignment without modifying the actual messages.

Check the existing implementation for redundant state or unnecessary API calls when switching profiles.

## 4. Connecting API Requests with Redux

Review how the API methods are being consumed within `usersSlice.ts` and `messagesSlice.ts`.

I want asynchronous operations to be handled at the state management level rather than placing API calls directly inside UI components.

Use the shared request status definitions from `status.ts` wherever appropriate. Connect the loading and failure states to the existing `Loader.tsx` and `ErrorState.tsx` components.

Ensure that a failed message submission does not incorrectly appear as a successful message and that the user's input is not unnecessarily lost.

## 5. Unit Testing

Review the existing business logic and help me write focused unit tests using Vitest.

Prioritize the following files:

- `usersSlice.ts`
- `messagesSlice.ts`
- `httpApi.ts`
- `localApi.ts`
- `formatDate.ts`

For the Redux slices, test state transitions, initial state, successful operations and rejected asynchronous requests.

For the API layer, mock external dependencies instead of making actual network requests. Include relevant edge cases, particularly failed requests and invalid or empty input.

Avoid testing implementation details or writing redundant tests just to increase coverage.

## 6. Component and Integration Testing

Use React Testing Library to test the application from the user's perspective.

Review `renderApp.tsx` and ensure it provides the necessary application context, including the Redux store and routing where required, without sharing mutable state between tests.

Cover the following user flows:

- Selecting a profile.
- Loading an existing conversation.
- Sending a valid message.
- Preventing empty or whitespace-only messages.
- Switching profiles and verifying message alignment.
- Handling loading and API failure states.

Prefer accessible queries over CSS selectors. Test observable behaviour rather than internal component state.

## 7. Test Result Reporting

I want a readable record of the test execution results in addition to the terminal output.

Review `csv-reporter.ts` and the Vitest configuration. Configure the reporter to capture the test suite, individual test name, execution status, duration and failure details where applicable.

Store the generated reports inside `test-results/`.

The reporter should remain independent of the application logic and should not interfere with the normal test execution process.

## 8. GitHub Pages Deployment

The application uses JSON Server during local development, but GitHub Pages only supports static hosting and cannot run the backend server.

Review the existing local and HTTP API implementations and configure the application so that:

- Development continues to use JSON Server.
- The deployed version uses the local API implementation.
- Both environments use the same interface.
- The frontend does not contain environment-specific conditional logic throughout its components.

Check the Vite base path, environment variables, asset references and routing configuration for deployment under a GitHub repository path.

Preserve the existing local development workflow and verify that the production build works independently of JSON Server.

## 9. Deployment Debugging

The application works locally, but I want to identify any differences that could cause it to fail after deployment.

Review the production build and check for incorrect asset paths, hardcoded localhost URLs, environment configuration issues and client-side routing problems.

Do not change the application architecture unnecessarily. Identify the root cause of each issue before implementing a fix.

Verify the deployed application by testing profile selection, message submission, user switching and page refresh behaviour.

## 10. Final Code Review

Review the Week 02 application for maintainability and separation of concerns.

Specifically check for:

- Unnecessary component re-renders.
- Duplicate or derived state stored in Redux.
- Repeated API logic.
- Incorrect TypeScript types or unnecessary use of `any`.
- Missing asynchronous error handling.
- Unused imports and dependencies.
- Inconsistent naming and formatting.

Keep the existing folder structure and functionality intact. Avoid introducing additional abstractions unless they solve an actual problem.

Explain the reason behind each significant suggested change so I can understand its impact before incorporating it.

## 11. Prompt Log

Make prompts.md with all the previous prompts and push it onto github.
