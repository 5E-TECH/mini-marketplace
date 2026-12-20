import request from 'supertest';
import { truncateAllTables } from '../../src/prisma/seed/seed.js';
import { createTestApp, type TestApp } from '../support/app.js';

/** BE-05: ochiq katalog — filtr, saralash, sahifalash, mahsulot sahifasi, o'xshashlar, tannarx yo'qligi. */
let t: TestApp;
let kiyim: number;
let futbolka: number;
let shim: number;
let poyabzal: number;

interface Seed {
  nameUz: string;
  nameRu?: string | null;
  price: number;
  salePrice?: number | null;
  stock?: number;
  isMadeToOrder?: boolean;
  categoryId: number;
  status?: 'PUBLISHED' | 'DRAFT' | 'HIDDEN';
  orderCount?: number;
  viewCount?: number;
  daysAgo?: number;
}

let counter = 0;
async function product(seed: Seed) {
  const n = ++counter;
  return t.prisma.product.create({
    data: {
      sku: `CAT-${n}`,
      slug: `katalog-${n}`,
      nameUz: seed.nameUz,
      nameRu: seed.nameRu === undefined ? `${seed.nameUz} (ru)` : seed.nameRu,
      price: seed.price,
      salePrice: seed.salePrice ?? null,
      costPrice: Math.round(seed.price * 0.5),
      stock: seed.stock ?? 10,
      isMadeToOrder: seed.isMadeToOrder ?? false,
      categoryId: seed.categoryId,
      status: seed.status ?? 'PUBLISHED',
      orderCount: seed.orderCount ?? 0,
      viewCount: seed.viewCount ?? 0,
      publishedAt: new Date(Date.UTC(2026, 10, 30) - (seed.daysAgo ?? n) * 86_400_000),
    },
  });
}

const list = (query: Record<string, unknown>) => request(t.server).get('/catalog/products').query(query);

beforeAll(async () => {
  t = await createTestApp();
  await truncateAllTables(t.prisma);
  kiyim = (await t.prisma.category.create({ data: { slug: 'kiyim', nameUz: 'Kiyim', nameRu: 'Одежда' } })).id;
  futbolka = (await t.prisma.category.create({ data: { slug: 'futbolkalar', nameUz: 'Futbolkalar', nameRu: 'Футболки', parentId: kiyim, position: 0 } })).id;
  shim = (await t.prisma.category.create({ data: { slug: 'shimlar', nameUz: 'Shimlar', nameRu: 'Брюки', parentId: kiyim, position: 1 } })).id;
  poyabzal = (await t.prisma.category.create({ data: { slug: 'poyabzal', nameUz: 'Poyabzal', nameRu: 'Обувь' } })).id;

  await product({ nameUz: 'Futbolka A', price: 150_000, salePrice: 120_000, categoryId: futbolka, orderCount: 5 }); // mos: aksiyada, 120k
  await product({ nameUz: 'Futbolka B', price: 250_000, salePrice: 190_000, categoryId: futbolka, orderCount: 9 }); // mos: chegirmali narx 190k
  await product({ nameUz: 'Futbolka C', price: 180_000, categoryId: futbolka, orderCount: 7 }); // aksiyada emas
  await product({ nameUz: 'Futbolka D', price: 160_000, salePrice: 140_000, stock: 0, categoryId: futbolka }); // tugagan
  await product({ nameUz: 'Shim E', price: 199_000, salePrice: 150_000, stock: 0, isMadeToOrder: true, categoryId: shim, viewCount: 50 }); // mos: buyurtma asosida
  await product({ nameUz: 'Shim F', price: 300_000, salePrice: 99_000, categoryId: shim }); // 99k — oraliqdan tashqarida
  await product({ nameUz: 'Krossovka G', price: 150_000, salePrice: 120_000, categoryId: poyabzal }); // boshqa kategoriya
  await product({ nameUz: 'Yashirin H', price: 150_000, salePrice: 120_000, categoryId: futbolka, status: 'HIDDEN' });
  await product({ nameUz: 'Qoralama I', price: 150_000, salePrice: 120_000, categoryId: futbolka, status: 'DRAFT' });
});

afterAll(async () => {
  await t?.app.close();
});

describe('TC3: filtr', () => {
  it('kategoriya (ota) + narx 100 000–200 000 + mavjud + chegirmada → faqat moslari', async () => {
    const { body } = await list({ category: 'kiyim', priceFrom: 100_000, priceTo: 200_000, inStock: true, onSale: true, sort: 'cheap' }).expect(200);
    expect(body.items.map((item: { name: string }) => item.name)).toEqual(['Futbolka A', 'Shim E', 'Futbolka B']);
    expect(body.total).toBe(3);
    for (const item of body.items) {
      expect(item.salePrice).not.toBeNull();
      expect(item.salePrice).toBeGreaterThanOrEqual(100_000);
      expect(item.salePrice).toBeLessThanOrEqual(200_000);
      expect(item.availability.canOrder).toBe(true);
    }
  });

  it('«Turi» filtri: bola kategoriyalar soni, narx chegaralari', async () => {
    const { body } = await list({ category: 'kiyim' }).expect(200);
    expect(body.facets.categories).toEqual([
      { slug: 'futbolkalar', name: 'Futbolkalar', count: 4 },
      { slug: 'shimlar', name: 'Shimlar', count: 2 },
    ]);
    expect(body.facets.price).toEqual({ min: 99_000, max: 190_000 });
  });

  it('C: narx «dan» > «gacha» → 400, 500 emas; noma‘lum kategoriya → 404', async () => {
    const res = await list({ priceFrom: 200_000, priceTo: 100_000 }).expect(400);
    expect(res.body.fields).toEqual([{ field: 'priceTo', message: '«gacha» narxi «dan» narxidan kichik boʻlmasligi kerak' }]);
    await list({ category: 'yoq-kategoriya' }).expect(404);
    await list({ sort: 'random' }).expect(400);
  });
});

describe('TC4: saralash', () => {
  const names = async (sort: string) =>
    ((await list({ category: 'futbolkalar', sort }).expect(200)).body.items as { name: string; salePrice: number | null; price: number }[]).map(
      (item) => item.name,
    );

  it('arzon/qimmat — chegirmali narx bo‘yicha', async () => {
    // A 120k, D 140k, C 180k (chegirmasiz), B 190k (asosiy narxi 250k bo'lsa ham)
    expect(await names('cheap')).toEqual(['Futbolka A', 'Futbolka D', 'Futbolka C', 'Futbolka B']);
    expect(await names('expensive')).toEqual(['Futbolka B', 'Futbolka C', 'Futbolka D', 'Futbolka A']);
  });

  it('yangi — nashr sanasi bo‘yicha; ommabop — buyurtma, keyin ko‘rish bo‘yicha', async () => {
    expect(await names('new')).toEqual(['Futbolka A', 'Futbolka B', 'Futbolka C', 'Futbolka D']);
    expect(await names('popular')).toEqual(['Futbolka B', 'Futbolka C', 'Futbolka A', 'Futbolka D']);
  });
});

describe('TC5: sahifalash', () => {
  it('3 sahifa → takror va tushib qolgan mahsulot yo‘q', async () => {
    for (const sort of ['popular', 'cheap', 'expensive', 'new']) {
      const all = (await list({ sort, pageSize: 60 }).expect(200)).body.items.map((item: { id: number }) => item.id);
      const pages = [];
      for (const page of [1, 2, 3]) pages.push(...(await list({ sort, pageSize: 3, page }).expect(200)).body.items.map((item: { id: number }) => item.id));
      expect(pages).toEqual(all.slice(0, 9));
      expect(new Set(pages).size).toBe(pages.length);
    }
  });

  it('«Yana yuklash»: ommabop tartib sahifalar orasida o‘zgarsa (yangi buyurtma) — `exclude` bilan tushib qolgan va takror yo‘q', async () => {
    const ids = (body: { items: { id: number }[] }) => body.items.map((item) => item.id);
    const all = (await list({ sort: 'popular', pageSize: 60 }).expect(200)).body;
    const shown = ids((await list({ sort: 'popular', pageSize: 3 }).expect(200)).body);
    // Mijoz 1-sahifani ko'rib turganda ro'yxat oxiridagi mahsulot ko'p buyurtma qilindi — u birinchiga chiqdi
    const lastId: number = all.items.at(-1).id;
    const { orderCount } = await t.prisma.product.findUniqueOrThrow({ where: { id: lastId } });
    await t.prisma.product.update({ where: { id: lastId }, data: { orderCount: 100 } });
    try {
      // Oddiy sahifalash (page=2, 3, …) — bu mahsulot hech bir sahifada chiqmaydi, 1-sahifadagisi takrorlanadi
      const offset: number[] = [];
      for (const page of [2, 3, 4]) offset.push(...ids((await list({ sort: 'popular', pageSize: 3, page }).expect(200)).body));
      expect(offset).not.toContain(lastId);

      for (;;) {
        const { body } = await list({ sort: 'popular', pageSize: 3, exclude: shown.join(',') }).expect(200);
        // `total` — hali ko'rsatilmaganlar; narx chegaralari va turlar soni o'zgarmaydi
        expect(body.total).toBe(all.total - shown.length);
        expect(body.facets).toEqual(all.facets);
        if (!body.items.length) break;
        shown.push(...ids(body));
      }
      expect(shown[3]).toBe(lastId);
      expect(new Set(shown).size).toBe(shown.length);
      expect([...shown].sort((a, b) => a - b)).toEqual(ids(all).sort((a: number, b: number) => a - b));
    } finally {
      await t.prisma.product.update({ where: { id: lastId }, data: { orderCount } });
    }
  });

  it('`exclude`: faqat vergul bilan musbat id’lar, ko‘pi bilan 500 ta → aks holda 400', async () => {
    await list({ exclude: '1,a' }).expect(400);
    await list({ exclude: '1,,2' }).expect(400);
    await list({ exclude: '0' }).expect(400);
    await list({ exclude: '9999999999' }).expect(400);
    await list({ exclude: Array.from({ length: 501 }, (_, index) => index + 1).join(',') }).expect(400);
    await list({ exclude: Array.from({ length: 500 }, (_, index) => index + 1).join(',') }).expect(200);
  });
});

describe('Mahsulot sahifasi', () => {
  it('hamma kerakli maydon; ruscha so‘rovda ruscha, ruscha bo‘lmasa o‘zbekcha', async () => {
    const created = await product({ nameUz: 'Paxta futbolka', nameRu: null, price: 189_000, salePrice: 151_000, categoryId: futbolka });
    await t.prisma.productAttribute.create({ data: { productId: created.id, nameUz: 'Material', nameRu: 'Материал', valueUz: 'Paxta', valueRu: 'Хлопок' } });
    const { body } = await request(t.server).get(`/catalog/products/${created.slug}`).query({ lang: 'ru' }).expect(200);
    expect(body).toMatchObject({
      name: 'Paxta futbolka',
      price: 189_000,
      salePrice: 151_000,
      discountPercent: 20,
      attributes: [{ name: 'Материал', value: 'Хлопок' }],
      breadcrumbs: [{ slug: 'kiyim', name: 'Одежда' }, { slug: 'futbolkalar', name: 'Футболки' }],
      category: { slug: 'futbolkalar', name: 'Футболки' },
      seo: { title: 'Paxta futbolka' },
      availability: { code: 'IN_STOCK', label: 'В наличии' },
    });
  });

  it('to‘lov va yetkazish: umumiy matn yoki mahsulotning o‘z matni', async () => {
    const general = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Umumiy' }] }] };
    const own = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Alohida' }] }] };
    await t.prisma.setting.upsert({ where: { key: 'deliveryTerms' }, create: { key: 'deliveryTerms', value: { uz: general, ru: null } }, update: { value: { uz: general, ru: null } } });
    const plain = await product({ nameUz: 'Umumiy matnli', price: 100_000, categoryId: futbolka });
    const special = await product({ nameUz: 'Alohida matnli', price: 100_000, categoryId: futbolka });
    await t.prisma.product.update({ where: { id: special.id }, data: { deliveryTermsUz: own } });

    expect((await request(t.server).get(`/catalog/products/${plain.slug}`).expect(200)).body.deliveryTerms).toEqual({ source: 'default', content: general });
    expect((await request(t.server).get(`/catalog/products/${special.slug}`).expect(200)).body.deliveryTerms).toEqual({ source: 'product', content: own });
  });

  it('C: qoldiq 0 → «Tugagan»; «Buyurtma asosida» → buyurtma berish mumkin', async () => {
    const out = await product({ nameUz: 'Tugagan', price: 100_000, stock: 0, categoryId: futbolka });
    const toOrder = await product({ nameUz: 'Buyurtmaga', price: 100_000, stock: 0, isMadeToOrder: true, categoryId: futbolka });
    expect((await request(t.server).get(`/catalog/products/${out.slug}`).expect(200)).body.availability).toEqual({
      code: 'OUT_OF_STOCK',
      label: 'Tugagan',
      canOrder: false,
      maxQuantity: 0,
    });
    expect((await request(t.server).get(`/catalog/products/${toOrder.slug}`).expect(200)).body.availability).toMatchObject({
      code: 'MADE_TO_ORDER',
      label: 'Buyurtma asosida',
      canOrder: true,
    });
  });

  it('yashirilgan va qoralama → 404', async () => {
    const hidden = await t.prisma.product.findFirstOrThrow({ where: { nameUz: 'Yashirin H' } });
    const draft = await t.prisma.product.findFirstOrThrow({ where: { nameUz: 'Qoralama I' } });
    await request(t.server).get(`/catalog/products/${hidden.slug}`).expect(404);
    await request(t.server).get(`/catalog/products/${draft.slug}`).expect(404);
    await request(t.server).get('/catalog/products/bunday-mahsulot-yoq').expect(404);
  });
});

describe('TC10: o‘xshash mahsulotlar', () => {
  it('shu kategoriyadan, o‘zi, yashirilgan va qoralamalarsiz', async () => {
    const self = await t.prisma.product.findFirstOrThrow({ where: { nameUz: 'Futbolka A' } });
    const { body } = await request(t.server).get(`/catalog/products/${self.slug}/similar`).query({ limit: 20 }).expect(200);
    const names = body.items.map((item: { name: string }) => item.name);
    expect(names).not.toContain('Futbolka A');
    expect(names).not.toContain('Yashirin H');
    expect(names).not.toContain('Qoralama I');
    expect(names).not.toContain('Shim E');
    expect(body.items.every((item: { category: { slug: string } }) => item.category.slug === 'futbolkalar')).toBe(true);
    // Ommabop birinchi: buyurtmasi ko'p bo'lganlar
    expect(names.slice(0, 2)).toEqual(['Futbolka B', 'Futbolka C']);
    expect(names).toContain('Futbolka D');
  });
});

describe('TC8: ochiq API javobida tannarx yo‘q', () => {
  it('ro‘yxat, mahsulot sahifasi va o‘xshashlar', async () => {
    const { id } = await t.prisma.product.findFirstOrThrow({ where: { nameUz: 'Futbolka B' } });
    // Qidiruv so'zlari — faqat qidiruv uchun, saytda ko'rinmaydi
    const one = await t.prisma.product.update({ where: { id }, data: { searchKeywords: 'maxfiy sinonim' } });
    const responses = await Promise.all([
      list({ pageSize: 60 }).expect(200),
      request(t.server).get(`/catalog/products/${one.slug}`).expect(200),
      request(t.server).get(`/catalog/products/${one.slug}/similar`).expect(200),
    ]);
    for (const res of responses) {
      const text = JSON.stringify(res.body);
      expect(text).not.toMatch(/cost/i);
      expect(text).not.toContain(String(one.costPrice));
      expect(text).not.toMatch(/searchText|searchKeywords|maxfiy sinonim|viewCount|orderCount|version|draft/);
    }
  });
});
