import { Section } from '../../components/Section';
import { formatMoney, type Currency } from '../../lib/money';
import { NetAmount } from '../balances/NetAmount';
import type { Report } from './reports-api';

export function MemberSpending({ report, currency }: { report: Report; currency: Currency }) {
  return (
    <Section title="By member">
      <ul
        aria-label="spending by member"
        className="border-line divide-line divide-y rounded-xl border bg-white"
      >
        {report.members.map((member) => (
          <li key={member.id} className="grid gap-2 px-4 py-3">
            <span className="font-medium wrap-anywhere">
              {member.displayName}
              {member.isYou && ' (you)'}
              {!member.isActive && <span className="text-muted"> (left the group)</span>}
            </span>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-[2fr_2fr_3fr] lg:grid-cols-2 xl:grid-cols-[2fr_2fr_3fr]">
              <div>
                <dt className="text-muted text-sm">Paid</dt>
                <dd>{formatMoney(member.paidMinor, currency)}</dd>
              </div>
              <div>
                <dt className="text-muted text-sm">Share</dt>
                <dd>{formatMoney(member.shareMinor, currency)}</dd>
              </div>
              <div className="max-sm:col-span-2 lg:max-xl:col-span-2">
                <dt className="text-muted text-sm">Balance today</dt>
                <dd>
                  <NetAmount net={member.netMinor} currency={currency} />
                </dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>
    </Section>
  );
}
