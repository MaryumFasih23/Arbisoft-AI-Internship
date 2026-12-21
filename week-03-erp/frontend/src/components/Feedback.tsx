import type { ReactNode } from "react";
import { errorMessage } from "../api/errors";

export function LoadingMessage({ label }: { label: string }) {
  return (
    <p className="loading" role="status">
      {label}…
    </p>
  );
}

export function EmptyMessage({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}

export function ErrorMessage({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div className="message message-error" role="alert">
      <p>{errorMessage(error)}</p>
      {onRetry && (
        <button type="button" className="button" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function SuccessMessage({ children }: { children: ReactNode }) {
  return (
    <p className="message message-success" role="status">
      {children}
    </p>
  );
}
