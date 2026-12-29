import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { NoticeContext } from '../lib/notice-context';

const VISIBLE_MS = 6_000;

export function NoticeProvider({ children }: { children: ReactNode }) {
  // An object, so that repeating the same text starts the time again.
  const [notice, setNotice] = useState<{ text: string }>();
  const notify = useCallback((text: string) => setNotice({ text }), []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(undefined), VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  return (
    <NoticeContext value={notify}>
      {children}
      {/* Always present, because screen readers announce only changes inside a known region. */}
      <div
        role="status"
        aria-label="Notice"
        className="pointer-events-none fixed inset-x-0 bottom-20 z-20 flex justify-center px-5 md:bottom-8"
      >
        {notice && (
          <p className="bg-ink rounded-lg px-4 py-3 text-white shadow-lg wrap-anywhere">
            {notice.text}
          </p>
        )}
      </div>
    </NoticeContext>
  );
}
