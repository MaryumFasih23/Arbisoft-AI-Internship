import { Link } from 'react-router';

export function Logo() {
  return (
    <Link to="/" className="inline-flex min-h-11 items-center gap-2 rounded text-lg font-semibold">
      <img src="/favicon.svg" alt="" className="size-7" />
      Shared Expenses
    </Link>
  );
}
