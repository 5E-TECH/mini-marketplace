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
  },
  datasource: {
    url: process.env.DATABASE_URL ?? '',
  },
});
