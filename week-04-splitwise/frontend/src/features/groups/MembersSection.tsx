import { Link } from 'react-router';
import { linkClass } from '../../components/link-class';
import { PagedList } from '../../components/PagedList';
import { Section } from '../../components/Section';
import { useMembers, type Group } from './groups-api';
import { MemberRow } from './MemberRow';

export function MembersSection({ group }: { group: Group }) {
  const members = useMembers(group.id);

  return (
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
  );
}
