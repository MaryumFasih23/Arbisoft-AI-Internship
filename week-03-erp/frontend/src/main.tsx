import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createQueryClient } from "./api/queryClient";
import { App } from "./App";
import { session } from "./auth/session";
import "./styles.css";

const queryClient = createQueryClient();
// One user's data must never be visible to the next one.
session.subscribe(() => {
  if (session.getState().status !== "authenticated") queryClient.clear();
});

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
);
