import type { ReactNode } from 'react';

const tones = {
  error: 'bg-danger-soft text-danger',
  success: 'bg-success-soft text-success',
};

export function Alert({
  tone = 'error',
  children,
}: {
  tone?: keyof typeof tones;
  children: ReactNode;
}) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`rounded-lg px-4 py-3 ${tones[tone]}`}
    >
      {children}
    </div>
  );
}
