import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { analyticsApi } from "../../api/endpoints";
import { DailyBarChart } from "../../components/DailyBarChart";
import { DateRangeFields } from "../../components/DateRangeFields";
import { ErrorMessage, LoadingMessage } from "../../components/Feedback";
import type { DateRange } from "../../types/api";
import { formatNumber } from "../../utils/format";
import { validateDateRange } from "../../utils/validation";

export function StatisticsSection() {
  const [range, setRange] = useState<DateRange>({});
  const options = {
    placeholderData: keepPreviousData,
    enabled: validateDateRange(range.date_from, range.date_to) === undefined,
  };
  const customers = useQuery({
    queryKey: ["analytics", "customers", range],
    queryFn: ({ signal }) => analyticsApi.customers(range, signal),
    ...options,
  });
  const attendance = useQuery({
    queryKey: ["analytics", "attendance", range],
    queryFn: ({ signal }) => analyticsApi.attendance(range, signal),
    ...options,
  });

  // Until the admin picks dates, show the default range that the API applied.
  const shownRange: DateRange = {
    date_from: range.date_from ?? customers.data?.date_from,
    date_to: range.date_to ?? customers.data?.date_to,
  };
  const failed = [customers, attendance].find((query) => query.isError);

  return (
    <section className="panel" aria-labelledby="statistics-heading">
      <h2 id="statistics-heading">Statistics</h2>
      <div className="filters">
        <DateRangeFields value={shownRange} onChange={setRange} />
      </div>
      {customers.data && (
        <p className="field-hint">Days follow the {customers.data.timezone} time zone.</p>
      )}
      {(customers.isLoading || attendance.isLoading) && (
        <LoadingMessage label="Loading statistics" />
      )}
      {failed && (
        <ErrorMessage
          error={failed.error}
          onRetry={() => {
            void customers.refetch();
            void attendance.refetch();
          }}
        />
      )}
      {!failed && customers.data && attendance.data && (
        <>
          <dl className="stats">
            <Stat label="Customer logins" value={customers.data.summary.total_logins} />
            <Stat label="Unique customers" value={customers.data.summary.unique_customers} />
            <Stat label="New customers" value={customers.data.summary.new_customers} />
            <Stat label="Employees present" value={attendance.data.summary.unique_employees} />
          </dl>
          <div className="charts">
            <DailyBarChart
              title="Unique customers per day"
              unit="Customers"
              days={customers.data.days}
              valueOf={(day) => day.unique_customers}
            />
            <DailyBarChart
              title="New customers per day"
              unit="Customers"
              days={customers.data.days}
              valueOf={(day) => day.new_customers}
            />
            <DailyBarChart
              title="Customer logins per day"
              unit="Logins"
              days={customers.data.days}
              valueOf={(day) => day.total_logins}
            />
            <DailyBarChart
              title="Employees present per day"
              unit="Employees"
              days={attendance.data.days}
              valueOf={(day) => day.unique_employees}
            />
          </div>
        </>
      )}
    </section>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="stat">
      <dt>{label}</dt>
      <dd>{formatNumber(value)}</dd>
    </div>
  );
}
