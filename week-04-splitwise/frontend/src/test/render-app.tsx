import { render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { routes } from '../app/routes';
import { setAccessToken } from '../lib/session';

export const session = {
  accessToken: 'access-token',
  user: {
    id: 'user-1',
    email: 'amna@example.com',
    displayName: 'Amna',
    createdAt: '2026-01-05T10:00:00.000Z',
  },
};

interface Reply {
  status?: number;
  body?: unknown;
}
type Handler = Reply | ((body: unknown) => Reply);
export type Api = Record<string, Handler>;

export const failure = (status: number, code: string, message: string, fields?: object): Reply => ({
  status,
  body: { error: { code, message, fields } },
});

export const loggedIn: Api = { 'POST /auth/refresh': { body: session } };
export const loggedOut: Api = {
  'POST /auth/refresh': failure(401, 'UNAUTHORIZED', 'Please log in.'),
};

// Answers requests from a list of endpoints, for example { 'GET /me': { body: user } }.
export function mockApi(api: Api) {
  const fetchMock = jest.fn((url: string, init: RequestInit = {}) => {
    const endpoint = `${init.method ?? 'GET'} ${url.replace('/api', '')}`;
    const handler = api[endpoint];
    if (!handler) return Promise.reject(new Error(`Unexpected request: ${endpoint}`));

    const input = typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
    const { status = 200, body } = typeof handler === 'function' ? handler(input) : handler;
    return Promise.resolve(new Response(body ? JSON.stringify(body) : null, { status }));
  });
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
}

export function renderApp(path: string, api: Api) {
  setAccessToken(undefined);
  const fetchMock = mockApi(api);
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return { fetchMock, router };
}
