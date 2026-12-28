import { Link } from 'react-router';
import { buttonClass } from '../../components/button-class';
import { Section } from '../../components/Section';
import { formatMoney } from '../../lib/money';
import type { Group } from '../groups/groups-api';
import type { GroupBalances } from './balances-api';

export function SuggestedRepayments({
  balances,
  group,
}: {
  balances: GroupBalances;
  group: Group;
}) {
  const { members, repayments } = balances;
  const names = new Map(members.map(({ id, displayName }) => [id, displayName]));

  return (
    <Section
      title="Suggested repayments"
      description="Calculated from the current balances. They settle everyone, and nothing is recorded until you do it."
    >
      {repayments.length === 0 ? (
        <p className="border-line text-muted rounded-xl border border-dashed p-6">
          Everyone is settled up.
        </p>
      ) : (
        <ul
          aria-label="suggested repayments"
          className="border-line divide-line divide-y rounded-xl border bg-white"
        >
          {repayments.map(({ fromId, toId, amountMinor }) => (
            <li
              key={`${fromId}-${toId}`}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3"
            >
              <span className="min-w-0 flex-1 basis-40 wrap-anywhere">
                {names.get(fromId)} pays {names.get(toId)}{' '}
                <strong className="font-semibold">{formatMoney(amountMinor, group)}</strong>
              </span>
              {!group.archivedAt && (
                <Link
                  to={`../settle?from=${fromId}&to=${toId}`}
                  relative="path"
                  aria-label={`Record: ${names.get(fromId)} pays ${names.get(toId)}`}
                  className={buttonClass('secondary')}
                >
                  Record
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
