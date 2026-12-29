import type { ReactNode } from 'react';
import { Link, useOutletContext, useParams } from 'react-router';
import { BackLink } from '../../components/BackLink';
import { buttonClass } from '../../components/button-class';
import { ConfirmButton } from '../../components/ConfirmButton';
import { ErrorState } from '../../components/ErrorState';
import { PageHeader } from '../../components/PageHeader';
import { PageLoader } from '../../components/PageLoader';
import { Section } from '../../components/Section';
import { formatDateTime, formatDay } from '../../lib/format';
import { formatMoney, toDecimal } from '../../lib/money';
import { useChangeGroup, type Group } from '../groups/groups-api';
import { useExpense, type Expense } from './expenses-api';

const splitLabels = { EQUAL: 'Equally', EXACT: 'Exact amounts', PERCENTAGE: 'Percentages' };

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-muted text-sm">{label}</dt>
      <dd className="wrap-anywhere whitespace-pre-line">{children}</dd>
    </div>
  );
}

function ExpenseDetails({ expense, group }: { expense: Expense; group: Group }) {
  const change = useChangeGroup(group.id);
  const { description, version } = expense;

  return (
    <>
      <PageHeader
        title={description}
        description={
          <span className="text-ink text-xl font-semibold">
            {formatMoney(expense.amountMinor, group)}
          </span>
        }
        action={
          expense.canChange && (
            <div className="flex gap-3">
              <Link to="edit" className={buttonClass('secondary')}>
                Edit
              </Link>
              <ConfirmButton
                label="Void"
                accessibleLabel="Void this expense"
                variant="danger"
                title={`Void ${description}?`}
                message="It no longer counts towards the balances but stays in the history. This cannot be undone."
                success="Expense voided."
                onConfirm={() =>
                  change.mutateAsync({
                    path: `/expenses/${expense.id}?version=${version}`,
                    method: 'DELETE',
                  })
                }
              />
            </div>
          )
        }
      />
      {expense.voidedAt && (
        <p className="bg-highlight-soft text-highlight rounded-lg px-4 py-3">
          Voided on {formatDateTime(expense.voidedAt)}. It does not count towards the balances.
        </p>
      )}
      <dl className="grid gap-4 sm:grid-cols-2">
        <Detail label="Paid by">{expense.payer.displayName}</Detail>
        <Detail label="Date">{formatDay(expense.expenseDate)}</Detail>
        <Detail label="Category">{expense.category}</Detail>
        <Detail label="Added by">
          {expense.creatorName}, {formatDateTime(expense.createdAt)}
        </Detail>
        {expense.note && <Detail label="Note">{expense.note}</Detail>}
      </dl>
      <Section title="Shares" description={splitLabels[expense.splitType]}>
        <ul
          aria-label="shares"
          className="border-line divide-line divide-y rounded-xl border bg-white"
        >
          {expense.shares.map(({ member, amountMinor, basisPoints }) => (
            <li key={member.id} className="flex justify-between gap-4 px-4 py-3">
              <span className="min-w-0 wrap-anywhere">{member.displayName}</span>
              <span className="shrink-0 tabular-nums">
                {basisPoints !== null && (
                  <span className="text-muted">{toDecimal(BigInt(basisPoints), 2)}% </span>
                )}
                {formatMoney(amountMinor, group)}
              </span>
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}

export function ExpensePage() {
  const group = useOutletContext<Group>();
  const { expenseId = '' } = useParams();
  const { data: expense, error, refetch } = useExpense(group.id, expenseId);

  return (
    <div className="grid max-w-2xl gap-8">
      <BackLink to={`/groups/${group.id}`}>Back to the group</BackLink>
      {expense ? (
        <ExpenseDetails expense={expense} group={group} />
      ) : error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : (
        <PageLoader />
      )}
    </div>
  );
}
