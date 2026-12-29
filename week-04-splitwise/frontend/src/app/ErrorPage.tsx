import { Button } from '../components/Button';
import { StatusPage } from '../components/StatusPage';

export function ErrorPage() {
  return (
    <StatusPage
      title="This page could not be displayed"
      message="Something unexpected happened. Reload the page to try again."
      action={<Button onClick={() => window.location.reload()}>Reload</Button>}
    />
  );
}
