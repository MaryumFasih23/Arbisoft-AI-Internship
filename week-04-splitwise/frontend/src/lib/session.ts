import { ApiError, toApiError } from './api-error';

export interface User {
  id: string;
  email: string;
  displayName: string;
  createdAt: string;
}

export interface Session {
  accessToken: string;
  user: User;
}

// Kept in memory only, so scripts cannot read it from browser storage.
let accessToken: string | undefined;
let pendingRefresh: Promise<Session> | undefined;

export const getAccessToken = () => accessToken;

export function setAccessToken(token: string | undefined) {
  accessToken = token;
}

async function requestSession() {
  let response: Response;
  try {
    response = await fetch('/api/auth/refresh', { method: 'POST' });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the server. Check your connection.');
  }
  if (!response.ok) throw await toApiError(response);
  const session = (await response.json()) as Session;
  accessToken = session.accessToken;
  return session;
}

// The browser lock keeps two tabs from replacing the shared refresh cookie at the same time.
async function requestSessionInTurn(): Promise<Session> {
  // Browsers offer locks only on secure origins.
  if (!('locks' in navigator)) return requestSession();
  return await navigator.locks.request('session-refresh', requestSession);
}

export function refreshSession() {
  pendingRefresh ??= requestSessionInTurn().finally(() => {
    pendingRefresh = undefined;
  });
  return pendingRefresh;
}
