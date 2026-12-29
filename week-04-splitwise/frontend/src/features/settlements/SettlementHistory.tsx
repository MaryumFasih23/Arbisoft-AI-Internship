import { ConfirmButton } from '../../components/ConfirmButton';
import { PagedList } from '../../components/PagedList';
import { Section } from '../../components/Section';
import { Tag } from '../../components/Tag';
import { formatDay } from '../../lib/format';
import { formatMoney } from '../../lib/money';
import { useChangeGroup, type Group } from '../groups/groups-api';
import { useSettlements, type Settlement } from './settlements-api';

function SettlementRow({ settlement, group }: { settlement: Settlement; group: Group }) {
  const change = useChangeGroup(group.id);
  const { from, to, note, voidedAt, creatorName } = settlement;
  const amount = formatMoney(settlement.amountMinor, group);
  const summary = `${from.displayName} paid ${to.displayName} ${amount}`;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
      <div className="min-w-0 flex-1 basis-48">
        <p className={`wrap-anywhere ${voidedAt ? 'text-muted line-through' : ''}`}>
          {from.displayName} paid {to.displayName}{' '}
          <strong className="font-semibold">{amount}</strong>
        </p>
        <p className="text-muted text-sm wrap-anywhere">
          {formatDay(settlement.paidAt)}, recorded by {creatorName}
        </p>
        {note && <p className="text-muted text-sm wrap-anywhere">{note}</p>}
      </div>
      {voidedAt && <Tag>Voided</Tag>}
      {settlement.canVoid && (
        <ConfirmButton
          label="Void"
          accessibleLabel={`Void: ${summary}`}
          variant="danger"
          title="Void this repayment?"
          message={`${summary}. The debt becomes open again, and the repayment stays in the history. This cannot be undone.`}
          success="Repayment voided."
          onConfirm={() =>
            change.mutateAsync({ path: `/settlements/${settlement.id}`, method: 'DELETE' })
          }
        />
      )}
    </div>
  );
}

export function SettlementHistory({ group }: { group: Group }) {
  const settlements = useSettlements(group.id);

  return (
    <Section title="Repayment history">
      <PagedList query={settlements} label="repayments" empty="No repayments have been recorded.">
        {(settlement) => <SettlementRow settlement={settlement} group={group} />}
      </PagedList>
    </Section>
  );
}
