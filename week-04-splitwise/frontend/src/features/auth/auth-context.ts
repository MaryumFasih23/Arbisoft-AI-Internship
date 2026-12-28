import { createContext, useContext } from 'react';
import type { Session, User } from '../../lib/session';

interface AuthContextValue {
  user: User | undefined;
  startSession: (session: Session) => void;
  updateUser: (user: User) => void;
  logOut: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth needs an AuthProvider.');
  return context;
}

// For pages behind ProtectedRoute, where a user is always present.
export function useUser() {
  const { user } = useAuth();
  if (!user) throw new Error('useUser needs a logged-in user.');
  return user;
}
