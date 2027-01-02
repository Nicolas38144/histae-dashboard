import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],

  define: {
    'import.meta.env.VITE_API_URL': JSON.stringify(
      'http://localhost/api',
    ),
  },

  test: {
    // Prebundle the icon barrel once instead of opening
    // thousands of files per worker.
    deps: {
      optimizer: {
        client: {
          enabled: true,
          include: ['@mui/icons-material'],
          exclude: ['react', 'react-dom', '@mui/material'],
        },
      },
    },

    environment: 'jsdom',

    environmentOptions: {
      jsdom: {
        url: 'http://localhost/',
      },
    },

    globals: true,
    setupFiles: ['./tests/setup.ts'],
    include: ['./tests/{unit,components}/**/*.spec.{ts,tsx}'],
    pool: 'threads',
    fileParallelism: false,
    maxWorkers: 1,
    testTimeout: 20_000,
    clearMocks: true,
    restoreMocks: true,
  },
});