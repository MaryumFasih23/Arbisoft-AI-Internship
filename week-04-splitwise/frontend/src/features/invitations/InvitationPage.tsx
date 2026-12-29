import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate } from 'react-router';
import { Alert } from '../../components/Alert';
import { Button } from '../../components/Button';
import { buttonClass } from '../../components/button-class';
import { ErrorState } from '../../components/ErrorState';
import { textButtonClass } from '../../components/link-class';
import { PageLoader } from '../../components/PageLoader';
import { api } from '../../lib/api';
import { ApiError, errorMessage } from '../../lib/api-error';
import { useLinkToken } from '../../lib/use-link-token';
import { useAuth } from '../auth/auth-context';
import { AuthLayout } from '../auth/AuthLayout';

interface Invitation {
  email: string;
  status: 'pending' | 'accepted' | 'declined' | 'revoked' | 'expired';
  groupName: string;
  inviterName: string;
}

const closedMessages = {
  accepted: 'This invitation has already been accepted.',
  declined: 'This invitation was declined.',
  revoked: 'This invitation was withdrawn.',
  expired: 'This invitation has expired. Ask for a new one.',
};

const homeLink = (
  <Link to="/" className={textButtonClass}>
    Go to your groups
  </Link>
);

function Answer({ token, invitation }: { token: string; invitation: Invitation }) {
  const { user, logOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const answer = useMutation({
    mutationFn: (choice: 'accept' | 'decline') =>
      api<{ groupId: string }>(`/invites/${token}/${choice}`, { method: 'POST' }),
    onSuccess: async ({ groupId }, choice) => {
      await navigate(choice === 'accept' ? `/groups/${groupId}` : '/', { replace: true });
      await queryClient.invalidateQueries();
    },
  });
  const switchAccount = useMutation({ mutationFn: logOut });

  if (!user) {
    const state = { from: location };
    return (
      <>
        <p>
          Continue with an account for <strong className="wrap-anywhere">{invitation.email}</strong>
          . If you create one, open this invitation again after confirming your email.
        </p>
        <div className="grid gap-3">
          <Link to="/login" state={state} className={buttonClass()}>
            Log in
          </Link>
          <Link to="/register" state={state} className={buttonClass('secondary')}>
            Create an account
          </Link>
        </div>
      </>
    );
  }

  if (user.email !== invitation.email) {
    return (
      <>
        <Alert>
          This invitation is for {invitation.email}, but you are logged in as {user.email}.
        </Alert>
        {switchAccount.isError && <Alert>{errorMessage(switchAccount.error)}</Alert>}
        <Button loading={switchAccount.isPending} onClick={() => switchAccount.mutate()}>
          Log out to switch accounts
        </Button>
        {homeLink}
      </>
    );
  }

  return (
    <>
      {answer.isError && <Alert>{errorMessage(answer.error)}</Alert>}
      <div className="grid gap-3">
        <Button loading={answer.isPending} onClick={() => answer.mutate('accept')}>
          Join group
        </Button>
        <Button
          variant="secondary"
          disabled={answer.isPending}
          onClick={() => answer.mutate('decline')}
        >
          Decline
        </Button>
      </div>
    </>
  );
}

export function InvitationPage() {
  const token = useLinkToken();
  const {
    data: invitation,
    error,
    refetch,
  } = useQuery({
    queryKey: ['invitation', token],
    queryFn: ({ signal }) => api<Invitation>(`/invites/${token}`, { signal }),
    enabled: token !== null,
  });

  if (!token || (error instanceof ApiError && error.status === 404)) {
    return (
      <AuthLayout
        title="Invitation not found"
        description="The link is incomplete, or a newer invitation has replaced it."
      >
        {homeLink}
      </AuthLayout>
    );
  }
  if (error) {
    return (
      <AuthLayout title="Invitation">
        <ErrorState error={error} onRetry={() => void refetch()} />
      </AuthLayout>
    );
  }
  if (!invitation) return <PageLoader />;

  return (
    <AuthLayout
      title={`Join ${invitation.groupName}`}
      description={`${invitation.inviterName} invited you to share expenses.`}
    >
      {invitation.status === 'pending' ? (
        <Answer token={token} invitation={invitation} />
      ) : (
        <>
          <Alert>{closedMessages[invitation.status]}</Alert>
          {homeLink}
        </>
      )}
    </AuthLayout>
  );
}
