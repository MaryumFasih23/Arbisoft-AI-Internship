import { useMutation } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Alert } from '../../components/Alert';
import { Button } from '../../components/Button';
import { buttonClass } from '../../components/button-class';
import { textButtonClass } from '../../components/link-class';
import { errorMessage } from '../../lib/api-error';
import { useLinkToken } from '../../lib/use-link-token';
import { verifyEmail } from './auth-api';
import { AuthLayout } from './AuthLayout';

export function VerifyEmailPage() {
  const token = useLinkToken();
  const verify = useMutation({ mutationFn: verifyEmail });

  if (verify.isSuccess) {
    return (
      <AuthLayout title="Email confirmed" description="Your account is ready.">
        <Link to="/login" className={buttonClass()}>
          Log in
        </Link>
      </AuthLayout>
    );
  }

  if (!token) {
    return (
      <AuthLayout
        title="This link is incomplete"
        description="Open the link from your email again, or log in to request a new one."
      >
        <Link to="/login" className={textButtonClass}>
          Go to log in
        </Link>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Confirm your email" description="One last step before you can log in.">
      {verify.isError && (
        <Alert>
          {errorMessage(verify.error)}{' '}
          <Link to="/login" className="font-medium underline">
            Log in to request a new link
          </Link>
        </Alert>
      )}
      <Button loading={verify.isPending} onClick={() => verify.mutate(token)}>
        Confirm email
      </Button>
    </AuthLayout>
  );
}
