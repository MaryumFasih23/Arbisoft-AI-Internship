import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { z } from 'zod';
import { Alert } from '../../components/Alert';
import { Button } from '../../components/Button';
import { PageHeader } from '../../components/PageHeader';
import { TextField } from '../../components/TextField';
import { api } from '../../lib/api';
import { errorMessage } from '../../lib/api-error';
import { formatDate } from '../../lib/format';
import type { User } from '../../lib/session';
import { useForm } from '../../lib/use-form';
import { useAuth, useUser } from '../auth/auth-context';
import { displayNameSchema } from '../auth/auth-schemas';

const profileSchema = z.object({ displayName: displayNameSchema });

export function ProfilePage() {
  const user = useUser();
  const { updateUser, logOut } = useAuth();
  const [saved, setSaved] = useState(false);
  const form = useForm(profileSchema, { displayName: user.displayName });
  const save = useMutation({
    mutationFn: (body: { displayName: string }) => api<User>('/me', { method: 'PATCH', body }),
    onSuccess: updateUser,
  });
  const leave = useMutation({ mutationFn: logOut });

  return (
    <div className="grid max-w-xl gap-8">
      <PageHeader title="Profile" />
      <form
        noValidate
        className="grid gap-5"
        onSubmit={form.handleSubmit(async (values) => {
          setSaved(false);
          await save.mutateAsync(values);
          setSaved(true);
        })}
      >
        {saved && <Alert tone="success">Your profile has been updated.</Alert>}
        {form.formError && <Alert>{form.formError}</Alert>}
        <TextField label="Name" autoComplete="name" {...form.field('displayName')} />
        <dl className="grid gap-4 sm:grid-cols-2">
          <div className="min-w-0">
            <dt className="text-muted text-sm">Email</dt>
            <dd className="wrap-anywhere">{user.email}</dd>
          </div>
          <div>
            <dt className="text-muted text-sm">Member since</dt>
            <dd>{formatDate(user.createdAt)}</dd>
          </div>
        </dl>
        <Button type="submit" loading={form.submitting} className="sm:justify-self-start">
          Save changes
        </Button>
      </form>
      <section className="border-line grid gap-3 border-t pt-6">
        {leave.isError && <Alert>{errorMessage(leave.error)}</Alert>}
        <Button
          variant="secondary"
          loading={leave.isPending}
          onClick={() => leave.mutate()}
          className="sm:justify-self-start"
        >
          Log out
        </Button>
      </section>
    </div>
  );
}
