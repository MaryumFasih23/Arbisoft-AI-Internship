import type { Request } from 'express';
import { z } from 'zod';
import { AppError, conflict } from './errors';
import { hashToken } from './tokens';

// Identifies one attempt to create a financial record, so a repeated request is not saved twice.
export interface Attempt {
  idempotencyKey: string;
  requestHash: string;
}

export function readAttempt(req: Request, input: object): Attempt {
  const key = z.uuid().safeParse(req.get('Idempotency-Key'));
  if (!key.success) {
    throw new AppError(
      400,
      'IDEMPOTENCY_KEY_REQUIRED',
      'Send a UUID in the Idempotency-Key header.',
    );
  }
  const text = JSON.stringify(input, (_name, value: unknown) =>
    typeof value === 'bigint' ? value.toString() : value,
  );
  return { idempotencyKey: key.data, requestHash: hashToken(text) };
}

export function requireSameRequest(saved: { requestHash: string }, { requestHash }: Attempt) {
  if (saved.requestHash !== requestHash) {
    throw conflict(
      'IDEMPOTENCY_KEY_REUSED',
      'This was already saved with other details. Check the history before adding it again.',
    );
  }
}
