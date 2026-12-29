import { useState } from 'react';
import { Link } from 'react-router';
import { Alert } from '../../components/Alert';
import { Button } from '../../components/Button';
import { textButtonClass } from '../../components/link-class';
import { TextField } from '../../components/TextField';
import { useForm } from '../../lib/use-form';
import { forgotPassword } from './auth-api';
import { emailOnlySchema } from './auth-schemas';
import { AuthLayout } from './AuthLayout';

export function ForgotPasswordPage() {
  const [confirmation, setConfirmation] = useState<string>();
  const form = useForm(emailOnlySchema, { email: '' });

  return (
    <AuthLayout
      title="Reset your password"
      description="Enter your email address and we will send you a link."
    >
      <form
        noValidate
        className="grid gap-5"
        onSubmit={form.handleSubmit(async ({ email }) => {
          setConfirmation(undefined);
          setConfirmation((await forgotPassword(email)).message);
        })}
      >
        {confirmation && <Alert tone="success">{confirmation}</Alert>}
        {form.formError && <Alert>{form.formError}</Alert>}
        <TextField label="Email" type="email" autoComplete="email" {...form.field('email')} />
        <Button type="submit" loading={form.submitting}>
          Send link
        </Button>
      </form>
      <Link to="/login" className={textButtonClass}>
        Back to log in
      </Link>
    </AuthLayout>
  );
}
