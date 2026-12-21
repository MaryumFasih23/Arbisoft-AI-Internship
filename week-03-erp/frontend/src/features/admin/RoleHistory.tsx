import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { usersApi } from "../../api/endpoints";
import { ErrorMessage, LoadingMessage } from "../../components/Feedback";
import { Pagination } from "../../components/Pagination";
import { TableRegion } from "../../components/TableRegion";
import { formatDateTime, formatRole } from "../../utils/format";

const HISTORY_PAGE_SIZE = 5;

export function RoleHistory({ userId }: { userId: string }) {
  const [offset, setOffset] = useState(0);
  const history = useQuery({
    queryKey: ["role-history", userId, offset],
    queryFn: ({ signal }) =>
      usersApi.roleHistory(userId, { limit: HISTORY_PAGE_SIZE, offset }, signal),
    placeholderData: keepPreviousData,
  });

  return (
    <div className="dialog-section">
      <h3>Role history</h3>
      {history.isPending && <LoadingMessage label="Loading role history" />}
      {history.isError && (
        <ErrorMessage error={history.error} onRetry={() => void history.refetch()} />
      )}
      {history.data && (
        <>
          <TableRegion label="Role history">
            <thead>
              <tr>
                <th scope="col">Role</th>
                <th scope="col">From</th>
                <th scope="col">Until</th>
                <th scope="col">Assigned by</th>
              </tr>
            </thead>
            <tbody>
              {history.data.items.map((entry) => (
                <tr key={entry.id}>
                  <th scope="row">{formatRole(entry.role)}</th>
                  <td>{formatDateTime(entry.assigned_at)}</td>
                  <td>{entry.deactivated_at ? formatDateTime(entry.deactivated_at) : "Current"}</td>
                  <td>{entry.assigned_by_email ?? "System"}</td>
                </tr>
              ))}
            </tbody>
          </TableRegion>
          <Pagination
            label="Role history pages"
            offset={offset}
            limit={HISTORY_PAGE_SIZE}
            total={history.data.total}
            onChange={setOffset}
          />
        </>
      )}
    </div>
  );
}
