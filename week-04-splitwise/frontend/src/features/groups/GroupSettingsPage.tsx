import { Link, useOutletContext } from 'react-router';
import { ConfirmButton } from '../../components/ConfirmButton';
import { linkClass } from '../../components/link-class';
import { PagedList } from '../../components/PagedList';
import { PageHeader } from '../../components/PageHeader';
import { Section } from '../../components/Section';
import { useChangeGroup, useLeaveGroup, useMembers, type Group } from './groups-api';
import { InvitationSettings } from './InvitationSettings';
import { MemberRow } from './MemberRow';
import { RenameForm } from './RenameForm';

function OwnerSettings({ group }: { group: Group }) {
  const members = useMembers(group.id);
  const change = useChangeGroup(group.id);
  const path = `/groups/${group.id}`;

  return (
    <>
      <RenameForm group={group} />
      <InvitationSettings groupId={group.id} />
      <Section
        title="Members"
        description="You can leave the group after making someone else the owner."
      >
        <PagedList query={members} label="members" empty="This group has no members.">
          {(member) => (
            <MemberRow member={member}>
              {!member.isYou && (
                <div className="flex flex-wrap gap-2">
                  <ConfirmButton
                    label="Make owner"
                    accessibleLabel={`Make ${member.displayName} the owner`}
                    title={`Make ${member.displayName} the owner?`}
                    message="You will stay in the group as a member and can no longer manage it."
                    onConfirm={() =>
                      change.mutateAsync({
                        path: `${path}/transfer-owner`,
                        method: 'POST',
                        body: { memberId: member.id },
                      })
                    }
                  />
                  <ConfirmButton
                    label="Remove"
                    accessibleLabel={`Remove ${member.displayName}`}
                    variant="danger"
                    title={`Remove ${member.displayName}?`}
                    message="They lose access to the group. Its history stays unchanged."
                    onConfirm={() =>
                      change.mutateAsync({ path: `${path}/members/${member.id}`, method: 'DELETE' })
                    }
                  />
                </div>
              )}
            </MemberRow>
          )}
        </PagedList>
      </Section>
      <Section
        title="Archive"
        description="Everyone can still read an archived group, but nobody can change it. This cannot be undone."
      >
        <div>
          <ConfirmButton
            label="Archive group"
            variant="danger"
            title={`Archive ${group.name}?`}
            message="The group becomes read-only and its pending invitations stop working."
            onConfirm={() => change.mutateAsync({ path: `${path}/archive`, method: 'POST' })}
          />
        </div>
      </Section>
    </>
  );
}

function MemberSettings({ group }: { group: Group }) {
  const members = useMembers(group.id);
  const leave = useLeaveGroup(group.id);
  const you = members.data?.find(({ isYou }) => isYou);

  return (
    <Section
      title="Leave group"
      description="You lose access to the group. Its history stays unchanged."
    >
      {you && (
        <div>
          <ConfirmButton
            label="Leave group"
            variant="danger"
            title={`Leave ${group.name}?`}
            message="You can come back only with a new invitation."
            onConfirm={() => leave.mutateAsync(you.id)}
          />
        </div>
      )}
    </Section>
  );
}

export function GroupSettingsPage() {
  const group = useOutletContext<Group>();

  return (
    <div className="grid max-w-2xl gap-10">
      <div className="grid gap-3">
        <Link to={`/groups/${group.id}`} className={`${linkClass} justify-self-start`}>
          Back to the group
        </Link>
        <PageHeader title={`${group.name} settings`} />
      </div>
      {group.archivedAt && (
        <p className="text-muted">This group is archived, so its settings cannot be changed.</p>
      )}
      {!group.archivedAt &&
        (group.isOwner ? <OwnerSettings group={group} /> : <MemberSettings group={group} />)}
    </div>
  );
}
