import type { RequestHandler } from 'express';
import { unauthorized } from '../lib/errors';
import { verifyAccessToken } from '../modules/auth/access-token';
import { isSessionActive } from '../modules/auth/session.service';

declare module 'express-serve-static-core' {
  interface Request {
    // Set by authenticate, so only available on protected routes.
    userId: string;
  }
}

// The session lookup makes logout and password resets take effect immediately.
export const authenticate: RequestHandler = async (req, _res, next) => {
  const [scheme, token] = req.headers.authorization?.split(' ') ?? [];
  const claims = scheme === 'Bearer' && token ? verifyAccessToken(token) : undefined;
  if (!claims || !(await isSessionActive(claims.sessionId, claims.userId))) throw unauthorized();

  req.userId = claims.userId;
  next();
};
