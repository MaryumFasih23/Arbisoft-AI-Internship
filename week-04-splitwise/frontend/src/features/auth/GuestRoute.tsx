import { Navigate, Outlet, useLocation, type To } from 'react-router';
import { useAuth } from './auth-context';

// Sends logged-in users to the page they came for, or to the home page.
export function GuestRoute() {
  const { user } = useAuth();
  const state = useLocation().state as { from?: To } | null;
  return user ? <Navigate to={state?.from ?? '/'} replace /> : <Outlet />;
}
