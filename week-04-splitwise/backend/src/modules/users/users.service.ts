import type { User } from '../../generated/prisma/client';
import { prisma } from '../../lib/prisma';

export const toProfile = ({ id, email, displayName, createdAt }: User) => ({
  id,
  email,
  displayName,
  createdAt,
});

export const getProfile = async (id: string) =>
  toProfile(await prisma.user.findUniqueOrThrow({ where: { id } }));

export const updateProfile = async (id: string, data: { displayName: string }) =>
  toProfile(await prisma.user.update({ where: { id }, data }));
