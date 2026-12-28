import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import { Alert } from '../../components/Alert';
import { Button } from '../../components/Button';
import { linkClass } from '../../components/link-class';
import { TextField } from '../../components/TextField';
import { ApiError } from '../../lib/api-error';
import { useForm } from '../../lib/use-form';
import { logIn } from './auth-api';
import { useAuth } from './auth-context';
import { loginSchema } from './auth-schemas';
import { AuthLayout } from './AuthLayout';
import { ResendVerification } from './ResendVerification';

export function LoginPage() {
  const state: unknown = useLocation().state;
  const { startSession } = useAuth();
  const [unverifiedEmail, setUnverifiedEmail] = useState<string>();
  const form = useForm(loginSchema, { email: '', password: '' });

  return (
    <AuthLayout title="Log in">
      <form
        noValidate
        className="grid gap-5"
        onSubmit={form.handleSubmit(async (values) => {
          setUnverifiedEmail(undefined);
          try {
            startSession(await logIn(values));
          } catch (error) {
            if (error instanceof ApiError && error.code === 'EMAIL_NOT_VERIFIED') {
              setUnverifiedEmail(values.email);
            }
            throw error;
          }
        })}
      >
        {form.formError && <Alert>{form.formError}</Alert>}
        <TextField label="Email" type="email" autoComplete="email" {...form.field('email')} />
        <TextField
          label="Password"
          type="password"
          autoComplete="current-password"
          {...form.field('password')}
        />
        <Button type="submit" loading={form.submitting}>
          Log in
        </Button>
      </form>
      {unverifiedEmail && <ResendVerification key={unverifiedEmail} email={unverifiedEmail} />}
      <div className="grid gap-3">
        <Link to="/forgot-password" className={`${linkClass} justify-self-start`}>
          Forgot your password?
        </Link>
        <p>
          New here?{' '}
          <Link to="/register" state={state} className={linkClass}>
            Create an account
          </Link>
        </p>
      </div>
    </AuthLayout>
  );
}
