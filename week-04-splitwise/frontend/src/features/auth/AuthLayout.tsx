import type { ReactNode } from 'react';
import { Logo } from '../../components/Logo';
import { usePageTitle } from '../../lib/use-page-title';

const points = [
  'Record who paid and how the cost is shared.',
  'See the same numbers as everyone else in the group.',
  'Keep a full history, even after someone leaves.',
];

interface Props {
  title: string;
  description?: ReactNode;
  children?: ReactNode;
}

export function AuthLayout({ title, description, children }: Props) {
  usePageTitle(title);
  return (
    <div className="grid min-h-dvh bg-white lg:grid-cols-[2fr_3fr]">
      <aside className="bg-ink hidden flex-col justify-end gap-6 p-12 text-white lg:flex">
        <p className="max-w-sm text-3xl leading-tight font-semibold">
          Shared costs without the awkward maths.
        </p>
        <ul className="grid max-w-sm gap-3 text-white/80">
          {points.map((point) => (
            <li key={point} className="border-t border-white/20 pt-3">
              {point}
            </li>
          ))}
        </ul>
      </aside>
      <main className="mx-auto flex w-full max-w-md flex-col gap-8 px-5 py-8 sm:justify-center sm:py-12">
        <Logo />
        <div className="grid gap-2">
          <h1 className="text-2xl font-semibold wrap-anywhere">{title}</h1>
          {description && <p className="text-muted">{description}</p>}
        </div>
        {children}
      </main>
    </div>
  );
}
