import { Navigate, useNavigate, useOutletContext } from 'react-router';
import { ErrorState } from '../../components/ErrorState';
import { PageHeader } from '../../components/PageHeader';
import { PageLoader } from '../../components/PageLoader';
import { useIdempotencyKey } from '../../lib/use-idempotency-key';
import { useAllMembers, useChangeGroup, type Group } from '../groups/groups-api';
import { ExpenseForm } from './ExpenseForm';

export function AddExpensePage() {
  const group = useOutletContext<Group>();
  const navigate = useNavigate();
  const members = useAllMembers(group.id);
  const change = useChangeGroup(group.id);
  const headers = useIdempotencyKey();
  const groupPath = `/groups/${group.id}`;

  if (group.archivedAt) return <Navigate to={groupPath} replace />;
  if (members.isPending) return <PageLoader />;
  if (members.isError) {
    return <ErrorState error={members.error} onRetry={() => void members.refetch()} />;
  }

  return (
    <div className="grid max-w-2xl gap-8">
      <PageHeader title="Add expense" description={`In ${group.name}`} />
      <ExpenseForm
        group={group}
        members={members.data}
        cancelTo={groupPath}
        onSave={async (body) => {
          await change.mutateAsync({
            path: `${groupPath}/expenses`,
            method: 'POST',
            body,
            headers,
          });
          await navigate(groupPath, { replace: true });
        }}
      />
    </div>
  );
}
