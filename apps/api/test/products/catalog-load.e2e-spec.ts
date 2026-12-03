import { Redis } from 'ioredis';
import request from 'supertest';
import { truncateAllTables } from '../../src/prisma/seed/seed.js';
import { clearRateLimits, createAdmin, createTestApp, loginAgent, type TestApp } from '../support/app.js';

/** BE-05 Q: 5,000 mahsulotda ro'yxat 300 ms dan tez (HTTP javobi to'liq, filtr va saralash bilan). */
const PRODUCT_COUNT = 5_000;
const LIMIT_MS = 300;

let t: TestApp;
let redis: Redis;
let agent: ReturnType<typeof request.agent>;

async function timed(run: () => Promise<{ status: number }>) {
  await run(); // isitish
  const samples: number[] = [];
  for (let i = 0; i < 3; i++) {
    const started = performance.now();
    const res = await run();
    samples.push(performance.now() - started);
    expect(res.status).toBe(200);
  }
  return Math.min(...samples);
}

beforeAll(async () => {
  t = await createTestApp();
  await truncateAllTables(t.prisma);
  redis = new Redis(process.env.REDIS_URL!);
  await clearRateLimits(redis);

  const childIds: number[] = [];
  for (let p = 0; p < 5; p++) {
    const parent = await t.prisma.category.create({ data: { slug: `ota-${p}`, nameUz: `Ota ${p}` } });
    for (let c = 0; c < 4; c++) {
      childIds.push((await t.prisma.category.create({ data: { slug: `bola-${p}-${c}`, nameUz: `Bola ${p}.${c}`, parentId: parent.id } })).id);
    }
  }
  const media = await t.prisma.media.create({ data: { storageKey: 'products/load/1.jpg', mimeType: 'image/jpeg', sizeBytes: 1000, status: 'READY' } });
  const description = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Sifatli mahsulot. '.repeat(30) }] }] };

  const rows = Array.from({ length: PRODUCT_COUNT }, (_, i) => {
    const price = 20_000 + ((i * 7_919) % 400) * 5_000;
    return {
      sku: `LOAD-${i}`,
      slug: `load-${i}`,
      nameUz: `Mahsulot ${i}`,
      nameRu: `Товар ${i}`,
      descriptionUz: description,
      categoryId: childIds[i % childIds.length],
      status: i % 25 === 0 ? ('HIDDEN' as const) : ('PUBLISHED' as const),
      price,
      salePrice: i % 4 === 0 ? Math.round((price * 0.8) / 1_000) * 1_000 : null,
      costPrice: Math.round(price * 0.6),
      stock: i % 10 === 0 ? 0 : i % 50,
      viewCount: (i * 31) % 1_000,
      orderCount: (i * 17) % 200,
      publishedAt: new Date(Date.UTC(2026, 0, 1) + i * 3_600_000),
    };
  });
  for (let start = 0; start < rows.length; start += 1_000) {
    await t.prisma.product.createMany({ data: rows.slice(start, start + 1_000) });
  }
  // Har bir mahsulotda asosiy rasm (ro'yxat rasm bilan qaytadi)
  await t.prisma.$executeRaw`INSERT INTO product_images (product_id, media_id, position) SELECT id, ${media.id}, 0 FROM products`;
  await t.prisma.$executeRawUnsafe('VACUUM ANALYZE products');
  await t.prisma.$executeRawUnsafe('VACUUM ANALYZE product_images');

  const admin = await createAdmin(t.prisma, { role: 'MANAGER' });
  agent = await loginAgent(t.server, admin.login, admin.password);
}, 180_000);

afterAll(async () => {
  await redis?.quit();
  await t?.app.close();
});

describe('5,000 mahsulotda ro‘yxat 300 ms dan tez', () => {
  it.each([
    ['ota kategoriya + narx + mavjud + aksiyada, arzon', { category: 'ota-0', priceFrom: 100_000, priceTo: 600_000, inStock: true, onSale: true, sort: 'cheap' }],
    ['butun katalog, ommabop', { sort: 'popular' }],
    ['butun katalog, yangi, 3-sahifa', { sort: 'new', page: 3 }],
  ])('sayt katalogi: %s', async (_name, query) => {
    const ms = await timed(() => request(t.server).get('/catalog/products').query(query));
    console.info(`[BE-05] /catalog/products ${JSON.stringify(query)} — ${ms.toFixed(1)} ms`);
    expect(ms).toBeLessThan(LIMIT_MS);
  });

  it.each([
    ['hammasi, oxirgi o‘zgargan', {}],
    ['qidiruv «mahsulot 12»', { q: 'mahsulot 12' }],
    ['kategoriya + qoldiq kam + aksiyada', { categoryId: 1, stock: 'low', onSale: true, sort: 'price_asc' }],
  ])('admin ro‘yxati: %s', async (_name, query) => {
    const ms = await timed(() => agent.get('/admin/products').query(query));
    console.info(`[BE-05] /admin/products ${JSON.stringify(query)} — ${ms.toFixed(1)} ms`);
    expect(ms).toBeLessThan(LIMIT_MS);
  });
});
