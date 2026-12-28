import type { ActionTokenType, Prisma } from '../../generated/prisma/client';
import { runInBackground } from '../../lib/background';
import { AppError, unauthorized } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { createToken, hashToken } from '../../lib/tokens';
import { getProfile, toProfile } from '../users/users.service';
import {
  sendAccountExistsEmail,
  sendPasswordResetEmail,
  sendVerificationEmail,
} from './auth.emails';
import type { LoginInput, RegisterInput, ResetPasswordInput } from './auth.schemas';
import { hashPassword, verifyPassword } from './password';
import { createSession, rotateSession } from './session.service';

const MINUTE = 60_000;
const tokenLifetimes: Record<ActionTokenType, number> = {
  VERIFY_EMAIL: 24 * 60 * MINUTE,
  RESET_PASSWORD: 30 * MINUTE,
};

// Only the newest link of each type works.
async function issueToken(userId: string, type: ActionTokenType) {
  const token = createToken();
  const expiresAt = new Date(Date.now() + tokenLifetimes[type]);
  await prisma.$transaction([
    prisma.actionToken.deleteMany({ where: { userId, type } }),
    prisma.actionToken.create({ data: { userId, type, tokenHash: hashToken(token), expiresAt } }),
  ]);
  return token;
}

// The conditional update lets only one of several parallel requests use the token.
async function consumeToken(tx: Prisma.TransactionClient, token: string, type: ActionTokenType) {
  const now = new Date();
  const [used] = await tx.actionToken.updateManyAndReturn({
    where: { tokenHash: hashToken(token), type, usedAt: null, expiresAt: { gt: now } },
    data: { usedAt: now },
    select: { userId: true },
  });
  if (!used) {
    throw new AppError(400, 'INVALID_TOKEN', 'This link is invalid, expired or already used.');
  }
  return used.userId;
}

async function sendVerification(user: { id: string; email: string }) {
  await sendVerificationEmail(user.email, await issueToken(user.id, 'VERIFY_EMAIL'));
}

// Behaves the same for new and existing addresses, so it does not reveal who has an account.
export async function register({ email, displayName, password }: RegisterInput) {
  const passwordHash = await hashPassword(password);
  const { count } = await prisma.user.createMany({
    data: { email, displayName, passwordHash },
    skipDuplicates: true,
  });
  if (count === 0) {
    // An unconfirmed account belongs to nobody yet, so the latest registration wins.
    await prisma.user.updateMany({
      where: { email, verifiedAt: null },
      data: { displayName, passwordHash },
    });
  }

  runInBackground('registration email', async () => {
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    await (user.verifiedAt ? sendAccountExistsEmail(email) : sendVerification(user));
  });
}

export async function verifyEmail(token: string) {
  await prisma.$transaction(async (tx) => {
    const id = await consumeToken(tx, token, 'VERIFY_EMAIL');
    await tx.user.update({ where: { id }, data: { verifiedAt: new Date() } });
  });
}

export function resendVerification(email: string) {
  runInBackground('verification email', async () => {
    const user = await prisma.user.findUnique({ where: { email } });
    if (user && !user.verifiedAt) await sendVerification(user);
  });
}

export async function login({ email, password }: LoginInput) {
  const user = await prisma.user.findUnique({ where: { email } });
  const valid = await verifyPassword(user?.passwordHash, password);
  if (!user || !valid) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'The email or password is incorrect.');
  }
  if (!user.verifiedAt) {
    throw new AppError(403, 'EMAIL_NOT_VERIFIED', 'Confirm your email address before logging in.');
  }
  return { ...(await createSession(user.id)), user: toProfile(user) };
}

export async function refresh(refreshToken: string | undefined) {
  const session = refreshToken ? await rotateSession(refreshToken) : undefined;
  if (!session) throw unauthorized('Your session has ended. Please log in again.');
  return { ...session, user: await getProfile(session.userId) };
}

export function requestPasswordReset(email: string) {
  runInBackground('password reset email', async () => {
    const user = await prisma.user.findUnique({ where: { email } });
    if (user) await sendPasswordResetEmail(email, await issueToken(user.id, 'RESET_PASSWORD'));
  });
}

// Ends every session, because the old password may have been known to someone else.
export async function resetPassword({ token, password }: ResetPasswordInput) {
  const passwordHash = await hashPassword(password);
  await prisma.$transaction(async (tx) => {
    const userId = await consumeToken(tx, token, 'RESET_PASSWORD');
    const now = new Date();
    await tx.user.update({ where: { id: userId }, data: { passwordHash } });
    // Opening the emailed link also proves who owns the address.
    await tx.user.updateMany({
      where: { id: userId, verifiedAt: null },
      data: { verifiedAt: now },
    });
    await tx.authSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: now },
    });
  });
}
