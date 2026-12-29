import type { Request } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { env } from '../config/env';
import { AppError } from '../lib/errors';
import { hashToken } from '../lib/tokens';

const MINUTE = 60_000;

interface LimitOptions {
  limit: number;
  windowMs?: number;
  failuresOnly?: boolean;
  key?: (req: Request) => string;
}

const clientIp = (req: Request) => ipKeyGenerator(req.ip ?? '');

function createLimiter({
  limit,
  windowMs = 15 * MINUTE,
  failuresOnly = false,
  key = clientIp,
}: LimitOptions) {
  return rateLimit({
    windowMs,
    limit: limit * env.RATE_LIMIT_FACTOR,
    skipSuccessfulRequests: failuresOnly,
    keyGenerator: key,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) =>
      next(new AppError(429, 'TOO_MANY_REQUESTS', 'Too many attempts. Please try again later.')),
  });
}

function ipAndEmail(req: Request) {
  const { email } = (req.body ?? {}) as { email?: unknown };
  const normalized = typeof email === 'string' ? email.trim().toLowerCase() : '';
  return `${clientIp(req)}:${hashToken(normalized)}`;
}

export const apiLimiter = () => createLimiter({ limit: 300, windowMs: MINUTE });

export const loginLimiters = () => [
  createLimiter({ limit: 50, failuresOnly: true }),
  createLimiter({ limit: 10, failuresOnly: true, key: ipAndEmail }),
];

// Covers every form that sends an email.
export const emailLimiters = () => [
  createLimiter({ limit: 20 }),
  createLimiter({ limit: 5, key: ipAndEmail }),
];

export const tokenLimiter = () => createLimiter({ limit: 20, failuresOnly: true });

export const inviteLimiter = () =>
  createLimiter({ limit: 30, windowMs: 60 * MINUTE, key: (req) => req.userId });

// Exports read much more data than other requests.
export const exportLimiter = () => createLimiter({ limit: 30, key: (req) => req.userId });
