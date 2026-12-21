import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { attendanceApi } from "../../api/endpoints";
import { DateRangeFields } from "../../components/DateRangeFields";
import { EmptyMessage, ErrorMessage, LoadingMessage } from "../../components/Feedback";
import { Pagination } from "../../components/Pagination";
import { SearchField } from "../../components/SearchField";
import { TableRegion } from "../../components/TableRegion";
import { PAGE_SIZE } from "../../config";
import type { AttendanceFilters } from "../../types/api";
import { formatDateTime, formatDay } from "../../utils/format";
import { validateDateRange } from "../../utils/validation";

export function AttendanceSection() {
  const [filters, setFilters] = useState<AttendanceFilters>({});
  const [offset, setOffset] = useState(0);

  const query = { ...filters, limit: PAGE_SIZE, offset };
  const attendance = useQuery({
    queryKey: ["attendance", query],
    queryFn: ({ signal }) => attendanceApi.list(query, signal),
    placeholderData: keepPreviousData,
    enabled: validateDateRange(filters.date_from, filters.date_to) === undefined,
  });

  const changeFilters = (changes: AttendanceFilters) => {
    setFilters((current) => ({ ...current, ...changes }));
    setOffset(0);
  };

  return (
    <section className="panel" aria-labelledby="attendance-heading">
      <h2 id="attendance-heading">Employee attendance</h2>
      <div className="filters">
        <SearchField label="Search employees" onSearch={(search) => changeFilters({ search })} />
        <DateRangeFields value={filters} onChange={changeFilters} />
      </div>
      {attendance.isLoading && <LoadingMessage label="Loading attendance" />}
      {attendance.isError && (
        <ErrorMessage error={attendance.error} onRetry={() => void attendance.refetch()} />
      )}
      {attendance.data && !attendance.isError && (
        <>
          {attendance.data.items.length === 0 ? (
            <EmptyMessage>No attendance matches these filters.</EmptyMessage>
          ) : (
            <TableRegion label="Attendance records">
              <thead>
                <tr>
                  <th scope="col">Employee</th>
                  <th scope="col">Email</th>
                  <th scope="col">Date</th>
                  <th scope="col">Recorded</th>
                </tr>
              </thead>
              <tbody aria-busy={attendance.isPlaceholderData}>
                {attendance.data.items.map((record) => (
                  <tr key={record.id}>
                    <th scope="row">{record.employee_name}</th>
                    <td>{record.employee_email}</td>
                    <td>{formatDay(record.attendance_date)}</td>
                    <td>{formatDateTime(record.marked_at)}</td>
                  </tr>
                ))}
              </tbody>
            </TableRegion>
          )}
          <Pagination
            label="Attendance pages"
            offset={offset}
            limit={PAGE_SIZE}
            total={attendance.data.total}
            onChange={setOffset}
          />
        </>
      )}
    </section>
  );
}
