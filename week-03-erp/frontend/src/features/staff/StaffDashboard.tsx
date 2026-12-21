import type { CurrentUser } from "../../types/api";
import { AccountDetails } from "../account/AccountDetails";
import { AttendanceStatus } from "./AttendanceStatus";
import { SessionStatus } from "./SessionStatus";

export function StaffDashboard({ user }: { user: CurrentUser }) {
  return (
    <>
      <div className="page-heading">
        <h1>Hello, {user.full_name}</h1>
      </div>
      <div className="columns">
        <AttendanceStatus />
        <SessionStatus />
        <AccountDetails user={user} />
      </div>
    </>
  );
}
