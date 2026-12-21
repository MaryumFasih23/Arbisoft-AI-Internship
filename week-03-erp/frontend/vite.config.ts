import react from "@vitejs/plugin-react";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

export default defineConfig(({ mode }) => {
  // The API is proxied so the browser sees one origin: the refresh cookie stays
  // first-party and no CORS configuration is needed.
  const { API_PROXY_TARGET = "http://localhost:8000" } = loadEnv(mode, process.cwd(), "API_");
  const proxy = { "/api": API_PROXY_TARGET };

  return {
    plugins: [react()],
    server: { port: 5173, proxy },
    preview: { port: 4173, proxy },
    test: {
      environment: "jsdom",
      include: ["src/**/*.test.{ts,tsx}"],
      setupFiles: "src/test/setup.ts",
      restoreMocks: true,
      unstubGlobals: true,
    },
  };
});
