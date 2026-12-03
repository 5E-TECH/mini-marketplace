import { defineConfig } from 'vitest/config';
import { toTestDatabaseUrl, toTestRedisUrl } from './test/support/test-database.js';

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
    // Ish bazasi emas, alohida `<baza>_test` va Redis'ning /1 bazasi (global-setup ularni tozalaydi)
    globalSetup: ['./test/global-setup.ts'],
    env: {
      DATABASE_URL: toTestDatabaseUrl(process.env.DATABASE_URL),
      REDIS_URL: toTestRedisUrl(process.env.REDIS_URL),
      NODE_ENV: 'test',
      ADMIN_ORIGINS: 'http://localhost:5173',
      // Soxta qiymat: Telegram so'rovlari FakeTelegram'ga boradi (test/support/app.ts), haqiqiy Telegram'ga emas
      TELEGRAM_BOT_TOKEN: '1000:e2e-soxta-token',
      // Testlar vaqtni o'zi boshqaradi (engine.tick(now)) — fon tekshiruvi aralashmasin
      PROMOTION_TICK_SECONDS: '0',
    },
    // Test fayllari bitta bazani bo'lishadi — ketma-ket ishlaydi
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
