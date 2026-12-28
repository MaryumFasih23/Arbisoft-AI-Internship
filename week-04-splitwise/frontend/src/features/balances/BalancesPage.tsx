import { useOutletContext } from 'react-router';
import { ErrorState } from '../../components/ErrorState';
import { PageLoader } from '../../components/PageLoader';
import { Section } from '../../components/Section';
import { formatMoney } from '../../lib/money';
import type { Group } from '../groups/groups-api';
import { useGroupBalances, type MemberBalance } from './balances-api';
import { SettlementHistory } from '../settlements/SettlementHistory';
import { NetAmount } from './NetAmount';
import { SuggestedRepayments } from './SuggestedRepayments';

function MemberBalanceRow({ member, group }: { member: MemberBalance; group: Group }) {
  const { displayName, isYou } = member;
  const money = (minor: string) => formatMoney(minor, group);
  const hasSettled = member.sentMinor !== '0' || member.receivedMinor !== '0';

  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3">
      <div className="min-w-0 flex-1 basis-48">
        <p className="font-medium wrap-anywhere">
          {displayName}
          {isYou && ' (you)'}
        </p>
        <p className="text-muted text-sm">
          Paid {money(member.paidMinor)}, share {money(member.shareMinor)}
        </p>
        {hasSettled && (
          <p className="text-muted text-sm">
            Repaid {money(member.sentMinor)}, received {money(member.receivedMinor)}
          </p>
        )}
      </div>
      <NetAmount net={member.netMinor} currency={group} />
    </li>
  );
}

export function BalancesPage() {
  const group = useOutletContext<Group>();
  const { data: balances, error, refetch } = useGroupBalances(group.id);

  if (!balances) {
    if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
    return <PageLoader />;
  }
  const you = balances.members.find(({ isYou }) => isYou);

  return (
    <div className="grid gap-10">
      {you && (
        <p className="text-xl">
          <NetAmount net={you.netMinor} currency={group} isYou />
        </p>
      )}
      <div className="grid gap-10 lg:grid-cols-2">
        <Section title="Members">
          <ul
            aria-label="balances"
            className="border-line divide-line divide-y rounded-xl border bg-white"
          >
            {balances.members.map((member) => (
              <MemberBalanceRow key={member.id} member={member} group={group} />
            ))}
          </ul>
        </Section>
        <SuggestedRepayments balances={balances} group={group} />
      </div>
      <SettlementHistory group={group} />
    </div>
  );
}
