import { Link } from 'react-router';
import { textButtonClass } from '../components/link-class';
import { StatusPage } from '../components/StatusPage';

export function NotFoundPage() {
  return (
    <StatusPage
      title="Page not found"
      message="The address may be incorrect, or the page may have moved."
      action={
        <Link to="/" className={textButtonClass}>
          Go to the home page
        </Link>
      }
    />
  );
}
