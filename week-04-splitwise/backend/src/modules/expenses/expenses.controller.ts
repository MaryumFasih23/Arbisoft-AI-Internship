import type { Request, Response } from 'express';
import { readAttempt } from '../../lib/idempotency';
import { groupParams } from '../groups/groups.schemas';
import {
  expenseParams,
  expenseSchema,
  listExpensesSchema,
  versionSchema,
} from './expenses.schemas';
import * as service from './expenses.service';

export async function list(req: Request, res: Response) {
  const { groupId } = groupParams.parse(req.params);
  res.json(await service.listExpenses(groupId, req.userId, listExpensesSchema.parse(req.query)));
}

export async function create(req: Request, res: Response) {
  const { groupId } = groupParams.parse(req.params);
  const input = expenseSchema.parse(req.body);
  const attempt = readAttempt(req, input);
  const { expense, isNew } = await service.createExpense(groupId, req.userId, input, attempt);
  res.status(isNew ? 201 : 200).json(expense);
}

export async function get(req: Request, res: Response) {
  const { expenseId } = expenseParams.parse(req.params);
  res.json(await service.getExpense(expenseId, req.userId));
}

export async function update(req: Request, res: Response) {
  const { expenseId } = expenseParams.parse(req.params);
  const { version } = versionSchema.parse(req.body);
  const input = expenseSchema.parse(req.body);
  res.json(await service.updateExpense(expenseId, req.userId, version, input));
}

export async function remove(req: Request, res: Response) {
  const { expenseId } = expenseParams.parse(req.params);
  const { version } = versionSchema.parse(req.query);
  res.json(await service.voidExpense(expenseId, req.userId, version));
}
