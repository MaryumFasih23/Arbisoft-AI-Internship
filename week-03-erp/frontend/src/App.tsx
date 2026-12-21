import { useEffect } from "react";
import { session, useSession } from "./auth/session";
import { LoadingMessage } from "./components/Feedback";
import { Dashboard } from "./features/Dashboard";
import { LoginForm } from "./features/login/LoginForm";

export function App() {
  const state = useSession();
  useEffect(() => session.start(), []);

  switch (state.status) {
    case "restoring":
      return <LoadingMessage label="Loading" />;
    case "anonymous":
      return <LoginForm notice={state.notice} />;
    case "authenticated":
      return <Dashboard />;
  }
}
