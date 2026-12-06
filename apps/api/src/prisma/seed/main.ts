/**
 * Sinov ma'lumotlarini yozish.
 *
 *   npm run db:seed              — baza bo'sh bo'lsa to'ldiradi, bo'lmasa hech narsa qilmaydi
 *   npm run db:seed -- --reset   — hamma jadvallarni tozalab, qaytadan to'ldiradi
 *
 * Docker ichida: `docker compose exec api node dist/prisma/seed/main.js`
 * Productionda ishlamaydi (`--force` bilan — faqat staging uchun, ataylab).
 */
import { randomBytes } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../generated/prisma/client.js';
import { seed, SEED_LOGINS } from './seed.js';

async function main(): Promise<number> {
  try {
    process.loadEnvFile();
  } catch {
    // .env yo'q — muhitdagi qiymatlar ishlatiladi
  }

  const args = new Set(process.argv.slice(2));
  if (process.env.NODE_ENV === 'production' && !args.has('--force')) {
    console.error("Seed productionda ishlamaydi: u sinov ma'lumotlarini yozadi. Staging uchun: --force");
    return 1;
  }
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error('DATABASE_URL berilmagan (.env.example ga qarang)');
    return 1;
  }

  const generated: string[] = [];
  const password = (envKey: string, login: string) => {
    const fromEnv = process.env[envKey]?.trim();
    if (fromEnv) return fromEnv;
    const value = randomBytes(12).toString('base64url');
    generated.push(`  ${login}: ${value}`);
    return value;
  };

  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  try {
    const result = await seed(prisma, {
      reset: args.has('--reset'),
      adminPassword: password('SEED_ADMIN_PASSWORD', SEED_LOGINS.admin),
      managerPassword: password('SEED_MANAGER_PASSWORD', SEED_LOGINS.manager),
    });

    if (result.skipped) {
      console.log("Baza bo'sh emas — seed o'tkazib yuborildi. Qaytadan to'ldirish: npm run db:seed -- --reset");
      return 0;
    }

    const { counts } = result;
    console.log(
      `Seed tayyor: ${counts.categories} kategoriya, ${counts.products} mahsulot, ${counts.promotions} aksiya, ` +
        `${counts.orders} buyurtma, ${counts.admins} admin, ${counts.pages} sahifa, ${counts.settings} sozlama, ${counts.adLinks} reklama havolasi.`,
    );
    if (generated.length > 0) {
      console.log("Parollar yaratildi (SEED_*_PASSWORD berilmagan) — saqlab qo'ying, qayta ko'rsatilmaydi:");
      console.log(generated.join('\n'));
    }
    return 0;
  } finally {
    await prisma.$disconnect();
  }
}

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    console.error('Seed xatosi:', error instanceof Error ? error.message : error);
    process.exit(1);
  },
);
