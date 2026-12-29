import { useId, useRef, useState } from 'react';
import { errorMessage } from '../lib/api-error';
import { useNotify } from '../lib/notice-context';
import { Alert } from './Alert';
import { Button } from './Button';
import type { ButtonVariant } from './button-class';

interface Props {
  label: string;
  title: string;
  message: string;
  variant?: ButtonVariant;
  accessibleLabel?: string;
  // Shown after the action has succeeded.
  success: string;
  onConfirm: () => Promise<unknown>;
}

// A button that asks for confirmation and keeps the dialog open when the action fails.
export function ConfirmButton({
  label,
  title,
  message,
  variant = 'secondary',
  accessibleLabel,
  success,
  onConfirm,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const notify = useNotify();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  async function confirm() {
    setPending(true);
    setError(undefined);
    try {
      await onConfirm();
      dialog.current?.close();
      notify(success);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Button
        variant={variant}
        aria-label={accessibleLabel}
        onClick={() => {
          setError(undefined);
          dialog.current?.showModal();
        }}
      >
        {label}
      </Button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        className="text-ink backdrop:bg-ink/50 m-auto w-[min(26rem,calc(100vw-2rem))] rounded-xl p-6"
      >
        <div className="grid gap-4">
          <h2 id={titleId} className="text-lg font-semibold wrap-anywhere">
            {title}
          </h2>
          <p className="text-muted">{message}</p>
          {error && <Alert>{error}</Alert>}
          <div className="flex flex-wrap justify-end gap-3">
            <Button variant="secondary" onClick={() => dialog.current?.close()}>
              Cancel
            </Button>
            <Button
              variant={variant === 'danger' ? 'danger' : 'primary'}
              loading={pending}
              onClick={() => void confirm()}
            >
              {label}
            </Button>
          </div>
        </div>
      </dialog>
    </>
  );
}
