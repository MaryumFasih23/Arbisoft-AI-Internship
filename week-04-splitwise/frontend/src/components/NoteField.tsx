import type { TextareaHTMLAttributes } from 'react';
import { Field } from './Field';
import { fieldClass, fieldProps } from './field-props';

interface Props extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  id: string;
  error?: string;
}

export function NoteField({ id, error, ...props }: Props) {
  return (
    <Field id={id} label="Note (optional)" error={error}>
      <textarea
        {...props}
        id={id}
        rows={3}
        {...fieldProps(id, error)}
        className={`${fieldClass(error)} py-2`}
      />
    </Field>
  );
}
