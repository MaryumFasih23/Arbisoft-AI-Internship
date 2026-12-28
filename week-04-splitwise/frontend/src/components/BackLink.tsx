import { Link } from 'react-router';
import { linkClass } from './link-class';

export function BackLink({ to, children }: { to: string; children: string }) {
  return (
    <Link to={to} className={`${linkClass} justify-self-start`}>
      {children}
    </Link>
  );
}
