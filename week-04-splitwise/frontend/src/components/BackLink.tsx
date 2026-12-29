import { Link } from 'react-router';
import { textButtonClass } from './link-class';

export function BackLink({ to, children }: { to: string; children: string }) {
  return (
    <Link to={to} className={textButtonClass}>
      {children}
    </Link>
  );
}
