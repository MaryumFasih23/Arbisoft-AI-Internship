import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { createToken, hashToken } from '../../lib/tokens';
import { createAccessToken } from './access-token';

export const SESSION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;
// Allows a retry when the response carrying the new token was lost.
const REUSE_GRACE_MS = 10_000;

const createRefreshToken = (sessionId: string) => `${sessionId}.${createToken()}`;

export async function createSession(userId: string) {
  const id = crypto.randomUUID();
  const refreshToken = createRefreshToken(id);
  const expiresAt = new Date(Date.now() + SESSION_LIFETIME_MS);

  await prisma.$transaction([
    prisma.authSession.deleteMany({ where: { userId, expiresAt: { lt: new Date() } } }),
    prisma.authSession.create({
      data: { id, userId, refreshTokenHash: hashToken(refreshToken), expiresAt },
    }),
  ]);
  return { refreshToken, expiresAt, accessToken: createAccessToken(userId, id) };
}

// Replaces the refresh token. Reusing a replaced token ends the session, since it may be stolen.
export async function rotateSession(refreshToken: string) {
  const sessionId = refreshToken.slice(0, 36);
  if (!z.uuid().safeParse(sessionId).success) return undefined;

  const tokenHash = hashToken(refreshToken);
  const now = new Date();

  return prisma.$transaction(async (tx) => {
    // The lock makes parallel refreshes run one after the other.
    await tx.$queryRaw`SELECT id FROM auth_sessions WHERE id = ${sessionId}::uuid FOR UPDATE`;
    const session = await tx.authSession.findFirst({
      where: { id: sessionId, revokedAt: null, expiresAt: { gt: now } },
    });
    if (!session) return undefined;

    const isCurrent = session.refreshTokenHash === tokenHash;
    const isRetry =
      session.previousTokenHash === tokenHash &&
      session.rotatedAt !== null &&
      now.getTime() - session.rotatedAt.getTime() < REUSE_GRACE_MS;

    if (!isCurrent && !isRetry) {
      await tx.authSession.update({ where: { id: session.id }, data: { revokedAt: now } });
      return undefined;
    }

    const nextToken = createRefreshToken(session.id);
    await tx.authSession.update({
      where: { id: session.id },
      data: {
        refreshTokenHash: hashToken(nextToken),
        ...(isCurrent && { previousTokenHash: tokenHash, rotatedAt: now }),
      },
    });
    return {
      userId: session.userId,
      refreshToken: nextToken,
      expiresAt: session.expiresAt,
      accessToken: createAccessToken(session.userId, session.id),
    };
  });
}

export async function revokeSession(refreshToken: string) {
  const tokenHash = hashToken(refreshToken);
  await prisma.authSession.updateMany({
    where: {
      OR: [{ refreshTokenHash: tokenHash }, { previousTokenHash: tokenHash }],
      revokedAt: null,
    },
    data: { revokedAt: new Date() },
  });
}

export async function isSessionActive(sessionId: string, userId: string) {
  const session = await prisma.authSession.findFirst({
    where: { id: sessionId, userId, revokedAt: null, expiresAt: { gt: new Date() } },
    select: { id: true },
  });
  return session !== null;
}
