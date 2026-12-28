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

export type PagesQuery<Item> = ReturnType<typeof usePages<Item>>;
