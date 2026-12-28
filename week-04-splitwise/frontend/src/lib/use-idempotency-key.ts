import { useState } from 'react';

// One key for each opened form. Submitting again after a lost response then adds no duplicate.
export function useIdempotencyKey() {
  const [key] = useState(() => crypto.randomUUID());
  return { 'Idempotency-Key': key };
}
