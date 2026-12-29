import { Section } from '../../components/Section';
import { formatMoney, type Currency } from '../../lib/money';
import type { Report } from './reports-api';

const percentFormat = new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 1 });

// Only for display. Amounts themselves are never turned into floating-point numbers.
const ratio = (part: string, whole: string) =>
  Number((BigInt(part) * 10_000n) / BigInt(whole)) / 10_000;

export function CategorySpending({ report, currency }: { report: Report; currency: Currency }) {
  const { categories, totalMinor } = report;
  // The categories are sorted, so the first one is the largest and gets the longest bar.
  const largest = categories[0]?.amountMinor ?? '1';

  return (
    <Section title="By category">
      <ul
        aria-label="spending by category"
        className="border-line grid gap-5 rounded-xl border bg-white p-4"
      >
        {categories.map(({ category, amountMinor, count }) => (
          <li key={category} className="grid gap-1.5">
            <div className="flex flex-wrap justify-between gap-x-4">
              <span className="font-medium">{category}</span>
              <span className="font-semibold">{formatMoney(amountMinor, currency)}</span>
            </div>
            <div
              aria-hidden
              className="bg-brand h-2 min-w-1 rounded-r"
              style={{ width: `${ratio(amountMinor, largest) * 100}%` }}
            />
            <span className="text-muted text-sm">
              {percentFormat.format(ratio(amountMinor, totalMinor))} of the total, {count}{' '}
              {count === 1 ? 'expense' : 'expenses'}
            </span>
          </li>
        ))}
      </ul>
    </Section>
  );
}
