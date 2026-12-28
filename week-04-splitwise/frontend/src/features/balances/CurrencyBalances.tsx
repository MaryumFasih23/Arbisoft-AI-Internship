import { ErrorState } from '../../components/ErrorState';
import { Section } from '../../components/Section';
import { formatMoney } from '../../lib/money';
import { useCurrencyBalances } from './balances-api';
import { NetAmount } from './NetAmount';

// The dashboard totals. Currencies are never added together.
export function CurrencyBalances() {
  const { data, error, refetch } = useCurrencyBalances();

  if (data?.items.length === 0) return null;
  return (
    <Section title="Your balances">
      {data ? (
        <ul aria-label="your balances" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data.items.map((balance) => (
            <li
              key={balance.currency}
              className="border-line grid gap-1 rounded-xl border bg-white px-4 py-3"
            >
              <span className="text-muted text-sm">{balance.currency}</span>
              <span className="text-lg">
                <NetAmount net={balance.netMinor} currency={balance} isYou />
              </span>
              {balance.owedMinor !== '0' && balance.owesMinor !== '0' && (
                <span className="text-muted text-sm">
                  Owed to you {formatMoney(balance.owedMinor, balance)}, you owe{' '}
                  {formatMoney(balance.owesMinor, balance)}
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : (
        <div
          role="status"
          aria-label="Loading balances"
          className="bg-line h-20 animate-pulse rounded-xl motion-reduce:animate-none"
        />
      )}
    </Section>
  );
}
