import { conflict, forbidden, notFound } from '../../lib/errors';
import { oldestFirst, toPage, type Page } from '../../lib/pagination';
import { prisma } from '../../lib/prisma';
import type { Prisma } from '../../generated/prisma/client';
import { recordActivity } from '../activity/activity.service';
import { requireSettledMember } from '../balances/balances.service';
import { changeGroup, requireMember, requireOwner } from './group-access';

export async function listMembers(groupId: string, userId: string, page: Page) {
  const { group } = await requireMember(groupId, userId);
  const { cursorFilter, ...query } = oldestFirst(page);
  const rows = await prisma.groupMember.findMany({
    where: { groupId, status: 'ACTIVE', ...cursorFilter },
    include: { user: { select: { displayName: true, email: true } } },
    ...query,
  });

  return toPage(rows, page, (member) => ({
    id: member.id,
    displayName: member.user.displayName,
    // Only the owner manages members, so others do not need their addresses.
    email: group.ownerId === userId ? member.user.email : undefined,
    isOwner: member.userId === group.ownerId,
    isYou: member.userId === userId,
    joinedAt: member.joinedAt,
  }));
}

async function findActiveMember(tx: Prisma.TransactionClient, groupId: string, memberId: string) {
  const member = await tx.groupMember.findFirst({
    where: { id: memberId, groupId, status: 'ACTIVE' },
    include: { user: { select: { displayName: true } } },
  });
  if (!member) throw notFound('This member was not found.');
  return member;
}

// Members remove themselves to leave the group. The membership stays for the financial history.
export async function removeMember(groupId: string, userId: string, memberId: string) {
  await changeGroup(groupId, userId, async (tx, { id: ownMemberId, group }) => {
    const isLeaving = memberId === ownMemberId;
    if (!isLeaving && group.ownerId !== userId) {
      throw forbidden('Only the group owner can remove other members.');
    }

    const member = await findActiveMember(tx, groupId, memberId);
    if (member.userId === group.ownerId) {
      throw conflict('OWNER_CANNOT_LEAVE', 'Transfer the ownership before leaving the group.');
    }
    await requireSettledMember(tx, groupId, memberId);

    await tx.groupMember.update({
      where: { id: memberId },
      data: { status: 'LEFT', leftAt: new Date() },
    });
    await recordActivity(tx, {
      groupId,
      actorId: userId,
      entityType: 'member',
      entityId: memberId,
      action: isLeaving ? 'left' : 'removed',
      beforeData: { displayName: member.user.displayName },
    });
  });
}

export async function transferOwnership(groupId: string, userId: string, memberId: string) {
  await changeGroup(groupId, userId, async (tx, { id: ownMemberId, group }) => {
    requireOwner(group, userId);
    if (memberId === ownMemberId) {
      throw conflict('ALREADY_OWNER', 'You already own this group.');
    }

    const member = await findActiveMember(tx, groupId, memberId);
    await tx.group.update({ where: { id: groupId }, data: { ownerId: member.userId } });
    await recordActivity(tx, {
      groupId,
      actorId: userId,
      entityType: 'group',
      entityId: groupId,
      action: 'owner_changed',
      beforeData: { memberId: ownMemberId },
      afterData: { memberId, displayName: member.user.displayName },
    });
  });
}
