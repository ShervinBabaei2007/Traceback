import path from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// Separate from vite.config.ts so the production build stays untouched.
// Mirrors the app's plugin + "@" alias; jsdom provides the browser APIs the
// components need (see src/test/setup.ts for the small polyfills).
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    restoreMocks: true,
    // Tests assert relative API URLs; pin the base so a VITE_API_BASE_URL
    // exported in the developer's shell (or root .env) cannot leak into
    // import.meta.env and break the suite.
    env: {
      VITE_API_BASE_URL: '',
    },
  },
})
