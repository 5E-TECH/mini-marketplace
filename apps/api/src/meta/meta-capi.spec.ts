import { createHash } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { ConfigService } from '@nestjs/config';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Env } from '../config/env.js';
import { browserEvent, cleanBrowserId, eventTime, fbcFromClick, metaPhone, purchaseEvent, splitName } from './meta-event.js';
import { MetaCapiClient } from './meta-capi.client.js';
import { GraphHttpService, MetaGraphError, safeMessage } from './meta-graph.http.js';

const sha = (value: string) => createHash('sha256').update(value).digest('hex');
/** SDK hash oxiriga o'z belgisini qo'shadi (Meta uni «SDK'da normallashtirilgan» deb biladi) */
const hashed = (value: string) => expect.stringMatching(new RegExp(`^${sha(value)}(\\.[A-Za-z0-9]+)?$`));

const TOKEN = 'EAAGtesttoken0123456789abcdefABCDEF';

const purchase = (overrides: Partial<Parameters<typeof purchaseEvent>[0]> = {}) =>
  purchaseEvent(
    {
      orderId: 1048,
      eventId: '0b8e3d6c-2f1a-4c5e-9d7b-1a2b3c4d5e6f',
      createdAt: new Date('2026-12-07T09:15:00.000Z'),
      total: 332_000,
      items: [
        { productId: 1, quantity: 2, unitPrice: 151_000 },
        { productId: null, quantity: 1, unitPrice: 30_000 },
      ],
      phone: '+998901234567',
      name: 'Dilnoza Rahimova',
      sourceUrl: 'https://nafis.uz/uz/checkout',
      visitor: { ip: '203.0.113.7', userAgent: 'Mozilla/5.0 (iPhone)', fbp: 'fb.1.1764000000000.1234567890', fbc: 'fb.1.1764000000000.IwAR2abc' },
      ...overrides,
    },
    new Date('2026-12-07T10:00:00.000Z'),
  ).normalize() as Record<string, any>;

describe('Meta hodisasi (META-03)', () => {
  it('TC3: telefon 998XXXXXXXXX ko‘rinishiga keltiriladi', () => {
    expect(metaPhone('901234567')).toBe('998901234567');
    expect(metaPhone('+998 90 123-45-67')).toBe('998901234567');
    expect(metaPhone('998901234567')).toBe('998901234567');
    expect(metaPhone('12')).toBeUndefined();
  });

  it('TC3: telefon, ism, familiya, mamlakat — SHA-256; ochiq ko‘rinishda yo‘q', () => {
    const event = purchase({ phone: '+998901234567' });
    expect(event.user_data.ph).toEqual([hashed('998901234567')]);
    expect(event.user_data.fn).toEqual([hashed('dilnoza')]);
    expect(event.user_data.ln).toEqual([hashed('rahimova')]);
    expect(event.user_data.country).toEqual([hashed('uz')]);
    const text = JSON.stringify(event);
    expect(text).not.toContain('901234567');
    expect(text).not.toMatch(/dilnoza|rahimova/i);
  });

  it('TC4: fbp, fbc, IP va user agent — ochiq (Meta talabi), hodisa bilan', () => {
    const event = purchase();
    expect(event.user_data).toMatchObject({
      client_ip_address: '203.0.113.7',
      client_user_agent: 'Mozilla/5.0 (iPhone)',
      fbp: 'fb.1.1764000000000.1234567890',
      fbc: 'fb.1.1764000000000.IwAR2abc',
    });
  });

  it('TC4: fbclid → fbc = fb.1.<ms>.<fbclid>; noto‘g‘ri qiymat — yuborilmaydi', () => {
    const seen = new Date('2026-12-07T09:00:00.000Z');
    expect(fbcFromClick('IwAR2abcDEF_123-x', seen)).toBe(`fb.1.${seen.getTime()}.IwAR2abcDEF_123-x`);
    expect(fbcFromClick('a b', seen)).toBeUndefined();
    expect(fbcFromClick(null, seen)).toBeUndefined();
    expect(cleanBrowserId('fb.1.1764000000000.1234567890')).toBe('fb.1.1764000000000.1234567890');
    expect(cleanBrowserId(' fb.1.1764000000000.IwAR-x_y ')).toBe('fb.1.1764000000000.IwAR-x_y');
    expect(cleanBrowserId('<script>')).toBeUndefined();
    expect(cleanBrowserId(42)).toBeUndefined();
  });

  it('TC6: event_time — buyurtma vaqti (soniya); kelajakdagi vaqt hozirgiga tushiriladi', () => {
    expect(purchase().event_time).toBe(Date.parse('2026-12-07T09:15:00.000Z') / 1000);
    const now = new Date('2026-12-07T10:00:00.000Z');
    expect(eventTime(new Date('2026-12-07T10:05:00.000Z'), now)).toBe(now.getTime() / 1000);
    expect(purchase({ createdAt: new Date('2026-12-08T00:00:00.000Z') }).event_time).toBe(now.getTime() / 1000);
  });

  it('Purchase: Pixel bilan bir xil event_id, qiymat, content_ids (katalog ID si), order_id', () => {
    const event = purchase();
    expect(event).toMatchObject({ event_name: 'Purchase', event_id: '0b8e3d6c-2f1a-4c5e-9d7b-1a2b3c4d5e6f', action_source: 'website', event_source_url: 'https://nafis.uz/uz/checkout' });
    expect(event.custom_data).toMatchObject({ value: 332_000, currency: 'UZS', content_type: 'product', content_ids: ['1'], num_items: 3, order_id: '1048' });
    expect(event.custom_data.contents).toEqual([{ id: '1', quantity: 2, item_price: 151_000 }]);
  });

  it('ism bitta so‘z — faqat ism; brauzer hodisasi shaxsiy ma’lumotsiz', () => {
    expect(splitName('  Dilnoza  ')).toEqual({ first: 'Dilnoza', last: null });
    expect(splitName('Ali Vali o‘g‘li')).toEqual({ first: 'Ali', last: 'Vali o‘g‘li' });
    const event = browserEvent({ name: 'AddToCart', eventId: 'evt-12345678', time: 1_796_637_600, sourceUrl: 'https://nafis.uz/uz/p/x', visitor: { ip: '203.0.113.7', userAgent: 'Mozilla/5.0' }, contentIds: ['7'], value: 189_000 }).normalize() as Record<string, any>;
    expect(event).toMatchObject({ event_name: 'AddToCart', event_id: 'evt-12345678', event_time: 1_796_637_600, custom_data: { content_ids: ['7'], value: 189_000, currency: 'UZS' } });
    expect(event.user_data.ph).toBeUndefined();
  });
});

describe('Graph so‘rovi (SDK + o‘z HTTP xizmatimiz)', () => {
  let server: Server;
  let base: string;
  const requests: { url: string; body: Record<string, any> }[] = [];
  let reply: (res: ServerResponse) => void = (res) => res.end(JSON.stringify({ events_received: 1, fbtrace_id: 'AbC123' }));

  beforeAll(async () => {
    server = createServer((req: IncomingMessage, res) => {
      let raw = '';
      req.on('data', (chunk: Buffer) => (raw += chunk.toString()));
      req.on('end', () => {
        requests.push({ url: req.url ?? '', body: JSON.parse(raw || '{}') as Record<string, any> });
        res.setHeader('content-type', 'application/json');
        reply(res);
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(
    () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  );

  const client = () => new MetaCapiClient({ get: () => base } as unknown as ConfigService<Env, true>);
  const event = () =>
    purchaseEvent({
      orderId: 1,
      eventId: 'evt-00000001',
      createdAt: new Date(),
      total: 100_000,
      items: [{ productId: 3, quantity: 1, unitPrice: 100_000 }],
      phone: '+998901234567',
      name: 'Test',
      sourceUrl: 'https://nafis.uz/',
      visitor: {},
    });

  it('rasmiy SDK so‘rovi: /v<versiya>/<pixel>/events, hodisalar va token; bo‘sh maydonlar yuborilmaydi', async () => {
    reply = (res) => res.end(JSON.stringify({ events_received: 1, fbtrace_id: 'AbC123' }));
    const listeners = process.listenerCount('uncaughtException');
    const result = await client().send('123456789012345', TOKEN, [event()], 'TEST12345');
    expect(result).toEqual({ eventsReceived: 1, traceId: 'AbC123' });
    const last = requests.at(-1)!;
    expect(last.url).toMatch(/^\/v\d+\.\d+\/123456789012345\/events$/);
    expect(last.body.access_token).toBe(TOKEN);
    expect(last.body.test_event_code).toBe('TEST12345');
    expect(last.body.data).toHaveLength(1);
    expect(last.body.data[0]).toMatchObject({ event_name: 'Purchase', event_id: 'evt-00000001' });
    expect(Object.keys(last.body).sort()).toEqual(['access_token', 'data', 'test_event_code']);
    // SDK'ning CrashReporter'i yoqilmadi — process'ga begona uncaughtException tinglovchisi qo'shilmaydi
    expect(process.listenerCount('uncaughtException')).toBe(listeners);
  });

  it('xato turlari: 5xx/429 — vaqtincha, 190 — token, 400 — so‘rov; xato matnida token yo‘q', async () => {
    const cases: [number, unknown, string][] = [
      [503, { error: { message: 'Service unavailable', code: 2 } }, 'TEMPORARY'],
      [429, { error: { message: 'Too many calls', code: 4 } }, 'TEMPORARY'],
      [400, { error: { message: `Invalid OAuth access token - Cannot parse access token ${TOKEN}`, code: 190, type: 'OAuthException' } }, 'TOKEN'],
      [400, { error: { message: 'Invalid parameter', code: 100 } }, 'REQUEST'],
      [500, 'not json', 'TEMPORARY'],
    ];
    for (const [status, body, kind] of cases) {
      reply = (res) => {
        res.statusCode = status;
        res.end(typeof body === 'string' ? body : JSON.stringify(body));
      };
      const error = await client().send('123456789012345', TOKEN, [event()]).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(MetaGraphError);
      expect((error as MetaGraphError).kind).toBe(kind);
      expect((error as MetaGraphError).status).toBe(status);
      expect((error as Error).message).not.toContain(TOKEN);
    }
  });

  it('timeout va ulanib bo‘lmasa — vaqtincha xato (qayta uriniladi)', async () => {
    reply = () => undefined; // javob bermaydi
    const slow = new GraphHttpService(base, 200);
    const timeout = await slow.executeRequest(`https://graph.facebook.com/v27.0/1/events`, 'POST', {}, { access_token: TOKEN }).catch((e: unknown) => e);
    expect(timeout).toMatchObject({ kind: 'TEMPORARY', message: expect.stringContaining('javob bermadi') });
    const closed = new GraphHttpService('http://127.0.0.1:1', 1_000);
    const refused = await closed.executeRequest(`https://graph.facebook.com/v27.0/1/events`, 'POST', {}, { access_token: TOKEN }).catch((e: unknown) => e);
    expect(refused).toMatchObject({ kind: 'TEMPORARY' });
    expect((refused as Error).message).not.toContain(TOKEN);
  });

  it('safeMessage: token va telefon yashiriladi', () => {
    const text = safeMessage(`GET /?access_token=${TOKEN}&x=1 phone +998901234567 ${TOKEN}`);
    expect(text).not.toContain(TOKEN);
    expect(text).not.toContain('901234567');
    expect(text).toContain('access_token=***');
  });
});
