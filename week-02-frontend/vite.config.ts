import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Relative base lets the build run from any GitHub Pages sub-path.
export default defineConfig({
  base: './',
  plugins: [react()],
})
