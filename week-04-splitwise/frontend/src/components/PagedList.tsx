import type { ReactNode } from 'react';
import type { PagesQuery } from '../lib/use-pages';
import { Button } from './Button';
import { ErrorState } from './ErrorState';

interface Props<Item> {
  query: PagesQuery<Item>;
  label: string;
  empty: ReactNode;
  children: (item: Item) => ReactNode;
}

// Shows a list with its loading, error and empty states.
export function PagedList<Item extends { id: string }>({
  query,
  label,
  empty,
  children,
}: Props<Item>) {
  if (query.isPending) {
    return (
      <div role="status" aria-label={`Loading ${label}`} className="grid gap-3">
        {[0, 1, 2].map((row) => (
          <div
            key={row}
            className="bg-line h-14 animate-pulse rounded-lg motion-reduce:animate-none"
          />
        ))}
      </div>
    );
  }
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  if (query.data.length === 0) {
    return (
      <div className="border-line text-muted rounded-xl border border-dashed p-6">{empty}</div>
    );
  }

  return (
    <div className="grid gap-3">
      <ul
        aria-label={label}
        className="border-line divide-line divide-y overflow-hidden rounded-xl border bg-white"
      >
        {query.data.map((item) => (
          <li key={item.id}>{children(item)}</li>
        ))}
      </ul>
      {query.hasNextPage && (
        <Button
          variant="secondary"
          loading={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          Show more
        </Button>
      )}
    </div>
  );
}
