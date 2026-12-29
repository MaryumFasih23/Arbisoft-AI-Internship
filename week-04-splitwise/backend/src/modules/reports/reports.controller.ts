import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { Request, Response } from 'express';
import { dateRangeSchema } from '../../lib/date-range';
import { toDay } from '../../lib/money';
import { groupParams } from '../groups/groups.schemas';
import * as service from './reports.service';

export async function get(req: Request, res: Response) {
  const { groupId } = groupParams.parse(req.params);
  res.json(await service.getReport(groupId, req.userId, dateRangeSchema.parse(req.query)));
}

export async function exportCsv(req: Request, res: Response) {
  const { groupId } = groupParams.parse(req.params);
  const rows = await service.exportExpenses(groupId, req.userId, dateRangeSchema.parse(req.query));
  res.type('text/csv').attachment(`expenses-${toDay(new Date())}.csv`);

  // Waits for slow clients, and stops reading from the database when a client disconnects.
  await pipeline(Readable.from(rows), res).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ERR_STREAM_PREMATURE_CLOSE') throw error;
  });
}
