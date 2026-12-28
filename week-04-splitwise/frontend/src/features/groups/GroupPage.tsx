import { Link, useOutletContext } from 'react-router';
import { buttonClass } from '../../components/button-class';
import { linkClass } from '../../components/link-class';
import { PagedList } from '../../components/PagedList';
import { PageHeader } from '../../components/PageHeader';
import { Section } from '../../components/Section';
import { Tag } from '../../components/Tag';
import { ActivityList } from '../activity/ActivityList';
import { useGroupActivity, useMembers, type Group } from './groups-api';
import { MemberRow } from './MemberRow';

export function GroupPage() {
  const group = useOutletContext<Group>();
  const members = useMembers(group.id);
  const activity = useGroupActivity(group.id);

  return (
    <div className="grid gap-8">
      <PageHeader
        title={group.name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            Expenses in {group.currency} {group.archivedAt && <Tag>Archived, read-only</Tag>}
          </span>
        }
        action={
          <Link to="settings" className={buttonClass('secondary')}>
            Settings
          </Link>
        }
      />
      <div className="grid gap-10 lg:grid-cols-[2fr_3fr]">
        <Section title={`Members (${group.memberCount})`}>
          <PagedList query={members} label="members" empty="This group has no members.">
            {(member) => <MemberRow member={member} />}
          </PagedList>
          {group.isOwner && !group.archivedAt && (
            <Link to="settings" className={`${linkClass} justify-self-start`}>
              Invite people
            </Link>
          )}
        </Section>
        <Section title="Activity">
          <ActivityList query={activity} />
        </Section>
      </div>
    </div>
  );
}
