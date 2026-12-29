import { useState } from 'react';
import { Link } from 'react-router';
import { buttonClass } from '../../components/button-class';
import { textButtonClass } from '../../components/link-class';
import { PagedList } from '../../components/PagedList';
import { PageHeader } from '../../components/PageHeader';
import { Section } from '../../components/Section';
import { Tag } from '../../components/Tag';
import { ActivityList } from '../activity/ActivityList';
import { CurrencyBalances } from '../balances/CurrencyBalances';
import { useUserBalances } from '../balances/balances-api';
import { NetAmount } from '../balances/NetAmount';
import { useUser } from '../auth/auth-context';
import { useGroups, useRecentActivity, type Group } from './groups-api';

function GroupRow({ group, net }: { group: Group; net?: string }) {
  return (
    <Link
      to={`/groups/${group.id}`}
      className="hover:bg-canvas flex min-h-16 items-center justify-between gap-4 px-4 py-3 -outline-offset-2"
    >
      <span className="grid min-w-0">
        <span className="font-semibold wrap-anywhere">{group.name}</span>
        {net && (
          <span className="text-sm">
            <NetAmount net={net} currency={group} isYou />
          </span>
        )}
        <span className="text-muted text-sm">
          {group.memberCount === 1 ? '1 member' : `${group.memberCount} members`}, {group.currency}
        </span>
      </span>
      {group.isOwner && <Tag tone="highlight">Owner</Tag>}
    </Link>
  );
}

export function GroupsPage() {
  const { displayName } = useUser();
  const [archived, setArchived] = useState(false);
  const groups = useGroups(archived);
  const balances = useUserBalances();
  const activity = useRecentActivity();

  return (
    <div className="grid gap-8">
      <PageHeader
        title="Groups"
        description={`Welcome, ${displayName}.`}
        action={
          <Link to="/groups/new" className={buttonClass()}>
            New group
          </Link>
        }
      />
      <CurrencyBalances />
      <div className="grid gap-10 lg:grid-cols-[3fr_2fr]">
        <Section title={archived ? 'Archived groups' : 'Your groups'}>
          <PagedList
            query={groups}
            label="groups"
            empty={
              archived
                ? 'You have no archived groups.'
                : 'You are not in a group yet. Create one, or open the link in an invitation email.'
            }
          >
            {(group) => <GroupRow group={group} net={balances.data?.groups[group.id]} />}
          </PagedList>
          <button type="button" onClick={() => setArchived(!archived)} className={textButtonClass}>
            {archived ? 'Show active groups' : 'Show archived groups'}
          </button>
        </Section>
        <Section title="Recent activity">
          <ActivityList query={activity} showGroup />
        </Section>
      </div>
    </div>
  );
}
