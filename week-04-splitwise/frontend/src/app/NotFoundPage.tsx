import { Link } from 'react-router';
import { StatusPage } from '../components/StatusPage';

export function NotFoundPage() {
  return (
    <StatusPage
      title="Page not found"
      message="The address may be incorrect, or the page may have moved."
      action={
        <Link to="/" className="text-brand font-medium underline underline-offset-4">
          Go to the home page
        </Link>
      }
    />
  );
}
