import { randomUUID } from 'node:crypto';
import { prisma } from '../src/lib/prisma';
import { hashPassword } from '../src/modules/auth/password';
import { PASSWORD } from './client';

// Unique data lets test files share the database and run in parallel.
export const uniqueEmail = () => `${randomUUID()}@example.com`;

const passwordHash = hashPassword(PASSWORD);

export const createUser = async (data: { displayName?: string; verifiedAt?: null } = {}) =>
  prisma.user.create({
    data: {
      email: uniqueEmail(),
      displayName: 'Test User',
      passwordHash: await passwordHash,
      verifiedAt: new Date(),
      ...data,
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
