import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// Relative base lets the build run from any GitHub Pages sub-path.
export default defineConfig({
  base: './',
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
  },
})
