import type { ReactNode } from 'react';
import { usePageTitle } from '../lib/use-page-title';
import { Logo } from './Logo';

interface Props {
  title: string;
  message: string;
  action?: ReactNode;
}

export function StatusPage({ title, message, action }: Props) {
  usePageTitle(title);
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-start justify-center gap-4 px-5 py-12">
      <Logo />
      <h1 className="text-2xl font-semibold">{title}</h1>
      <p className="text-muted">{message}</p>
      {action}
    </main>
  );
}
