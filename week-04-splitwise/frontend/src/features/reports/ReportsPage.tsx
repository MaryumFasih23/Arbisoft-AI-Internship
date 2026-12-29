import { useOutletContext } from 'react-router';
import { Alert } from '../../components/Alert';
import { Button } from '../../components/Button';
import { ErrorState } from '../../components/ErrorState';
import { Filters } from '../../components/Filters';
import { PageLoader } from '../../components/PageLoader';
import { Section } from '../../components/Section';
import { errorMessage } from '../../lib/api-error';
import { formatMoney } from '../../lib/money';
import { useFilters } from '../../lib/use-filters';
import type { Group } from '../groups/groups-api';
import { CategorySpending } from './CategorySpending';
import { MemberSpending } from './MemberSpending';
import { useExport, useReport } from './reports-api';

interface Props {
  group: Group;
  filters: Record<string, string>;
}

function ReportDetails({ group, filters }: Props) {
  const { data: report, error, refetch, isPlaceholderData } = useReport(group.id, filters);
  const csv = useExport(group, filters);

  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (!report) return <PageLoader />;
  if (report.expenseCount === 0) {
    return (
      <p className="border-line text-muted rounded-xl border border-dashed p-6">
        {Object.keys(filters).length > 0
          ? 'No expenses in this period.'
          : 'There is nothing to report until the group has expenses.'}
      </p>
    );
  }

  const you = report.members.find(({ isYou }) => isYou);
  return (
    <div
      aria-busy={isPlaceholderData}
      className={`grid gap-10 pt-4 ${isPlaceholderData ? 'opacity-60' : ''}`}
    >
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div className="grid gap-1">
          <p className="text-muted">Total spent</p>
          <p className="text-3xl font-semibold wrap-anywhere">
            {formatMoney(report.totalMinor, group)}
          </p>
          <p className="text-muted">
            {report.expenseCount} {report.expenseCount === 1 ? 'expense' : 'expenses'}
            {you && `, your share ${formatMoney(you.shareMinor, group)}`}
          </p>
        </div>
        <Button variant="secondary" loading={csv.isPending} onClick={() => csv.mutate()}>
          Export CSV
        </Button>
      </div>
      {csv.isError && <Alert>{errorMessage(csv.error)}</Alert>}
      <div className="grid gap-10 lg:grid-cols-2">
        <CategorySpending report={report} currency={group} />
        <MemberSpending report={report} currency={group} />
      </div>
    </div>
  );
}

export function ReportsPage() {
  const group = useOutletContext<Group>();
  const { filters, field, isValid } = useFilters(['from', 'to']);

  return (
    <Section title="Spending report" description="Voided expenses and repayments are not included.">
      <Filters field={field} />
      {isValid && <ReportDetails group={group} filters={filters} />}
    </Section>
  );
}
