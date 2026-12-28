import type { Request, Response } from 'express';
import { z } from 'zod';
import { pageSchema } from '../../lib/pagination';
import { emailOnlySchema } from '../auth/auth.schemas';
import { groupParams } from '../groups/groups.schemas';
import * as service from './invitations.service';

const invitationParams = z.object({ invitationId: z.uuid() });
const tokenParams = z.object({ token: z.string().max(200) });

export async function list(req: Request, res: Response) {
  const { groupId } = groupParams.parse(req.params);
  res.json(await service.listInvitations(groupId, req.userId, pageSchema.parse(req.query)));
}

export async function send(req: Request, res: Response) {
  const { groupId } = groupParams.parse(req.params);
  const { email } = emailOnlySchema.parse(req.body);
  res.status(201).json(await service.sendInvitation(groupId, req.userId, email));
}

export async function resend(req: Request, res: Response) {
  const { invitationId } = invitationParams.parse(req.params);
  res.json(await service.resendInvitation(invitationId, req.userId));
}

export async function revoke(req: Request, res: Response) {
  const { invitationId } = invitationParams.parse(req.params);
  await service.revokeInvitation(invitationId, req.userId);
  res.sendStatus(204);
}

export async function preview(req: Request, res: Response) {
  res.json(await service.previewInvitation(tokenParams.parse(req.params).token));
}

export async function accept(req: Request, res: Response) {
  res.json(await service.acceptInvitation(tokenParams.parse(req.params).token, req.userId));
}

export async function decline(req: Request, res: Response) {
  res.json(await service.declineInvitation(tokenParams.parse(req.params).token, req.userId));
}
