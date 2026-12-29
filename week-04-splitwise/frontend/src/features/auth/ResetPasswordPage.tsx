import { useState } from 'react';
import { Link } from 'react-router';
import { Alert } from '../../components/Alert';
import { Button } from '../../components/Button';
import { buttonClass } from '../../components/button-class';
import { textButtonClass } from '../../components/link-class';
import { TextField } from '../../components/TextField';
import { useForm } from '../../lib/use-form';
import { useLinkToken } from '../../lib/use-link-token';
import { resetPassword } from './auth-api';
import { resetPasswordSchema } from './auth-schemas';
import { AuthLayout } from './AuthLayout';

export function ResetPasswordPage() {
  const token = useLinkToken();
  const [done, setDone] = useState(false);
  const form = useForm(resetPasswordSchema, { password: '', confirmation: '' });

  if (done) {
    return (
      <AuthLayout
        title="Password changed"
        description="You have been logged out on every device. Log in with your new password."
      >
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
        description="Open the link from your email again, or request a new one."
      >
        <Link to="/forgot-password" className={textButtonClass}>
          Request a new link
        </Link>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Choose a new password">
      <form
        noValidate
        className="grid gap-5"
        onSubmit={form.handleSubmit(async ({ password }) => {
          await resetPassword({ token, password });
          setDone(true);
        })}
      >
        {form.formError && <Alert>{form.formError}</Alert>}
        <TextField
          label="New password"
          type="password"
          autoComplete="new-password"
          hint="At least 10 characters."
          {...form.field('password')}
        />
        <TextField
          label="Repeat the new password"
          type="password"
          autoComplete="new-password"
          {...form.field('confirmation')}
        />
        <Button type="submit" loading={form.submitting}>
          Change password
        </Button>
      </form>
      <Link to="/forgot-password" className={textButtonClass}>
        Request a new link
      </Link>
    </AuthLayout>
  );
}
