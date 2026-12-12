import { verifyPassword } from '../../src/common/password.js';
import { seed, SEED_LOGINS, truncateAllTables } from '../../src/prisma/seed/seed.js';
import { createTestPrisma } from '../support/test-database.js';

/** BE-02 TC1 (seed qismi): bo'sh bazaga xatosiz yoziladi, takror ishga tushirish xavfsiz. */
const prisma = createTestPrisma();
const options = {
  adminPassword: 'test-admin-parol',
  managerPassword: 'test-menejer-parol',
  now: new Date('2026-11-28T06:00:00.000Z'),
};

const snapshot = () =>
  prisma.product.findMany({
    orderBy: { sku: 'asc' },
    select: { sku: true, slug: true, nameUz: true, nameRu: true, price: true, salePrice: true, stock: true, status: true },
  });

beforeAll(async () => {
  await truncateAllTables(prisma);
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('Seed', () => {
  it('bo‘sh bazaga xatosiz: kategoriyalar, 50 mahsulot, aksiyalar, buyurtmalar, 2 rol', async () => {
    const result = await seed(prisma, options);
    expect(result).toEqual({
      skipped: false,
      counts: { categories: 18, products: 50, promotions: 5, orders: 20, admins: 2, pages: 5, settings: 9, adLinks: 3 },
    });

    expect(await prisma.category.count({ where: { parentId: null } })).toBe(5);
    expect(await prisma.category.count({ where: { parent: { parentId: { not: null } } } })).toBe(0);
    expect(await prisma.product.count()).toBe(50);
    expect(await prisma.order.count()).toBe(20);
    expect(await prisma.orderItem.count()).toBeGreaterThanOrEqual(20);

    const statuses = await prisma.promotion.findMany({ select: { status: true }, distinct: ['status'] });
    expect(statuses.map(({ status }) => status).sort()).toEqual(['ACTIVE', 'DISABLED', 'ENDED', 'SCHEDULED']);
  });

  it('2 rol: Administrator va Menejer, parollar Argon2id hash', async () => {
    const admins = await prisma.adminUser.findMany({ orderBy: { id: 'asc' } });
    expect(admins.map(({ login, role }) => ({ login, role }))).toEqual([
      { login: SEED_LOGINS.admin, role: 'ADMIN' },
      { login: SEED_LOGINS.manager, role: 'MANAGER' },
    ]);
    expect(admins[0].passwordHash).toMatch(/^\$argon2id\$/);
    expect(await verifyPassword(options.adminPassword, admins[0].passwordHash)).toBe(true);
    expect(await verifyPassword(options.managerPassword, admins[1].passwordHash)).toBe(true);
  });

  it('faol aksiya narxi mahsulotlarda, saytdagi narx = chegirmali narx', async () => {
    const onSale = await prisma.product.findMany({ where: { activePromotion: { status: 'ACTIVE' } } });
    expect(onSale.length).toBeGreaterThan(0);
    for (const product of onSale) {
      expect(product.salePrice).not.toBeNull();
      expect(product.salePrice!).toBeLessThan(product.price);
      expect(product.effectivePrice).toBe(product.salePrice);
    }
  });

  it('buyurtmalar: raqam 1001 dan, jami = qatorlar + yetkazish, UTM bor va yo‘q buyurtmalar', async () => {
    const orders = await prisma.order.findMany({ include: { items: true }, orderBy: { id: 'asc' } });
    expect(orders[0].id).toBe(1001);
    for (const order of orders) {
      expect(order.subtotal).toBe(order.items.reduce((sum, item) => sum + item.lineTotal, 0));
      expect(order.total).toBe(order.subtotal + (order.deliveryFee ?? 0));
    }
    expect(orders.some((order) => order.utmSource === 'instagram' && order.fbclid)).toBe(true);
    expect(orders.some((order) => order.utmSource === null)).toBe(true);
    expect(new Set(orders.map((order) => order.source))).toEqual(new Set(['CART', 'ONE_CLICK', 'ORDER_PAGE']));
  });

  it('ruscha nomi yo‘q mahsulot va ruscha matni yo‘q sahifa bor (o‘zbekchasi ko‘rsatiladi)', async () => {
    expect(await prisma.product.count({ where: { nameRu: null } })).toBe(2);
    expect(await prisma.page.count({ where: { titleRu: null } })).toBe(1);
  });

  it('do‘kon nomi, ijtimoiy tarmoqlar va «Biz haqimizda» — «Tarvuz market» (eski «Nafis» yo‘q)', async () => {
    const shop = await prisma.setting.findUniqueOrThrow({ where: { key: 'shop' } });
    expect(shop.value).toMatchObject({ name: 'Tarvuz market', telegram: 'tarvuz_market', instagram: 'tarvuz.market' });
    expect(JSON.stringify(await prisma.setting.findMany())).not.toMatch(/nafis/i);
    const about = await prisma.page.findUniqueOrThrow({ where: { slug: 'biz-haqimizda' } });
    expect(JSON.stringify([about.contentUz, about.contentRu])).toContain('Tarvuz market');
    expect(JSON.stringify(await prisma.page.findMany())).not.toMatch(/nafis/i);
    expect(await prisma.product.count({ where: { brand: 'Nafis' } })).toBe(0);
    const texts = await prisma.product.findMany({ select: { brand: true, shortDescriptionUz: true, shortDescriptionRu: true } });
    expect(JSON.stringify(texts)).not.toMatch(/nafis/i);
  });

  it('ikkinchi marta ishga tushirish → hech narsa qo‘shilmaydi', async () => {
    const before = await snapshot();
    expect(await seed(prisma, options)).toEqual({ skipped: true });
    expect(await snapshot()).toEqual(before);
    expect(await prisma.order.count()).toBe(20);
  });

  it('reset bilan → tozalab, xuddi o‘sha ma’lumot qayta yoziladi', async () => {
    const before = await snapshot();
    const result = await seed(prisma, { ...options, reset: true });
    expect(result.skipped).toBe(false);
    expect(await snapshot()).toEqual(before);
    expect(await prisma.order.count()).toBe(20);
    expect((await prisma.order.findFirstOrThrow({ orderBy: { id: 'asc' } })).id).toBe(1001);
  });
});
