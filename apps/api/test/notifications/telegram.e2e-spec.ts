import { getQueueToken } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import request from 'supertest';
import type { Prisma } from '../../src/generated/prisma/client.js';
import { UndeliveredMessagesService } from '../../src/notifications/undelivered.service.js';
import { ORDERS_QUEUE } from '../../src/orders/orders.constants.js';
import { truncateAllTables } from '../../src/prisma/seed/seed.js';
import { telegramError } from '../../src/telegram/telegram.errors.js';
import { TELEGRAM_QUEUE } from '../../src/telegram/telegram.queue.js';
import { TELEGRAM_STATUS_SETTING } from '../../src/telegram/telegram.service.js';
import { clearRateLimits, createAdmin, createTestApp, loginAgent, type TestApp } from '../support/app.js';

/**
 * BE-11: Telegram bot va bildirishnomalar — sozlamalar, test xabar, yangi buyurtma, «qoldiq kam»,
 * parol tiklash kodi, Telegram xatolarida xabar yo'qolmasligi.
 * Telegram Bot API soxta (FakeTelegram), qolgan hamma narsa — token shifri, navbat, qayta urinish, holat — haqiqiy.
 */
let t: TestApp;
let redis: Redis;
let admin: ReturnType<typeof request.agent>;
let manager: ReturnType<typeof request.agent>;
let categoryId: number;

const GROUP = '-1005556667778';
/** Soxta, faqat ko'rinishi BotFather tokeniga o'xshaydi */
const TOKEN = '987654321:AAE2eTelegramTokenOnlyForTests_xyzXYZ';
const SETTINGS = '/admin/settings/telegram';

let counter = 0;
async function product(data: Record<string, unknown> = {}) {
  const n = ++counter;
  return t.prisma.product.create({ data: { sku: `TG-${n}`, slug: `telegram-${n}`, nameUz: `Telegram mahsulot ${n}`, price: 239_000, stock: 50, categoryId, status: 'PUBLISHED', ...data } });
}

let ip = 0;
const nextIp = () => `10.40.${Math.floor(++ip / 250)}.${ip % 250}`;
async function order(body: Record<string, unknown>) {
  const res = await request(t.server)
    .post('/orders')
    .set('X-Forwarded-For', nextIp())
    .send({ customerName: 'Dilnoza', phone: `94${String(1_000_000 + ip).slice(-7)}`, ...body })
    .expect(201);
  return res.body as { number: number };
}

async function setStatus(id: number, status: string, extra: Record<string, unknown> = {}) {
  const { version } = await t.prisma.order.findUniqueOrThrow({ where: { id }, select: { version: true } });
  await manager.patch(`/admin/orders/${id}`).send({ version, status, ...extra }).expect(200);
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const messagesWith = (text: string) => t.telegram.messages.filter((message) => message.text.includes(text));
/** «Qoldiq kam» xabarlari shu artikul bilan (buyurtma xabarida ham artikul bor — ular sanalmaydi) */
const lowStockAlerts = (sku: string) => messagesWith('Qoldiq kam').filter((message) => message.text.includes(`(${sku})`));

async function waitUntil<T>(read: () => Promise<T>, done: (value: T) => boolean, timeoutMs = 5_000): Promise<T> {
  const started = Date.now();
  for (;;) {
    const value = await read();
    if (done(value)) return value;
    if (Date.now() - started > timeoutMs) throw new Error(`Kutilgan holat ${timeoutMs} ms ichida bo'lmadi: ${JSON.stringify(value)}`);
    await sleep(100);
  }
}
const telegramStatus = async () =>
  (await admin.get(SETTINGS).expect(200)).body.status as { state: string; lastSuccessAt: string | null; error: { kind: string; message: string; note: string } | null };
/**
 * Soxta Telegram xabarni ishchi uni «yuborildi» deb belgilashidan oldin oladi: holat (recordSuccess) va
 * `telegramSentAt` undan keyin, asinxron yoziladi — shuning uchun ular kutiladi, darhol tekshirilmaydi.
 */
const telegramSentAt = (id: number) => t.prisma.order.findUniqueOrThrow({ where: { id }, select: { telegramSentAt: true } }).then((row) => row.telegramSentAt);
const failedJobs = (queue: string) => t.app.get<Queue>(getQueueToken(queue)).getJobs(['failed']);
/** Oldingi testlardan qolgan yiqilgan vazifalar (qayta yuboriladigan to'plamga aralashmasin) */
const clearFailed = async () => {
  for (const name of [ORDERS_QUEUE, TELEGRAM_QUEUE]) await t.app.get<Queue>(getQueueToken(name)).clean(0, 1_000, 'failed');
};
type Alert = { code: string; message: string; selfHealing?: boolean };
const alertsFor = async (agent: ReturnType<typeof request.agent>) => (await agent.get('/admin/alerts').expect(200)).body as Alert[];
const delivery = async () => ((await manager.get('/admin/alerts/telegram').expect(200)).body as { newOrders: string }).newOrders;
/** Uzilish shuncha vaqtdan beri davom etayotgandek (vaqtinchalik xato ogohlantirishi 5 daqiqadan keyin chiqadi) */
async function failingFor(ms: number) {
  const row = await t.prisma.setting.findUniqueOrThrow({ where: { key: 'telegramStatus' } });
  const value = { ...(row.value as Record<string, string | number | null>), failingSince: new Date(Date.now() - ms).toISOString() };
  await t.prisma.setting.update({ where: { key: 'telegramStatus' }, data: { value } });
}

beforeAll(async () => {
  t = await createTestApp();
  await truncateAllTables(t.prisma);
  redis = new Redis(process.env.REDIS_URL!);
  categoryId = (await t.prisma.category.create({ data: { slug: 'telegram-kat', nameUz: 'Kiyim' } })).id;
  await t.prisma.setting.create({ data: { key: 'inventory', value: { lowStockThreshold: 3 } } });
  const administrator = await createAdmin(t.prisma);
  const menejer = await createAdmin(t.prisma, { role: 'MANAGER' });
  admin = await loginAgent(t.server, administrator.login, administrator.password);
  manager = await loginAgent(t.server, menejer.login, menejer.password);
});

beforeEach(async () => {
  await clearRateLimits(redis);
});

afterAll(async () => {
  await redis?.quit();
  await t?.app.close();
});

describe('Rollar', () => {
  it('sozlamalar: tokensiz 401, Menejer 403, Administrator 200; ogohlantirishlar — Menejer ham ko‘radi', async () => {
    await request(t.server).get(SETTINGS).expect(401);
    await request(t.server).patch(SETTINGS).send({ notifyNewOrder: true }).expect(401);
    await request(t.server).post(`${SETTINGS}/test`).send({}).expect(401);
    await manager.get(SETTINGS).expect(403);
    await manager.patch(SETTINGS).send({ notifyNewOrder: false }).expect(403);
    await manager.post(`${SETTINGS}/test`).send({}).expect(403);
    await admin.get(SETTINGS).expect(200);

    await request(t.server).get('/admin/alerts').expect(401);
    await manager.get('/admin/alerts').expect(200);
    await admin.get('/admin/alerts').expect(200);
  });
});

describe('Sozlash va «Test xabar yuborish» (TC5)', () => {
  it('noto‘g‘ri kiritma → 400, qaysi maydon ekani bilan', async () => {
    const token = await admin.patch(SETTINGS).send({ botToken: 'abc' }).expect(400);
    expect(token.body.fields).toEqual([{ field: 'botToken', message: expect.stringContaining('BotFather') }]);
    const chat = await admin.patch(SETTINGS).send({ chatId: 'bizning guruh' }).expect(400);
    expect(chat.body.fields[0]).toMatchObject({ field: 'chatId', message: expect.stringContaining('-100') });
    await admin.patch(SETTINGS).send({}).expect(400);
    expect((await admin.patch(SETTINGS).send({ webhook: 'x' }).expect(400)).body.fields).toContainEqual({ field: 'webhook', message: 'Bunday maydon yoʻq' });
    expect((await admin.patch(SETTINGS).send({ notifyNewOrder: 'ha' }).expect(400)).body.fields[0].field).toBe('notifyNewOrder');
  });

  it('guruh ulanmagan — ogohlantirish; test xabar uchun guruh so‘raladi', async () => {
    expect((await manager.get('/admin/alerts').expect(200)).body).toEqual([expect.objectContaining({ code: 'TELEGRAM_NOT_CONFIGURED', level: 'warning' })]);
    const res = await admin.post(`${SETTINGS}/test`).send({}).expect(400);
    expect(res.body.fields).toEqual([{ field: 'chatId', message: 'Guruh chat IDʼsini kiriting' }]);
  });

  it('token va guruh saqlanadi: token bazada shifrlangan, javobda va jurnalda yo‘q', async () => {
    const res = await admin.patch(SETTINGS).send({ botToken: TOKEN, chatId: GROUP }).expect(200);
    expect(res.body).toMatchObject({ botToken: { set: true, hint: `…${TOKEN.slice(-4)}`, source: 'settings' }, chatId: GROUP, notifyNewOrder: true, notifyLowStock: true, lowStockThreshold: 3 });
    expect(JSON.stringify(res.body)).not.toContain(TOKEN);

    const stored = await t.prisma.setting.findUniqueOrThrow({ where: { key: 'telegram' } });
    expect(JSON.stringify(stored.value)).not.toContain(TOKEN.split(':')[1]);
    expect(stored.value).toMatchObject({ chatId: GROUP, botTokenEnc: expect.stringMatching(/^v1\./) });

    const audit = await t.prisma.auditLog.findFirstOrThrow({ where: { action: 'setting.telegram' }, orderBy: { id: 'desc' } });
    expect(JSON.stringify(audit.changes)).not.toContain(TOKEN.split(':')[1]);
    expect(audit.changes).toMatchObject({ botToken: { new: '[yashirilgan]' }, chatId: { old: null, new: GROUP } });
    expect((await manager.get('/admin/alerts').expect(200)).body).toEqual([]);
  });

  it('TC5: test xabar → guruhda chiqadi (saqlangan token bilan); bot va guruh nomi saqlanadi', async () => {
    const res = await admin.post(`${SETTINGS}/test`).send({}).expect(200);
    expect(res.body).toEqual({ ok: true, bot: { username: 'nafis_test_bot' }, chat: { id: GROUP, title: 'Test guruh', type: 'supergroup' } });
    const message = await t.telegram.waitFor(GROUP);
    expect(message).toMatchObject({ token: TOKEN, text: expect.stringContaining('Tarvuz market: test xabar') });
    expect((await admin.get(SETTINGS).expect(200)).body).toMatchObject({ botUsername: 'nafis_test_bot', chatTitle: 'Test guruh', status: { state: 'OK', error: null } });
  });

  it('TC5: noto‘g‘ri token → adminda tushunarli xato (botToken maydoni); saqlangan sozlama buzilmaydi', async () => {
    const wrong = '123123123:AAwrongTokenForTests_000000000000000';
    t.telegram.invalidTokens.add(wrong);
    const res = await admin.post(`${SETTINGS}/test`).send({ botToken: wrong }).expect(400);
    expect(res.body).toMatchObject({
      code: 'TELEGRAM_REJECTED',
      message: 'Bot tokeni notoʻgʻri yoki bekor qilingan. BotFatherʼdan olingan tokenni tekshiring',
      fields: [{ field: 'botToken', message: expect.stringContaining('notoʻgʻri') }],
      details: { kind: 'UNAUTHORIZED' },
    });
    expect((await telegramStatus()).state).toBe('OK');
  });

  it('guruh topilmadi → chatId maydoni; Telegram javob bermasa → 502', async () => {
    t.telegram.missingChats.add('-1000000000001');
    const missing = await admin.post(`${SETTINGS}/test`).send({ chatId: '-1000000000001' }).expect(400);
    expect(missing.body.fields).toEqual([{ field: 'chatId', message: 'Guruh topilmadi: chat ID notoʻgʻri yoki bot guruhga qoʻshilmagan' }]);

    t.telegram.failNext = 1;
    const down = await admin.post(`${SETTINGS}/test`).send({}).expect(502);
    expect(down.body).toMatchObject({ code: 'TELEGRAM_UNAVAILABLE', details: { kind: 'NETWORK' } });
  });
});

describe('Yangi buyurtma xabari (TC1–TC3)', () => {
  it('TC1: buyurtma → 10 soniya ichida guruhda; summa va telefon to‘g‘ri, telefon bosiladigan ko‘rinishda; C: ismdagi <b> va _ buzmaydi', async () => {
    const item = await product({ sku: 'NF-TC1' });
    const started = Date.now();
    const { number } = await order({
      customerName: 'Aziz <b>Karimov</b>_',
      phone: '90 123 45 67',
      deliveryMethod: 'COURIER',
      address: 'Chilonzor 9',
      items: [{ productId: item.id, quantity: 2 }],
    });
    const message = await t.telegram.waitFor(GROUP, 10_000, (text) => text.includes(`#${number}`));
    expect(Date.now() - started).toBeLessThan(10_000);
    expect(message.token).toBe(TOKEN);
    const lines = message.text.split('\n');
    expect(lines).toContain('Mijoz: Aziz <b>Karimov</b>_');
    // Xalqaro ko'rinishda alohida qatorda — Telegram uni bosiladigan raqam qiladi
    expect(lines).toContain('Telefon: +998901234567');
    expect(lines).toContain(`• ${item.nameUz} (NF-TC1) × 2 — 478 000 soʻm`);
    expect(lines).toContain('Jami: 478 000 soʻm');
    expect(lines).toContain('Yetkazish: Kuryer — Chilonzor 9');
    await waitUntil(() => telegramSentAt(number), (value) => value !== null);
  });

  it('TC3: buyurtma sahifasidan, utm instagram → «Manba: Buyurtma sahifasi · instagram»', async () => {
    const item = await product();
    const { number } = await order({ source: 'ORDER_PAGE', utm: { source: 'instagram' }, items: [{ productId: item.id, quantity: 1 }] });
    const message = await t.telegram.waitFor(GROUP, 10_000, (text) => text.includes(`#${number}`));
    expect(message.text.split('\n')[1]).toBe('Manba: Buyurtma sahifasi · instagram');
  });
});

describe('«Qoldiq kam» xabari (TC4)', () => {
  it('3 tadan kam bo‘lganda → bitta xabar; keyingi buyurtmada takrorlanmaydi; to‘ldirilgach yana keladi', async () => {
    const item = await product({ sku: 'NF-LOW', stock: 5 });
    const first = await order({ items: [{ productId: item.id, quantity: 3 }] });
    await setStatus(first.number, 'CONFIRMED');
    const alert = await t.telegram.waitFor(GROUP, 5_000, (text) => text.includes('Qoldiq kam') && text.includes('NF-LOW'));
    expect(alert.text).toContain(`(NF-LOW) — 2 dona`);
    expect(alert.text).toContain(`Chegara: 3 tadan kam · #${first.number} tasdiqlandi`);

    const second = await order({ items: [{ productId: item.id, quantity: 1 }] });
    await setStatus(second.number, 'CONFIRMED');
    await sleep(1_500);
    expect(lowStockAlerts('NF-LOW')).toHaveLength(1);
    expect((await t.prisma.product.findUniqueOrThrow({ where: { id: item.id } })).stock).toBe(1);

    // Bekor qilinib qoldiq qaytdi (5) — belgi tozalanadi
    await setStatus(first.number, 'CANCELLED', { cancelReason: 'Mijoz fikridan qaytdi' });
    await setStatus(second.number, 'CANCELLED', { cancelReason: 'Mijoz fikridan qaytdi' });
    expect(await t.prisma.product.findUniqueOrThrow({ where: { id: item.id } })).toMatchObject({ stock: 5, lowStockNotifiedAt: null });

    const third = await order({ items: [{ productId: item.id, quantity: 5 }] });
    await setStatus(third.number, 'CONFIRMED');
    const again = await t.telegram.waitFor(GROUP, 5_000, (text) => text.includes('Qoldiq kam') && text.includes('(NF-LOW) — tugadi'));
    expect(again.text).toContain(`#${third.number} tasdiqlandi`);
    expect(lowStockAlerts('NF-LOW')).toHaveLength(2);
  });

  it('qo‘lda kamaytirilsa ham keladi; «Buyurtma asosida» mahsulot uchun kelmaydi', async () => {
    const item = await product({ sku: 'NF-HAND', stock: 10 });
    await admin.patch(`/admin/products/${item.id}`).send({ version: item.version, stock: 2 }).expect(200);
    const message = await t.telegram.waitFor(GROUP, 5_000, (text) => text.includes('Qoldiq kam') && text.includes('(NF-HAND)'));
    expect(message.text).toContain("(NF-HAND) — 2 dona");
    expect(message.text).toContain('qoldiq qoʻlda oʻzgartirildi');

    const custom = await product({ sku: 'NF-MTO', stock: 3, isMadeToOrder: true });
    const placed = await order({ items: [{ productId: custom.id, quantity: 2 }] });
    await setStatus(placed.number, 'CONFIRMED');
    await sleep(1_500);
    expect(lowStockAlerts('NF-MTO')).toHaveLength(0);
  });
});

describe('TC6: parol tiklash kodi', () => {
  it('faqat o‘sha adminning shaxsiy chatiga — guruhga ham, boshqa adminga ham emas', async () => {
    const owner = await createAdmin(t.prisma, { telegramChatId: '5550001' });
    await createAdmin(t.prisma, { telegramChatId: '5550002' });
    const before = t.telegram.messages.length;
    await request(t.server).post('/admin/auth/password-reset/request').send({ login: owner.login }).expect(200);
    const message = await t.telegram.waitFor('5550001');
    const code = /(\d{6})/.exec(message.text)![1]!;
    const withCode = t.telegram.messages.slice(before).filter((item) => item.text.includes(code));
    expect(withCode.map((item) => item.chatId)).toEqual(['5550001']);
  });
});

describe('Chekka holatlar', () => {
  it('bildirishnoma o‘chirilgan → xabar ketmaydi (yangi buyurtma ham, «qoldiq kam» ham)', async () => {
    await admin.patch(SETTINGS).send({ notifyNewOrder: false, notifyLowStock: false }).expect(200);
    const item = await product({ sku: 'NF-OFF', stock: 3 });
    const placed = await order({ items: [{ productId: item.id, quantity: 1 }] });
    await setStatus(placed.number, 'CONFIRMED');
    await sleep(1_500);
    expect(messagesWith(`#${placed.number}`)).toHaveLength(0);
    expect(lowStockAlerts('NF-OFF')).toHaveLength(0);
    expect((await t.prisma.product.findUniqueOrThrow({ where: { id: item.id } })).lowStockNotifiedAt).toBeNull();
    await admin.patch(SETTINGS).send({ notifyNewOrder: true, notifyLowStock: true }).expect(200);
  });

  it('Telegram 429 → kutib qayta yuboradi (Telegram aytgan vaqtdan keyin)', async () => {
    t.telegram.errors.push(telegramError(429, { description: 'Too Many Requests: retry after 1', parameters: { retry_after: 1 } }));
    const item = await product();
    const started = Date.now();
    const { number } = await order({ items: [{ productId: item.id, quantity: 1 }] });
    await t.telegram.waitFor(GROUP, 15_000, (text) => text.includes(`#${number}`));
    expect(Date.now() - started).toBeGreaterThanOrEqual(1_900);
    expect(messagesWith(`#${number}`)).toHaveLength(1);
    // 429 holatni FAILING qilgan; muvaffaqiyatli yuborishdan keyin OK bo'ladi
    await waitUntil(telegramStatus, (value) => value.state === 'OK');
  });

  it('bot guruhdan chiqarilsa → adminda ogohlantirish, buyurtma saqlanadi; bot qaytarilgach yuborilmagan xabarlar guruhga keladi', async () => {
    t.telegram.kickedFrom.add(GROUP);
    const item = await product({ sku: 'NF-KICK', stock: 3 });
    const { number } = await order({ items: [{ productId: item.id, quantity: 1 }] });

    // Aynan shu xato kutiladi — oldingi testdan qolgan boshqa FAILING emas
    const status = await waitUntil(telegramStatus, (value) => value.state === 'FAILING' && value.error?.kind === 'BOT_REMOVED');
    expect(status.error).toMatchObject({ kind: 'BOT_REMOVED', message: 'Bot guruhdan chiqarilgan. Botni guruhga qayta qoʻshing' });
    const alerts = (await manager.get('/admin/alerts').expect(200)).body;
    expect(alerts).toEqual([expect.objectContaining({ code: 'TELEGRAM_BOT_REMOVED', level: 'error', title: 'Telegram xabarlari yuborilmayapti', section: 'settings.telegram' })]);
    expect(await t.prisma.order.findUniqueOrThrow({ where: { id: number } })).toMatchObject({ status: 'NEW', telegramSentAt: null });
    expect((await manager.get('/admin/orders').query({ q: String(number) }).expect(200)).body.items).toHaveLength(1);
    // Shu paytda «qoldiq kam» ham yiqiladi
    await setStatus(number, 'CONFIRMED');
    await waitUntil(
      () => t.prisma.product.findUniqueOrThrow({ where: { id: item.id } }),
      (value) => value.lowStockNotifiedAt !== null,
    );
    // Bot qaytarilganda faqat navbatda «yiqilgan» (failed) vazifalar qayta yuboriladi — ikkala xabar ham shu holatga
    // yetguncha kutiladi (hali ishlanayotgani tiklanishdan keyin yiqilsa, qayta yuborilmay qolardi)
    await waitUntil(
      async () => ({
        order: (await failedJobs(ORDERS_QUEUE)).some((job) => job?.id === `order-${number}`),
        lowStock: (await failedJobs(TELEGRAM_QUEUE)).some((job) => String(job?.data.text).includes('(NF-KICK)')),
      }),
      (value) => value.order && value.lowStock,
    );
    // Doimiy xato — qayta urinib guruhni (va Telegram'ni) bezovta qilmaydi
    await sleep(1_000);
    expect(messagesWith(`#${number}`)).toHaveLength(0);
    expect(lowStockAlerts('NF-KICK')).toHaveLength(0);

    t.telegram.kickedFrom.delete(GROUP);
    await admin.post(`${SETTINGS}/test`).send({}).expect(200);
    await t.telegram.waitFor(GROUP, 10_000, (text) => text.includes(`#${number}`));
    const resent = await t.telegram.waitFor(GROUP, 10_000, (text) => text.includes('Qoldiq kam') && text.includes('(NF-KICK)'));
    expect(resent.text).toContain('(NF-KICK) — 2 dona');
    await waitUntil(() => telegramSentAt(number), (value) => value !== null);
    expect((await manager.get('/admin/alerts').expect(200)).body).toEqual([]);
  });

  it('guruh supergroup’ga aylangan → yangi ID bilan yuboriladi va sozlamada yangilanadi', async () => {
    const upgraded = '-1005556667779';
    t.telegram.errors.push(telegramError(400, { description: 'Bad Request: group chat was upgraded to a supergroup chat', parameters: { migrate_to_chat_id: Number(upgraded) } }));
    const item = await product();
    const { number } = await order({ items: [{ productId: item.id, quantity: 1 }] });
    await t.telegram.waitFor(upgraded, 10_000, (text) => text.includes(`#${number}`));
    expect((await admin.get(SETTINGS).expect(200)).body).toMatchObject({ chatId: upgraded, status: { state: 'OK' } });
    await admin.patch(SETTINGS).send({ chatId: GROUP }).expect(200);
  });

  it('m4-rv-01: Telegram uzoq cheklasa (429) — ogohlantirish haqiqatni aytadi; Telegram qaytgach buyurtma hech kim bosmasdan yetib boradi', async () => {
    const recovery = t.app.get(UndeliveredMessagesService);
    // Telegram bir daqiqa kutishni so'raydi — buyurtma xabari navbatda keyingi urinishni kutib turadi
    t.telegram.errors.push(telegramError(429, { description: 'Too Many Requests: retry after 60', parameters: { retry_after: 60 } }));
    const item = await product();
    const { number } = await order({ items: [{ productId: item.id, quantity: 1 }] });
    await waitUntil(telegramStatus, (value) => value.state === 'FAILING' && value.error?.kind === 'RATE_LIMITED');
    // Qisqa uzilish — bezovta qilinmaydi, Buyurtmalar sahifasi sarlavhasi ham o'zgarmaydi
    expect(await alertsFor(manager)).toEqual([]);
    expect(await delivery()).toBe('ON');

    await failingFor(6 * 60_000);
    const [alert] = await alertsFor(manager);
    expect(alert).toMatchObject({ code: 'TELEGRAM_RATE_LIMITED', title: 'Telegram xabarlari yuborilmayapti', selfHealing: true });
    expect(alert!.message).toContain('Buyurtmalar saqlanmoqda, guruhga yetmagan 1 ta xabar Telegram yana qabul qila boshlagach');
    expect(alert!.message).not.toContain('soniyadan keyin');
    expect(await delivery()).toBe('FAILING');
    // Sozlamalar › Telegram kartasi ham xuddi shu matn (Administrator Sozlamalarda tepadagi ogohlantirishni ko'rmaydi)
    const card = (await telegramStatus()).error!;
    expect(`${card.message}. ${card.note}`).toBe(alert!.message);
    expect(JSON.stringify(card)).not.toMatch(/soniya|tuzatilgach/);

    // Tekshiruv oxirgi xatodan keyin darhol so'ramaydi (Telegram'ni bezovta qilmaydi)
    const sentBefore = t.telegram.messages.length;
    expect(await recovery.probe()).toBe('wait');
    await sleep(300);
    expect(t.telegram.messages).toHaveLength(sentBefore);

    // Keyingi tekshiruv: Telegram endi qabul qiladi — kutib turgan xabar navbatdagi oraliqni kutmay ketadi, «Test xabar» shart emas
    expect(await recovery.probe(Date.now() + 15 * 60_000)).toBe('sent');
    await t.telegram.waitFor(GROUP, 5_000, (text) => text.includes(`#${number}`));
    await waitUntil(() => telegramSentAt(number), (value) => value !== null);
    await waitUntil(telegramStatus, (value) => value.state === 'OK');
    expect(await alertsFor(manager)).toEqual([]);
    expect(await delivery()).toBe('ON');
    await sleep(500);
    expect(messagesWith(`#${number}`)).toHaveLength(1);
  });

  it('m4-rv-01: bot guruhdan chiqarilgan (403) — bot qaytarilgach yetmagan xabar hech kim bosmasdan keladi', async () => {
    const recovery = t.app.get(UndeliveredMessagesService);
    t.telegram.kickedFrom.add(GROUP);
    const item = await product();
    const { number } = await order({ items: [{ productId: item.id, quantity: 1 }] });
    await waitUntil(
      async () => (await failedJobs(ORDERS_QUEUE)).some((job) => job?.id === `order-${number}`),
      (value) => value,
    );
    const [alert] = await alertsFor(manager);
    expect(alert).toMatchObject({ code: 'TELEGRAM_BOT_REMOVED' });
    expect(alert).not.toHaveProperty('selfHealing');
    expect(alert!.message).toMatch(/^Bot guruhdan chiqarilgan\. .+\. Buyurtmalar saqlanmoqda, guruhga yetmagan 1 ta xabar tuzatilgach /);
    expect(await delivery()).toBe('FAILING');
    expect(await recovery.probe()).toBe('wait');

    t.telegram.kickedFrom.delete(GROUP);
    expect(await recovery.probe(Date.now() + 15 * 60_000)).toBe('sent');
    await t.telegram.waitFor(GROUP, 5_000, (text) => text.includes(`#${number}`));
    await waitUntil(() => telegramSentAt(number), (value) => value !== null);
    await waitUntil(telegramStatus, (value) => value.state === 'OK');
    expect(await alertsFor(admin)).toEqual([]);
  });

  it('m4-rv-01: token bekor qilingan (401) — yangi token saqlangach yetmagan xabar «Test xabar»siz yuboriladi', async () => {
    const recovery = t.app.get(UndeliveredMessagesService);
    const revoked = '123123124:AArevokedTokenForTests_0000000000000';
    t.telegram.invalidTokens.add(revoked);
    await admin.patch(SETTINGS).send({ botToken: revoked }).expect(200);
    const item = await product();
    const { number } = await order({ items: [{ productId: item.id, quantity: 1 }] });
    await waitUntil(
      async () => (await failedJobs(ORDERS_QUEUE)).some((job) => job?.id === `order-${number}`),
      (value) => value,
    );
    const [alert] = await alertsFor(manager);
    expect(alert).toMatchObject({ code: 'TELEGRAM_UNAUTHORIZED' });
    expect(alert!.message).toContain('guruhga yetmagan 1 ta xabar tuzatilgach');

    // Administrator yangi tokenni saqladi (holat «nomaʼlum») — tekshiruv yetmagan xabarni darhol yuboradi
    await admin.patch(SETTINGS).send({ botToken: TOKEN }).expect(200);
    expect(await alertsFor(manager)).toEqual([]);
    expect(await recovery.probe()).toBe('sent');
    await t.telegram.waitFor(GROUP, 5_000, (text) => text.includes(`#${number}`));
    await waitUntil(() => telegramSentAt(number), (value) => value !== null);
    await waitUntil(telegramStatus, (value) => value.state === 'OK');
    expect(messagesWith(`#${number}`)).toHaveLength(1);
  });

  it('Buyurtmalar sahifasi sarlavhasi uchun holat: bildirishnoma o‘chirilsa — OFF (ikkala rolga, tokensiz — 401)', async () => {
    await request(t.server).get('/admin/alerts/telegram').expect(401);
    await admin.patch(SETTINGS).send({ notifyNewOrder: false }).expect(200);
    expect(await delivery()).toBe('OFF');
    await admin.patch(SETTINGS).send({ notifyNewOrder: true }).expect(200);
    expect((await admin.get('/admin/alerts/telegram').expect(200)).body).toEqual({ newOrders: 'ON' });
  });

  it('m4-rv-01: guruhga yetmagan xabar yo‘q (masalan, 24 soatdan eski) — bot qaytarilgach ogohlantirish xabarsiz tekshiruv bilan o‘zi yo‘qoladi', async () => {
    const recovery = t.app.get(UndeliveredMessagesService);
    await clearFailed();
    const { lastSuccessAt } = await telegramStatus();
    t.telegram.kickedFrom.add(GROUP);
    await admin.post(`${SETTINGS}/test`).send({}).expect(400);
    const [alert] = await alertsFor(manager);
    expect(alert).toMatchObject({ code: 'TELEGRAM_BOT_REMOVED' });
    expect(alert!.message).toContain('lekin tuzatilmaguncha yangilarining xabari guruhga bormaydi');
    const sent = t.telegram.messages.length;

    // Bot hali qaytarilmagan — xabarsiz tekshiruv o'sha xatoni topadi (guruhga hech narsa ketmaydi)
    const checks = t.telegram.memberChecks.length;
    expect(await recovery.probe(Date.now() + 15 * 60_000)).toBe('failing');
    expect(t.telegram.memberChecks.slice(checks)).toEqual([GROUP]);
    expect((await telegramStatus()).error).toMatchObject({ kind: 'BOT_REMOVED' });

    // Bot qaytarildi — «Test xabar»siz ogohlantirish yo'qoladi; «oxirgi xabar yetib bordi» vaqti o'zgarmaydi (xabar ketmadi)
    t.telegram.kickedFrom.delete(GROUP);
    expect(await recovery.probe(Date.now() + 30 * 60_000)).toBe('recovered');
    expect(await alertsFor(manager)).toEqual([]);
    expect(await delivery()).toBe('ON');
    expect(await telegramStatus()).toMatchObject({ state: 'OK', lastSuccessAt, error: null });
    expect(t.telegram.messages).toHaveLength(sent);
  });

  it('Telegram bitta xabarni rad etsa (juda uzun) — u qayta yuborilmaydi va «xabarlar yuborilmayapti» chiqmaydi: guruh ishlayapti', async () => {
    const recovery = t.app.get(UndeliveredMessagesService);
    const orders = t.app.get<Queue>(getQueueToken(ORDERS_QUEUE));
    t.telegram.errors.push(telegramError(400, { description: 'Bad Request: message is too long' }));
    const item = await product();
    const { number } = await order({ items: [{ productId: item.id, quantity: 1 }] });
    await waitUntil(async () => t.telegram.errors.length, (left) => left === 0);
    // Vazifa yiqilmaydi — tugaydi (qayta urinish ham, tiklanishda qayta yuborish ham yo'q)
    await waitUntil(() => orders.getJob(`order-${number}`), (job) => job === undefined);
    expect((await failedJobs(ORDERS_QUEUE)).some((job) => job?.id === `order-${number}`)).toBe(false);
    expect(await telegramSentAt(number)).toBeNull();
    expect(await telegramStatus()).toMatchObject({ state: 'OK', error: null });
    expect(await alertsFor(manager)).toEqual([]);
    expect(await delivery()).toBe('ON');
    expect(await recovery.probe()).toBe('ok');

    const next = await order({ items: [{ productId: item.id, quantity: 1 }] });
    await t.telegram.waitFor(GROUP, 5_000, (text) => text.includes(`#${next.number}`));
  });

  it('uzoq uzilishdan keyin to‘planib qolgan xabarlar birdaniga emas — 5 tadan, oraliq bilan (Telegram guruhga daqiqada ~20 ta qabul qiladi)', async () => {
    const recovery = t.app.get(UndeliveredMessagesService);
    await clearFailed();
    t.telegram.kickedFrom.add(GROUP);
    const item = await product();
    const numbers: number[] = [];
    for (let n = 0; n < 7; n++) numbers.push((await order({ items: [{ productId: item.id, quantity: 1 }] })).number);
    await waitUntil(
      async () => (await failedJobs(ORDERS_QUEUE)).filter((job) => numbers.some((number) => job?.id === `order-${number}`)).length,
      (count) => count === numbers.length,
      10_000,
    );

    // Bot qaytarildi, «Test xabar» — eng eski 5 tasi darhol, qolgan 2 tasi hali yo'q
    t.telegram.kickedFrom.delete(GROUP);
    await admin.post(`${SETTINGS}/test`).send({}).expect(200);
    for (const number of numbers.slice(0, 5)) await waitUntil(() => telegramSentAt(number), (value) => value !== null);
    await sleep(500);
    expect(numbers.slice(5).flatMap((number) => messagesWith(`#${number}`))).toEqual([]);

    // Qolganlari — keyingi tekshiruvda, oldingi to'plamdan kamida 30 soniya o'tgach
    expect(await recovery.probe()).toBe('wait');
    await waitUntil(() => recovery.probe(Date.now() + 31_000), (result) => result === 'sent');
    for (const number of numbers.slice(5)) await waitUntil(() => telegramSentAt(number), (value) => value !== null);
    for (const number of numbers) expect(messagesWith(`#${number}`)).toHaveLength(1);
  });

  it('tokenni o‘chirish → muhitdagi zaxira token ishlatiladi; test xabarlar daqiqada 10 tadan ko‘p — 429', async () => {
    const res = await admin.patch(SETTINGS).send({ botToken: null }).expect(200);
    expect(res.body.botToken).toMatchObject({ set: true, source: 'env' });
    for (let n = 0; n < 10; n++) await admin.post(`${SETTINGS}/test`).send({}).expect(200);
    const limited = await admin.post(`${SETTINGS}/test`).send({}).expect(429);
    expect(limited.headers['retry-after']).toBeDefined();
    expect(t.telegram.messages.at(-1)!.token).toBe(process.env.TELEGRAM_BOT_TOKEN);
  });

  it('QA m2-rv-r1 (review): eski versiya saqlagan xato matni («qo\'shing») — ogohlantirishda va sozlamalarda ʻ bilan', async () => {
    const before = await t.prisma.setting.findUnique({ where: { key: TELEGRAM_STATUS_SETTING } });
    const now = new Date().toISOString();
    const failing = { state: 'FAILING', errorKind: 'BOT_REMOVED', errorMessage: "Bot guruhdan chiqarilgan. Botni guruhga qayta qo'shing", failingSince: now, lastSuccessAt: null, lastFailureAt: now };
    await t.prisma.setting.upsert({ where: { key: TELEGRAM_STATUS_SETTING }, create: { key: TELEGRAM_STATUS_SETTING, value: failing }, update: { value: failing } });
    try {
      const alerts = (await manager.get('/admin/alerts').expect(200)).body as { code: string; message: string }[];
      expect(alerts.find((alert) => alert.code === 'TELEGRAM_BOT_REMOVED')?.message).toBe(
        'Bot guruhdan chiqarilgan. Botni guruhga qayta qoʻshing. Buyurtmalar saqlanmoqda, lekin tuzatilmaguncha yangilarining xabari guruhga bormaydi',
      );
      expect((await telegramStatus()).error).toMatchObject({ kind: 'BOT_REMOVED', message: 'Bot guruhdan chiqarilgan. Botni guruhga qayta qoʻshing' });
    } finally {
      if (before) await t.prisma.setting.update({ where: { key: TELEGRAM_STATUS_SETTING }, data: { value: before.value as Prisma.InputJsonValue } });
      else await t.prisma.setting.delete({ where: { key: TELEGRAM_STATUS_SETTING } });
    }
  });
});
