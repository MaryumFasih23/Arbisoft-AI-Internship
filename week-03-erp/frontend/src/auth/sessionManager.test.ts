import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiError, json, mockApi, noContent, tokens } from "../test/mockApi";
import { SessionManager } from "./sessionManager";

const MINUTE = 60_000;

describe("SessionManager", () => {
  let manager: SessionManager;
  let stop: () => void;

  beforeEach(() => {
    vi.useFakeTimers();
    manager = new SessionManager();
    stop = () => undefined;
  });

  afterEach(() => {
    stop();
    vi.useRealTimers();
  });

  /** Sign in, attach the listeners and record the requests that follow. */
  async function signedIn(handlers: Parameters<typeof mockApi>[0] = {}) {
    let issued = 1;
    const calls = mockApi({
      "POST /auth/login": () => tokens("access-1"),
      "POST /auth/refresh": () => tokens(`access-${++issued}`),
      "GET /data": () => json("ok"),
      ...handlers,
    });
    await manager.signIn("a@example.com", "secret");
    stop = manager.start();
    calls.length = 0;
    return calls;
  }

  const interact = () => window.dispatchEvent(new Event("pointerdown"));
  const refreshes = (calls: { route: string }[]) =>
    calls.filter((call) => call.route === "POST /auth/refresh").length;

  describe("the 10-minute rule", () => {
    it("lets an unattended session expire without ever refreshing it", async () => {
      const calls = await signedIn();

      await vi.advanceTimersByTimeAsync(10 * MINUTE - 1);
      expect(manager.getState().status).toBe("authenticated");
      await vi.advanceTimersByTimeAsync(1);

      expect(manager.getState()).toMatchObject({ status: "anonymous" });
      expect(calls).toEqual([]);
    });

    it("extends the session while the user is active, without a request per interaction", async () => {
      const calls = await signedIn();

      for (let minute = 0; minute < 30; minute++) {
        await vi.advanceTimersByTimeAsync(MINUTE);
        interact();
        interact();
      }

      expect(manager.getState().status).toBe("authenticated");
      expect(refreshes(calls)).toBe(15);
    });

    it("does not revive an expired session after the device slept through the timer", async () => {
      const calls = await signedIn();
      vi.setSystemTime(Date.now() + 11 * MINUTE);

      interact();

      expect(manager.getState().status).toBe("anonymous");
      expect(calls).toEqual([]);
    });
  });

  describe("renewing the access token", () => {
    it("refreshes once for simultaneous requests and sends them with the new token", async () => {
      const calls = await signedIn();
      await vi.advanceTimersByTimeAsync(6 * MINUTE);

      await Promise.all([1, 2, 3].map(() => manager.request("/data")));

      expect(refreshes(calls)).toBe(1);
      expect(calls.slice(1).map((call) => call.authorization)).toEqual(
        Array(3).fill("Bearer access-2"),
      );
    });

    it("retries a refused request once", async () => {
      const calls = await signedIn({
        "GET /data": ({ authorization }) =>
          authorization === "Bearer access-1" ? apiError(401, "invalid_token") : json("ok"),
      });

      await expect(manager.request("/data")).resolves.toBe("ok");
      expect(calls).toHaveLength(3);
    });

    it("ends the session instead of looping when the new token is refused too", async () => {
      const calls = await signedIn({ "GET /data": () => apiError(401, "invalid_token") });

      await expect(manager.request("/data")).rejects.toMatchObject({ status: 401 });

      expect(calls).toHaveLength(3);
      expect(manager.getState().status).toBe("anonymous");
    });

    it("ends the session when the server has revoked it", async () => {
      const calls = await signedIn({
        "GET /data": () => apiError(401, "invalid_token"),
        "POST /auth/refresh": () => apiError(401, "invalid_token"),
      });

      await expect(manager.request("/data")).rejects.toMatchObject({ status: 401 });
      await expect(manager.request("/data")).rejects.toMatchObject({ code: "session_ended" });

      expect(calls).toHaveLength(2);
      expect(manager.getState().status).toBe("anonymous");
    });

    it("keeps the session when the network fails during a refresh", async () => {
      await signedIn({ "POST /auth/refresh": () => Promise.reject(new TypeError("offline")) });
      await vi.advanceTimersByTimeAsync(6 * MINUTE);

      await expect(manager.request("/data")).rejects.toThrow("could not be reached");
      expect(manager.getState().status).toBe("authenticated");
    });

    it("tries again when another tab rotated the cookie first", async () => {
      let attempts = 0;
      const calls = await signedIn({
        "POST /auth/refresh": () =>
          ++attempts === 1 ? apiError(409, "refresh_conflict") : tokens("access-2"),
      });
      await vi.advanceTimersByTimeAsync(6 * MINUTE);

      const request = manager.request("/data");
      await vi.advanceTimersByTimeAsync(MINUTE / 60);

      await expect(request).resolves.toBe("ok");
      expect(refreshes(calls)).toBe(2);
    });
  });

  describe("signing out", () => {
    it("revokes the session on the server and stops refreshing", async () => {
      const calls = await signedIn({ "POST /auth/logout": noContent });

      await manager.signOut();
      await vi.advanceTimersByTimeAsync(5 * MINUTE);
      interact();

      expect(calls.map((call) => call.route)).toEqual(["POST /auth/logout"]);
      expect(manager.getState()).toEqual({ status: "anonymous", notice: null });
    });

    it("stays signed in when the server could not be told", async () => {
      await signedIn({ "POST /auth/logout": () => Promise.reject(new TypeError("offline")) });

      await expect(manager.signOut()).rejects.toThrow("could not be reached");
      expect(manager.getState().status).toBe("authenticated");
    });

    it("ignores a refresh that completes afterwards", async () => {
      let respond: (response: Response) => void = () => undefined;
      await signedIn({
        "POST /auth/logout": noContent,
        "POST /auth/refresh": () => new Promise((resolve) => (respond = resolve)),
      });
      await vi.advanceTimersByTimeAsync(2 * MINUTE);
      interact();

      await manager.signOut();
      respond(tokens("late"));
      await vi.advanceTimersByTimeAsync(0);

      expect(manager.getState().status).toBe("anonymous");
      expect(manager.hasUsableAccessToken()).toBe(false);
    });
  });

  describe("on page load", () => {
    it("resumes the session from the cookie", async () => {
      mockApi({ "POST /auth/refresh": () => tokens() });
      stop = manager.start();
      await vi.advanceTimersByTimeAsync(0);

      expect(manager.getState().status).toBe("authenticated");
    });

    it("shows no notice to a visitor who was not signed in", async () => {
      mockApi({ "POST /auth/refresh": () => apiError(401, "invalid_token") });
      stop = manager.start();
      await vi.advanceTimersByTimeAsync(0);

      expect(manager.getState()).toEqual({ status: "anonymous", notice: null });
    });
  });

  it("follows a sign-out in another tab", async () => {
    vi.useRealTimers();
    await signedIn({ "POST /auth/logout": noContent });
    const otherTab = new BroadcastChannel("erp-session");

    otherTab.postMessage({ type: "signed-out" });

    await vi.waitFor(() => expect(manager.getState().status).toBe("anonymous"));
    otherTab.close();
  });
});
