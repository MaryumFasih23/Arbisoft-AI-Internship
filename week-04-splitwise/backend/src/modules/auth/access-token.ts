import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { env } from '../../config/env';

const ACCESS_TOKEN_SECONDS = 10 * 60;
const issuer = 'shared-expenses';
const audience = 'shared-expenses-api';

const claimsSchema = z.object({ sub: z.uuid(), sid: z.uuid() });

export function createAccessToken(userId: string, sessionId: string) {
  return jwt.sign({ sid: sessionId }, env.JWT_SECRET, {
    algorithm: 'HS256',
    subject: userId,
    issuer,
    audience,
    expiresIn: ACCESS_TOKEN_SECONDS,
  });
}

export function verifyAccessToken(token: string) {
  try {
    const payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'], issuer, audience });
    const { sub, sid } = claimsSchema.parse(payload);
    return { userId: sub, sessionId: sid };
  } catch {
    return undefined;
  }
}
