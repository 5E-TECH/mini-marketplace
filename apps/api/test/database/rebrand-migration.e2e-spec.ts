import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';
import type { Prisma } from '../../src/generated/prisma/client.js';
import { doc, SETTINGS } from '../../src/prisma/seed/data.js';
import { seed, truncateAllTables } from '../../src/prisma/seed/seed.js';
import { assertTestDatabase, createTestPrisma } from '../support/test-database.js';

/**
 * Rebrend migratsiyasi («Nafis» → «Tarvuz market»): oldin seed qilingan bazada (test server) eski nom,
 * «Biz haqimizda» jumlasi va do'konning o'z brendi yangilanadi; egasi o'zi yozgan qiymatlarga tegilmaydi.
 * Global setup migratsiyalarni bo'sh bazaga qo'llagan — bu yerda fayl eski ma'lumot ustida qayta ishga tushiriladi.
 */
const MIGRATION = '20261212090000_rebrand_tarvuz';
const SQL = readFileSync(join(process.cwd(), 'prisma', 'migrations', MIGRATION, 'migration.sql'), 'utf8');
const prisma = createTestPrisma();

const OLD_ABOUT_UZ = 'Nafis — sifatli kiyim, poyabzal va uy buyumlari doʻkoni.';
const OLD_ABOUT_RU = 'Nafis — магазин качественной одежды, обуви и товаров для дома.';

/** `prisma migrate deploy` dagidek: butun fayl bitta so'rovda */
async function migrate() {
  const client = new pg.Client({ connectionString: assertTestDatabase(process.env.DATABASE_URL) });
  await client.connect();
  try {
    await client.query(SQL);
  } finally {
    await client.end();
  }
}

const shopValue = async () => (await prisma.setting.findUniqueOrThrow({ where: { key: 'shop' } })).value;
const setShop = (value: Record<string, unknown>) =>
  prisma.setting.upsert({ where: { key: 'shop' }, create: { key: 'shop', value: value as Prisma.InputJsonValue }, update: { value: value as Prisma.InputJsonValue } });

const about = () =>
  prisma.page.findUniqueOrThrow({ where: { slug: 'biz-haqimizda' }, select: { contentUz: true, contentRu: true, version: true, updatedAt: true } });
const products = () =>
  prisma.product.findMany({
    orderBy: { sku: 'asc' },
    select: { sku: true, brand: true, shortDescriptionUz: true, shortDescriptionRu: true, searchText: true, version: true, updatedAt: true },
  });
/** Versiya va vaqtsiz: faqat mazmun */
const content = (rows: Awaited<ReturnType<typeof products>>) =>
  rows.map(({ sku, brand, shortDescriptionUz, shortDescriptionRu, searchText }) => ({ sku, brand, shortDescriptionUz, shortDescriptionRu, searchText }));

beforeAll(async () => {
  await truncateAllTables(prisma);
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('Rebrend migratsiyasi (Nafis → Tarvuz market)', () => {
  it('Prisma uni qo‘llagan (migrate deploy) — konteyner ishga tushganda serverda ham ishlaydi', async () => {
    const rows = await prisma.$queryRaw<{ migration_name: string }[]>`
      SELECT migration_name FROM _prisma_migrations WHERE migration_name = ${MIGRATION} AND finished_at IS NOT NULL`;
    expect(rows).toHaveLength(1);
  });

  it('do‘kon sozlamasi hali yo‘q bazada xatosiz, hech narsa qo‘shmaydi', async () => {
    await migrate();
    expect(await prisma.setting.count()).toBe(0);
  });

  it('eski seed bazasi → yangi seed bilan bir xil: do‘kon nomi, «Biz haqimizda», o‘z brend mahsulotlari', async () => {
    await seed(prisma, { adminPassword: 'test-admin-parol', managerPassword: 'test-menejer-parol', now: new Date('2026-11-28T06:00:00.000Z') });
    const fresh = { about: await about(), products: await products() };

    // Rebrenddan oldingi seed holati (test serverdagi kabi); ijtimoiy tarmoq nomlari ham eski
    const oldShop = { ...(SETTINGS.shop as Record<string, unknown>), name: 'Nafis', telegram: 'nafis_uz', instagram: 'nafis.uz' };
    await setShop(oldShop);
    await prisma.page.update({ where: { slug: 'biz-haqimizda' }, data: { contentUz: doc(OLD_ABOUT_UZ), contentRu: doc(OLD_ABOUT_RU) } });
    await prisma.$executeRaw`
      UPDATE products SET brand = 'Nafis',
        short_description_uz = replace(short_description_uz, 'Tarvuz market · ', 'Nafis · '),
        short_description_ru = replace(short_description_ru, 'Tarvuz market · ', 'Nafis · ')
      WHERE brand = 'Tarvuz market'`;
    const before = { about: await about(), products: await products() };
    expect(await prisma.product.count({ where: { brand: 'Nafis', shortDescriptionUz: { startsWith: 'Nafis · ' } } })).toBe(18);
    expect(before.products.filter((row) => row.searchText.includes('nafis'))).toHaveLength(18);

    await migrate();

    // Faqat nom almashdi: telefon, manzil, Telegram va Instagram — o'z holicha
    expect(await shopValue()).toEqual({ ...oldShop, name: 'Tarvuz market' });
    const after = { about: await about(), products: await products() };
    expect({ contentUz: after.about.contentUz, contentRu: after.about.contentRu }).toEqual({
      contentUz: fresh.about.contentUz,
      contentRu: fresh.about.contentRu,
    });
    expect(after.about.version).toBe(before.about.version + 1);
    expect(content(after.products)).toEqual(content(fresh.products));
    expect(after.products.filter((row) => row.searchText.includes('tarvuz market'))).toHaveLength(18);
    // Brendi boshqa mahsulotlar (Stride, Tempo…) — versiyasi ham o'zgarmagan
    after.products.forEach((row, index) => {
      expect(row.version).toBe(before.products[index].version + (row.brand === 'Tarvuz market' ? 1 : 0));
    });
    expect(JSON.stringify(after)).not.toContain('Nafis');
  });

  it('qayta ishga tushirish xavfsiz: ikkinchi marta hech narsa o‘zgarmaydi', async () => {
    const before = { shop: await shopValue(), about: await about(), products: await products() };
    await migrate();
    expect({ shop: await shopValue(), about: await about(), products: await products() }).toEqual(before);
  });

  it.each(['Mening doʻkonim', 'Nafis Kids', 'nafis', ' Nafis'])('egasi kiritgan do‘kon nomi «%s» — o‘zgarmaydi', async (name) => {
    const value = { ...(SETTINGS.shop as Record<string, unknown>), name };
    await setShop(value);
    await migrate();
    expect(await shopValue()).toEqual(value);
  });

  it('egasi yozgan «Biz haqimizda» matni va o‘zi kiritgan «Nafis» brendli mahsulot — o‘zgarmaydi', async () => {
    await prisma.page.update({
      where: { slug: 'biz-haqimizda' },
      data: { contentUz: doc('Biz — Nafis oilaviy doʻkonimiz.'), contentRu: doc('Мы — семейный магазин Nafis.') },
    });
    const product = await prisma.product.create({
      data: { sku: 'OWN-1', slug: 'egasi-mahsuloti', nameUz: 'Egasi mahsuloti', price: 100_000, brand: 'Nafis', shortDescriptionUz: 'Nafis kolleksiyasi' },
    });
    const before = { about: await about(), product: await prisma.product.findUniqueOrThrow({ where: { id: product.id } }) };

    await migrate();

    expect(await about()).toEqual(before.about);
    expect(await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).toEqual(before.product);
  });
});
