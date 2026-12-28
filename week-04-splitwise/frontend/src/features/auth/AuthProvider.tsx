import { QueryClientProvider } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Button } from '../../components/Button';
import { PageLoader } from '../../components/PageLoader';
import { StatusPage } from '../../components/StatusPage';
import { ApiError } from '../../lib/api-error';
import { createQueryClient } from '../../lib/query-client';
import { refreshSession, setAccessToken, type Session, type User } from '../../lib/session';
import { logOut as requestLogOut } from './auth-api';
import { AuthContext } from './auth-context';

type Status = 'loading' | 'ready' | 'unreachable';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [user, setUser] = useState<User>();
  const [queryClient] = useState(() => createQueryClient(() => setUser(undefined)));

  // Restores the session from the refresh cookie after a page load.
  const restoreSession = useCallback(
    () =>
      refreshSession()
        .then((session) => {
          setUser(session.user);
          setStatus('ready');
        })
        .catch((error: unknown) => {
          const loggedOut = error instanceof ApiError && error.status === 401;
          setStatus(loggedOut ? 'ready' : 'unreachable');
        }),
    [],
  );

  useEffect(() => {
    void restoreSession();
  }, [restoreSession]);

  const value = useMemo(
    () => ({
      user,
      startSession: (session: Session) => {
        // Data of a previous account must not be shown to the next one.
        queryClient.clear();
        setAccessToken(session.accessToken);
        setUser(session.user);
      },
      updateUser: setUser,
      logOut: async () => {
        await requestLogOut();
        setAccessToken(undefined);
        setUser(undefined);
        queryClient.clear();
      },
    }),
    [user, queryClient],
  );

  if (status === 'loading') return <PageLoader />;
  if (status === 'unreachable') {
    return (
      <StatusPage
        title="The service is not available"
        message="Check your connection and try again."
        action={<Button onClick={() => void restoreSession()}>Try again</Button>}
      />
    );
  }
  return (
    <QueryClientProvider client={queryClient}>
      <AuthContext value={value}>{children}</AuthContext>
    </QueryClientProvider>
  );
}
