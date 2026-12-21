import { type ComponentProps, useId } from "react";

interface FieldProps {
  label: string;
  error?: string;
  hint?: string;
}

function useDescription(error: string | undefined, hint: string | undefined) {
  const descriptionId = useId();
  const text = error ?? hint;
  return {
    control: {
      "aria-invalid": error ? true : undefined,
      "aria-describedby": text ? descriptionId : undefined,
    },
    description: text ? (
      <p id={descriptionId} className={error ? "field-error" : "field-hint"}>
        {text}
      </p>
    ) : null,
  };
}

export function TextField({
  label,
  error,
  hint,
  ...input
}: FieldProps & Omit<ComponentProps<"input">, "id">) {
  const id = useId();
  const { control, description } = useDescription(error, hint);
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} type="text" {...control} {...input} />
      {description}
    </div>
  );
}

export function SelectField({
  label,
  error,
  hint,
  children,
  ...select
}: FieldProps & Omit<ComponentProps<"select">, "id">) {
  const id = useId();
  const { control, description } = useDescription(error, hint);
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} {...control} {...select}>
        {children}
      </select>
      {description}
    </div>
  );
}
