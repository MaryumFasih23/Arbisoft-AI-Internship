import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import { Alert } from '../../components/Alert';
import { Button } from '../../components/Button';
import { linkClass } from '../../components/link-class';
import { TextField } from '../../components/TextField';
import { useForm } from '../../lib/use-form';
import { register } from './auth-api';
import { registerSchema } from './auth-schemas';
import { AuthLayout } from './AuthLayout';
import { ResendVerification } from './ResendVerification';

export function RegisterPage() {
  const state: unknown = useLocation().state;
  const [registeredEmail, setRegisteredEmail] = useState<string>();
  const form = useForm(registerSchema, { displayName: '', email: '', password: '' });

  if (registeredEmail) {
    return (
      <AuthLayout
        title="Check your email"
        description={
          <>
            We sent a message to <strong className="text-ink break-all">{registeredEmail}</strong>.
            Open the link in it to finish.
          </>
        }
      >
        <ResendVerification email={registeredEmail} />
        <Link to="/login" state={state} className={linkClass}>
          Back to log in
        </Link>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Create your account">
      <form
        noValidate
        className="grid gap-5"
        onSubmit={form.handleSubmit(async (values) => {
          await register(values);
          setRegisteredEmail(values.email);
        })}
      >
        {form.formError && <Alert>{form.formError}</Alert>}
        <TextField
          label="Name"
          autoComplete="name"
          hint="Shown to the people in your groups."
          {...form.field('displayName')}
        />
        <TextField label="Email" type="email" autoComplete="email" {...form.field('email')} />
        <TextField
          label="Password"
          type="password"
          autoComplete="new-password"
          hint="At least 10 characters."
          {...form.field('password')}
        />
        <Button type="submit" loading={form.submitting}>
          Create account
        </Button>
      </form>
      <p>
        Already have an account?{' '}
        <Link to="/login" state={state} className={linkClass}>
          Log in
        </Link>
      </p>
    </AuthLayout>
  );
}
