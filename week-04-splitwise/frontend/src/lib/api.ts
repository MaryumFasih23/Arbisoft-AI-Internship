import { ApiError, toApiError } from './api-error';
import { getAccessToken, refreshSession } from './session';

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
  headers?: Record<string, string>;
}

async function send(path: string, { method = 'GET', body, signal, ...options }: RequestOptions) {
  const headers = new Headers(options.headers);
  const token = getAccessToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (body !== undefined) headers.set('Content-Type', 'application/json');

  try {
    return await fetch(`/api${path}`, { method, signal, headers, body: JSON.stringify(body) });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the server. Check your connection.');
  }
}

async function request(path: string, options: RequestOptions) {
  let response = await send(path, options);
  // The access token has expired, so get a new one and repeat the request once.
  if (response.status === 401 && getAccessToken() && !path.startsWith('/auth/')) {
    await refreshSession();
    response = await send(path, options);
  }

  if (!response.ok) throw await toApiError(response);
  return response;
}

export async function api<T = void>(path: string, options: RequestOptions = {}): Promise<T> {
  const response = await request(path, options);
  return (response.status === 204 ? undefined : await response.json()) as T;
}

// A plain link cannot send the access token, so the file is fetched first and then saved.
export async function download(path: string, fileName: string) {
  const response = await request(path, {});
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  // Safari still needs the address for a moment after the click.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
