import { defineConfig } from 'prisma/config';

// Mahalliy ishda .env dan o'qiladi; Docker va serverda o'zgaruvchilar muhitdan keladi.
try {
  process.loadEnvFile();
} catch {
  // .env yo'q — muhitdagi qiymatlar ishlatiladi
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    // `npx prisma db seed` — `npm run db:seed` bilan bir xil
    seed: 'tsx src/prisma/seed/main.ts',
  },
  datasource: {
    url: process.env.DATABASE_URL ?? '',
  },
});
