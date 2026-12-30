import type { Group, GroupMember, Prisma } from '../../generated/prisma/client';
import { conflict, forbidden, notFound } from '../../lib/errors';
import { prisma } from '../../lib/prisma';

type Database = Prisma.TransactionClient;

// Outsiders get "not found", so they cannot learn which groups exist.
export async function requireMember(groupId: string, userId: string, db: Database = prisma) {
  const member = await db.groupMember.findUnique({
    where: { groupId_userId: { groupId, userId }, status: 'ACTIVE' },
    include: { group: true },
  });
  if (!member) throw notFound('This group was not found.');
  return member;
}

export function requireOwner(group: Group, userId: string) {
  if (group.ownerId !== userId) throw forbidden('Only the group owner can do this.');
}

export function requireOpen(group: Group) {
  if (group.archivedAt) throw conflict('GROUP_ARCHIVED', 'This group is archived and read-only.');
}

// Changes to the same group wait for each other, so every rule is checked against current data.
// Without a limit, requests waiting for a busy group could hold every database connection.
export async function lockGroup(tx: Database, groupId: string) {
  await tx.$executeRaw`SET LOCAL lock_timeout = '4s'`;
  await tx.$queryRaw`SELECT id FROM groups WHERE id = ${groupId}::uuid FOR UPDATE`;
}

export function changeGroup<Result>(
  groupId: string,
  userId: string,
  change: (tx: Database, member: GroupMember & { group: Group }) => Promise<Result>,
) {
  return prisma.$transaction(async (tx) => {
    await lockGroup(tx, groupId);
    const member = await requireMember(groupId, userId, tx);
    requireOpen(member.group);
    return change(tx, member);
  });
}
