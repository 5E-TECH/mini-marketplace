import { XMLParser, XMLValidator } from 'fast-xml-parser';
import request from 'supertest';
import { vi } from 'vitest';
import { FEED_ERROR_KEY, MetaFeedService } from '../../src/feeds/meta-feed.service.js';
import type { Prisma } from '../../src/generated/prisma/client.js';
import { PromotionEngine } from '../../src/promotions/promotion-engine.js';
import { truncateAllTables } from '../../src/prisma/seed/seed.js';
import { REDIS } from '../../src/redis/redis.module.js';
import { clearRateLimits, createAdmin, createTestApp, loginAgent, type TestApp } from '../support/app.js';

/** META-04: Meta katalog feed /feeds/meta.xml */
let t: TestApp;
let admin: ReturnType<typeof request.agent>;
let manager: ReturnType<typeof request.agent>;
let ids: Record<string, number>;

const GROUP = '-1001234567890';
type Item = Record<string, string | string[]>;
const parser = new XMLParser({ ignoreAttributes: false, parseTagValue: false, isArray: (name) => name === 'item' || name === 'g:additional_image_link' });

async function feed(lang = 'uz') {
  const res = await request(t.server).get('/feeds/meta.xml').query({ lang }).expect(200);
  expect(res.headers['content-type']).toBe('application/xml; charset=utf-8');
  expect(XMLValidator.validate(res.text)).toBe(true);
  const items = (parser.parse(res.text).rss.channel.item ?? []) as Item[];
  return { res, items, byId: new Map(items.map((item) => [Number(item['g:id']), item])) };
}

const media = (data: Partial<Prisma.MediaCreateInput> & { storageKey: string; mimeType: string }) =>
  t.prisma.media.create({ data: { sizeBytes: 1000, status: 'READY', ...data } });

beforeAll(async () => {
  t = await createTestApp();
  await truncateAllTables(t.prisma);
  await clearRateLimits(t.app.get(REDIS));
  await t.app.get(REDIS).del('feed:meta:error', 'feed:meta:notified');
  const administrator = await createAdmin(t.prisma);
  const menejer = await createAdmin(t.prisma, { role: 'MANAGER' });
  admin = await loginAgent(t.server, administrator.login, administrator.password);
  manager = await loginAgent(t.server, menejer.login, menejer.password);

  const kiyim = await t.prisma.category.create({ data: { slug: 'kiyim', nameUz: 'Kiyim', nameRu: 'Одежда' } });
  const futbolkalar = await t.prisma.category.create({ data: { slug: 'futbolkalar', nameUz: 'Futbolkalar', nameRu: 'Футболки', parentId: kiyim.id } });
  const yashirin = await t.prisma.category.create({ data: { slug: 'yashirin', nameUz: 'Yashirin', isVisible: false } });

  const key = (n: number, file: string) => `media/2026/12/0b6f3a4e-1c2d-4e5f-8a9b-${String(n).padStart(12, '0')}/${file}`;
  const jpeg = await media({ storageKey: key(1, 'original.jpg'), mimeType: 'image/jpeg', width: 1600, height: 2000 });
  const jpeg2 = await media({ storageKey: key(2, 'original.png'), mimeType: 'image/png', width: 800, height: 800 });
  // WebP asl rasm — Meta uchun OG (JPEG 1200×630) olinadi
  const webp = await media({
    storageKey: key(3, 'original.webp'),
    mimeType: 'image/webp',
    width: 1000,
    height: 1000,
    variants: [{ format: 'jpeg', purpose: 'og', width: 1200, height: 630, key: key(3, 'og.jpg'), sizeBytes: 100 }],
  });
  // Kichik PNG, siqilmagan — mos rasm yo'q
  const small = await media({ storageKey: key(4, 'original.png'), mimeType: 'image/png', width: 300, height: 300, status: 'PENDING' });

  const doc = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
  const rows: { key: string; data: Prisma.ProductUncheckedCreateInput; images?: number[] }[] = [
    {
      key: 'jpeg',
      data: { sku: 'NF-1', slug: 'paxta-futbolka', nameUz: 'Paxta futbolka', nameRu: 'Хлопковая футболка', price: 239_000, stock: 12, brand: 'Nafis', categoryId: futbolkalar.id, descriptionUz: doc('Paxta & poliester <b>qalin</b> <script>alert(1)</script> mato'), descriptionRu: doc('Хлопок') },
      images: [jpeg.id, jpeg2.id],
    },
    { key: 'webp', data: { sku: 'NF-2', slug: 'polo', nameUz: 'Polo futbolka', price: 159_000, stock: 0, categoryId: futbolkalar.id, shortDescriptionUz: 'Qisqa tavsif' }, images: [webp.id] },
    { key: 'order', data: { sku: 'NF-3', slug: 'buyurtmaga', nameUz: 'Buyurtmaga tikiladi', price: 99_000, stock: 0, isMadeToOrder: true, categoryId: kiyim.id }, images: [jpeg2.id] },
    { key: 'noImage', data: { sku: 'NF-4', slug: 'rasmsiz', nameUz: 'Rasmsiz mahsulot', price: 50_000, stock: 5, categoryId: kiyim.id } },
    { key: 'notReady', data: { sku: 'NF-5', slug: 'kichik-rasm', nameUz: 'Kichik rasm', price: 50_000, stock: 5, categoryId: kiyim.id }, images: [small.id] },
    { key: 'hiddenCategory', data: { sku: 'NF-6', slug: 'yashirin-kat', nameUz: 'Yashirin kategoriyada', price: 50_000, stock: 5, categoryId: yashirin.id }, images: [jpeg.id] },
    { key: 'draft', data: { sku: 'NF-7', slug: 'qoralama', nameUz: 'Qoralama', price: 50_000, stock: 5, categoryId: kiyim.id, status: 'DRAFT' }, images: [jpeg.id] },
    { key: 'hidden', data: { sku: 'NF-8', slug: 'yashirilgan', nameUz: 'Yashirilgan', price: 50_000, stock: 5, categoryId: kiyim.id, status: 'HIDDEN' }, images: [jpeg.id] },
  ];
  ids = {};
  for (const row of rows) {
    const product = await t.prisma.product.create({ data: { status: 'PUBLISHED', publishedAt: new Date(), ...row.data } });
    ids[row.key] = product.id;
    for (const [position, mediaId] of (row.images ?? []).entries()) await t.prisma.productImage.create({ data: { productId: product.id, mediaId, position } });
  }
});

afterAll(async () => {
  vi.restoreAllMocks();
  await t?.app.close();
});

describe('Feed tarkibi (TC1, TC3, TC5)', () => {
  it('TC1: yaroqli XML, har mahsulotda majburiy maydonlar; TC3: faqat faol mahsulotlar', async () => {
    const { res, items, byId } = await feed();
    // Kanal nomi — do'kon nomi; sozlamada yo'q bo'lsa «Tarvuz market»
    expect(parser.parse(res.text).rss.channel).toMatchObject({ title: 'Tarvuz market', description: 'Tarvuz market — mahsulotlar katalogi' });
    const byNumber = (a: number, b: number) => a - b;
    expect([...byId.keys()].sort(byNumber)).toEqual([ids.jpeg, ids.webp, ids.order].sort(byNumber));
    for (const item of items) {
      for (const field of ['g:id', 'g:title', 'g:description', 'g:availability', 'g:condition', 'g:price', 'g:link', 'g:image_link', 'g:brand']) expect(item[field]).toBeTruthy();
    }
    for (const key of ['draft', 'hidden', 'hiddenCategory', 'noImage', 'notReady']) expect(byId.has(ids[key])).toBe(false);
  });

  it('g:id = mahsulot ID (Pixel content_ids); havola, rasm, brend, kategoriya', async () => {
    const { byId } = await feed();
    const item = byId.get(ids.jpeg)!;
    expect(item).toMatchObject({
      'g:id': String(ids.jpeg),
      'g:title': 'Paxta futbolka',
      'g:condition': 'new',
      'g:link': 'http://localhost:3000/uz/product/paxta-futbolka',
      'g:brand': 'Nafis',
      'g:product_type': 'Kiyim > Futbolkalar',
    });
    expect(item['g:image_link']).toMatch(/\/media\/2026\/12\/.+000000000001\/original\.jpg$/);
    expect(item['g:additional_image_link']).toEqual([expect.stringMatching(/000000000002\/original\.png$/)]);
    // WebP asl — OG JPEG; brend yo'q — do'kon nomi (sozlamada yo'q — «Tarvuz market»)
    expect(byId.get(ids.webp)!['g:image_link']).toMatch(/og\.jpg$/);
    expect(byId.get(ids.webp)!['g:brand']).toBe('Tarvuz market');
  });

  it('TC5: qoldiq 0 → «out of stock»; «Buyurtma asosida» → «available for order»; tavsif bo‘lmasa — qisqa tavsif yoki nom', async () => {
    const { byId } = await feed();
    expect(byId.get(ids.jpeg)!['g:availability']).toBe('in stock');
    expect(byId.get(ids.webp)!['g:availability']).toBe('out of stock');
    expect(byId.get(ids.order)!['g:availability']).toBe('available for order');
    expect(byId.get(ids.webp)!['g:description']).toBe('Qisqa tavsif');
    expect(byId.get(ids.order)!['g:description']).toBe('Buyurtmaga tikiladi');
  });

  it('tavsifda HTML va & → tozalangan, XML buzilmaydi', async () => {
    const { res, byId } = await feed();
    expect(byId.get(ids.jpeg)!['g:description']).toBe('Paxta & poliester qalin alert(1) mato');
    expect(res.text).toContain('Paxta &amp; poliester qalin');
    expect(res.text).not.toMatch(/<script|<b>/);
  });

  it('QA m3-01: nom va tavsifdagi «<…>» matni o‘chmaydi — saytdagi bilan bir xil (uz va ru)', async () => {
    const kabel = await media({ storageKey: 'media/2026/12/0b6f3a4e-1c2d-4e5f-8a9b-000000000075/original.png', mimeType: 'image/png', width: 600, height: 600 });
    const paragraph = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
    const product = await t.prisma.product.create({
      data: {
        sku: 'NF-75',
        slug: 'kabel-adapter',
        nameUz: 'QA Test m3 Kabel <2 m> & adapter',
        nameRu: 'QA Test m3 Кабель <2 m> & адаптер',
        price: 49_000,
        stock: 3,
        status: 'PUBLISHED',
        publishedAt: new Date(),
        categoryId: (await t.prisma.category.findUniqueOrThrow({ where: { slug: 'kiyim' } })).id,
        descriptionUz: { type: 'doc', content: [paragraph('Kabel uzunligi: 2 m dan kam emas, 0 < x va y > 1.'), paragraph('Hajmi: 5 < 10 va 20 > 3 ml.')] },
        descriptionRu: { type: 'doc', content: [paragraph('Объём: 5 < 10 и 20 > 3 мл.')] },
        images: { create: [{ mediaId: kabel.id, position: 0 }] },
      },
    });
    try {
      const site = (await request(t.server).get('/catalog/products/kabel-adapter').expect(200)).body;
      expect(site.name).toBe('QA Test m3 Kabel <2 m> & adapter');
      const uz = await feed();
      expect(uz.byId.get(product.id)).toMatchObject({
        'g:title': site.name,
        'g:description': 'Kabel uzunligi: 2 m dan kam emas, 0 < x va y > 1. Hajmi: 5 < 10 va 20 > 3 ml.',
      });
      expect(uz.res.text).toContain('<g:title>QA Test m3 Kabel &lt;2 m&gt; &amp; adapter</g:title>');
      const ru = await feed('ru');
      expect(ru.byId.get(product.id)).toMatchObject({ 'g:title': 'QA Test m3 Кабель <2 m> & адаптер', 'g:description': 'Объём: 5 < 10 и 20 > 3 мл.' });
    } finally {
      await t.prisma.product.delete({ where: { id: product.id } });
    }
  });

  it('QA m3-01 (review): «<S>», «<B>» va «&amp;» matni — nom, brend va tavsif saytdagidek', async () => {
    const image = await media({ storageKey: 'media/2026/12/0b6f3a4e-1c2d-4e5f-8a9b-000000000076/original.png', mimeType: 'image/png', width: 600, height: 600 });
    const product = await t.prisma.product.create({
      data: {
        sku: 'NF-76',
        slug: 'futbolka-s',
        nameUz: 'Futbolka <S> qora, AT&amp;T',
        brand: 'Tom &lt;3 <B>',
        price: 59_000,
        stock: 2,
        status: 'PUBLISHED',
        publishedAt: new Date(),
        categoryId: (await t.prisma.category.findUniqueOrThrow({ where: { slug: 'kiyim' } })).id,
        descriptionUz: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Razmerlar: <S>, <M>, <L>. Vitamin <B> kompleksi, energiya klassi <A>.' }] }] },
        images: { create: [{ mediaId: image.id, position: 0 }] },
      },
    });
    try {
      const site = (await request(t.server).get('/catalog/products/futbolka-s').expect(200)).body;
      expect(site.name).toBe('Futbolka <S> qora, AT&amp;T');
      const { res, byId } = await feed();
      expect(byId.get(product.id)).toMatchObject({
        'g:title': site.name,
        'g:brand': 'Tom &lt;3 <B>',
        'g:description': 'Razmerlar: <S>, <M>, <L>. Vitamin <B> kompleksi, energiya klassi <A>.',
      });
      expect(res.text).toContain('<g:title>Futbolka &lt;S&gt; qora, AT&amp;amp;T</g:title>');
    } finally {
      await t.prisma.product.delete({ where: { id: product.id } });
    }
  });
});

describe('Narx va chegirma saytdagi bilan bir xil (TC4)', () => {
  it('aksiya boshlanishi → sale_price va sale_price_effective_date (+05:00); narx va mavjudlik saytdagi bilan', async () => {
    const promotion = await t.prisma.promotion.create({
      data: {
        nameUz: 'Qishki aksiya',
        type: 'PERCENT',
        value: 20,
        scope: 'PRODUCTS',
        status: 'ACTIVE',
        startsAt: new Date('2026-11-30T19:00:00Z'), // 1-dekabr 00:00 Toshkent
        endsAt: new Date('2027-01-31T18:59:00Z'), // 31-yanvar 23:59 Toshkent
        products: { create: [{ productId: ids.jpeg }] },
      },
    });
    await t.app.get(PromotionEngine).recalculate([ids.jpeg]);
    const site = (await request(t.server).get('/catalog/products/paxta-futbolka').expect(200)).body;
    const item = (await feed()).byId.get(ids.jpeg)!;
    expect(site.salePrice).not.toBeNull();
    expect(item['g:price']).toBe(`${site.price} UZS`);
    expect(item['g:sale_price']).toBe(`${site.salePrice} UZS`);
    expect(item['g:sale_price_effective_date']).toBe('2026-12-01T00:00+05:00/2027-01-31T23:59+05:00');
    expect(site.saleEndsAt).toBe('2027-01-31T18:59:00.000Z');
    expect(site.availability.code).toBe('IN_STOCK');

    // Aksiya tugadi → chegirma yo'q
    await t.prisma.promotion.update({ where: { id: promotion.id }, data: { status: 'ENDED' } });
    await t.app.get(PromotionEngine).recalculate([ids.jpeg]);
    expect((await feed()).byId.get(ids.jpeg)!).not.toHaveProperty('g:sale_price');
  });

  it('ruscha feed: ruscha nom, tavsif va /ru/ havola (ruscha nom yo‘q — o‘zbekcha)', async () => {
    const { byId } = await feed('ru');
    expect(byId.get(ids.jpeg)).toMatchObject({ 'g:title': 'Хлопковая футболка', 'g:description': 'Хлопок', 'g:link': 'http://localhost:3000/ru/product/paxta-futbolka', 'g:product_type': 'Одежда > Футболки' });
    expect(byId.get(ids.webp)!['g:title']).toBe('Polo futbolka');
  });

  it('ETag bilan qayta so‘rov → 304', async () => {
    const service = t.app.get(MetaFeedService);
    const cache = vi.spyOn(service, 'cacheSeconds', 'get').mockReturnValue(600);
    const first = await request(t.server).get('/feeds/meta.xml').expect(200);
    await request(t.server).get('/feeds/meta.xml').set('If-None-Match', first.headers.etag).expect(304);
    cache.mockRestore();
  });
});

describe('Admin: feedga tushmagan mahsulotlar va rollar', () => {
  it('rasmsiz, rasmi tayyor emas va yashirin kategoriyadagi — sababi bilan ro‘yxatda', async () => {
    const status = (await manager.get('/admin/feeds/meta').expect(200)).body;
    expect(status).toMatchObject({ url: 'http://localhost:3000/feeds/meta.xml', published: 6, items: 3, excludedCount: 3, stale: false, error: null });
    const reasons = Object.fromEntries((status.excluded as { id: number; reasons: { code: string }[] }[]).map((row) => [row.id, row.reasons.map((r) => r.code)]));
    expect(reasons).toEqual({ [ids.noImage]: ['NO_IMAGE'], [ids.notReady]: ['IMAGE_NOT_READY'], [ids.hiddenCategory]: ['CATEGORY_HIDDEN'] });
  });

  it('tokensiz 401; Menejer va Administrator 200; noto‘g‘ri til — 400', async () => {
    await request(t.server).get('/admin/feeds/meta').expect(401);
    await admin.get('/admin/feeds/meta').expect(200);
    expect((await request(t.server).get('/feeds/meta.xml').query({ lang: 'en' }).expect(400)).body.fields[0]).toEqual({ field: 'lang', message: 'Til: uz yoki ru' });
  });
});

describe('Feed xato bersa — monitoring', () => {
  it('eski nusxa beriladi (X-Feed-Stale), admin panelda ogohlantirish, Telegram guruhga xabar; tuzalgach — o‘chadi', async () => {
    await admin.patch('/admin/settings/telegram').send({ chatId: GROUP }).expect(200);
    await feed(); // kesh to'ldi
    const findMany = vi.spyOn(t.prisma.product, 'findMany').mockRejectedValueOnce(new Error('connection terminated'));

    const stale = await request(t.server).get('/feeds/meta.xml').expect(200);
    expect(stale.headers['x-feed-stale']).toBe('1');
    expect(XMLValidator.validate(stale.text)).toBe(true);
    const alerts = (await manager.get('/admin/alerts').expect(200)).body as { code: string; message: string }[];
    const feedAlert = alerts.find((alert) => alert.code === 'META_FEED_FAILED');
    expect(feedAlert?.message).toContain('connection terminated');
    // Admin panelda bor joy: menyu «Sozlamalar», karta «Meta» (oldin — yo'q «Reklama › Katalog feed»)
    expect(feedAlert?.message).toContain('Sozlamalar › Meta');
    // Nusxa haqiqatan berildi — ogohlantirish shuni aytadi (nusxasiz holat — keyingi testda)
    expect(feedAlert?.message).toContain('Metaʼga oxirgi tayyor nusxa berilmoqda');
    const message = await t.telegram.waitFor(GROUP, 5_000, (text) => text.includes('Meta katalog'));
    expect(message?.text).toContain('connection terminated');
    expect(message?.text).toContain('Metaʼga oxirgi tayyor nusxa berilmoqda');
    expect(message?.text).toContain('Admin panel › Sozlamalar › Meta (Katalogdagi mahsulotlar)');
    expect(message?.text).not.toContain('Reklama ›');
    expect((await manager.get('/admin/feeds/meta').expect(200)).body.error).toBeNull(); // shu so'rovda qayta yasaldi va tuzaldi

    expect((await manager.get('/admin/alerts').expect(200)).body.some((alert: { code: string }) => alert.code === 'META_FEED_FAILED')).toBe(false);
    findMany.mockRestore();
  });

  it('hech qachon yasalmagan bo‘lsa — 503 (Meta keyinroq qayta oladi); ogohlantirish «nusxa berilmoqda» demaydi', async () => {
    const service = t.app.get(MetaFeedService);
    (service as unknown as { cache: Map<string, unknown> }).cache.clear(); // API qayta ishga tushgandagidek — nusxa yo'q
    const findMany = vi.spyOn(t.prisma.product, 'findMany').mockRejectedValueOnce(new Error('db down'));
    const res = await request(t.server).get('/feeds/meta.xml').expect(503);
    expect(res.body).toMatchObject({ code: 'FEED_UNAVAILABLE' });
    findMany.mockRestore();

    const alerts = (await manager.get('/admin/alerts').expect(200)).body as { code: string; message: string }[];
    const feedAlert = alerts.find((alert) => alert.code === 'META_FEED_FAILED');
    expect(feedAlert?.message).toContain('Meta katalogni ololmayapti (tayyor nusxa yoʻq — feed 503 qaytarmoqda)');
    expect(feedAlert?.message).not.toContain('nusxa berilmoqda');
    expect(feedAlert?.message).toContain('Xato: db down');
    const message = await t.telegram.waitFor(GROUP, 5_000, (text) => text.includes('db down'));
    expect(message?.text).toContain('tayyor nusxa yoʻq');
    expect(message?.text).not.toContain('nusxa berilmoqda');

    await request(t.server).get('/feeds/meta.xml').expect(200);
    expect((await manager.get('/admin/alerts').expect(200)).body.some((alert: { code: string }) => alert.code === 'META_FEED_FAILED')).toBe(false);
  });

  it('QA m2-rv-r1 (review): eski versiya Redis’da qoldirgan xato matni — ogohlantirishda va Meta kartasida ʻ / ʼ bilan', async () => {
    const redis = t.app.get(REDIS);
    await redis.set(FEED_ERROR_KEY, JSON.stringify({ message: "Kategoriya ma'lumotlari o'qilmadi", since: new Date().toISOString(), stale: true }));
    try {
      const alerts = (await manager.get('/admin/alerts').expect(200)).body as { code: string; message: string }[];
      const feedAlert = alerts.find((alert) => alert.code === 'META_FEED_FAILED');
      expect(feedAlert?.message).toContain('Xato: Kategoriya maʼlumotlari oʻqilmadi');
      expect(feedAlert?.message).not.toContain("'");
      // Karta xatoni shu yerdan oladi (/admin/feeds/meta testda har safar qayta yasaydi va xatoni tozalaydi)
      expect(await t.app.get(MetaFeedService).lastError()).toMatchObject({ message: 'Kategoriya maʼlumotlari oʻqilmadi', stale: true });
    } finally {
      await redis.del(FEED_ERROR_KEY);
    }
  });
});
