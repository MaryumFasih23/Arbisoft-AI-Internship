import { useState } from 'react';
import { Navigate, useNavigate, useOutletContext } from 'react-router';
import { ErrorState } from '../../components/ErrorState';
import { PageHeader } from '../../components/PageHeader';
import { PageLoader } from '../../components/PageLoader';
import { useAllMembers, useChangeGroup, type Group } from '../groups/groups-api';
import { ExpenseForm } from './ExpenseForm';

export function AddExpensePage() {
  const group = useOutletContext<Group>();
  const navigate = useNavigate();
  const members = useAllMembers(group.id);
  const change = useChangeGroup(group.id);
  // Sent with every attempt, so submitting again after a lost response does not add a duplicate.
  const [idempotencyKey] = useState(() => crypto.randomUUID());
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
            headers: { 'Idempotency-Key': idempotencyKey },
          });
          await navigate(groupPath, { replace: true });
        }}
      />
    </div>
  );
}
