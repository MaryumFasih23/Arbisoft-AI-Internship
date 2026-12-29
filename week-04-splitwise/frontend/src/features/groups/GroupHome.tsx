import { Link, NavLink, Outlet, useLocation, useOutletContext } from 'react-router';
import { buttonClass } from '../../components/button-class';
import { PageHeader } from '../../components/PageHeader';
import { Tag } from '../../components/Tag';
import { useUserBalances } from '../balances/balances-api';
import { NetAmount } from '../balances/NetAmount';
import type { Group } from './groups-api';

const tabs = [
  { to: '.', label: 'Expenses' },
  { to: 'balances', label: 'Balances' },
  { to: 'activity', label: 'Activity' },
  { to: 'reports', label: 'Reports' },
];

const tabClass = ({ isActive }: { isActive: boolean }) =>
  `-mb-px flex min-h-11 flex-1 items-center justify-center border-b-2 px-1 text-sm font-medium sm:flex-none sm:px-3 sm:text-base ${
    isActive ? 'border-brand text-brand-dark' : 'text-muted hover:text-ink border-transparent'
  }`;

// The header and tabs shared by the main pages of a group.
export function GroupHome() {
  const group = useOutletContext<Group>();
  const net = useUserBalances().data?.groups[group.id];
  const { pathname } = useLocation();
  const tab = tabs.find(({ to }) => pathname.endsWith(`/${to}`)) ?? tabs[0]!;

  return (
    <div className="grid gap-8">
      <div className="grid gap-5">
        <PageHeader
          title={group.name}
          pageTitle={`${tab.label}, ${group.name}`}
          description={
            <span className="grid gap-1">
              <span className="flex flex-wrap items-center gap-2">
                Expenses in {group.currency} {group.archivedAt && <Tag>Archived, read-only</Tag>}
              </span>
              {net && (
                <span className="text-lg">
                  <NetAmount net={net} currency={group} isYou />
                </span>
              )}
            </span>
          }
          action={
            <Link to="settings" className={buttonClass('secondary')}>
              Settings
            </Link>
          }
        />
        <nav aria-label="Group" className="border-line flex border-b sm:gap-1">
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
