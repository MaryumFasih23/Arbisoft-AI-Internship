import type { Request, Response } from 'express';
import { pageSchema } from '../../lib/pagination';
import { listGroupActivity } from '../activity/activity.service';
import { requireMember } from './group-access';
import {
  createGroupSchema,
  groupParams,
  listGroupsSchema,
  memberParams,
  renameGroupSchema,
  transferOwnerSchema,
} from './groups.schemas';
import * as groupsService from './groups.service';
import * as membersService from './members.service';

export async function list(req: Request, res: Response) {
  res.json(await groupsService.listGroups(req.userId, listGroupsSchema.parse(req.query)));
}

export async function create(req: Request, res: Response) {
  const group = await groupsService.createGroup(req.userId, createGroupSchema.parse(req.body));
  res.status(201).json(group);
}

export async function get(req: Request, res: Response) {
  const { groupId } = groupParams.parse(req.params);
  res.json(await groupsService.getGroup(groupId, req.userId));
}

export async function rename(req: Request, res: Response) {
  const { groupId } = groupParams.parse(req.params);
  const { name } = renameGroupSchema.parse(req.body);
  res.json(await groupsService.renameGroup(groupId, req.userId, name));
}

export async function archive(req: Request, res: Response) {
  const { groupId } = groupParams.parse(req.params);
  res.json(await groupsService.archiveGroup(groupId, req.userId));
}

export async function listMembers(req: Request, res: Response) {
  const { groupId } = groupParams.parse(req.params);
  res.json(await membersService.listMembers(groupId, req.userId, pageSchema.parse(req.query)));
}

export async function removeMember(req: Request, res: Response) {
  const { groupId, memberId } = memberParams.parse(req.params);
  await membersService.removeMember(groupId, req.userId, memberId);
  res.sendStatus(204);
}

export async function transferOwner(req: Request, res: Response) {
  const { groupId } = groupParams.parse(req.params);
  const { memberId } = transferOwnerSchema.parse(req.body);
  await membersService.transferOwnership(groupId, req.userId, memberId);
  res.sendStatus(204);
}

export async function listActivity(req: Request, res: Response) {
  const { groupId } = groupParams.parse(req.params);
  await requireMember(groupId, req.userId);
  res.json(await listGroupActivity(groupId, pageSchema.parse(req.query)));
}
