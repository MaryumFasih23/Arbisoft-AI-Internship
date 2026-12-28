import type { Request, Response } from 'express';
import { groupParams } from '../groups/groups.schemas';
import * as service from './balances.service';

export async function getForGroup(req: Request, res: Response) {
  const { groupId } = groupParams.parse(req.params);
  res.json(await service.getGroupBalances(groupId, req.userId));
}

export async function getForUser(req: Request, res: Response) {
  res.json({ items: await service.getCurrencyBalances(req.userId) });
}
