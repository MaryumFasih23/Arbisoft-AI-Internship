import type { SelectHTMLAttributes } from 'react';
import { Field } from './Field';
import { fieldClass, fieldProps } from './field-props';

interface Props extends SelectHTMLAttributes<HTMLSelectElement> {
  id: string;
  label: string;
  error?: string;
  hint?: string;
}

export function SelectField({ id, label, error, hint, ...props }: Props) {
  return (
    <Field id={id} label={label} error={error} hint={hint}>
      <select {...props} id={id} {...fieldProps(id, error, hint)} className={fieldClass(error)} />
    </Field>
  );
}
