import { defineConfig } from 'vitest/config';
import { toTestDatabaseUrl } from './test/support/test-database.js';

try {
  process.loadEnvFile();
} catch {
  // .env yo'q — muhitdagi qiymatlar ishlatiladi
}

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // Ish bazasi emas, alohida `<baza>_test` (global-setup uni noldan yaratadi)
    globalSetup: ['./test/global-setup.ts'],
    env: { DATABASE_URL: toTestDatabaseUrl(process.env.DATABASE_URL) },
    // Test fayllari bitta bazani bo'lishadi — ketma-ket ishlaydi
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
