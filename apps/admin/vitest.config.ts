import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    environment: 'jsdom',
    include: ['src/**/*.spec.{ts,tsx}'],
    setupFiles: ['./src/test-setup.ts'],
    env: { VITE_API_URL: 'http://api.test' },
    // Band mashinada (CI, parallel ishlar) birinchi chizish — antd uslublari + lazy marshrut — sekin bo'ladi
    testTimeout: 15_000,
  },
});
