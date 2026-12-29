import { useState } from 'react';
import { Navigate, useNavigate, useOutletContext, useParams } from 'react-router';
import { ErrorState } from '../../components/ErrorState';
import { PageHeader } from '../../components/PageHeader';
import { PageLoader } from '../../components/PageLoader';
import { useNotify } from '../../lib/notice-context';
import { useAllMembers, useChangeGroup, type Group, type Member } from '../groups/groups-api';
import { ExpenseForm } from './ExpenseForm';
import { useExpense, type Expense } from './expenses-api';

interface Props {
  group: Group;
  members: Member[];
  expense: Expense;
}

function EditExpense({ group, members, ...props }: Props) {
  const navigate = useNavigate();
  const notify = useNotify();
  const change = useChangeGroup(group.id);
  // The version the form was filled with. A later one, loaded in the background, must not be
  // overwritten with these values.
  const [expense] = useState(props.expense);
  const expensePath = `/groups/${group.id}/expenses/${expense.id}`;

  return (
    <ExpenseForm
      group={group}
      members={members}
      expense={expense}
      cancelTo={expensePath}
      onSave={async (body) => {
        await change.mutateAsync({
          path: `/expenses/${expense.id}`,
          method: 'PATCH',
          body: { ...body, version: expense.version },
        });
        notify('Expense updated.');
        await navigate(expensePath, { replace: true });
      }}
    />
  );
}

export function EditExpensePage() {
  const group = useOutletContext<Group>();
  const { expenseId = '' } = useParams();
  const members = useAllMembers(group.id);
  const expense = useExpense(group.id, expenseId);

  const failed = [members, expense].find(({ isError }) => isError);
  if (failed) return <ErrorState error={failed.error} onRetry={() => void failed.refetch()} />;
  if (!members.data || !expense.data) return <PageLoader />;
  if (!expense.data.canChange) {
    return <Navigate to={`/groups/${group.id}/expenses/${expenseId}`} replace />;
  }

  return (
    <div className="grid max-w-2xl gap-8">
      <PageHeader title="Edit expense" description={`In ${group.name}`} />
      <EditExpense group={group} members={members.data} expense={expense.data} />
    </div>
  );
}
