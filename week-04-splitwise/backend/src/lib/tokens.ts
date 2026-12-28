import { createHash, randomBytes } from 'node:crypto';

export const createToken = () => randomBytes(32).toString('base64url');

// The tokens are long and random, so a fast hash is enough to protect them in the database.
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
