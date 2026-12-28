import { randomUUID } from 'node:crypto';
import { prisma } from '../src/lib/prisma';

// Unique data lets test files share the database and run in parallel.
export const uniqueEmail = () => `${randomUUID()}@example.com`;

export const createUser = (displayName = 'Test User') =>
  prisma.user.create({
    data: {
      email: uniqueEmail(),
      displayName,
      passwordHash: 'not-a-real-hash',
      verifiedAt: new Date(),
    },
  });

export async function createGroup(ownerId: string) {
  const group = await prisma.group.create({
    data: { ownerId, name: 'Flat', currency: 'PKR', members: { create: { userId: ownerId } } },
    include: { members: true },
  });
  return { group, owner: group.members[0]! };
}

export const addMember = (groupId: string, userId: string) =>
  prisma.groupMember.create({ data: { groupId, userId } });
