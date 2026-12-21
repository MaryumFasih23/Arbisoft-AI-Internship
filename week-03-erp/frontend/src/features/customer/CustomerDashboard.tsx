import type { CurrentUser } from "../../types/api";
import { AccountDetails } from "../account/AccountDetails";

export function CustomerDashboard({ user }: { user: CurrentUser }) {
  return (
    <>
      <div className="page-heading">
        <h1>Welcome, {user.full_name}</h1>
        <p>You are signed in to your customer account.</p>
      </div>
      <AccountDetails user={user} />
    </>
  );
}
