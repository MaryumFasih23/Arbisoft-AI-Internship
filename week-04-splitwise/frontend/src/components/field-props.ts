export const fieldClass = (error?: string) =>
  `min-h-11 w-full rounded-lg border bg-white px-3 text-base ${error ? 'border-danger' : 'border-line'}`;

export function fieldProps(id: string, error?: string, hint?: string) {
  const describedBy = error ? `${id}-error` : hint && `${id}-hint`;
  return { 'aria-invalid': Boolean(error), 'aria-describedby': describedBy };
}
