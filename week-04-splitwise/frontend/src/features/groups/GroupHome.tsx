import { Link, NavLink, Outlet, useOutletContext } from 'react-router';
import { buttonClass } from '../../components/button-class';
import { PageHeader } from '../../components/PageHeader';
import { Tag } from '../../components/Tag';
import type { Group } from './groups-api';

const tabs = [
  { to: '.', label: 'Expenses' },
  { to: 'balances', label: 'Balances' },
  { to: 'activity', label: 'Activity' },
];

const tabClass = ({ isActive }: { isActive: boolean }) =>
  `-mb-px flex min-h-11 items-center border-b-2 px-3 font-medium ${
    isActive ? 'border-brand text-brand-dark' : 'text-muted hover:text-ink border-transparent'
  }`;

// The header and tabs shared by the main pages of a group.
export function GroupHome() {
  const group = useOutletContext<Group>();

  return (
    <div className="grid gap-8">
      <div className="grid gap-5">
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
        <nav aria-label="Group" className="border-line flex gap-1 border-b">
          {tabs.map(({ to, label }) => (
            <NavLink key={to} to={to} end className={tabClass}>
              {label}
            </NavLink>
          ))}
        </nav>
      </div>
      <Outlet context={group} />
    </div>
  );
}
