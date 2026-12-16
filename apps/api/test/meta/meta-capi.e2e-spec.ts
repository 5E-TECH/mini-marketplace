import { createHash } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { getQueueToken } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import request from 'supertest';
import { META_CAPI_QUEUE, META_CAPI_STATUS_KEY, MetaJob } from '../../src/meta/meta.constants.js';
import { MetaEventsService } from '../../src/meta/meta-events.service.js';
import { truncateAllTables } from '../../src/prisma/seed/seed.js';
import { clearRateLimits, createAdmin, createTestApp, loginAgent, type TestApp } from '../support/app.js';

/** META-03: Conversions API — Purchase va brauzer hodisalari soxta Graph serveriga (META_GRAPH_URL, vitest.config.e2e.ts) */
const GRAPH_PORT = 4590;
const PIXEL = '123456789012345';
const TOKEN = 'EAAGe2eSoxtaToken0123456789abcdef';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram';
const sha = (value: string) => createHash('sha256').update(value).digest('hex');

interface GraphRequest {
  pixel: string;
  body: { access_token: string; test_event_code?: string; data: Record<string, any>[] };
  at: number;
}

/** Graph API soxtasi: so'rovlarni yig'adi; `reply` — javob (holat kodi va body) */
class FakeGraph {
  readonly requests: GraphRequest[] = [];
  reply: (req: GraphRequest) => { status: number; body: unknown } = () => ({ status: 200, body: { events_received: 1, fbtrace_id: 'AbC' } });
  private server?: Server;

  start() {
    this.server = createServer((req, res) => {
      let raw = '';
      req.on('data', (chunk: Buffer) => (raw += chunk.toString()));
      req.on('end', () => {
        const item: GraphRequest = { pixel: (req.url ?? '').split('/')[2] ?? '', body: JSON.parse(raw) as GraphRequest['body'], at: Date.now() };
        this.requests.push(item);
        const { status, body } = this.reply(item);
        res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
      });
    });
    return new Promise<void>((resolve) => this.server!.listen(GRAPH_PORT, '127.0.0.1', resolve));
  }

  stop() {
    return new Promise<void>((resolve) => {
      this.server?.closeAllConnections();
      this.server?.close(() => resolve());
    });
  }

  /** Shu event_id li hodisalar (har urinish alohida) */
  events(eventId: string): (Record<string, any> & { request: GraphRequest })[] {
    return this.requests.flatMap((item) => item.body.data.filter((event) => event.event_id === eventId).map((event) => ({ ...event, request: item })));
  }

  async waitFor(eventId: string, count = 1, timeoutMs = 10_000) {
    const started = Date.now();
    while (this.events(eventId).length < count) {
      if (Date.now() - started > timeoutMs) throw new Error(`Graph'ga ${count} ta «${eventId}» kelmadi (${this.events(eventId).length})`);
      await sleep(50);
    }
    return this.events(eventId);
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
async function until<T>(read: () => Promise<T>, ok: (value: T) => boolean, timeoutMs = 10_000): Promise<T> {
  const started = Date.now();
  for (;;) {
    const value = await read();
    if (ok(value)) return value;
    if (Date.now() - started > timeoutMs) throw new Error(`Kutilgan holat kelmadi: ${JSON.stringify(value)}`);
    await sleep(100);
  }
}

let t: TestApp;
let redis: Redis;
let admin: ReturnType<typeof request.agent>;
let productA: { id: number };
let productB: { id: number };
const graph = new FakeGraph();
const logs: string[] = [];

let ip = 0;
let phoneSeq = 0;
/** Yuborilgan barcha telefonlar (9 raqam) — loglarda bo'lmasligi tekshiriladi */
const phones: string[] = ['901234567'];
const order = (body: Record<string, unknown> = {}, headers: Record<string, string> = {}) => {
  ip++;
  phoneSeq++;
  phones.push(`93${String(1_000_000 + phoneSeq).slice(-7)}`);
  return request(t.server)
    .post('/orders')
    .set('X-Forwarded-For', `198.51.100.${ip}`)
    .set('User-Agent', UA)
    .set(headers)
    .send({
      customerName: 'Dilnoza Rahimova',
      phone: `93${String(1_000_000 + phoneSeq).slice(-7)}`,
      deliveryMethod: 'PICKUP',
      items: [
        { productId: productA.id, quantity: 2 },
        { productId: productB.id, quantity: 1 },
      ],
      ...body,
    });
};

beforeAll(async () => {
  await graph.start();
  t = await createTestApp();
  await truncateAllTables(t.prisma);
  redis = new Redis(process.env.REDIS_URL!);
  const category = await t.prisma.category.create({ data: { slug: 'capi-kat', nameUz: 'CAPI' } });
  productA = await t.prisma.product.create({ data: { sku: 'CAPI-1', slug: 'capi-1', nameUz: 'CAPI 1', price: 150_000, stock: 100, categoryId: category.id, status: 'PUBLISHED' } });
  productB = await t.prisma.product.create({ data: { sku: 'CAPI-2', slug: 'capi-2', nameUz: 'CAPI 2', price: 99_000, stock: 100, categoryId: category.id, status: 'PUBLISHED' } });
  const administrator = await createAdmin(t.prisma);
  admin = await loginAgent(t.server, administrator.login, administrator.password);
  await admin.patch('/admin/settings/meta').send({ pixelId: PIXEL, capiToken: TOKEN }).expect(200);
  // Loglar: telefon va token chiqmasligini tekshirish uchun (ilova loggeri 'error' darajada, lekin chaqiruvlar shu yerda ushlanadi)
  for (const level of ['log', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(Logger.prototype, level).mockImplementation(function (this: Logger, message: unknown) {
      logs.push(String(message));
    });
  }
  for (const level of ['log', 'warn', 'error'] as const) {
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => void logs.push(args.map(String).join(' ')));
  }
});

beforeEach(async () => {
  await clearRateLimits(redis);
  graph.reply = () => ({ status: 200, body: { events_received: 1, fbtrace_id: 'AbC' } });
});

afterAll(async () => {
  vi.restoreAllMocks();
  await redis?.quit();
  await t?.app.close();
  await graph.stop();
});

describe('Purchase (server)', () => {
  it('TC1/TC6 + «bir xil event_id»: Purchase — Pixel’dagi event_id, qiymat, content_ids; event_time = buyurtma vaqti', async () => {
    const created = await order({ meta: { fbp: 'fb.1.1764000000000.1111111111', fbc: 'fb.1.1764000000000.IwAR2fromCookie', pageUrl: 'http://localhost:3000/uz/checkout' } }).expect(201);
    const thankYou = await request(t.server).get(`/orders/thank-you/${created.body.publicToken}`).expect(200);
    const eventId = thankYou.body.purchase.eventId as string;
    expect(created.body.tracking.eventId).toBe(eventId);

    const [event] = await graph.waitFor(eventId);
    const saved = await t.prisma.order.findUniqueOrThrow({ where: { id: created.body.number } });
    expect(event.request.pixel).toBe(PIXEL);
    expect(event.request.body.access_token).toBe(TOKEN);
    expect(event).toMatchObject({
      event_name: 'Purchase',
      event_id: eventId,
      action_source: 'website',
      event_source_url: 'http://localhost:3000/uz/checkout',
      event_time: Math.floor(saved.createdAt.getTime() / 1000),
    });
    expect(event.event_time).toBeLessThanOrEqual(Math.floor(event.request.at / 1000));
    expect(event.custom_data).toMatchObject({
      value: thankYou.body.purchase.value,
      currency: 'UZS',
      content_ids: thankYou.body.purchase.contentIds,
      num_items: thankYou.body.purchase.numItems,
      order_id: String(created.body.number),
    });

    // Yuborilgani belgilandi va admin buyurtma kartasida ko'rinadi
    const detail = await until(() => admin.get(`/admin/orders/${created.body.number}`).then((res) => res.body), (body) => body.metaCapiSentAt !== null);
    expect(new Date(detail.metaCapiSentAt).getTime()).toBeGreaterThanOrEqual(saved.createdAt.getTime());
  });

  it('TC3/TC4: telefon 998XXXXXXXXX ko‘rinishida SHA-256, ism hash; fbp (cookie), IP, user agent; fbclid → fbc', async () => {
    const created = await order({ phone: '901234567', fbclid: 'IwAR3adClick_abc-123' }, { Cookie: '_fbp=fb.1.1764000000000.2222222222' }).expect(201);
    const saved = await t.prisma.order.findUniqueOrThrow({ where: { id: created.body.number } });
    const [event] = await graph.waitFor(saved.metaEventId);
    const user = event.user_data as Record<string, any>;
    expect(user.ph[0].split('.')[0]).toBe(sha('998901234567'));
    expect(user.fn[0].split('.')[0]).toBe(sha('dilnoza'));
    expect(user.ln[0].split('.')[0]).toBe(sha('rahimova'));
    expect(user).toMatchObject({
      client_ip_address: `198.51.100.${ip}`,
      client_user_agent: UA,
      fbp: 'fb.1.1764000000000.2222222222',
      fbc: `fb.1.${saved.createdAt.getTime()}.IwAR3adClick_abc-123`,
    });
    // Ochiq telefon va ism Meta'ga ketmaydi
    const sent = JSON.stringify(event.request.body);
    expect(sent).not.toContain('901234567');
    expect(sent).not.toMatch(/Dilnoza|Rahimova/);
  });

  it('noto‘g‘ri meta ma’lumoti buyurtmani to‘xtatmaydi (e’tiborga olinmaydi); Test Events kodi bilan — test_event_code', async () => {
    await admin.patch('/admin/settings/meta').send({ testEventCode: 'TEST12345' }).expect(200);
    try {
      const created = await order({ meta: { fbp: '<script>', fbc: 42, pageUrl: 'https://evil.example/x' } }).expect(201);
      const saved = await t.prisma.order.findUniqueOrThrow({ where: { id: created.body.number } });
      const [event] = await graph.waitFor(saved.metaEventId);
      expect(event.request.body.test_event_code).toBe('TEST12345');
      expect(event.user_data.fbp).toBeUndefined();
      expect(event.user_data.fbc).toBeUndefined();
      expect(event.event_source_url).toBe('http://localhost:3000/');
      expect((await admin.get('/admin/meta/capi').expect(200)).body.testEventCode).toBe('TEST12345');
    } finally {
      await admin.patch('/admin/settings/meta').send({ testEventCode: null }).expect(200);
    }
  });

  it('bekor qilingan buyurtma → takror Purchase ketmaydi (holat o‘zgarishi, qayta navbat, «qayta yuborish»)', async () => {
    const created = await order().expect(201);
    const saved = await t.prisma.order.findUniqueOrThrow({ where: { id: created.body.number } });
    await graph.waitFor(saved.metaEventId);
    await until(() => t.prisma.order.findUniqueOrThrow({ where: { id: saved.id } }), (row) => row.metaCapiSentAt !== null);

    const current = await admin.get(`/admin/orders/${saved.id}`).expect(200);
    await admin.patch(`/admin/orders/${saved.id}`).send({ version: current.body.version, status: 'CANCELLED', cancelReason: 'Mijoz bekor qildi' }).expect(200);
    // Kimdir (yoki qayta urinish) shu buyurtmani yana navbatga qo'ysa ham — yuborilmaydi:
    // o'sha jobId — navbat qabul qilmaydi; boshqa jobId bilan — ishchi bazadagi belgini ko'rib o'tkazib yuboradi
    await t.app.get(MetaEventsService).purchase(saved);
    const queue = t.app.get<Queue>(getQueueToken(META_CAPI_QUEUE));
    const manual = await queue.add(MetaJob.Purchase, { orderId: saved.id }, { jobId: `manual-${saved.id}` });
    await until(() => queue.getJobState(manual.id!), (state) => state === 'completed' || state === 'unknown');
    await admin.post('/admin/meta/capi/retry').expect(200);
    await sleep(1_000);
    expect(graph.events(saved.metaEventId)).toHaveLength(1);
  });

  it('Meta sozlanmagan → buyurtma qabul qilinadi, hech narsa yuborilmaydi', async () => {
    await admin.patch('/admin/settings/meta').send({ capiToken: null }).expect(200);
    try {
      const created = await order().expect(201);
      const saved = await t.prisma.order.findUniqueOrThrow({ where: { id: created.body.number } });
      await sleep(1_000);
      expect(graph.events(saved.metaEventId)).toHaveLength(0);
      expect(saved.metaCapiSentAt).toBeNull();
      expect((await admin.get('/admin/meta/capi').expect(200)).body.configured).toBe(false);
    } finally {
      await admin.patch('/admin/settings/meta').send({ capiToken: TOKEN }).expect(200);
    }
  });

  it('navbatga qo‘yib bo‘lmasa ham (Redis xatosi) buyurtma qabul qilinadi', async () => {
    const spy = vi.spyOn(t.app.get(MetaEventsService), 'purchase').mockRejectedValueOnce(new Error('Redis ulanmagan (test)'));
    const created = await order().expect(201);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(created.body.number).toBeGreaterThan(0);
    expect(logs.some((line) => line.includes(`#${created.body.number} Meta Purchase navbatiga qoʻyilmadi`))).toBe(true);
    spy.mockRestore();
  });
});

describe('Xatolar va qayta urinish', () => {
  it('Meta 500 → 5 marta qayta (jami 6 urinish), keyin xato ro‘yxatida va adminda ogohlantirish; tiklangach qayta yuboriladi', async () => {
    graph.reply = () => ({ status: 503, body: { error: { message: 'Service temporarily unavailable', code: 2 } } });
    const created = await order().expect(201);
    const saved = await t.prisma.order.findUniqueOrThrow({ where: { id: created.body.number } });

    // Holatni ishchi `failed` hodisasida (onFailed) yozadi — vazifa xato ro'yxatiga tushgandan keyin, asinxron:
    // ikkalasi ham ko'rinmaguncha kutiladi
    const overview = await until(
      () => admin.get('/admin/meta/capi').then((res) => res.body),
      (body) => body.failed.some((job: { orderId: number }) => job.orderId === saved.id) && body.status.state === 'FAILING',
      20_000,
    );
    expect(graph.events(saved.metaEventId)).toHaveLength(6);
    expect(overview.failed.find((job: { orderId: number }) => job.orderId === saved.id)).toMatchObject({ id: `purchase-${saved.metaEventId}`, event: 'Purchase', attempts: 6, error: expect.stringContaining('Meta 503') });
    expect(overview.status).toMatchObject({ state: 'FAILING', kind: 'TEMPORARY' });
    const alerts = (await admin.get('/admin/alerts').expect(200)).body as { code: string; message: string }[];
    expect(alerts.find((alert) => alert.code === 'META_CAPI_FAILED')?.message).toContain('Buyurtmalar qabul qilinmoqda');
    expect((await t.prisma.order.findUniqueOrThrow({ where: { id: saved.id } })).metaCapiSentAt).toBeNull();

    // Meta tiklandi → admin «qayta yuborish» → yetib boradi, ogohlantirish yo'qoladi
    graph.reply = () => ({ status: 200, body: { events_received: 1 } });
    expect((await admin.post('/admin/meta/capi/retry').expect(200)).body).toMatchObject({ retried: 1, expired: 0 });
    await graph.waitFor(saved.metaEventId, 7);
    await until(() => t.prisma.order.findUniqueOrThrow({ where: { id: saved.id } }), (row) => row.metaCapiSentAt !== null);
    await until(() => admin.get('/admin/alerts').then((res) => res.body as { code: string }[]), (list) => !list.some((alert) => alert.code === 'META_CAPI_FAILED'));
  });

  it('TC7: token noto‘g‘ri → darhol adminda ogohlantirish, navbat qayta urinadi; token tuzatilgach yetib boradi', async () => {
    let tokenFixed = false;
    graph.reply = () =>
      tokenFixed
        ? { status: 200, body: { events_received: 1 } }
        : { status: 400, body: { error: { message: 'Error validating access token: Session has expired', type: 'OAuthException', code: 190 } } };
    const created = await order().expect(201);
    const saved = await t.prisma.order.findUniqueOrThrow({ where: { id: created.body.number } });

    await graph.waitFor(saved.metaEventId, 1);
    const alert = await until(
      () => admin.get('/admin/alerts').then((res) => (res.body as { code: string; message: string; section: string }[]).find((item) => item.code === 'META_CAPI_FAILED')),
      (item) => item !== undefined,
    );
    expect(alert).toMatchObject({ section: 'settings.meta', message: expect.stringContaining('tokeni notoʻgʻri') });
    expect((await admin.get('/admin/meta/capi').expect(200)).body.status).toMatchObject({ state: 'FAILING', kind: 'TOKEN' });
    // Navbat qayta urinmoqda
    await graph.waitFor(saved.metaEventId, 2);

    tokenFixed = true;
    await until(() => t.prisma.order.findUniqueOrThrow({ where: { id: saved.id } }), (row) => row.metaCapiSentAt !== null, 15_000);
    // Holat (markSuccess) metaCapiSentAt'dan keyin yoziladi
    await until(() => admin.get('/admin/meta/capi').then((res) => res.body.status.state as string), (state) => state === 'OK');
  });

  it('server qayta ishga tushsa → navbatdagi hodisa yo‘qolmaydi', async () => {
    graph.reply = () => ({ status: 503, body: { error: { message: 'down', code: 2 } } });
    const created = await order().expect(201);
    const saved = await t.prisma.order.findUniqueOrThrow({ where: { id: created.body.number } });
    await graph.waitFor(saved.metaEventId, 1);

    // Ilova to'xtaydi (hodisa qayta urinish kutmoqda), Meta tiklanadi, ilova qayta ishga tushadi
    await t.app.close();
    graph.reply = () => ({ status: 200, body: { events_received: 1 } });
    t = await createTestApp();
    await until(() => t.prisma.order.findUniqueOrThrow({ where: { id: saved.id } }), (row) => row.metaCapiSentAt !== null, 15_000);
    expect(graph.events(saved.metaEventId).length).toBeGreaterThanOrEqual(2);
    const administrator = await createAdmin(t.prisma);
    admin = await loginAgent(t.server, administrator.login, administrator.password);
  });

  it('loglarda telefon va token yo‘q', () => {
    expect(logs.length).toBeGreaterThan(0);
    const text = logs.join('\n');
    expect(text).not.toContain(TOKEN);
    expect(text).not.toMatch(/\+?998\d{9}/);
    for (const phone of phones) expect(text).not.toContain(phone);
    expect(text).toContain('yuborilmadi');
  });
});

describe('Brauzer hodisalari (POST /track/meta)', () => {
  const track = (body: Record<string, unknown>, headers: Record<string, string> = {}) =>
    request(t.server).post('/track/meta').set('User-Agent', UA).set('X-Forwarded-For', '203.0.113.50').set(headers).send(body);

  it('Pixel bilan bir xil eventId → server nusxasi: IP, user agent, cookie’dagi fbp, fbclid → fbc', async () => {
    const res = await track(
      { event: 'AddToCart', eventId: 'atc-1234567890', sourceUrl: 'http://localhost:3000/uz/p/capi-1', contentIds: [String(productA.id)], value: 150_000, numItems: 1, fbclid: 'IwAR9xyzClick' },
      { Cookie: '_fbp=fb.1.1764000000000.3333333333' },
    ).expect(202);
    expect(res.body).toEqual({ accepted: true });
    const [event] = await graph.waitFor('atc-1234567890');
    expect(event).toMatchObject({ event_name: 'AddToCart', action_source: 'website', event_source_url: 'http://localhost:3000/uz/p/capi-1' });
    expect(event.custom_data).toMatchObject({ content_ids: [String(productA.id)], value: 150_000, currency: 'UZS', num_items: 1 });
    expect(event.user_data).toMatchObject({ client_ip_address: '203.0.113.50', client_user_agent: UA, fbp: 'fb.1.1764000000000.3333333333', fbc: expect.stringMatching(/^fb\.1\.\d{13}\.IwAR9xyzClick$/) });
    expect(event.event_time).toBeLessThanOrEqual(Math.floor(Date.now() / 1000));
  });

  it('bot, begona sahifa, Purchase va noto‘g‘ri eventId — yuborilmaydi', async () => {
    expect((await track({ event: 'PageView', eventId: 'pv-bot-123456', sourceUrl: 'http://localhost:3000/' }, { 'User-Agent': 'facebookexternalhit/1.1' }).expect(202)).body).toEqual({ accepted: false, reason: 'bot' });
    expect((await track({ event: 'PageView', eventId: 'pv-foreign-1234', sourceUrl: 'https://evil.example/' }).expect(202)).body).toEqual({ accepted: false, reason: 'foreign_url' });
    expect((await track({ event: 'Purchase', eventId: 'purchase-123456', sourceUrl: 'http://localhost:3000/' }).expect(400)).body.fields[0].field).toBe('event');
    expect((await track({ event: 'PageView', eventId: 'x', sourceUrl: 'http://localhost:3000/' }).expect(400)).body.fields[0].field).toBe('eventId');
    await sleep(500);
    expect(graph.events('pv-bot-123456')).toHaveLength(0);
    expect(graph.events('pv-foreign-1234')).toHaveLength(0);
  });

  it('admin: holat sahifasi faqat Administrator uchun; holat Redis’da', async () => {
    const menejer = await createAdmin(t.prisma, { role: 'MANAGER' });
    const agent = await loginAgent(t.server, menejer.login, menejer.password);
    await agent.get('/admin/meta/capi').expect(403);
    await request(t.server).get('/admin/meta/capi').expect(401);
    const body = (await admin.get('/admin/meta/capi').expect(200)).body;
    expect(body).toMatchObject({ configured: true, status: { state: 'OK' }, queue: expect.objectContaining({ failed: expect.any(Number) }) });
    expect(JSON.parse((await redis.get(META_CAPI_STATUS_KEY))!)).toMatchObject({ state: 'OK' });
  });
});

describe('Eski versiya saqlagan holat', () => {
  it('QA m2-rv-r1 (review): xato matni oddiy apostrof bilan («Meta\'ga ulanib bo\'lmadi») — ogohlantirishda va Meta kartasida ʻ / ʼ bilan', async () => {
    const before = await redis.get(META_CAPI_STATUS_KEY);
    await redis.set(META_CAPI_STATUS_KEY, JSON.stringify({ state: 'FAILING', kind: 'TEMPORARY', message: "Meta'ga ulanib bo'lmadi: fetch failed", since: new Date().toISOString(), lastSuccessAt: null }));
    try {
      const alerts = (await admin.get('/admin/alerts').expect(200)).body as { code: string; message: string }[];
      const alert = alerts.find((item) => item.code === 'META_CAPI_FAILED');
      expect(alert?.message).toContain('Xato: Metaʼga ulanib boʻlmadi: fetch failed');
      expect(alert?.message).not.toContain("'");
      expect((await admin.get('/admin/meta/capi').expect(200)).body.status).toMatchObject({ state: 'FAILING', message: 'Metaʼga ulanib boʻlmadi: fetch failed' });
    } finally {
      if (before) await redis.set(META_CAPI_STATUS_KEY, before);
      else await redis.del(META_CAPI_STATUS_KEY);
    }
  });
});
