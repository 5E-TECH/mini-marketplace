import { Redis } from 'ioredis';
import request from 'supertest';
import { truncateAllTables } from '../../src/prisma/seed/seed.js';
import { PromotionEngine } from '../../src/promotions/promotion-engine.js';
import { clearRateLimits, createAdmin, createTestApp, loginAgent, type TestApp } from '../support/app.js';

/** BE-10: reklama uchun buyurtma sahifasi — ma'lumot, buyurtma, rahmat sahifasi, himoya va yuklama. */
let t: TestApp;
let redis: Redis;
let manager: ReturnType<typeof request.agent>;
let categoryId: number;
const GROUP_CHAT = '-1009876543210';

let counter = 0;
async function product(data: Record<string, unknown> = {}) {
  const n = ++counter;
  return t.prisma.product.create({
    data: { sku: `OP-${n}`, slug: `buyurtma-sahifa-${n}`, nameUz: `Sahifa mahsulot ${n}`, nameRu: `Товар страницы ${n}`, price: 239_000, stock: 12, categoryId, status: 'PUBLISHED', ...data },
  });
}

let ip = 0;
const nextIp = () => `10.20.${Math.floor(++ip / 250)}.${ip % 250}`;
const page = (slug: string, query: Record<string, string> = {}) => request(t.server).get(`/catalog/order-page/${slug}`).set('X-Forwarded-For', nextIp()).query({ lang: 'uz', ...query });
const order = (body: Record<string, unknown>) =>
  request(t.server)
    .post('/orders')
    .set('X-Forwarded-For', nextIp())
    .send({ source: 'ORDER_PAGE', customerName: 'Dilnoza', phone: `93${String(1_000_000 + ip).slice(-7)}`, ...body });

beforeAll(async () => {
  t = await createTestApp();
  await truncateAllTables(t.prisma);
  redis = new Redis(process.env.REDIS_URL!);
  categoryId = (await t.prisma.category.create({ data: { slug: 'sahifa-kat', nameUz: 'Kiyim', nameRu: 'Одежда' } })).id;
  await t.prisma.setting.createMany({
    data: [
      { key: 'shop', value: { phone: '+998901234567', telegram: 'nafis_uz', address: { uz: 'Toshkent, Chilonzor', ru: 'Ташкент, Чиланзар' }, workingHours: { uz: 'Har kuni 9:00–21:00' } } },
      {
        key: 'orderPage',
        value: {
          benefits: [{ titleUz: 'Koʻrib, keyin toʻlaysiz', textUz: 'Toʻlov qoʻlingizga yetganda', titleRu: 'Оплата после осмотра', textRu: 'Платите при получении' }],
          faq: [{ questionUz: 'Oldindan toʻlov kerakmi?', answerUz: 'Yoʻq.', questionRu: 'Нужна ли предоплата?', answerRu: 'Нет.' }],
        },
      },
      { key: 'telegram', value: { chatId: GROUP_CHAT, notifyNewOrder: true } },
    ],
  });
  await t.prisma.page.createMany({
    data: [
      { slug: 'ommaviy-oferta', titleUz: 'Ommaviy oferta', status: 'PUBLISHED' },
      { slug: 'maxfiylik-siyosati', titleUz: 'Maxfiylik siyosati', status: 'PUBLISHED' },
      { slug: 'yetkazib-berish-va-tolov', titleUz: 'Yetkazib berish', status: 'DRAFT' },
    ],
  });
  const menejer = await createAdmin(t.prisma, { role: 'MANAGER' });
  manager = await loginAgent(t.server, menejer.login, menejer.password);
});

beforeEach(async () => {
  await clearRateLimits(redis);
});

afterAll(async () => {
  await redis?.quit();
  await t?.app.close();
});

describe('TC1: buyurtma sahifasi ma‘lumoti bitta so‘rovda', () => {
  it('narx, chegirma, taymer, qoldiq, tavsif, savol-javob, aloqa, huquqiy havolalar, SEO', async () => {
    const item = await product({
      descriptionUz: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Zich paxta' }] }] },
    });
    const promotion = await t.prisma.promotion.create({
      data: {
        nameUz: 'Kuzgi aksiya',
        type: 'FIXED_PRICE',
        value: 189_000,
        rounding: 1,
        scope: 'PRODUCTS',
        status: 'ACTIVE',
        startsAt: new Date(Date.now() - 3_600_000),
        endsAt: new Date(Date.now() + 2 * 86_400_000),
        products: { create: { productId: item.id } },
      },
    });
    await t.app.get(PromotionEngine).recalculate([item.id]);

    const { body } = await page(item.slug).expect(200);
    expect(body).toMatchObject({
      status: 'AVAILABLE',
      statusLabel: null,
      product: {
        slug: item.slug,
        name: item.nameUz,
        price: 239_000,
        salePrice: 189_000,
        discountPercent: 21,
        saleEndsAt: promotion.endsAt.toISOString(),
        promotion: { id: promotion.id, name: 'Kuzgi aksiya', showTimer: true },
        availability: { code: 'IN_STOCK', canOrder: true, maxQuantity: 12 },
        description: { type: 'doc' },
      },
      suggestions: [],
      benefits: [{ title: 'Koʻrib, keyin toʻlaysiz', text: 'Toʻlov qoʻlingizga yetganda' }],
      faq: [{ question: 'Oldindan toʻlov kerakmi?', answer: 'Yoʻq.' }],
      contacts: { phone: '+998901234567', telegram: 'nafis_uz', address: 'Toshkent, Chilonzor', workingHours: 'Har kuni 9:00–21:00' },
      legalPages: { offer: 'ommaviy-oferta', privacy: 'maxfiylik-siyosati', delivery: null },
      seo: { path: `/uz/order/${item.slug}`, canonicalPath: `/uz/product/${item.slug}` },
    });
    expect(JSON.stringify(body)).not.toMatch(/cost/i);
  });

  it('ruscha havola → hammasi ruscha', async () => {
    const item = await product();
    const { body } = await page(item.slug, { lang: 'ru' }).expect(200);
    expect(body).toMatchObject({
      product: { name: item.nameRu },
      benefits: [{ title: 'Оплата после осмотра' }],
      faq: [{ question: 'Нужна ли предоплата?', answer: 'Нет.' }],
      contacts: { address: 'Ташкент, Чиланзар', workingHours: 'Har kuni 9:00–21:00' },
      seo: { path: `/ru/order/${item.slug}` },
    });
  });
});

describe('TC2, TC3: buyurtma va eski havola', () => {
  it('TC2: buyurtma → adminda va Telegram xabarida «Buyurtma sahifasi» manbasi', async () => {
    const item = await product();
    const res = await order({ items: [{ productId: item.id, quantity: 3 }], utm: { source: 'instagram', campaign: 'kuzgi_aksiya' }, fbclid: 'IwAR-test' }).expect(201);
    expect(res.body).toMatchObject({ total: 717_000, deliveryFee: null });
    const detail = (await manager.get(`/admin/orders/${res.body.number}`).expect(200)).body;
    expect(detail).toMatchObject({ source: 'ORDER_PAGE', sourceLabel: 'Buyurtma sahifasi', utmSource: 'instagram', fbclid: 'IwAR-test' });
    const message = await t.telegram.waitFor(GROUP_CHAT);
    expect(message.text).toContain('Manba: Buyurtma sahifasi · instagram / kuzgi_aksiya');
  });

  it('TC3: eski slug + utm → 301, yangi manzilda utm to‘liq saqlangan; buyurtmada ham', async () => {
    const created = (await manager.post('/admin/products').send({ nameUz: 'Qora krossovka', price: 459_000, categoryId, stock: 5, status: 'PUBLISHED' }).expect(201)).body;
    const renamed = (await manager.patch(`/admin/products/${created.id}`).send({ version: created.version, nameUz: 'Qora krossovka, charm' }).expect(200)).body;
    const query = { lang: 'uz', utm_source: 'instagram', utm_medium: 'paid_social', utm_campaign: 'kuzgi_aksiya', utm_content: '{{ad.name}}', fbclid: 'abc' };
    const moved = await page(created.slug, query).expect(301);
    const location = new URL(moved.headers.location, 'http://api');
    expect(location.pathname).toBe(`/catalog/order-page/${renamed.slug}`);
    expect(Object.fromEntries(location.searchParams)).toEqual(query);

    const res = await order({ items: [{ productId: created.id, quantity: 1 }], utm: { source: 'instagram', medium: 'paid_social', campaign: 'kuzgi_aksiya', content: 'Kurtka video 1' }, fbclid: 'abc' }).expect(201);
    expect(await t.prisma.order.findUniqueOrThrow({ where: { id: res.body.number } })).toMatchObject({ utmCampaign: 'kuzgi_aksiya', utmContent: 'Kurtka video 1', fbclid: 'abc' });
  });
});

describe('TC4 va C: rahmat sahifasi', () => {
  it('2 marta so‘rash → ikkinchisida «Purchase yuborilgan»; yangi buyurtma yaratilmaydi; shaxsiy ma‘lumot yo‘q', async () => {
    const item = await product();
    const created = (await order({ customerName: 'Maxfiy Ism', address: 'Maxfiy manzil', items: [{ productId: item.id, quantity: 1 }] }).expect(201)).body;
    const ordersBefore = await t.prisma.order.count();
    const thanks = () => request(t.server).get(`/orders/thank-you/${created.publicToken}`).set('X-Forwarded-For', nextIp());

    const first = (await thanks().expect(200)).body;
    expect(first).toMatchObject({ number: created.number, total: 239_000, purchase: { alreadySent: false, eventId: created.tracking.eventId, value: 239_000, currency: 'UZS', contentIds: [String(item.id)] } });
    for (let i = 0; i < 3; i++) expect((await thanks().expect(200)).body.purchase.alreadySent).toBe(true);
    expect(await t.prisma.order.count()).toBe(ordersBefore);
    expect(JSON.stringify(first)).not.toMatch(/Maxfiy|\+998|customer|phone|address/i);
  });

  it('C: boshqa buyurtma raqami yoki tasodifiy token bilan — begona buyurtma ko‘rinmaydi', async () => {
    const item = await product();
    const created = (await order({ items: [{ productId: item.id, quantity: 1 }] }).expect(201)).body;
    const byNumber = await request(t.server).get(`/orders/thank-you/${created.number}`).expect(400);
    expect(byNumber.body.fields).toEqual([{ field: 'token', message: 'Havola noto‘g‘ri' }]);
    const unknown = await request(t.server).get('/orders/thank-you/7c9e6679-7425-40de-944b-e07fc1f90ae7').expect(404);
    expect(JSON.stringify(unknown.body)).not.toContain(String(created.number));
  });
});

describe('TC5 va himoya', () => {
  it('TC5: bir telefondan 1 daqiqada ikkinchi buyurtma → ogohlantirish (409); mijoz tasdiqlasa → qabul; adminda ko‘rinadi', async () => {
    const item = await product();
    const body = { phone: '95 555 44 33', items: [{ productId: item.id, quantity: 1 }] };
    const first = await order(body).expect(201);
    const warned = await order(body).expect(409);
    expect(warned.body).toMatchObject({ code: 'DUPLICATE_ORDER', message: 'Bu raqamdan hozirgina buyurtma qabul qilingan. Yana bittasini berasizmi?' });
    expect(warned.body.details.secondsAgo).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(warned.body)).not.toContain(String(first.body.number));

    const confirmed = await order({ ...body, confirmDuplicate: true }).expect(201);
    const detail = (await manager.get(`/admin/orders/${confirmed.body.number}`).expect(200)).body;
    expect(detail.samePhoneOrders).toEqual([expect.objectContaining({ number: first.body.number, possibleDuplicate: true })]);
  });

  it('FE-08 C: sahifa ochiq turganda narx o‘zgarsa — «ask» bilan avval yangi narx ko‘rsatiladi', async () => {
    const item = await product({ price: 189_000 });
    const asked = await order({ onPriceChange: 'ask', items: [{ productId: item.id, quantity: 3, price: 150_000 }] }).expect(409);
    expect(asked.body).toMatchObject({ code: 'PRICE_CHANGED', details: { total: 567_000, priceChanges: [{ productId: item.id, was: 150_000, now: 189_000 }] } });
    const ok = await order({ onPriceChange: 'ask', items: [{ productId: item.id, quantity: 3, price: 189_000 }] }).expect(201);
    expect(ok.body.total).toBe(567_000);
  });

  it('C: utm 2000 belgi → kesib saqlanadi, xato bermaydi', async () => {
    const item = await product();
    const res = await order({ items: [{ productId: item.id, quantity: 1 }], utm: { source: 's'.repeat(2_000), campaign: '<script>x</script>' } }).expect(201);
    const saved = await t.prisma.order.findUniqueOrThrow({ where: { id: res.body.number } });
    expect(saved.utmSource).toHaveLength(255);
    expect(saved.utmCampaign).toBe('<script>x</script>');
  });

  it('C: bot so‘rovlari → rate limit (bitta IP dan daqiqada 120 tadan ko‘p — 429)', async () => {
    const item = await product();
    const send = () => request(t.server).get(`/catalog/order-page/${item.slug}`).set('X-Forwarded-For', '198.51.100.77');
    const statuses = [];
    for (let i = 0; i < 121; i++) statuses.push((await send()).status);
    expect(statuses.slice(0, 120).every((status) => status === 200)).toBe(true);
    expect(statuses[120]).toBe(429);
  });
});

describe('TC6 va C: tugagan va sotuvdan olingan mahsulot — 404 emas', () => {
  it('TC6: qoldiq 0 → «Tugadi» va taklif mahsulotlar', async () => {
    const soldOut = await product({ stock: 0 });
    await product({ stock: 5 });
    const { body } = await page(soldOut.slug).expect(200);
    expect(body).toMatchObject({ status: 'SOLD_OUT', statusLabel: 'Tugadi', product: { slug: soldOut.slug, availability: { code: 'OUT_OF_STOCK', canOrder: false } } });
    const slugs = body.suggestions.map((row: { slug: string }) => row.slug);
    expect(slugs.length).toBeGreaterThan(0);
    expect(slugs).not.toContain(soldOut.slug);
    expect(body.suggestions.every((row: { availability: { canOrder: boolean } }) => row.availability.canOrder)).toBe(true);
    expect(body.contacts.telegram).toBe('nafis_uz');
  });

  it('C: yashirilgan mahsulot → «Sotuvda yo‘q», faqat nomi — narx, tavsif va boshqa ma‘lumot chiqmaydi', async () => {
    const hidden = await product({ status: 'HIDDEN', costPrice: 120_000, descriptionUz: { type: 'doc', content: [] } });
    const { body } = await page(hidden.slug).expect(200);
    expect(body).toMatchObject({ status: 'UNAVAILABLE', statusLabel: "Sotuvda yo'q", product: { slug: hidden.slug, name: hidden.nameUz } });
    expect(Object.keys(body.product).sort()).toEqual(['name', 'slug']);
    expect(body.suggestions.length).toBeGreaterThan(0);
    expect(JSON.stringify(body)).not.toMatch(/120000|cost|"content"/);
    await page('bunday-mahsulot-hech-qachon-bolmagan').expect(404);
  });
});

describe('TC7: 300 parallel so‘rov', () => {
  it('xato yo‘q, javob barqaror', async () => {
    const item = await product({ price: 199_000 });
    // Haqiqiy port: 300 ta ulanish bitta tinglayotgan serverga
    const server = t.app.getHttpServer() as import('node:http').Server;
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as import('node:net').AddressInfo;
    // 300 so'rov bir vaqtda yuboriladi; ulanishlar 100 ta (macOS'da kutayotgan ulanishlar navbati 128 bilan cheklangan —
    // bu test muhiti cheklovi, serverda nginx oldida turadi; haqiqiy yuklama sinovi — QA-04)
    const agent = new (await import('node:http')).Agent({ keepAlive: true, maxSockets: 100 });
    const started = performance.now();
    const responses = await Promise.all(
      Array.from({ length: 300 }, () =>
        request(`http://127.0.0.1:${port}`).get(`/catalog/order-page/${item.slug}`).agent(agent).set('X-Forwarded-For', nextIp()).query({ lang: 'uz' }),
      ),
    );
    agent.destroy();
    const elapsed = performance.now() - started;
    console.info(`[BE-10] 300 parallel so'rov: ${Math.round(elapsed)} ms`);
    expect(responses.map((res) => res.status).filter((status) => status !== 200)).toEqual([]);
    expect(new Set(responses.map((res) => res.body.product.price))).toEqual(new Set([199_000]));
  }, 60_000);
});
