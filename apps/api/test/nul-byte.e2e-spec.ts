import { Logger } from '@nestjs/common';
import { Redis } from 'ioredis';
import request from 'supertest';
import { NUL } from '../src/common/nul-byte.js';
import { truncateAllTables } from '../src/prisma/seed/seed.js';
import { clearRateLimits, createAdmin, createTestApp, loginAgent, type TestApp } from './support/app.js';

/**
 * NUL belgisi (`%00`, `\u0000`): PostgreSQL uni matnda ham, JSONB da ham saqlay olmaydi (22021 / 22P05). Ilgari
 * manzildagi `%00` (`/catalog/categories/abc%00`) va JSON dagi `\u0000` 500 INTERNAL_ERROR va ERROR log berardi —
 * endi 400, maydon nomi bilan; saytdagi slug sahifalari esa buni «yo'q sahifa» (404) deb ko'rsatadi.
 */
let t: TestApp;
let redis: Redis;
let admin: ReturnType<typeof request.agent>;
let productId: number;
const errors = vi.spyOn(Logger.prototype, 'error');

const PATH_MESSAGE = 'Manzilda notoʻgʻri belgi (%00) bor';
const TEXT_MESSAGE = 'Matnda koʻrinmas notoʻgʻri belgi (NUL) bor — uni oʻchirib, qayta kiriting';

beforeAll(async () => {
  t = await createTestApp();
  await truncateAllTables(t.prisma);
  redis = new Redis(process.env.REDIS_URL!);
  const categoryId = (await t.prisma.category.create({ data: { slug: 'nul-kat', nameUz: 'Kiyim' } })).id;
  productId = (
    await t.prisma.product.create({ data: { sku: 'NUL-1', slug: 'nul-mahsulot', nameUz: 'Futbolka', price: 100_000, stock: 10, categoryId, status: 'PUBLISHED' } })
  ).id;
  await t.prisma.setting.create({ data: { key: 'shop', value: { name: 'Tarvuz market', phone: '+998712000000' } } });
  const administrator = await createAdmin(t.prisma);
  admin = await loginAgent(t.server, administrator.login, administrator.password);
});

beforeEach(async () => {
  await clearRateLimits(redis);
  errors.mockClear();
});

afterEach(() => {
  // Hech biri kutilmagan xato (500) sifatida logga tushmaydi
  expect(errors).not.toHaveBeenCalled();
});

afterAll(async () => {
  errors.mockRestore();
  await redis?.quit();
  await t?.app.close();
});

describe('Manzil (yo‘l va so‘rov satri)', () => {
  it.each([
    '/catalog/categories/abc%00',
    '/catalog/categories/%00',
    '/catalog/products/abc%00',
    '/catalog/products/nul-mahsulot%00',
    '/catalog/products/abc%00/similar',
    '/site/pages/abc%00',
    '/catalog/order-page/abc%00',
    '/catalog/order-page/abc%00?lang=uz',
    '/orders/thank-you/abc%00',
    '/admin/products/1%00',
    '/yoq-sahifa%00',
  ])('GET %s → 400 (500 emas)', async (path) => {
    const res = await admin.get(path).expect(400);
    expect(res.body).toMatchObject({ statusCode: 400, code: 'VALIDATION_ERROR', fields: [{ field: '(path)', message: PATH_MESSAGE }] });
    expect(res.body.requestId).toBe(res.headers['x-request-id']);
  });

  it.each([
    ['/catalog/products?category=abc%00', 'category'],
    ['/catalog/search?q=abc%00', 'q'],
    ['/catalog/categories/nul-kat?lang=uz%00', 'lang'],
    // So'rov satrini o'qimaydigan yo'l ham — qoida hammasi uchun bitta
    ['/health?x=%00', 'x'],
  ])('GET %s → 400, maydon — %s', async (path, field) => {
    const res = await request(t.server).get(path).expect(400);
    expect(res.body).toMatchObject({ code: 'VALIDATION_ERROR', fields: [{ field, message: TEXT_MESSAGE }] });
  });

  it('o‘zgartiruvchi so‘rov ham: PATCH /admin/products/1%00 → 400, baza o‘zgarmaydi', async () => {
    await admin.patch(`/admin/products/${productId}%00`).send({ version: 1, price: 1 }).expect(400);
    expect((await t.prisma.product.findUniqueOrThrow({ where: { id: productId } })).price).toBe(100_000);
  });

  it('NUL bo‘lmagan kodlar o‘zgarmaydi: %2500 (matndagi «%00») — oddiy 404', async () => {
    await request(t.server).get('/catalog/products/abc%2500').expect(404);
    await request(t.server).get('/catalog/search?q=100%25').expect(200);
  });
});

describe('JSON body dagi \\u0000', () => {
  let ip = 0;
  const order = (body: Record<string, unknown>) =>
    request(t.server)
      .post('/orders')
      .set('X-Forwarded-For', `10.77.0.${++ip}`)
      .send({ customerName: 'Aziz Karimov', phone: `90${String(1_000_000 + ip).slice(-7)}`, deliveryMethod: 'PICKUP', items: [{ productId, quantity: 1 }], ...body });

  it('buyurtma: ismda NUL → 400 «customerName» maydoni bilan, buyurtma yaratilmaydi', async () => {
    const before = await t.prisma.order.count();
    const res = await order({ customerName: 'Aziz\u0000 Karimov' }).expect(400);
    expect(res.body).toMatchObject({ code: 'VALIDATION_ERROR', fields: [{ field: 'customerName', message: TEXT_MESSAGE }] });
    expect(await t.prisma.order.count()).toBe(before);
  });

  it('buyurtma: tozalanadigan maydonlar (izoh, UTM) avvalgidek — NUL olib tashlanadi, buyurtma qabul qilinadi', async () => {
    const res = await order({ comment: 'Kechqurun\u0000 olib keting', utm: { source: 'face\u0000book' } }).expect(201);
    const saved = await t.prisma.order.findUniqueOrThrow({ where: { id: res.body.number } });
    expect(saved).toMatchObject({ comment: 'Kechqurun olib keting', utmSource: 'facebook' });
  });

  it('buyurtma: Meta maydonlarida NUL (%00 li _fbc cookie) — maydon tashlanadi, buyurtma qabul qilinadi', async () => {
    await order({ meta: { fbp: 'fb.1.1764000000000.1111111111', fbc: `fb.1.1764000000000.a${NUL}`, pageUrl: `http://localhost:3000/uz/checkout${NUL}` } }).expect(201);
  });

  it('/track/meta: fbclid va _fbc da NUL — maydon tashlanadi, hodisa 400 emas', async () => {
    await request(t.server)
      .post('/track/meta')
      .set('X-Forwarded-For', '10.77.1.1')
      .send({ event: 'PageView', eventId: 'nulbyte-track-1', sourceUrl: 'http://localhost:3000/uz', fbc: `fb.1.1764000000000.a${NUL}`, fbclid: `IwAR${NUL}x` })
      .expect(202);
  });

  it('admin mahsulot: nomda NUL → 400 «nameUz»; muharrir matnidagi NUL esa avvalgidek tozalanadi', async () => {
    const bad = await admin.post('/admin/products').send({ nameUz: 'Koʻylak\u0000', price: 100_000 }).expect(400);
    expect(bad.body.fields).toEqual([{ field: 'nameUz', message: TEXT_MESSAGE }]);

    const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Paxta\u0000 100%' }] }] };
    const { body } = await admin.post('/admin/products').send({ nameUz: 'Koʻylak', price: 100_000, descriptionUz: doc }).expect(201);
    const saved = await t.prisma.product.findUniqueOrThrow({ where: { id: body.id } });
    expect(JSON.stringify(saved.descriptionUz)).toContain('Paxta 100%');
  });

  it('admin qoralama (JSONB): ichidagi maydonda NUL → 400 «data.nameUz»', async () => {
    const res = await admin.put(`/admin/products/${productId}/draft`).send({ data: { nameUz: 'Futbolka\u0000', attributes: [{ valueUz: 'ok' }] } }).expect(400);
    expect(res.body.fields).toEqual([{ field: 'data.nameUz', message: TEXT_MESSAGE }]);
  });

  it('admin sozlamalar (sxemasiz body): nomda NUL → 400 «name», sozlama o‘zgarmaydi', async () => {
    const res = await admin.patch('/admin/settings/shop').send({ name: 'Tarvuz\u0000 market' }).expect(400);
    expect(res.body.fields).toEqual([{ field: 'name', message: TEXT_MESSAGE }]);
    expect((await t.prisma.setting.findUniqueOrThrow({ where: { key: 'shop' } })).value).toMatchObject({ name: 'Tarvuz market' });
  });

  it('admin statik sahifa va ro‘yxat ichidagi maydon: yo‘li bilan', async () => {
    const page = await admin.post('/admin/pages').send({ titleUz: 'Aloqa\u0000' }).expect(400);
    expect(page.body.fields).toEqual([{ field: 'titleUz', message: TEXT_MESSAGE }]);
    const attrs = await admin
      .post('/admin/products')
      .send({ nameUz: 'Shim', price: 100_000, attributes: [{ nameUz: 'Rang', valueUz: 'qora' }, { nameUz: 'Oʻlcham', valueUz: '4\u00002' }] })
      .expect(400);
    expect(attrs.body.fields).toEqual([{ field: 'attributes.1.valueUz', message: TEXT_MESSAGE }]);
  });
});
