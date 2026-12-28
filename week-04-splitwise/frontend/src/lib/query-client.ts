import { QueryClient } from '@tanstack/react-query';
import { ApiError } from './api';

// Retrying helps with network and server failures, not with rejected requests.
function shouldRetry(failureCount: number, error: Error) {
  const rejected = error instanceof ApiError && error.status >= 400 && error.status < 500;
  return !rejected && failureCount < 2;
}

export const createQueryClient = () =>
  new QueryClient({
    defaultOptions: { queries: { staleTime: 30_000, retry: shouldRetry } },
  });
