import { useMutation, useQuery } from "@tanstack/react-query";
import { accountApi } from "../api/endpoints";
import { session } from "../auth/session";
import { ErrorMessage, LoadingMessage } from "../components/Feedback";
import type { CurrentUser } from "../types/api";
import { formatRole } from "../utils/format";
import { SessionExpiryWarning } from "./account/SessionExpiryWarning";
import { AdminDashboard } from "./admin/AdminDashboard";
import { CustomerDashboard } from "./customer/CustomerDashboard";
import { StaffDashboard } from "./staff/StaffDashboard";

export function Dashboard() {
  const account = useQuery({
    queryKey: ["account"],
    queryFn: ({ signal }) => accountApi.me(signal),
    // A role change ends the session, so this cannot go stale within one.
    staleTime: Number.POSITIVE_INFINITY,
  });
  const signOut = useMutation({ mutationFn: () => session.signOut() });

  return (
    <>
      <header className="topbar">
        <p className="brand">Arbisoft ERP</p>
        {account.data && (
          <p className="topbar-user">
            {account.data.full_name}
            <span className="badge">{formatRole(account.data.role)}</span>
          </p>
        )}
        <button
          type="button"
          className="button"
          disabled={signOut.isPending}
          onClick={() => signOut.mutate()}
        >
          {signOut.isPending ? "Logging out…" : "Log out"}
        </button>
      </header>
      <SessionExpiryWarning />
      <main className="content">
        {signOut.isError && <ErrorMessage error={signOut.error} />}
        {account.isPending && <LoadingMessage label="Loading your account" />}
        {account.isError && (
          <ErrorMessage error={account.error} onRetry={() => void account.refetch()} />
        )}
        {account.data && <RoleDashboard user={account.data} />}
      </main>
    </>
  );
}

/** Decides what is shown, not what is allowed: the API checks the role on every request. */
function RoleDashboard({ user }: { user: CurrentUser }) {
  switch (user.role) {
    case "admin":
      return <AdminDashboard />;
    case "staff":
      return <StaffDashboard user={user} />;
    case "customer":
      return <CustomerDashboard user={user} />;
  }
}
