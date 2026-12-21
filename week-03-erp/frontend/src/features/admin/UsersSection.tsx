import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { usersApi } from "../../api/endpoints";
import {
  EmptyMessage,
  ErrorMessage,
  LoadingMessage,
  SuccessMessage,
} from "../../components/Feedback";
import { SelectField } from "../../components/Fields";
import { Pagination } from "../../components/Pagination";
import { SearchField } from "../../components/SearchField";
import { TableRegion } from "../../components/TableRegion";
import { PAGE_SIZE } from "../../config";
import { type Role, ROLES, type User, type UserFilters } from "../../types/api";
import { formatDateTime, formatRole } from "../../utils/format";
import { CreateUserDialog } from "./CreateUserDialog";
import { ManageUserDialog } from "./ManageUserDialog";

type OpenDialog = { type: "create" } | { type: "manage"; user: User } | null;

export function UsersSection() {
  const [filters, setFilters] = useState<UserFilters>({});
  const [offset, setOffset] = useState(0);
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const [createdEmail, setCreatedEmail] = useState<string | null>(null);

  const query = { ...filters, limit: PAGE_SIZE, offset };
  const users = useQuery({
    queryKey: ["users", query],
    queryFn: ({ signal }) => usersApi.list(query, signal),
    placeholderData: keepPreviousData,
  });

  const changeFilters = (changes: UserFilters) => {
    setFilters((current) => ({ ...current, ...changes }));
    setOffset(0);
  };

  return (
    <section className="panel" aria-labelledby="users-heading">
      <div className="section-heading">
        <h2 id="users-heading">Users</h2>
        <button
          type="button"
          className="button button-primary"
          onClick={() => {
            setCreatedEmail(null);
            setDialog({ type: "create" });
          }}
        >
          Create user
        </button>
      </div>
      {createdEmail && <SuccessMessage>Created {createdEmail}.</SuccessMessage>}

      <div className="filters">
        <SearchField label="Search users" onSearch={(search) => changeFilters({ search })} />
        <SelectField
          label="Role"
          value={filters.role ?? ""}
          onChange={(event) =>
            changeFilters({ role: (event.target.value || undefined) as Role | undefined })
          }
        >
          <option value="">All roles</option>
          {ROLES.map((role) => (
            <option key={role} value={role}>
              {formatRole(role)}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Status"
          value={filters.is_active === undefined ? "" : String(filters.is_active)}
          onChange={(event) =>
            changeFilters({
              is_active: event.target.value === "" ? undefined : event.target.value === "true",
            })
          }
        >
          <option value="">All statuses</option>
          <option value="true">Active</option>
          <option value="false">Inactive</option>
        </SelectField>
      </div>

      {users.isPending && <LoadingMessage label="Loading users" />}
      {users.isError && <ErrorMessage error={users.error} onRetry={() => void users.refetch()} />}
      {users.data && !users.isError && (
        <>
          {users.data.items.length === 0 ? (
            <EmptyMessage>No users match these filters.</EmptyMessage>
          ) : (
            <TableRegion label="Users">
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Email</th>
                  <th scope="col">Role</th>
                  <th scope="col">Status</th>
                  <th scope="col">Last login</th>
                  <th scope="col">
                    <span className="visually-hidden">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody aria-busy={users.isPlaceholderData}>
                {users.data.items.map((user) => (
                  <tr key={user.id}>
                    <th scope="row">{user.full_name}</th>
                    <td>{user.email}</td>
                    <td>{formatRole(user.role)}</td>
                    <td>
                      <span className={user.is_active ? "badge badge-active" : "badge"}>
                        {user.is_active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td>{user.last_login_at ? formatDateTime(user.last_login_at) : "Never"}</td>
                    <td>
                      <button
                        type="button"
                        className="button"
                        aria-label={`Manage ${user.full_name}`}
                        onClick={() => setDialog({ type: "manage", user })}
                      >
                        Manage
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </TableRegion>
          )}
          <Pagination
            label="User pages"
            offset={offset}
            limit={PAGE_SIZE}
            total={users.data.total}
            onChange={setOffset}
          />
        </>
      )}

      {dialog?.type === "create" && (
        <CreateUserDialog
          onClose={() => setDialog(null)}
          onCreated={(user) => {
            setDialog(null);
            setCreatedEmail(user.email);
          }}
        />
      )}
      {dialog?.type === "manage" && (
        <ManageUserDialog initialUser={dialog.user} onClose={() => setDialog(null)} />
      )}
    </section>
  );
}
