import { ApiError, errorMessage } from "../api/errors";
import { type RequestOptions, sendRequest } from "../api/http";
import type { TokenResponse } from "../types/api";

export type SessionState =
  | { status: "restoring" }
  | { status: "anonymous"; notice: string | null }
  | { status: "authenticated"; expiresAt: number };

type TabMessage =
  | { type: "signed-in" }
  | { type: "signed-out" }
  | { type: "refreshed"; expiresAt: number };

const ACTIVITY_EVENTS = ["pointerdown", "keydown", "wheel", "click"] as const;
const LOCK_NAME = "erp-session-refresh";
const CONFLICT_RETRY_DELAY_MS = 300;
/** Renew an access token slightly early so it cannot expire on its way to the server. */
const ACCESS_TOKEN_MARGIN_MS = 5_000;
/** Activity refreshes the session at most this many times per idle window. */
const REFRESHES_PER_WINDOW = 5;

export const EXPIRED_NOTICE = "Your session has ended. Please sign in again.";

/**
 * Owns the browser's side of the session.
 *
 * - The access token lives only in memory; the refresh token is an HttpOnly cookie that scripts
 *   cannot read.
 * - The session is refreshed only because the user did something (activity, or a request they
 *   caused). There is no periodic refresh, so an unattended page expires after the server's idle
 *   timeout like any other client.
 * - The server decides whether a session is valid. The local timer only mirrors its deadline.
 */
export class SessionManager {
  #state: SessionState = { status: "restoring" };
  #accessToken: { value: string; expiresAt: number } | null = null;
  #refreshing: Promise<void> | null = null;
  #lastRefreshAt = 0;
  #refreshInterval = Number.POSITIVE_INFINITY;
  #expiryTimer: ReturnType<typeof setTimeout> | undefined;
  /** Changes on every sign-in and sign-out, so responses of an earlier session are ignored. */
  #epoch = 0;
  #channel: BroadcastChannel | null = null;
  readonly #listeners = new Set<() => void>();

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  readonly getState = (): SessionState => this.#state;

  /** Attach browser listeners and resume an existing session. Returns the cleanup function. */
  start(): () => void {
    const controller = new AbortController();
    const options = { signal: controller.signal, passive: true, capture: true };
    for (const event of ACTIVITY_EVENTS) window.addEventListener(event, this.#onActivity, options);
    // Timers pause while a device sleeps, so check the deadline when the page is seen again.
    document.addEventListener("visibilitychange", this.#endIfExpired, options);
    this.#channel = new BroadcastChannel("erp-session");
    this.#channel.onmessage = (event: MessageEvent<TabMessage>) => this.#onTabMessage(event.data);
    if (this.#state.status === "restoring") void this.#restore();

    return () => {
      controller.abort();
      clearTimeout(this.#expiryTimer);
      this.#channel?.close();
      this.#channel = null;
    };
  }

  async signIn(email: string, password: string): Promise<void> {
    const tokens = await sendRequest<TokenResponse>("/auth/login", {
      method: "POST",
      body: { email, password, use_cookie: true },
    });
    this.#beginEpoch();
    this.#accept(tokens);
    this.#broadcast({ type: "signed-in" });
  }

  /**
   * Revoke the session on the server, then forget it. If the server cannot be reached the user
   * stays signed in and the error is thrown: the session would still be alive.
   */
  async signOut(): Promise<void> {
    try {
      await this.request("/auth/logout", { method: "POST" });
    } catch (error) {
      if (!isUnauthorized(error)) throw error;
    }
    this.#end(null);
    this.#broadcast({ type: "signed-out" });
  }

  /** Send an authenticated request, renewing the access token at most once if it is refused. */
  async request<Result>(path: string, options: RequestOptions = {}): Promise<Result> {
    const epoch = this.#epoch;
    const accessToken = await this.#usableAccessToken();
    try {
      return await sendRequest<Result>(path, { ...options, accessToken });
    } catch (error) {
      if (!isUnauthorized(error) || epoch !== this.#epoch) throw error;
    }

    // Another request may have renewed the token already.
    if (this.#accessToken?.value === accessToken) await this.#refresh();
    const renewedToken = await this.#usableAccessToken();
    try {
      return await sendRequest<Result>(path, { ...options, accessToken: renewedToken });
    } catch (error) {
      if (isUnauthorized(error) && epoch === this.#epoch) this.#end(EXPIRED_NOTICE);
      throw error;
    }
  }

  /** Whether a request can be sent now without refreshing, and so extending, the session. */
  hasUsableAccessToken(): boolean {
    return (
      this.#accessToken !== null &&
      Date.now() < this.#accessToken.expiresAt - ACCESS_TOKEN_MARGIN_MS
    );
  }

  async #usableAccessToken(): Promise<string> {
    this.#endIfExpired();
    if (this.#state.status === "authenticated" && !this.hasUsableAccessToken()) {
      await this.#refresh();
    }
    if (this.#accessToken === null) throw new ApiError(401, "session_ended", EXPIRED_NOTICE);
    return this.#accessToken.value;
  }

  /** Refresh once, however many callers ask at the same time. */
  #refresh(): Promise<void> {
    if (this.#refreshing === null) {
      const refreshing = this.#runRefresh().finally(() => {
        if (this.#refreshing === refreshing) this.#refreshing = null;
      });
      this.#refreshing = refreshing;
    }
    return this.#refreshing;
  }

  async #runRefresh(): Promise<void> {
    const epoch = this.#epoch;
    try {
      const tokens = await withTabLock(rotateRefreshCookie);
      if (epoch !== this.#epoch) return;
      this.#accept(tokens);
    } catch (error) {
      if (epoch === this.#epoch && isUnauthorized(error)) this.#end(EXPIRED_NOTICE);
      throw error;
    }
    if (this.#state.status === "authenticated") {
      this.#broadcast({ type: "refreshed", expiresAt: this.#state.expiresAt });
    }
  }

  async #restore(): Promise<void> {
    const epoch = this.#epoch;
    try {
      await this.#refresh();
    } catch (error) {
      // No cookie simply means that nobody is signed in.
      if (epoch === this.#epoch || this.#state.status === "anonymous") {
        this.#end(isUnauthorized(error) ? null : errorMessage(error));
      }
    }
  }

  readonly #onActivity = (): void => {
    this.#endIfExpired();
    if (this.#state.status !== "authenticated") return;
    if (Date.now() - this.#lastRefreshAt < this.#refreshInterval) return;
    // Spaces out attempts while offline too.
    this.#lastRefreshAt = Date.now();
    this.#refresh().catch(() => undefined);
  };

  readonly #endIfExpired = (): void => {
    if (this.#state.status === "authenticated" && Date.now() >= this.#state.expiresAt) {
      this.#end(EXPIRED_NOTICE);
    }
  };

  #onTabMessage(message: TabMessage): void {
    switch (message.type) {
      case "signed-out":
        if (this.#state.status !== "anonymous") this.#end(null);
        break;
      case "signed-in":
        // The shared cookie now belongs to that sign-in, possibly of another user.
        this.#beginEpoch();
        this.#accessToken = null;
        this.#setState({ status: "restoring" });
        void this.#restore();
        break;
      case "refreshed":
        if (this.#state.status === "authenticated") this.#extendTo(message.expiresAt);
        break;
    }
  }

  #accept(tokens: TokenResponse): void {
    const now = Date.now();
    const idleWindow = tokens.refresh_expires_in * 1000;
    this.#accessToken = { value: tokens.access_token, expiresAt: now + tokens.expires_in * 1000 };
    this.#refreshInterval = idleWindow / REFRESHES_PER_WINDOW;
    this.#extendTo(now + idleWindow);
  }

  #extendTo(expiresAt: number): void {
    this.#lastRefreshAt = Date.now();
    clearTimeout(this.#expiryTimer);
    this.#expiryTimer = setTimeout(this.#endIfExpired, expiresAt - Date.now());
    this.#setState({ status: "authenticated", expiresAt });
  }

  #end(notice: string | null): void {
    this.#beginEpoch();
    clearTimeout(this.#expiryTimer);
    this.#accessToken = null;
    this.#setState({ status: "anonymous", notice });
  }

  #beginEpoch(): void {
    this.#epoch += 1;
    this.#refreshing = null;
  }

  #setState(state: SessionState): void {
    this.#state = state;
    for (const listener of this.#listeners) listener();
  }

  #broadcast(message: TabMessage): void {
    this.#channel?.postMessage(message);
  }
}

async function rotateRefreshCookie(): Promise<TokenResponse> {
  // Without keepalive, reloading the page now would discard the replacement cookie after the
  // server has already retired the old one, and the user would be signed out.
  const refresh = () =>
    sendRequest<TokenResponse>("/auth/refresh", { method: "POST", keepalive: true });
  try {
    return await refresh();
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 409)) throw error;
    // Another tab rotated the cookie first; its replacement is about to arrive.
    await new Promise((resolve) => setTimeout(resolve, CONFLICT_RETRY_DELAY_MS));
    return refresh();
  }
}

/** Tabs share one refresh cookie, so only one of them may rotate it at a time. */
function withTabLock<Result>(action: () => Promise<Result>): Promise<Result> {
  // Web Locks exist only on secure origins; elsewhere the 409 retry covers the race.
  const locks = navigator.locks as LockManager | undefined;
  return locks ? locks.request(LOCK_NAME, action) : action();
}

function isUnauthorized(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}
