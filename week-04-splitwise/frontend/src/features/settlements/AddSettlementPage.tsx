import { Link, Navigate, useNavigate, useOutletContext, useSearchParams } from 'react-router';
import { z } from 'zod';
import { Alert } from '../../components/Alert';
import { BackLink } from '../../components/BackLink';
import { Button } from '../../components/Button';
import { buttonClass } from '../../components/button-class';
import { ErrorState } from '../../components/ErrorState';
import { NoteField } from '../../components/NoteField';
import { PageHeader } from '../../components/PageHeader';
import { PageLoader } from '../../components/PageLoader';
import { SelectField } from '../../components/SelectField';
import { TextField } from '../../components/TextField';
import { today } from '../../lib/format';
import { amountSchema, noteSchema } from '../../lib/form-schemas';
import { formatMoney, toDecimal } from '../../lib/money';
import { useNotify } from '../../lib/notice-context';
import { useForm } from '../../lib/use-form';
import { useIdempotencyKey } from '../../lib/use-idempotency-key';
import { useGroupBalances, type GroupBalances, type MemberBalance } from '../balances/balances-api';
import { useChangeGroup, type Group } from '../groups/groups-api';

// The most that can be repaid: the smaller of the debt and the credit.
function findLimit(members: MemberBalance[], fromId: string, toId: string) {
  const netOf = (memberId: string) =>
    BigInt(members.find(({ id }) => id === memberId)?.netMinor ?? 0);
  const debt = -netOf(fromId);
  const credit = netOf(toId);
  return debt < credit ? debt : credit;
}

const settlementSchema = (group: Group, members: MemberBalance[]) =>
  z
    .object({
      fromId: z.string().min(1, 'Choose who paid.'),
      toId: z.string().min(1, 'Choose who received the money.'),
      amountMinor: amountSchema(group.minorDigits),
      paidAt: z.string().min(1, 'Enter a date.'),
      note: noteSchema,
    })
    .superRefine(({ fromId, toId, amountMinor }, context) => {
      const limit = findLimit(members, fromId, toId);
      if (BigInt(amountMinor) > limit) {
        const message = `Enter at most ${formatMoney(limit, group)}.`;
        context.addIssue({ code: 'custom', path: ['amountMinor'], message });
      }
    });

function MemberOptions({ members }: { members: MemberBalance[] }) {
  return members.map(({ id, displayName, isYou }) => (
    <option key={id} value={id}>
      {isYou ? `${displayName} (you)` : displayName}
    </option>
  ));
}

function SettlementForm({ group, balances }: { group: Group; balances: GroupBalances }) {
  const navigate = useNavigate();
  const notify = useNotify();
  const change = useChangeGroup(group.id);
  const headers = useIdempotencyKey();
  const [params] = useSearchParams();
  const { members, repayments } = balances;
  const balancesPath = `/groups/${group.id}/balances`;

  // Starts with the suggestion that was opened, or else with the first one.
  const suggestion =
    repayments.find(
      ({ fromId, toId }) => fromId === params.get('from') && toId === params.get('to'),
    ) ?? repayments[0];
  const form = useForm(settlementSchema(group, members), {
    fromId: suggestion?.fromId ?? '',
    toId: suggestion?.toId ?? '',
    amountMinor: suggestion ? toDecimal(BigInt(suggestion.amountMinor), group.minorDigits) : '',
    paidAt: today(),
    note: '',
  });
  const limit = findLimit(members, form.values.fromId, form.values.toId);

  return (
    <form
      noValidate
      className="grid gap-5"
      onSubmit={form.handleSubmit(async (body) => {
        await change.mutateAsync({
          path: `/groups/${group.id}/settlements`,
          method: 'POST',
          body,
          headers,
        });
        notify('Repayment recorded.');
        await navigate(balancesPath, { replace: true });
      })}
    >
      {form.formError && <Alert>{form.formError}</Alert>}
      <div className="grid items-start gap-5 sm:grid-cols-2">
        <SelectField label="Who paid" {...form.field('fromId')}>
          <MemberOptions members={members.filter(({ netMinor }) => BigInt(netMinor) < 0n)} />
        </SelectField>
        <SelectField label="Who received it" {...form.field('toId')}>
          <MemberOptions members={members.filter(({ netMinor }) => BigInt(netMinor) > 0n)} />
        </SelectField>
        <TextField
          label={`Amount (${group.currency})`}
          inputMode="decimal"
          autoComplete="off"
          hint={limit > 0n ? `Outstanding: ${formatMoney(limit, group)}` : undefined}
          {...form.field('amountMinor')}
        />
        <TextField type="date" label="Date" max={today()} {...form.field('paidAt')} />
      </div>
      <NoteField {...form.field('note')} />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" loading={form.submitting}>
          Record repayment
        </Button>
        <Link to={balancesPath} className={buttonClass('secondary')}>
          Cancel
        </Link>
      </div>
    </form>
  );
}

export function AddSettlementPage() {
  const group = useOutletContext<Group>();
  const { data: balances, error, refetch } = useGroupBalances(group.id);
  const balancesPath = `/groups/${group.id}/balances`;

  if (group.archivedAt) return <Navigate to={balancesPath} replace />;
  if (!balances) {
    if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
    return <PageLoader />;
  }
  if (balances.repayments.length === 0) {
    return (
      <div className="grid gap-4">
        <PageHeader title="Everyone is settled up" description="There is nothing to repay." />
        <BackLink to={balancesPath}>Back to the balances</BackLink>
      </div>
    );
  }

  return (
    <div className="grid max-w-2xl gap-8">
      <PageHeader
        title="Record a repayment"
        description="For money that was already paid back outside this app. No payment is made here."
      />
      <SettlementForm group={group} balances={balances} />
    </div>
  );
}
