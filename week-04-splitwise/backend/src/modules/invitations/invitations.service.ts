import type { Invitation, Prisma } from '../../generated/prisma/client';
import { runInBackground } from '../../lib/background';
import { AppError, conflict, notFound } from '../../lib/errors';
import { newestFirst, toPage, type Page } from '../../lib/pagination';
import { prisma } from '../../lib/prisma';
import { createToken, hashToken } from '../../lib/tokens';
import { recordActivity } from '../activity/activity.service';
import { changeGroup, lockGroup, requireMember, requireOwner } from '../groups/group-access';
import { sendInvitationEmail } from './invitation-email';

const LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

const isExpired = ({ expiresAt }: Invitation) => expiresAt <= new Date();

function getStatus(invitation: Invitation) {
  if (invitation.status === 'PENDING' && isExpired(invitation)) return 'expired';
  return invitation.status.toLowerCase();
}

const toInvitation = (invitation: Invitation) => ({
  id: invitation.id,
  email: invitation.email,
  status: getStatus(invitation),
  expiresAt: invitation.expiresAt,
});

function newToken() {
  const token = createToken();
  return {
    token,
    data: { tokenHash: hashToken(token), expiresAt: new Date(Date.now() + LIFETIME_MS) },
  };
}

function emailInvitation(invitation: Invitation, token: string) {
  runInBackground('invitation email', async () => {
    const { group, inviter } = await prisma.invitation.findUniqueOrThrow({
      where: { id: invitation.id },
      include: { group: true, inviter: true },
    });
    await sendInvitationEmail(invitation.email, {
      groupName: group.name,
      inviterName: inviter.displayName,
      token,
    });
  });
}

const recordInvitation = (
  tx: Prisma.TransactionClient,
  { id, groupId }: Invitation,
  actorId: string,
  action: 'sent' | 'resent' | 'revoked' | 'declined',
) => recordActivity(tx, { groupId, actorId, entityType: 'invitation', entityId: id, action });

export async function listInvitations(groupId: string, userId: string, page: Page) {
  const { group } = await requireMember(groupId, userId);
  requireOwner(group, userId);

  const { cursorFilter, ...query } = newestFirst(page);
  const rows = await prisma.invitation.findMany({
    where: { groupId, status: 'PENDING', ...cursorFilter },
    ...query,
  });
  return toPage(rows, page, toInvitation);
}

export async function sendInvitation(groupId: string, userId: string, email: string) {
  const { token, data } = newToken();
  const invitation = await changeGroup(groupId, userId, async (tx, { group }) => {
    requireOwner(group, userId);

    const member = await tx.groupMember.findFirst({
      where: { groupId, status: 'ACTIVE', user: { email } },
      select: { id: true },
    });
    if (member) throw conflict('ALREADY_MEMBER', 'This person is already in the group.');

    const pending = await tx.invitation.findFirst({ where: { groupId, email, status: 'PENDING' } });
    if (pending && !isExpired(pending)) {
      throw conflict('ALREADY_INVITED', 'This person already has a pending invitation.');
    }

    const saved = pending
      ? await tx.invitation.update({
          where: { id: pending.id },
          data: { ...data, invitedBy: userId },
        })
      : await tx.invitation.create({ data: { ...data, groupId, email, invitedBy: userId } });
    await recordInvitation(tx, saved, userId, 'sent');
    return saved;
  });

  emailInvitation(invitation, token);
  return toInvitation(invitation);
}

const closed = () =>
  conflict('INVITATION_CLOSED', 'This invitation has already been used or withdrawn.');

async function updatePending(
  id: string,
  userId: string,
  action: 'resent' | 'revoked',
  data: Prisma.InvitationUpdateInput,
) {
  const found = await prisma.invitation.findUnique({ where: { id } });
  if (!found) throw notFound('This invitation was not found.');

  return changeGroup(found.groupId, userId, async (tx, { group }) => {
    requireOwner(group, userId);
    const [updated] = await tx.invitation.updateManyAndReturn({
      where: { id, status: 'PENDING' },
      data,
    });
    if (!updated) throw closed();
    await recordInvitation(tx, updated, userId, action);
    return updated;
  });
}

// The new link replaces the old one.
export async function resendInvitation(id: string, userId: string) {
  const { token, data } = newToken();
  const invitation = await updatePending(id, userId, 'resent', data);
  emailInvitation(invitation, token);
  return toInvitation(invitation);
}

export async function revokeInvitation(id: string, userId: string) {
  await updatePending(id, userId, 'revoked', { status: 'REVOKED' });
}

async function findByToken(token: string) {
  const invitation = await prisma.invitation.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { group: true, inviter: true },
  });
  if (!invitation) throw notFound('This invitation is invalid or was replaced by a newer one.');
  return invitation;
}

export async function previewInvitation(token: string) {
  const { group, inviter, ...invitation } = await findByToken(token);
  return {
    email: invitation.email,
    status: getStatus(invitation),
    expiresAt: invitation.expiresAt,
    groupName: group.name,
    inviterName: inviter.displayName,
  };
}

// Runs an answer from the invited person after checking that the invitation is theirs.
async function answerInvitation(
  token: string,
  userId: string,
  answer: (tx: Prisma.TransactionClient, invitation: Invitation) => Promise<void>,
) {
  const { id, groupId } = await findByToken(token);
  await prisma.$transaction(async (tx) => {
    await lockGroup(tx, groupId);
    // Read again, because the invitation may have changed while waiting for the lock.
    const invitation = await tx.invitation.findUniqueOrThrow({ where: { id } });
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });

    if (invitation.email !== user.email) {
      throw new AppError(
        403,
        'INVITATION_FOR_OTHER_EMAIL',
        'This invitation was sent to another email address.',
      );
    }
    if (invitation.status !== 'PENDING' || invitation.tokenHash !== hashToken(token)) {
      throw closed();
    }
    if (isExpired(invitation)) {
      throw conflict('INVITATION_EXPIRED', 'This invitation has expired. Ask for a new one.');
    }
    await answer(tx, invitation);
  });
  return { groupId };
}

export const acceptInvitation = (token: string, userId: string) =>
  answerInvitation(token, userId, async (tx, { id, groupId }) => {
    const now = new Date();
    await tx.invitation.update({
      where: { id },
      data: { status: 'ACCEPTED', acceptedAt: now },
    });
    // Someone who left before gets the same membership back, together with its history.
    const member = await tx.groupMember.upsert({
      where: { groupId_userId: { groupId, userId } },
      create: { groupId, userId },
      update: { status: 'ACTIVE', leftAt: null, joinedAt: now },
    });
    await recordActivity(tx, {
      groupId,
      actorId: userId,
      entityType: 'member',
      entityId: member.id,
      action: 'joined',
    });
  });

export const declineInvitation = (token: string, userId: string) =>
  answerInvitation(token, userId, async (tx, { id }) => {
    const declined = await tx.invitation.update({ where: { id }, data: { status: 'DECLINED' } });
    await recordInvitation(tx, declined, userId, 'declined');
  });
