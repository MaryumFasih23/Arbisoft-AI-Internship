import { useQuery } from "@tanstack/react-query";
import { accountApi } from "../../api/endpoints";
import { useSession } from "../../auth/session";
import { ErrorMessage, LoadingMessage } from "../../components/Feedback";
import { formatDateTime, formatTime } from "../../utils/format";

export function SessionStatus() {
  const state = useSession();
  const times = useQuery({
    queryKey: ["session"],
    queryFn: ({ signal }) => accountApi.session(signal),
    // The start and the final limit never change within a session.
    staleTime: Number.POSITIVE_INFINITY,
  });

  return (
    <section className="panel" aria-labelledby="session-heading">
      <h2 id="session-heading">Current session</h2>
      {times.isPending && <LoadingMessage label="Loading session" />}
      {times.isError && <ErrorMessage error={times.error} onRetry={() => void times.refetch()} />}
      {times.data && state.status === "authenticated" && (
        <dl className="details">
          <dt>Status</dt>
          <dd>Active</dd>
          <dt>Started</dt>
          <dd>{formatDateTime(times.data.started_at)}</dd>
          <dt>Ends if inactive</dt>
          <dd>{formatTime(state.expiresAt)}</dd>
          <dt>Ends at the latest</dt>
          <dd>{formatDateTime(times.data.absolute_expires_at)}</dd>
        </dl>
      )}
    </section>
  );
}
