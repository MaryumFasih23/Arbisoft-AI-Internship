import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from './auth-context';

export function ProtectedRoute() {
  const { user } = useAuth();
  const location = useLocation();
  return user ? <Outlet /> : <Navigate to="/login" replace state={{ from: location }} />;
}
