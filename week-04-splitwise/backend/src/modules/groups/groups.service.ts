import type { Prisma } from '../../generated/prisma/client';
import { minorDigits } from '../../lib/currency';
import { newestFirst, toPage } from '../../lib/pagination';
import { prisma } from '../../lib/prisma';
import { recordActivity } from '../activity/activity.service';
import { requireSettledGroup } from '../balances/balances.service';
import { changeGroup, requireMember, requireOwner } from './group-access';
import type { CreateGroupInput, ListGroupsQuery } from './groups.schemas';

const summary = {
  _count: { select: { members: { where: { status: 'ACTIVE' } } } },
} satisfies Prisma.GroupInclude;

type GroupSummary = Prisma.GroupGetPayload<{ include: typeof summary }>;

const toGroup = ({ _count, ownerId, ...group }: GroupSummary, userId: string) => ({
  ...group,
  minorDigits: minorDigits(group.currency),
  isOwner: ownerId === userId,
  memberCount: _count.members,
});

export async function listGroups(userId: string, { archived, ...page }: ListGroupsQuery) {
  const { cursorFilter, ...query } = newestFirst(page);
  const rows = await prisma.group.findMany({
    where: {
      members: { some: { userId, status: 'ACTIVE' } },
      archivedAt: archived ? { not: null } : null,
      ...cursorFilter,
    },
    include: summary,
    ...query,
  });
  return toPage(rows, page, (group) => toGroup(group, userId));
}

export async function getGroup(groupId: string, userId: string) {
  await requireMember(groupId, userId);
  const group = await prisma.group.findUniqueOrThrow({
    where: { id: groupId },
    include: summary,
  });
  return toGroup(group, userId);
}

export function createGroup(userId: string, { name, currency }: CreateGroupInput) {
  return prisma.$transaction(async (tx) => {
    const group = await tx.group.create({
      data: { name, currency, ownerId: userId, members: { create: { userId } } },
      include: summary,
    });
    await recordActivity(tx, {
      groupId: group.id,
      actorId: userId,
      entityType: 'group',
      entityId: group.id,
      action: 'created',
      afterData: { name, currency },
    });
    return toGroup(group, userId);
  });
}

export function renameGroup(groupId: string, userId: string, name: string) {
  return changeGroup(groupId, userId, async (tx, { group }) => {
    requireOwner(group, userId);
    const renamed = await tx.group.update({
      where: { id: groupId },
      data: { name },
      include: summary,
    });
    if (name !== group.name) {
      await recordActivity(tx, {
        groupId,
        actorId: userId,
        entityType: 'group',
        entityId: groupId,
        action: 'renamed',
        beforeData: { name: group.name },
        afterData: { name },
      });
    }
    return toGroup(renamed, userId);
  });
}

export function archiveGroup(groupId: string, userId: string) {
  return changeGroup(groupId, userId, async (tx, { group }) => {
    requireOwner(group, userId);
    await requireSettledGroup(tx, groupId);

    const archived = await tx.group.update({
      where: { id: groupId },
      data: { archivedAt: new Date() },
      include: summary,
    });
    await tx.invitation.updateMany({
      where: { groupId, status: 'PENDING' },
      data: { status: 'REVOKED' },
    });
    await recordActivity(tx, {
      groupId,
      actorId: userId,
      entityType: 'group',
      entityId: groupId,
      action: 'archived',
    });
    return toGroup(archived, userId);
  });
}
