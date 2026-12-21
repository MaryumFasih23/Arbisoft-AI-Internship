import type { CurrentUser } from "../../types/api";
import { formatRole } from "../../utils/format";

export function AccountDetails({ user }: { user: CurrentUser }) {
  return (
    <section className="panel" aria-labelledby="account-heading">
      <h2 id="account-heading">Your account</h2>
      <dl className="details">
        <dt>Name</dt>
        <dd>{user.full_name}</dd>
        <dt>Email</dt>
        <dd>{user.email}</dd>
        <dt>Role</dt>
        <dd>{formatRole(user.role)}</dd>
      </dl>
    </section>
  );
}
