import { useEffect, useState } from "react";
import { useSession } from "../../auth/session";
import { formatTime } from "../../utils/format";

const WARNING_MS = 60_000;

/** Warns an inactive user shortly before the server ends the session. */
export function SessionExpiryWarning() {
  const state = useSession();
  const expiresAt = state.status === "authenticated" ? state.expiresAt : null;
  const [warnedDeadline, setWarnedDeadline] = useState<number | null>(null);

  useEffect(() => {
    if (expiresAt === null) return;
    const timer = setTimeout(
      () => setWarnedDeadline(expiresAt),
      expiresAt - WARNING_MS - Date.now(),
    );
    return () => clearTimeout(timer);
  }, [expiresAt]);

  // A refresh moves the deadline, which hides the warning.
  if (expiresAt === null || warnedDeadline !== expiresAt) return null;
  return (
    <div className="session-warning" role="alert">
      You have been inactive. Your session ends at {formatTime(expiresAt)}.
      {/* Any interaction refreshes the session; the button gives people something to press. */}
      <button type="button" className="button">
        Stay signed in
      </button>
    </div>
  );
}
