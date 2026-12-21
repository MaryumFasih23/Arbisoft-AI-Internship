import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { accountApi } from "../../api/endpoints";
import { session, useSession } from "../../auth/session";
import { ErrorMessage, LoadingMessage, SuccessMessage } from "../../components/Feedback";
import { useNow } from "../../hooks/useNow";
import type { OwnAttendance } from "../../types/api";
import { formatDay, formatTime } from "../../utils/format";

const CLOCK_INTERVAL_MS = 15_000;
const MINUTE_MS = 60_000;

export function AttendanceStatus() {
  const attendance = useQuery({
    queryKey: ["own-attendance"],
    queryFn: ({ signal }) => accountApi.attendance(signal),
  });

  return (
    <section className="panel" aria-labelledby="attendance-heading">
      <h2 id="attendance-heading">Today&apos;s attendance</h2>
      {attendance.isPending && <LoadingMessage label="Loading attendance" />}
      {attendance.isError && (
        <ErrorMessage error={attendance.error} onRetry={() => void attendance.refetch()} />
      )}
      {attendance.data?.status === "recorded" && attendance.data.recorded_at && (
        <SuccessMessage>
          Recorded for {formatDay(attendance.data.today)} at{" "}
          {formatTime(attendance.data.recorded_at)}.
        </SuccessMessage>
      )}
      {attendance.data?.status === "new_session_required" && (
        <p>
          This session already counted for {formatDay(attendance.data.counts_for)}. Log out and sign
          in again to start today&apos;s attendance.
        </p>
      )}
      {attendance.data?.status === "in_progress" && (
        <AttendanceProgress attendance={attendance.data} onDue={() => void attendance.refetch()} />
      )}
    </section>
  );
}

function AttendanceProgress({
  attendance,
  onDue,
}: {
  attendance: OwnAttendance;
  onDue: () => void;
}) {
  const now = useNow(CLOCK_INTERVAL_MS);
  const state = useSession();
  const refreshedUntil = state.status === "authenticated" ? state.expiresAt : null;

  const startedAt = Date.parse(attendance.session_started_at);
  const eligibleAt = Date.parse(attendance.eligible_at);
  const isDue = now >= eligibleAt;

  // Ask for the result once the time is reached, and again after each later refresh. Never when
  // that would need a new access token: an unattended page must not keep its own session alive.
  useEffect(() => {
    if (isDue && session.hasUsableAccessToken()) onDue();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onDue is a new closure each render
  }, [isDue, refreshedUntil]);

  const required = Math.round((eligibleAt - startedAt) / MINUTE_MS);
  const elapsed = Math.min(Math.max(Math.floor((now - startedAt) / MINUTE_MS), 0), required);

  return (
    <>
      <p>
        {isDue
          ? "You have completed the required time. Your attendance is recorded with your next activity."
          : `Not recorded yet. It is recorded automatically at ${formatTime(eligibleAt)} if this session continues without interruption.`}
      </p>
      <label className="progress">
        {elapsed} of {required} minutes
        <progress max={required} value={elapsed} />
      </label>
      {attendance.counts_for !== attendance.today && (
        <p className="field-hint">This session counts for {formatDay(attendance.counts_for)}.</p>
      )}
    </>
  );
}
