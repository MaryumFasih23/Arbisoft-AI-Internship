import { Alert } from '../../components/Alert';
import { Button } from '../../components/Button';
import { ConfirmButton } from '../../components/ConfirmButton';
import { PagedList } from '../../components/PagedList';
import { Section } from '../../components/Section';
import { Tag } from '../../components/Tag';
import { TextField } from '../../components/TextField';
import { errorMessage } from '../../lib/api-error';
import { formatDate } from '../../lib/format';
import { useForm } from '../../lib/use-form';
import { emailOnlySchema } from '../auth/auth-schemas';
import { useChangeGroup, usePendingInvitations, type PendingInvitation } from './groups-api';

function InviteForm({ groupId }: { groupId: string }) {
  const change = useChangeGroup(groupId);
  const form = useForm(emailOnlySchema, { email: '' });

  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={form.handleSubmit(async (body) => {
        await change.mutateAsync({ path: `/groups/${groupId}/invites`, method: 'POST', body });
        form.reset();
      })}
    >
      {change.isSuccess && <Alert tone="success">The invitation is on its way.</Alert>}
      {form.formError && <Alert>{form.formError}</Alert>}
      <TextField
        label="Email address"
        type="email"
        autoComplete="off"
        hint="They need an account with this address to join."
        {...form.field('email')}
      />
      <Button type="submit" loading={form.submitting} className="sm:justify-self-start">
        Send invitation
      </Button>
    </form>
  );
}

function InvitationRow({
  groupId,
  invitation,
}: {
  groupId: string;
  invitation: PendingInvitation;
}) {
  const resend = useChangeGroup(groupId);
  const revoke = useChangeGroup(groupId);
  const { id, email, status, expiresAt } = invitation;

  return (
    <div className="grid gap-3 px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 basis-40">
          <p className="font-medium wrap-anywhere">{email}</p>
          <p className="text-muted text-sm">
            {status === 'expired' ? 'Expired' : 'Expires'} {formatDate(expiresAt)}
          </p>
        </div>
        {status === 'expired' && <Tag tone="highlight">Expired</Tag>}
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            aria-label={`Send again to ${email}`}
            loading={resend.isPending}
            onClick={() => resend.mutate({ path: `/invites/${id}/resend`, method: 'POST' })}
          >
            Send again
          </Button>
          <ConfirmButton
            label="Withdraw"
            accessibleLabel={`Withdraw the invitation to ${email}`}
            variant="danger"
            title="Withdraw this invitation?"
            message={`The link sent to ${email} stops working.`}
            success="Invitation withdrawn."
            onConfirm={() => revoke.mutateAsync({ path: `/invites/${id}`, method: 'DELETE' })}
          />
        </div>
      </div>
      {resend.isSuccess && <Alert tone="success">A new link is on its way.</Alert>}
      {resend.isError && <Alert>{errorMessage(resend.error)}</Alert>}
    </div>
  );
}

export function InvitationSettings({ groupId }: { groupId: string }) {
  const invitations = usePendingInvitations(groupId);

  return (
    <Section title="Invite people">
      <InviteForm groupId={groupId} />
      <PagedList
        query={invitations}
        label="pending invitations"
        empty="There are no pending invitations."
      >
        {(invitation) => <InvitationRow groupId={groupId} invitation={invitation} />}
      </PagedList>
    </Section>
  );
}
