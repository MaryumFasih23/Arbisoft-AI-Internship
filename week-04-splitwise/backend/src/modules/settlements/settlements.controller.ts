import type { Request, Response } from 'express';
import { readAttempt } from '../../lib/idempotency';
import { pageSchema } from '../../lib/pagination';
import { groupParams } from '../groups/groups.schemas';
import { settlementParams, settlementSchema } from './settlements.schemas';
import * as service from './settlements.service';

export async function list(req: Request, res: Response) {
  const { groupId } = groupParams.parse(req.params);
  res.json(await service.listSettlements(groupId, req.userId, pageSchema.parse(req.query)));
}

export async function create(req: Request, res: Response) {
  const { groupId } = groupParams.parse(req.params);
  const input = settlementSchema.parse(req.body);
  const attempt = readAttempt(req, input);
  const { settlement, isNew } = await service.createSettlement(groupId, req.userId, input, attempt);
  res.status(isNew ? 201 : 200).json(settlement);
}

export async function remove(req: Request, res: Response) {
  const { settlementId } = settlementParams.parse(req.params);
  res.json(await service.voidSettlement(settlementId, req.userId));
}
