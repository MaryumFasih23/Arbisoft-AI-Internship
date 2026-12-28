import { PageHeader } from '../components/PageHeader';
import { useUser } from '../features/auth/auth-context';

export function HomePage() {
  const { displayName } = useUser();
  return <PageHeader title="Groups" description={`Welcome, ${displayName}.`} />;
}
