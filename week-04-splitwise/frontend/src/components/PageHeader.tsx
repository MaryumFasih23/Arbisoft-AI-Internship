import type { ReactNode } from 'react';
import { usePageTitle } from '../lib/use-page-title';

interface Props {
  title: string;
  // The title of the browser tab, when it says more than the heading.
  pageTitle?: string;
  description?: ReactNode;
  action?: ReactNode;
}

export function PageHeader({ title, pageTitle = title, description, action }: Props) {
  usePageTitle(pageTitle);
  return (
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div className="grid min-w-0 gap-1">
        <h1 className="text-2xl font-semibold wrap-anywhere">{title}</h1>
        {description && <p className="text-muted">{description}</p>}
      </div>
      {action}
    </header>
  );
}
