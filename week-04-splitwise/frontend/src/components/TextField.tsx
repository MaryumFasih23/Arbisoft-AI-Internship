import type { InputHTMLAttributes } from 'react';
import { Field } from './Field';
import { fieldClass, fieldProps } from './field-props';

interface Props extends InputHTMLAttributes<HTMLInputElement> {
  id: string;
  label: string;
  error?: string;
  hint?: string;
}

export function TextField({ id, label, error, hint, ...props }: Props) {
  return (
    <Field id={id} label={label} error={error} hint={hint}>
      <input {...props} id={id} {...fieldProps(id, error, hint)} className={fieldClass(error)} />
    </Field>
  );
}
