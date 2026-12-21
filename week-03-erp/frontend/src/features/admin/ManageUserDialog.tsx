import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { usersApi } from "../../api/endpoints";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { Dialog } from "../../components/Dialog";
import { ErrorMessage, SuccessMessage } from "../../components/Feedback";
import { SelectField, TextField } from "../../components/Fields";
import { useForm } from "../../hooks/useForm";
import { type Role, ROLES, type User } from "../../types/api";
import { formatRole } from "../../utils/format";
import { validateEmail, validateFullName } from "../../utils/validation";
import { RoleHistory } from "./RoleHistory";

interface SectionProps {
  user: User;
  onUpdated: (user: User) => void;
}

export function ManageUserDialog({
  initialUser,
  onClose,
}: {
  initialUser: User;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState(initialUser);

  const handleUpdated = (updated: User) => {
    setUser(updated);
    void queryClient.invalidateQueries({ queryKey: ["users"] });
    void queryClient.invalidateQueries({ queryKey: ["role-history", updated.id] });
  };

  return (
    <Dialog title={`Manage ${user.full_name}`} onClose={onClose}>
      <DetailsForm user={user} onUpdated={handleUpdated} />
      {user.is_primary_admin ? (
        <p className="message message-info">
          This is the primary admin. Its role and status cannot be changed.
        </p>
      ) : (
        <>
          <RoleControl user={user} onUpdated={handleUpdated} />
          <StatusControl user={user} onUpdated={handleUpdated} />
        </>
      )}
      <RoleHistory userId={user.id} />
    </Dialog>
  );
}

function DetailsForm({ user, onUpdated }: SectionProps) {
  const form = useForm(
    { full_name: user.full_name, email: user.email },
    { full_name: validateFullName, email: validateEmail },
  );
  const update = useMutation({
    mutationFn: (values: typeof form.values) =>
      usersApi.update(user.id, { full_name: values.full_name.trim(), email: values.email.trim() }),
    onSuccess: onUpdated,
  });

  return (
    <form
      className="dialog-section form"
      noValidate
      onSubmit={form.handleSubmit((values) => update.mutate(values))}
    >
      <h3>Details</h3>
      {update.isError && <ErrorMessage error={update.error} />}
      {update.isSuccess && <SuccessMessage>Details saved.</SuccessMessage>}
      <TextField label="Full name" autoComplete="off" {...form.field("full_name")} />
      <TextField label="Email" type="email" autoComplete="off" {...form.field("email")} />
      <button type="submit" className="button" disabled={update.isPending}>
        {update.isPending ? "Saving…" : "Save details"}
      </button>
    </form>
  );
}

function RoleControl({ user, onUpdated }: SectionProps) {
  const [role, setRole] = useState<Role>(user.role);
  const [isConfirming, setIsConfirming] = useState(false);
  const change = useMutation({
    mutationFn: () => usersApi.changeRole(user.id, role),
    onSuccess: onUpdated,
  });

  return (
    <div className="dialog-section form">
      <h3>Role</h3>
      {change.isError && <ErrorMessage error={change.error} />}
      {change.isSuccess && <SuccessMessage>Role changed to {formatRole(user.role)}.</SuccessMessage>}
      <SelectField
        label="Assigned role"
        value={role}
        onChange={(event) => setRole(event.target.value as Role)}
      >
        {ROLES.map((option) => (
          <option key={option} value={option}>
            {formatRole(option)}
          </option>
        ))}
      </SelectField>
      <button
        type="button"
        className="button"
        disabled={role === user.role || change.isPending}
        onClick={() => setIsConfirming(true)}
      >
        {change.isPending ? "Changing…" : "Change role"}
      </button>
      {isConfirming && (
        <ConfirmDialog
          title="Change role?"
          confirmLabel="Confirm change"
          onCancel={() => setIsConfirming(false)}
          onConfirm={() => {
            setIsConfirming(false);
            change.mutate();
          }}
        >
          {user.full_name} will become {formatRole(role)} and will be logged out everywhere.
        </ConfirmDialog>
      )}
    </div>
  );
}

function StatusControl({ user, onUpdated }: SectionProps) {
  const [isConfirming, setIsConfirming] = useState(false);
  const change = useMutation({
    mutationFn: () => usersApi.setActive(user.id, !user.is_active),
    onSuccess: onUpdated,
  });

  return (
    <div className="dialog-section form">
      <h3>Account status</h3>
      {change.isError && <ErrorMessage error={change.error} />}
      <p>
        {user.is_active ? "Active: this user can sign in." : "Inactive: this user cannot sign in."}
      </p>
      <button
        type="button"
        className={user.is_active ? "button button-danger" : "button"}
        disabled={change.isPending}
        onClick={() => {
          if (user.is_active) setIsConfirming(true);
          else change.mutate();
        }}
      >
        {user.is_active ? "Deactivate account" : "Activate account"}
      </button>
      {isConfirming && (
        <ConfirmDialog
          title="Deactivate account?"
          confirmLabel="Deactivate"
          onCancel={() => setIsConfirming(false)}
          onConfirm={() => {
            setIsConfirming(false);
            change.mutate();
          }}
        >
          {user.full_name} will be logged out everywhere and will not be able to sign in. Their
          history is kept.
        </ConfirmDialog>
      )}
    </div>
  );
}
