import { useSyncExternalStore } from "react";
import { SessionManager, type SessionState } from "./sessionManager";

export const session = new SessionManager();

export function useSession(): SessionState {
  return useSyncExternalStore(session.subscribe, session.getState);
}
