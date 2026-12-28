import { formatMoney, type Currency } from '../../lib/money';

interface Props {
  net: string;
  currency: Currency;
  isYou?: boolean;
}

// Says who owes whom in words, so the meaning does not depend on a sign or a colour.
export function NetAmount({ net, currency, isYou = false }: Props) {
  const amount = BigInt(net);
  if (amount === 0n)
    return <span className="text-muted">{isYou ? 'You are settled up' : 'Settled up'}</span>;

  const owes = amount < 0n;
  const label = isYou ? (owes ? 'You owe' : 'You are owed') : owes ? 'Owes' : 'Is owed';
  return (
    <span className={`font-semibold ${owes ? 'text-danger' : 'text-success'}`}>
      {label} {formatMoney(owes ? -amount : amount, currency)}
    </span>
  );
}
