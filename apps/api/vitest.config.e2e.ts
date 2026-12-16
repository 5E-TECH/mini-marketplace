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
      // Telegram tiklanishini tekshirish ham — testlar uni o'zi chaqiradi (UndeliveredMessagesService.probe)
      TELEGRAM_RECOVERY_SECONDS: '0',
      // Fayllar alohida test bucketida (ish bucketidagi rasmlarga tegmaydi); manzil — S3_ENDPOINT/bucket
      S3_BUCKET: 'nafis-media-test',
      MEDIA_PUBLIC_URL: '',
      // Rasm siqish yiqilsa qayta urinish tez bo'lsin
      MEDIA_RETRY_DELAY_MS: '200',
      // Feed har so'rovda yangidan (kesh alohida testda tekshiriladi)
      FEED_CACHE_SECONDS: '0',
      // Meta Conversions API: haqiqiy Meta'ga emas — testdagi soxta Graph serveriga; qayta urinish tez
      META_GRAPH_URL: 'http://127.0.0.1:4590',
      META_RETRY_DELAY_MS: '200',
    },
    // Test fayllari bitta bazani bo'lishadi — ketma-ket ishlaydi
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
