import { randomUUID } from 'node:crypto';
import type { Redis } from 'ioredis';
import request from 'supertest';
import { DashboardService } from '../../src/analytics/dashboard.service.js';
import { dayStart, periodRange, tashkentDay } from '../../src/analytics/period.js';
import { TrackingService } from '../../src/analytics/tracking.service.js';
import type { Prisma } from '../../src/generated/prisma/client.js';
import { META_CAPI_STATUS_KEY } from '../../src/meta/meta.constants.js';
import { truncateAllTables } from '../../src/prisma/seed/seed.js';
import { REDIS } from '../../src/redis/redis.module.js';
import { clearRateLimits, createAdmin, createTestApp, loginAgent, type TestApp } from '../support/app.js';

/** BE-14: dashboard, sayt statistikasi (ko'rish, reklama bilan kirish) va reklama havolalari. */
let t: TestApp;
let admin: ReturnType<typeof request.agent>;
let manager: ReturnType<typeof request.agent>;
let categoryId: number;
let products: { id: number; slug: string; nameUz: string }[];

const BROWSER = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 307.0.0.34.111';
const session = () => randomUUID();
const HOUR = 3_600_000;
let phoneCounter = 0;

/** Bazaga to'g'ridan-to'g'ri buyurtma (vaqtini aniq qo'yish uchun) */
function orderRow(data: Partial<Prisma.OrderCreateManyInput> & { total?: number }): Prisma.OrderCreateManyInput {
  const total = data.total ?? 100_000;
  return {
    status: 'NEW',
    source: 'CART',
    customerName: 'Sinov Mijoz',
    customerPhone: `+99890${String(1_000_000 + (++phoneCounter % 9_000_000)).padStart(7, '0')}`,
    subtotal: total,
    total,
    ...data,
  };
}
const dashboard = async (period = '7d', agent = admin) => (await agent.get('/admin/dashboard').query({ period }).expect(200)).body;
const track = (path: string, body: Record<string, unknown>, ua: string | null = BROWSER) => {
  const req = request(t.server).post(path).send(body);
  return (ua ? req.set('User-Agent', ua) : req.unset('User-Agent')).expect(202);
};

beforeAll(async () => {
  t = await createTestApp();
  await truncateAllTables(t.prisma);
  await clearRateLimits(t.app.get(REDIS));
  const administrator = await createAdmin(t.prisma);
  const menejer = await createAdmin(t.prisma, { role: 'MANAGER' });
  admin = await loginAgent(t.server, administrator.login, administrator.password);
  manager = await loginAgent(t.server, menejer.login, menejer.password);
  categoryId = (await t.prisma.category.create({ data: { slug: 'kiyim', nameUz: 'Kiyim' } })).id;
  products = [];
  for (const [index, name] of ['Paxta futbolka', 'Charm sumka', 'Kuzgi kurtka'].entries()) {
    products.push(
      await t.prisma.product.create({
        data: { sku: `DB-${index}`, slug: `mahsulot-${index}`, nameUz: name, price: 100_000 * (index + 1), stock: 50, categoryId, status: 'PUBLISHED' },
        select: { id: true, slug: true, nameUz: true },
      }),
    );
  }
});

afterAll(async () => {
  await t?.app.close();
});

describe('Ma’lumot yo‘q davr', () => {
  it('nollar, konversiya null (nolga bo‘linish xatosi yo‘q), grafik bo‘sh kunlar bilan', async () => {
    for (const period of ['today', '7d', '30d']) {
      const body = await dashboard(period);
      expect(body).toMatchObject({ orders: { count: 0, cancelled: 0 }, revenue: { amount: 0 }, awaiting: { count: 0 }, views: { count: 0 }, conversion: { rate: null } });
      expect(body.sources).toEqual({ items: [], total: { orders: 0, revenue: 0 } });
      expect(body.topProducts).toEqual([]);
      expect(body.chart.items).toHaveLength(period === 'today' ? 24 : Number(period.replace('d', '')));
      expect(body.chart.peak).toBeNull();
    }
    expect((await admin.get('/admin/ad-links').expect(200)).body).toMatchObject({ items: [], totals: { clicks: 0, orders: 0, revenue: 0, conversion: null } });
  });
});

describe('Buyurtmalar va tushum (TC1–TC3)', () => {
  it('TC1: 7 kunlik buyurtma soni → ro‘yxat filtri bilan bir xil; TC2: manbalar yig‘indisi → jami', async () => {
    const now = Date.now();
    await t.prisma.order.createMany({
      data: [
        orderRow({ total: 300_000, utmSource: 'instagram', utmMedium: 'paid_social', utmCampaign: 'kuzgi_aksiya', createdAt: new Date(now - 1 * HOUR) }),
        orderRow({ total: 250_000, utmSource: 'instagram', utmMedium: 'paid_social', utmCampaign: 'kuzgi_aksiya', status: 'CONFIRMED', createdAt: new Date(now - 26 * HOUR) }),
        orderRow({ total: 180_000, utmSource: 'facebook', utmMedium: 'paid_social', utmCampaign: 'kuzgi_aksiya', status: 'DELIVERED', createdAt: new Date(now - 50 * HOUR) }),
        orderRow({ total: 120_000, createdAt: new Date(now - 3 * 24 * HOUR) }), // UTM'siz
        orderRow({ total: 90_000, status: 'CANCELLED', cancelledAt: new Date(), utmSource: 'instagram', utmCampaign: 'kuzgi_aksiya', createdAt: new Date(now - 4 * 24 * HOUR) }),
        orderRow({ total: 999_000, createdAt: new Date(now - 20 * 24 * HOUR) }), // 7 kundan tashqari
      ],
    });
    const body = await dashboard('7d');
    const list = (await admin.get('/admin/orders').query({ from: body.period.from, to: body.period.to }).expect(200)).body;
    expect(body.orders.count).toBe(5);
    expect(body.orders.count).toBe(list.total);
    expect(body.orders.cancelled).toBe(1);
    // Bekor qilingan tushumga kirmaydi; ro'yxatdagi `revenue` bilan bir xil
    expect(body.revenue.amount).toBe(300_000 + 250_000 + 180_000 + 120_000);
    expect(list.revenue).toBe(body.revenue.amount);
    expect(body.awaiting.count).toBe((await admin.get('/admin/orders').query({ status: 'NEW' }).expect(200)).body.total);

    // TC2 + UTM'siz → «To'g'ridan-to'g'ri»
    const sum = (body.sources.items as { orders: number; revenue: number }[]).reduce((acc, item) => ({ orders: acc.orders + item.orders, revenue: acc.revenue + item.revenue }), { orders: 0, revenue: 0 });
    expect(sum).toEqual({ orders: body.orders.count, revenue: body.revenue.amount });
    expect(body.sources.total).toEqual(sum);
    expect(body.sources.items[0]).toMatchObject({ source: 'instagram', campaign: 'kuzgi_aksiya', label: 'instagram / kuzgi_aksiya', orders: 3, revenue: 550_000, share: 60, utmSourceFilter: 'instagram' });
    expect(body.sources.items.find((item: { key: string }) => item.key === 'direct')).toMatchObject({ label: "To'g'ridan-to'g'ri", orders: 1, revenue: 120_000, utmSourceFilter: 'direct' });
    // Manba satri ro'yxat filtri bilan bir xil
    expect((await admin.get('/admin/orders').query({ from: body.period.from, to: body.period.to, utmSource: 'direct' }).expect(200)).body.total).toBe(1);

    // 30 kun — eski buyurtma ham; grafik kunlari yig'indisi = jami
    const month = await dashboard('30d');
    expect(month.orders.count).toBe(6);
    expect((month.chart.items as { orders: number }[]).reduce((acc, item) => acc + item.orders, 0)).toBe(6);
    expect(month.latestOrders).toHaveLength(5);
    expect(month.latestOrders[0]).not.toHaveProperty('customerPhone');
  });

  it('TC3: buyurtmani bekor qilish → tushum kamayadi (dashboard va ro‘yxatda)', async () => {
    const before = await dashboard('7d');
    const target = await t.prisma.order.findFirstOrThrow({ where: { status: 'NEW', total: 300_000 } });
    await admin.patch(`/admin/orders/${target.id}`).send({ version: target.version, status: 'CANCELLED', cancelReason: 'Mijoz rad etdi' }).expect(200);
    const after = await dashboard('7d');
    expect(after.revenue.amount).toBe(before.revenue.amount - 300_000);
    expect(after.orders.count).toBe(before.orders.count);
    expect(after.orders.cancelled).toBe(before.orders.cancelled + 1);
    expect((await admin.get('/admin/orders').query({ from: after.period.from, to: after.period.to }).expect(200)).body.revenue).toBe(after.revenue.amount);
  });

  it('TC6: kun chegarasi 23:59 va 00:01 (Toshkent) → to‘g‘ri kunlarga tushadi', async () => {
    const service = t.app.get(DashboardService);
    // O'tmishdagi aniq kun: boshqa buyurtmalar bilan aralashmaydi
    const now = new Date('2026-06-10T07:00:00Z'); // 10-iyun, 12:00 Toshkent
    await t.prisma.order.createMany({
      data: [
        orderRow({ total: 11_000, createdAt: new Date('2026-06-09T18:59:00Z') }), // 9-iyun 23:59
        orderRow({ total: 22_000, createdAt: new Date('2026-06-09T19:01:00Z') }), // 10-iyun 00:01
      ],
    });
    const today = await service.summary('today', now);
    expect(today.today).toEqual({ orders: 1, yesterday: 1 });
    expect(today.revenue.amount).toBe(22_000);
    expect(today.chart.items.find((item) => item.key === '00')?.orders).toBe(1);
    const week = await service.summary('7d', now);
    const byDay = Object.fromEntries(week.chart.items.map((item) => [item.key, item.orders]));
    expect(byDay).toMatchObject({ '2026-06-09': 1, '2026-06-10': 1 });
    expect(week.chart.peak).not.toBeNull();
  });
});

describe('Ko‘rishlar va konversiya (TC4, botlar)', () => {
  it('TC4: bitta sessiyada 3 marta ko‘rish → 1; boshqa sessiya → 2; ertasi kuni o‘sha sessiya → yana sanaladi', async () => {
    const [product] = products;
    const one = session();
    const results = [];
    for (let i = 0; i < 3; i++) results.push((await track('/track/product-view', { sessionId: one, productId: product.id })).body);
    expect(results).toEqual([{ counted: true }, { counted: false, reason: 'duplicate' }, { counted: false, reason: 'duplicate' }]);
    await track('/track/product-view', { sessionId: session(), productId: product.id });

    const day = tashkentDay(new Date());
    const stored = await t.prisma.productViewStat.findUniqueOrThrow({ where: { productId_day: { productId: product.id, day: new Date(`${day}T00:00:00Z`) } } });
    expect(stored.views).toBe(2);
    expect((await t.prisma.product.findUniqueOrThrow({ where: { id: product.id } })).viewCount).toBe(2);

    const tomorrow = new Date(dayStart(day).getTime() + 30 * HOUR);
    expect(await t.app.get(TrackingService).productView({ sessionId: one, productId: product.id }, BROWSER, tomorrow)).toEqual({ counted: true });
  });

  it('botlar (Google, Meta, Telegram) va User-Agent’siz so‘rov sanalmaydi; yo‘q mahsulot — sanalmaydi', async () => {
    const [, product] = products;
    for (const ua of ['Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)', 'facebookexternalhit/1.1', 'TelegramBot (like TwitterBot)', null]) {
      expect((await track('/track/product-view', { sessionId: session(), productId: product.id }, ua)).body).toEqual({ counted: false, reason: 'bot' });
    }
    expect((await track('/track/product-view', { sessionId: session(), productId: 999_999 })).body).toEqual({ counted: false, reason: 'unknown_product' });
    expect(await t.prisma.productViewStat.count({ where: { productId: product.id } })).toBe(0);
  });

  it('dashboard: ko‘rishlar, konversiya = buyurtma / ko‘rish, eng ko‘p ko‘rilganlar', async () => {
    const [first, second] = products;
    for (let i = 0; i < 4; i++) await track('/track/product-view', { sessionId: session(), productId: second.id });
    const body = await dashboard('7d');
    expect(body.views.count).toBe(2 + 4);
    expect(body.conversion.rate).toBe(Math.round((body.orders.count / 6) * 1000) / 10);
    expect(body.topProducts.map((item: { id: number; views: number }) => [item.id, item.views])).toEqual([
      [second.id, 4],
      [first.id, 2],
    ]);
  });
});

describe('Reklama havolalari (TC5, chekka holatlar)', () => {
  it('ADM-12 TC1/TC3/TC4: tayyor havola aynan shunday; Telegram — social, e’lon nomisiz; nom xavfsiz ko‘rinishga', async () => {
    const [product] = products;
    const preview = await admin.post('/admin/ad-links/preview').send({ target: { type: 'ORDER_PAGE', productId: product.id }, source: 'instagram', campaign: 'Kuzgi aksiya' }).expect(200);
    expect(preview.body.url).toBe(`http://localhost:3000/uz/order/${product.slug}?utm_source=instagram&utm_medium=paid_social&utm_campaign=kuzgi_aksiya&utm_content={{ad.name}}`);
    const telegram = await admin.post('/admin/ad-links/preview').send({ target: { type: 'PRODUCT_PAGE', productId: product.id }, source: 'telegram', campaign: 'Kanal & Пост' }).expect(200);
    expect(telegram.body.url).toBe(`http://localhost:3000/uz/product/${product.slug}?utm_source=telegram&utm_medium=social&utm_campaign=kanal_post`);
    expect(telegram.body.utm).toEqual({ source: 'telegram', medium: 'social', campaign: 'kanal_post', content: null });
  });

  it('TC5: havolaga 5 kirish, 1 buyurtma → konversiya 20%; tushum to‘g‘ri; bir xil havola — takror yozuv yo‘q', async () => {
    const [, , product] = products;
    const body = { target: { type: 'ORDER_PAGE', productId: product.id }, source: 'facebook', campaign: 'qishki_aksiya' };
    const created = await admin.post('/admin/ad-links').send(body).expect(200);
    expect(created.body).toMatchObject({ created: true, target: { type: 'ORDER_PAGE', name: product.nameUz, exists: true } });
    const again = await admin.post('/admin/ad-links').send(body).expect(200);
    expect(again.body).toMatchObject({ id: created.body.id, created: false });
    expect(await t.prisma.adLink.count()).toBe(1);

    const utm = { source: 'facebook', medium: 'paid_social', campaign: 'qishki_aksiya', content: 'Karusel 1' };
    const path = `/uz/order/${product.slug}`;
    for (let i = 0; i < 5; i++) expect((await track('/track/visit', { sessionId: session(), path, utm })).body).toEqual({ counted: true });
    // Bir sessiya qayta kirsa — sanalmaydi; UTM'siz — sanalmaydi; bot — sanalmaydi
    const repeat = session();
    await track('/track/visit', { sessionId: repeat, path, utm });
    expect((await track('/track/visit', { sessionId: repeat, path: `${path}?utm_source=facebook`, utm })).body).toEqual({ counted: false, reason: 'duplicate' });
    expect((await track('/track/visit', { sessionId: session(), path })).body).toEqual({ counted: false, reason: 'no_utm' });
    expect((await track('/track/visit', { sessionId: session(), path, utm }, 'facebookexternalhit/1.1')).body).toEqual({ counted: false, reason: 'bot' });

    await request(t.server)
      .post('/orders')
      .send({ customerName: 'Reklama Mijoz', phone: '+998 93 555 44 33', source: 'ORDER_PAGE', items: [{ productId: product.id, quantity: 1 }], utm, landingPath: path })
      .expect(201);

    const links = (await admin.get('/admin/ad-links').query({ period: '7d' }).expect(200)).body;
    expect(links.items[0].stats).toEqual({ clicks: 6, orders: 1, revenue: 300_000, conversion: 16.7 });
    // TC5 aynan: 5 kirish → 20%
    await t.prisma.visitStat.updateMany({ where: { target: `order:${product.id}` }, data: { visits: 5 } });
    expect((await admin.get('/admin/ad-links').expect(200)).body.items[0].stats).toEqual({ clicks: 5, orders: 1, revenue: 300_000, conversion: 20 });
  });

  it('reklamaga tayyorlik: yashirilgan mahsulot va Pixel yo‘q — sababi bilan «tayyor emas»', async () => {
    const hidden = await t.prisma.product.create({ data: { sku: 'DB-H', slug: 'yashirin', nameUz: 'Yashirin', price: 50_000, stock: 0, categoryId, status: 'HIDDEN' } });
    const res = await admin.post('/admin/ad-links/preview').send({ target: { type: 'ORDER_PAGE', productId: hidden.id }, source: 'instagram', campaign: 'x' }).expect(200);
    expect(res.body.readiness.ready).toBe(false);
    const checks = Object.fromEntries((res.body.readiness.checks as { code: string; ok: boolean; message: string }[]).map((check) => [check.code, check]));
    expect(checks.TARGET).toEqual({ code: 'TARGET', ok: false, message: 'Mahsulot yashirilgan — saytda ochilmaydi' });
    expect(checks.PIXEL).toMatchObject({ ok: false, message: 'Meta Pixel ID kiritilmagan (Sozlamalar › Meta)' });
    expect(checks.OPEN_GRAPH.ok).toBe(false);
  });

  it('reklamaga tayyorlik: Conversions API ishlamasa (token rad etilgan, Meta javob bermaydi, token o‘qilmaydi) — Pixel qatori xato, sababi bilan', async () => {
    const redis = t.app.get<Redis>(REDIS);
    const pixel = async () => {
      const res = await admin.post('/admin/ad-links/preview').send({ target: { type: 'HOME' }, source: 'instagram', campaign: 'capi_holati' }).expect(200);
      return (res.body.readiness.checks as { code: string; ok: boolean; message: string }[]).find((check) => check.code === 'PIXEL');
    };
    const capiStatus = (state: 'OK' | 'FAILING', kind: string | null) =>
      redis.set(META_CAPI_STATUS_KEY, JSON.stringify({ state, kind, message: kind ? 'Meta 400 (kod 190): Invalid OAuth access token' : null, since: new Date().toISOString(), lastSuccessAt: null }));

    await admin.patch('/admin/settings/meta').send({ pixelId: '123456789012345', capiToken: 'EAAGe2eSoxtaToken0123456789abcdef' }).expect(200);
    try {
      expect(await pixel()).toEqual({ code: 'PIXEL', ok: true, message: 'Meta Pixel va Conversions API ulangan' });

      // Meta tokenni rad etdi (kod 190) — Sozlamalar › Meta'da «Xato», tayyorlik ham xato (oldin yashil edi)
      await capiStatus('FAILING', 'TOKEN');
      expect(await pixel()).toEqual({
        code: 'PIXEL',
        ok: false,
        message: "Conversions API tokeni notoʻgʻri yoki muddati oʻtgan — buyurtmalar (Purchase) Meta'ga yetmayapti. Sozlamalar › Meta'da yangi token kiriting",
      });
      await capiStatus('FAILING', 'TEMPORARY');
      expect(await pixel()).toMatchObject({ ok: false, message: expect.stringContaining('Meta Conversions API javob bermayapti') });
      await capiStatus('FAILING', 'REQUEST');
      expect(await pixel()).toMatchObject({ ok: false, message: expect.stringContaining('Pixel ID va Test Events kodini tekshiring') });
      // Tiklandi — yana yashil
      await capiStatus('OK', null);
      expect(await pixel()).toMatchObject({ ok: true });

      // Token bazada bor, lekin o'qilmaydi (server kaliti almashgan) — «kiritilmagan» emas, aniq sabab
      const stored = await t.prisma.setting.findUniqueOrThrow({ where: { key: 'meta' } });
      await t.prisma.setting.update({ where: { key: 'meta' }, data: { value: { ...(stored.value as Record<string, unknown>), capiTokenEnc: 'v1.boshqa.kalit.bilan' } } });
      expect(await pixel()).toEqual({
        code: 'PIXEL',
        ok: false,
        message: "Conversions API tokenini oʻqib boʻlmadi (server kaliti almashgan) — Sozlamalar › Meta'da qayta kiriting",
      });
    } finally {
      await redis.del(META_CAPI_STATUS_KEY);
      await admin.patch('/admin/settings/meta').send({ pixelId: null, capiToken: null }).expect(200);
    }
  });

  it('havolani o‘chirish → 204, buyurtmalar va dashboard o‘zgarmaydi; yo‘q havola — 404', async () => {
    const before = await dashboard('7d');
    const [link] = (await admin.get('/admin/ad-links').expect(200)).body.items as { id: number }[];
    await admin.delete(`/admin/ad-links/${link.id}`).expect(204);
    await admin.delete(`/admin/ad-links/${link.id}`).expect(404);
    const after = await dashboard('7d');
    expect(after.orders).toEqual(before.orders);
    expect(after.sources).toEqual(before.sources);
  });
});

describe('Rollar va noto‘g‘ri kiritma', () => {
  it('tokensiz 401; Menejer — dashboard 200, reklama havolalari 403; Administrator — 200', async () => {
    await request(t.server).get('/admin/dashboard').expect(401);
    await request(t.server).get('/admin/ad-links').expect(401);
    await dashboard('7d', manager);
    await manager.get('/admin/ad-links').expect(403);
    await manager.post('/admin/ad-links/preview').send({ target: { type: 'HOME' }, source: 'instagram', campaign: 'x' }).expect(403);
    await admin.get('/admin/ad-links').expect(200);
  });

  it('400 — maydon nomi bilan (500 emas)', async () => {
    expect((await admin.get('/admin/dashboard').query({ period: '1y' }).expect(400)).body.fields[0]).toEqual({ field: 'period', message: 'Davr: today, 7d yoki 30d' });
    expect((await request(t.server).post('/track/product-view').send({ sessionId: 'x', productId: 1 }).expect(400)).body.fields[0].field).toBe('sessionId');
    expect((await request(t.server).post('/track/visit').send({ sessionId: session() }).expect(400)).body.fields[0].field).toBe('path');
    expect((await admin.post('/admin/ad-links/preview').send({ target: { type: 'ORDER_PAGE', productId: 999_999 }, source: 'instagram', campaign: 'x' }).expect(400)).body.fields[0]).toEqual({
      field: 'target.productId',
      message: 'Mahsulot topilmadi',
    });
    expect((await admin.post('/admin/ad-links/preview').send({ target: { type: 'HOME' }, source: 'instagram', campaign: '***' }).expect(400)).body.fields[0].field).toBe('campaign');
    expect((await admin.post('/admin/ad-links/preview').send({ target: { type: 'HOME' }, source: 'tiktok', campaign: 'x' }).expect(400)).body.fields[0].field).toBe('source');
    expect((await admin.post('/admin/ad-links/preview').send({ target: { type: 'PAGE' }, source: 'instagram', campaign: 'x' }).expect(400)).body.fields[0].field).toMatch(/^target/);
  });

  it('UTM ichida skript yoki 2000 belgi — tozalanadi/kesiladi', async () => {
    const res = await track('/track/visit', { sessionId: session(), path: '/uz', utm: { source: '<script>alert(1)</script>Insta', campaign: 'x'.repeat(2000) } });
    expect(res.body.counted).toBe(true);
    const row = await t.prisma.visitStat.findFirstOrThrow({ where: { target: 'home' } });
    expect(row.utmSource).toBe('scriptalert(1)/scriptinsta');
    expect(row.utmCampaign).toHaveLength(255);
  });
});

describe('Tezlik: 10 000 buyurtma', () => {
  it('dashboard (30 kun) va havolalar jadvali — 1 soniyadan kam', async () => {
    const now = Date.now();
    const sources = [
      { utmSource: 'instagram', utmMedium: 'paid_social', utmCampaign: 'kuzgi_aksiya' },
      { utmSource: 'facebook', utmMedium: 'paid_social', utmCampaign: 'kuzgi_aksiya' },
      { utmSource: null, utmMedium: null, utmCampaign: null },
    ];
    const rows: Prisma.OrderCreateManyInput[] = Array.from({ length: 10_000 }, (_, i) =>
      orderRow({
        total: 50_000 + (i % 7) * 10_000,
        status: i % 10 === 0 ? 'CANCELLED' : 'DELIVERED',
        ...sources[i % 3],
        landingPath: i % 3 === 2 ? null : `/uz/order/${products[i % 3].slug}`,
        createdAt: new Date(now - (i % (29 * 24)) * HOUR - 60_000),
      }),
    );
    await t.prisma.order.createMany({ data: rows });
    const range = periodRange('30d');
    expect(await t.prisma.order.count({ where: { createdAt: { gte: range.start, lt: range.end } } })).toBeGreaterThan(10_000);

    for (const path of ['/admin/dashboard?period=30d', '/admin/ad-links?period=30d']) {
      await admin.get(path).expect(200); // birinchi so'rov (ulanish, kesh) hisobga olinmaydi
      const started = performance.now();
      await admin.get(path).expect(200);
      expect(performance.now() - started).toBeLessThan(1000);
    }
    const body = await dashboard('30d');
    expect((body.sources.items as { orders: number }[]).reduce((acc, item) => acc + item.orders, 0)).toBe(body.orders.count);
  });
});
