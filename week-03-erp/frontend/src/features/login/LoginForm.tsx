import { useMutation } from "@tanstack/react-query";
import { session } from "../../auth/session";
import { ErrorMessage } from "../../components/Feedback";
import { TextField } from "../../components/Fields";
import { useForm } from "../../hooks/useForm";
import { validateEmail, validateRequiredPassword } from "../../utils/validation";

export function LoginForm({ notice }: { notice: string | null }) {
  const form = useForm(
    { email: "", password: "" },
    { email: validateEmail, password: validateRequiredPassword },
  );
  const signIn = useMutation({
    mutationFn: ({ email, password }: typeof form.values) =>
      session.signIn(email.trim(), password),
  });

  return (
    <main className="login">
      <form
        className="panel login-form"
        noValidate
        onSubmit={form.handleSubmit((values) => signIn.mutate(values))}
      >
        <header>
          <p className="brand">Arbisoft ERP</p>
          <h1>Sign in</h1>
        </header>
        {signIn.isError && <ErrorMessage error={signIn.error} />}
        {notice && !signIn.isError && (
          <p className="message message-info" role="status">
            {notice}
          </p>
        )}
        <TextField label="Email" type="email" autoComplete="username" {...form.field("email")} />
        <TextField
          label="Password"
          type="password"
          autoComplete="current-password"
          {...form.field("password")}
        />
        <button type="submit" className="button button-primary" disabled={signIn.isPending}>
          {signIn.isPending ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </main>
  );
}
