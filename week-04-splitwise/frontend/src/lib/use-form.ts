import { useState, type ChangeEvent, type FormEvent } from 'react';
import type { z } from 'zod';
import { ApiError, errorMessage } from './api-error';

type Errors = Record<string, string | undefined>;

// Validates with a Zod schema and shows errors from the server next to the matching fields.
export function useForm<Values extends Record<string, string>, Output>(
  schema: z.ZodType<Output, Values>,
  initialValues: Values,
) {
  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string>();
  const [submitting, setSubmitting] = useState(false);

  function showErrors(form: HTMLFormElement, fields: Errors) {
    setErrors(fields);
    const first = Array.from(form.elements).find((element) => fields[element.id]);
    if (first instanceof HTMLElement) first.focus();
  }

  const field = (name: keyof Values & string) => ({
    id: name,
    name,
    value: values[name],
    error: errors[name],
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
      const { value } = event.target;
      setValues((current) => ({ ...current, [name]: value }));
      setErrors((current) => ({ ...current, [name]: undefined }));
    },
  });

  const handleSubmit =
    (onSubmit: (output: Output) => Promise<void>) => async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (submitting) return;
      const form = event.currentTarget;
      setFormError(undefined);

      const result = schema.safeParse(values);
      if (!result.success) {
        const issues = result.error.issues.map(({ path, message }) => [path.join('.'), message]);
        // The first message of a field wins.
        showErrors(form, Object.fromEntries(issues.reverse()) as Errors);
        return;
      }

      setErrors({});
      setSubmitting(true);
      try {
        await onSubmit(result.data);
      } catch (error) {
        const fields = error instanceof ApiError ? error.fields : {};
        const hasMatch = Object.keys(fields).some((name) => name in values);
        if (hasMatch) showErrors(form, fields);
        else setFormError(errorMessage(error));
      } finally {
        setSubmitting(false);
      }
    };

  const reset = () => setValues(initialValues);

  return { values, field, handleSubmit, submitting, formError, reset };
}
