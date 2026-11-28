import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../src/generated/prisma/client.js';

/**
 * E2E testlar alohida bazada ishlaydi: `nafis` → `nafis_test`.
 * Ish bazasidagi ma'lumotlarga tegilmaydi; test bazasi har ishga tushishda noldan yaratiladi.
 */
export function toTestDatabaseUrl(url: string | undefined): string {
  if (!url) throw new Error('DATABASE_URL berilmagan (.env.example ga qarang)');
  const parsed = new URL(url);
  const name = decodeURIComponent(parsed.pathname.slice(1));
  if (!/^[A-Za-z0-9_]+$/.test(name)) throw new Error(`Baza nomi kutilmagan: «${name}»`);
  if (!name.endsWith('_test')) parsed.pathname = `/${name}_test`;
  return parsed.toString();
}

/** Testlar Redis'ning alohida bazasida (`/1`) — ish kalitlari va navbatlariga tegilmaydi. */
export function toTestRedisUrl(url: string | undefined): string {
  if (!url) throw new Error('REDIS_URL berilmagan (.env.example ga qarang)');
  const parsed = new URL(url);
  parsed.pathname = '/1';
  return parsed.toString();
}

export function assertTestDatabase(url: string | undefined): string {
  const name = url ? new URL(url).pathname.slice(1) : '';
  if (!name.endsWith('_test')) {
    throw new Error(`Testlar faqat *_test bazasida ishlaydi, hozirgisi: «${name}»`);
  }
  return url!;
}

export function createTestPrisma(): PrismaClient {
  const connectionString = assertTestDatabase(process.env.DATABASE_URL);
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}
