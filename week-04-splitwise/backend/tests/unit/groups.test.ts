import type { Group } from '../../src/generated/prisma/client';
import { newestFirst, toPage } from '../../src/lib/pagination';
import { requireOpen, requireOwner } from '../../src/modules/groups/group-access';
import { createGroupSchema, renameGroupSchema } from '../../src/modules/groups/groups.schemas';

const group: Group = {
  id: 'group',
  ownerId: 'owner',
  name: 'Flat',
  currency: 'PKR',
  archivedAt: null,
  createdAt: new Date(),
};

describe('group rules', () => {
  it('lets only the owner manage the group', () => {
    expect(() => requireOwner(group, 'owner')).not.toThrow();
    expect(() => requireOwner(group, 'member')).toThrow('Only the group owner can do this.');
  });

  it('keeps archived groups read-only', () => {
    expect(() => requireOpen(group)).not.toThrow();
    expect(() => requireOpen({ ...group, archivedAt: new Date() })).toThrow('archived');
  });
});

describe('group validation', () => {
  it('trims the name', () => {
    expect(createGroupSchema.parse({ name: ' Flat ', currency: 'PKR' })).toEqual({
      name: 'Flat',
      currency: 'PKR',
    });
  });

  it.each([
    { name: ' ', currency: 'PKR' },
    { name: 'x'.repeat(101), currency: 'PKR' },
    { name: 'Flat', currency: 'pkr' },
    { name: 'Flat', currency: 'XXZ' },
    { name: 'Flat' },
  ])('rejects %j', (input) => {
    expect(createGroupSchema.safeParse(input).success).toBe(false);
  });

  it('does not allow changing the currency', () => {
    expect(renameGroupSchema.safeParse({ name: 'Flat', currency: 'USD' }).success).toBe(false);
  });
});

describe('pagination', () => {
  const page = { limit: 2 };
  const rows = [{ id: 'c' }, { id: 'b' }, { id: 'a' }];
  const getId = ({ id }: { id: string }) => id;

  it('returns a cursor only when there are more rows', () => {
    expect(newestFirst(page).take).toBe(3);
    expect(toPage(rows, page, getId)).toEqual({ items: ['c', 'b'], nextCursor: 'b' });
    expect(toPage(rows.slice(0, 2), page, getId)).toEqual({ items: ['c', 'b'], nextCursor: null });
  });
});
