import { StatusPage } from '../components/StatusPage';

export function ErrorPage() {
  return (
    <StatusPage
      title="This page could not be displayed"
      message="Something unexpected happened. Reload the page to try again."
      action={
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="bg-brand hover:bg-brand-dark min-h-11 rounded-lg px-4 font-medium text-white"
        >
          Reload
        </button>
      }
    />
  );
}
