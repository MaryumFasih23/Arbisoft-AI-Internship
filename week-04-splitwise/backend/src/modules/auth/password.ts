import { hash, verify } from 'argon2';

// The library uses Argon2id by default.
const options = { memoryCost: 19_456, timeCost: 2, parallelism: 1 };

export const hashPassword = (password: string) => hash(password, options);

const unknownUserHash = hashPassword('password of nobody');

// Unknown users are checked against a fixed hash so that both cases take the same time.
export async function verifyPassword(passwordHash: string | undefined, password: string) {
  const matches = await verify(passwordHash ?? (await unknownUserHash), password);
  return passwordHash !== undefined && matches;
}
