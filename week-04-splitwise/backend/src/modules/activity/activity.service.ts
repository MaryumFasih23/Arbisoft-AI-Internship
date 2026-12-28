import type { Prisma } from '../../generated/prisma/client';
import { minorDigits } from '../../lib/currency';
import { newestFirst, toPage, type Page } from '../../lib/pagination';
import { prisma } from '../../lib/prisma';

type Action =
  | 'created'
  | 'renamed'
  | 'archived'
  | 'owner_changed'
  | 'joined'
  | 'left'
  | 'removed'
  | 'sent'
  | 'resent'
  | 'revoked'
  | 'declined'
  | 'updated'
  | 'voided';

interface Activity {
  groupId: string;
  actorId: string;
  entityType: 'group' | 'member' | 'invitation' | 'expense' | 'settlement';
  entityId: string;
  action: Action;
  beforeData?: Prisma.InputJsonObject;
  afterData?: Prisma.InputJsonObject;
}

// Takes the transaction of the change, so an action and its history are saved together.
export async function recordActivity(tx: Prisma.TransactionClient, data: Activity) {
  await tx.activityLog.create({ data });
}

async function findActivity(where: Prisma.ActivityLogWhereInput, page: Page) {
  const { cursorFilter, ...query } = newestFirst(page);
  const rows = await prisma.activityLog.findMany({
    where: { ...where, ...cursorFilter },
    include: {
      actor: { select: { displayName: true } },
      group: { select: { name: true, currency: true } },
    },
    ...query,
  });
  return toPage(rows, page, ({ actor, group, ...row }) => ({
    id: row.id,
    groupId: row.groupId,
    groupName: group.name,
    currency: group.currency,
    minorDigits: minorDigits(group.currency),
    actorName: actor.displayName,
    entityType: row.entityType,
    entityId: row.entityId,
    action: row.action,
    beforeData: row.beforeData,
    afterData: row.afterData,
    createdAt: row.createdAt,
  }));
}

export const listGroupActivity = (groupId: string, page: Page) => findActivity({ groupId }, page);

export const listUserActivity = (userId: string, page: Page) =>
  findActivity({ group: { members: { some: { userId, status: 'ACTIVE' } } } }, page);
