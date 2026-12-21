import { useMutation, useQueryClient } from "@tanstack/react-query";
import { usersApi } from "../../api/endpoints";
import { Dialog } from "../../components/Dialog";
import { ErrorMessage } from "../../components/Feedback";
import { SelectField, TextField } from "../../components/Fields";
import { MIN_PASSWORD_LENGTH } from "../../config";
import { useForm } from "../../hooks/useForm";
import { type Role, ROLES, type User } from "../../types/api";
import { formatRole } from "../../utils/format";
import { validateEmail, validateFullName, validateNewPassword } from "../../utils/validation";

interface CreateUserDialogProps {
  onClose: () => void;
  onCreated: (user: User) => void;
}

export function CreateUserDialog({ onClose, onCreated }: CreateUserDialogProps) {
  const queryClient = useQueryClient();
  const form = useForm(
    { full_name: "", email: "", password: "", role: "" },
    {
      full_name: validateFullName,
      email: validateEmail,
      password: validateNewPassword,
      role: (value) => (value ? undefined : "Choose a role."),
    },
  );
  const create = useMutation({
    mutationFn: (values: typeof form.values) =>
      usersApi.create({
        full_name: values.full_name.trim(),
        email: values.email.trim(),
        password: values.password,
        role: values.role as Role,
      }),
    onSuccess: (user) => {
      void queryClient.invalidateQueries({ queryKey: ["users"] });
      onCreated(user);
    },
  });

  return (
    <Dialog title="Create user" onClose={onClose}>
      <form
        className="form"
        noValidate
        onSubmit={form.handleSubmit((values) => create.mutate(values))}
      >
        {create.isError && <ErrorMessage error={create.error} />}
        <TextField label="Full name" autoComplete="off" {...form.field("full_name")} />
        <TextField label="Email" type="email" autoComplete="off" {...form.field("email")} />
        <TextField
          label="Password"
          type="password"
          autoComplete="new-password"
          hint={`At least ${MIN_PASSWORD_LENGTH} characters. Share it with the user securely.`}
          {...form.field("password")}
        />
        <SelectField label="Role" {...form.field("role")}>
          <option value="">Choose a role</option>
          {ROLES.map((role) => (
            <option key={role} value={role}>
              {formatRole(role)}
            </option>
          ))}
        </SelectField>
        <button type="submit" className="button button-primary" disabled={create.isPending}>
          {create.isPending ? "Creating…" : "Create user"}
        </button>
      </form>
    </Dialog>
  );
}
