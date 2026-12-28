import { useInfiniteQuery, type QueryKey } from '@tanstack/react-query';
import { api } from './api';

interface Page<Item> {
  items: Item[];
  nextCursor: string | null;
}

// Loads a list page by page and returns its items as one array.
export function usePages<Item>(queryKey: QueryKey, path: string) {
  return useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam, signal }) => {
      const query = pageParam ? `${path.includes('?') ? '&' : '?'}cursor=${pageParam}` : '';
      return api<Page<Item>>(path + query, { signal });
    },
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
    select: ({ pages }) => pages.flatMap(({ items }) => items),
  });
}

// For choices that need the complete list, such as the members in an expense form.
export async function loadAll<Item>(path: string, signal: AbortSignal) {
  const items: Item[] = [];
  let cursor: string | null = '';
  while (cursor !== null) {
    const query: string = cursor && `&cursor=${cursor}`;
    const page: Page<Item> = await api(`${path}?limit=50${query}`, { signal });
    items.push(...page.items);
    cursor = page.nextCursor;
  }
  return items;
}

export type PagesQuery<Item> = ReturnType<typeof usePages<Item>>;
