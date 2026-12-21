import { API_BASE_URL } from "../config";
import { ApiError, NetworkError } from "./errors";

type QueryValue = string | number | boolean | undefined;

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH";
  query?: object;
  body?: unknown;
  signal?: AbortSignal;
  accessToken?: string;
  /** Let the request finish even if the page is reloaded or closed meanwhile. */
  keepalive?: boolean;
}

interface ErrorEnvelope {
  error?: { code?: string; message?: string; details?: { loc: (string | number)[]; msg: string }[] };
}

/** Send one request and turn every failure into an ApiError or a NetworkError. */
export async function sendRequest<Result>(
  path: string,
  { method = "GET", query, body, signal, accessToken, keepalive }: RequestOptions = {},
): Promise<Result> {
  // The custom header proves to the API that a script of this origin sent the request.
  const headers: Record<string, string> = { "X-Requested-With": "erp-web" };
  if (accessToken !== undefined) headers.Authorization = `Bearer ${accessToken}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}${toQueryString(query)}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
      keepalive,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new NetworkError();
  }

  if (!response.ok) throw await toApiError(response);
  if (response.status === 204) return undefined as Result;
  return (await response.json()) as Result;
}

function toQueryString(query: object = {}): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query) as [string, QueryValue][]) {
    if (value !== undefined && value !== "") params.set(name, String(value));
  }
  return params.size > 0 ? `?${params.toString()}` : "";
}

async function toApiError(response: Response): Promise<ApiError> {
  const fallback = "The server could not complete the request. Please try again shortly.";
  let envelope: ErrorEnvelope = {};
  try {
    envelope = (await response.json()) as ErrorEnvelope;
  } catch {
    // A proxy answered with something other than JSON; the fallback message applies.
  }
  const { code = "http_error", message = fallback, details } = envelope.error ?? {};
  const [detail] = details ?? [];
  const explanation = detail ? `${String(detail.loc.at(-1))}: ${detail.msg}` : message;
  return new ApiError(response.status, code, explanation);
}
