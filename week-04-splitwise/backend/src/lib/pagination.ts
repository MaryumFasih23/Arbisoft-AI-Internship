import { z } from 'zod';

// IDs are UUIDv7 values, which sort by creation time and can therefore be used as cursors.
export const pageSchema = z.object({
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type Page = z.infer<typeof pageSchema>;

export const newestFirst = ({ cursor, limit }: Page) => ({
  cursorFilter: { id: { lt: cursor } },
  orderBy: { id: 'desc' as const },
  take: limit + 1,
});

export const oldestFirst = ({ cursor, limit }: Page) => ({
  cursorFilter: { id: { gt: cursor } },
  orderBy: { id: 'asc' as const },
  take: limit + 1,
});

// Queries read one extra row to find out whether there is another page.
export function toPage<Row extends { id: string }, Item>(
  rows: Row[],
  { limit }: Page,
  toItem: (row: Row) => Item,
) {
  const items = rows.slice(0, limit);
  return {
    items: items.map(toItem),
    nextCursor: rows.length > limit ? items[items.length - 1]!.id : null,
  };
}
