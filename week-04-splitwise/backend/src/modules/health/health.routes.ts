import { Router } from 'express';
import { logger } from '../../lib/logger';
import { prisma } from '../../lib/prisma';

export const healthRouter = Router();

healthRouter.get('/', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'ok' });
  } catch (error) {
    logger.error({ err: error }, 'Database health check failed');
    res.status(503).json({ status: 'unavailable' });
  }
});
