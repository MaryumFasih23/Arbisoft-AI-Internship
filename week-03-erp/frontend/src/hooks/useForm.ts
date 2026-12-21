import { type SubmitEvent, useState } from "react";
import type { Validator } from "../utils/validation";

type Errors<Name extends string> = Partial<Record<Name, string>>;

/** Text-field state with validation on submit; an error clears once its field is edited. */
export function useForm<Name extends string>(
  initialValues: Record<Name, string>,
  validators: Partial<Record<Name, Validator>>,
) {
  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState<Errors<Name>>({});

  const field = (name: Name) => ({
    name,
    value: values[name],
    error: errors[name],
    onChange: (event: { target: { value: string } }) => {
      setValues((current) => ({ ...current, [name]: event.target.value }));
      setErrors((current) => ({ ...current, [name]: undefined }));
    },
  });

  const handleSubmit =
    (onValid: (values: Record<Name, string>) => void) => (event: SubmitEvent<HTMLFormElement>) => {
      event.preventDefault();
      const found: Errors<Name> = {};
      for (const name of Object.keys(values) as Name[]) {
        found[name] = validators[name]?.(values[name]);
      }
      setErrors(found);
      const firstInvalid = (Object.keys(values) as Name[]).find((name) => found[name]);
      if (firstInvalid === undefined) {
        onValid(values);
        return;
      }
      const control = event.currentTarget.elements.namedItem(firstInvalid);
      if (control instanceof HTMLElement) control.focus();
    };

  return { values, field, handleSubmit };
}
