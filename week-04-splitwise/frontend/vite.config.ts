import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The API is served from the same origin as the frontend, so the session cookie stays first-party.
const proxy = { '/api': process.env.API_URL ?? 'http://localhost:4000' };

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        // Libraries rarely change, so browsers keep them when only the application is updated.
        manualChunks: (id) => (id.includes('node_modules') ? 'libraries' : undefined),
      },
    },
  },
  server: { port: 5173, strictPort: true, proxy },
  preview: { port: 5173, strictPort: true, proxy },
});
