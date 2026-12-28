import { NavLink, Outlet, useLocation } from 'react-router';
import { Logo } from '../components/Logo';
import { useUser } from '../features/auth/auth-context';

const links = [
  { to: '/', label: 'Groups' },
  { to: '/profile', label: 'Profile' },
];

const linkClass = (isActive: boolean) =>
  `flex min-h-11 flex-1 items-center justify-center rounded-lg px-4 font-medium md:flex-none lg:justify-start ${
    isActive ? 'bg-brand-soft text-brand-dark' : 'text-muted hover:text-ink'
  }`;

// The navigation sits at the bottom on phones, on top on tablets and at the side on desktops.
export function AppLayout() {
  const user = useUser();

  // Group pages belong to the first link, although their address does not start with "/".
  const inGroups = useLocation().pathname.startsWith('/groups/');

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <header className="border-line flex items-center justify-between gap-4 border-b bg-white px-5 py-3 lg:sticky lg:top-0 lg:h-dvh lg:flex-col lg:items-stretch lg:justify-start lg:gap-8 lg:border-r lg:border-b-0 lg:py-6">
        <Logo />
        <nav
          aria-label="Main"
          className="border-line fixed inset-x-0 bottom-0 z-10 flex gap-1 border-t bg-white p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] md:static md:border-0 md:p-0 lg:flex-col"
        >
          {links.map(({ to, label }) => (
            <NavLink
              key={to}
              to={to}
              end
              className={({ isActive }) => linkClass(isActive || (to === '/' && inGroups))}
            >
              {label}
            </NavLink>
          ))}
        </nav>
        <p className="text-muted hidden truncate text-sm lg:mt-auto lg:block">{user.displayName}</p>
      </header>
      <main className="mx-auto w-full max-w-5xl px-5 pt-6 pb-28 md:pt-10 md:pb-12 lg:px-10">
        <Outlet />
      </main>
    </div>
  );
}
