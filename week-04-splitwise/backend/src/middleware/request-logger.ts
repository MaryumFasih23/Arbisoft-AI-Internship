import { randomUUID } from 'node:crypto';
import type { Request } from 'express';
import { pinoHttp } from 'pino-http';
import { logger } from '../lib/logger';

// Logs the route pattern instead of the URL, because some paths contain invitation tokens.
export const requestLogger = pinoHttp<Request>({
  logger,
  genReqId: () => randomUUID(),
  serializers: {
    req: (req: { id: string; method: string }) => ({ id: req.id, method: req.method }),
    res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
  },
  customProps: (req) => {
    const route = req.route as { path: string } | undefined;
    return { route: route ? `${req.baseUrl}${route.path}` : 'unmatched' };
  },
  customLogLevel: (_req, res, error) => {
    if (error || res.statusCode >= 500) return 'error';
    return res.statusCode >= 400 ? 'warn' : 'info';
  },
});
