import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { ApiError } from './api-error';

// Retrying helps with network and server failures, not with rejected requests.
function shouldRetry(failureCount: number, error: Error) {
  const rejected = error instanceof ApiError && error.status >= 400 && error.status < 500;
  return !rejected && failureCount < 2;
}

export function createQueryClient(onSessionEnded?: () => void) {
  const onError = (error: Error) => {
    if (error instanceof ApiError && error.status === 401) onSessionEnded?.();
  };
  return new QueryClient({
    queryCache: new QueryCache({ onError }),
    mutationCache: new MutationCache({ onError }),
    defaultOptions: { queries: { staleTime: 30_000, retry: shouldRetry } },
  });
}
