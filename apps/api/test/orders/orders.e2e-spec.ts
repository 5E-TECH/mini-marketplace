import ExcelJS from 'exceljs';
import { Redis } from 'ioredis';
import request from 'supertest';
import { toTashkentInput } from '../../src/common/time.js';
import { truncateAllTables } from '../../src/prisma/seed/seed.js';
import { PromotionEngine } from '../../src/promotions/promotion-engine.js';
import { clearRateLimits, createAdmin, createTestApp, loginAgent, type TestApp } from '../support/app.js';

/** BE-09: buyurtmalar — narx serverda, holatlar, qoldiq, UTM, takror himoyasi, Telegram, filtr va Excel. */
let t: TestApp;
let redis: Redis;
let manager: ReturnType<typeof request.agent>;
let managerId: number;
let categoryId: number;
const GROUP_CHAT = '-1001234567890';

let counter = 0;
async function product(price: number, stock = 20, extra: Record<string, unknown> = {}) {
  const n = ++counter;
  return t.prisma.product.create({
    data: { sku: `ORD-${n}`, slug: `buyurtma-mahsulot-${n}`, nameUz: `Buyurtma mahsulot ${n}`, price, stock, categoryId, status: 'PUBLISHED', ...extra },
  });
}

let ip = 0;
/** Har buyurtma boshqa IP'dan va boshqa raqamdan (IP cheklovi va takroriy raqam qoidasi alohida testlarda) */
const order = (body: Record<string, unknown>, headers: Record<string, string> = {}) => {
  ip++;
  return request(t.server)
    .post('/orders')
    .set('X-Forwarded-For', `10.9.${Math.floor(ip / 250)}.${ip % 250}`)
    .set(headers)
    .send({ customerName: 'Aziz Karimov', phone: `90${String(1_000_000 + ip).slice(-7)}`, deliveryMethod: 'PICKUP', ...body });
};

const xlsxRows = async (res: request.Response) => {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(res.body as ExcelJS.Buffer);
  return workbook.worksheets[0].getSheetValues().slice(2).map((row) => (row as ExcelJS.CellValue[]).slice(1));
};
const binary = (req: request.Test) =>
  req.buffer(true).parse((response, done) => {
    const chunks: Buffer[] = [];
    response.on('data', (chunk: Buffer) => chunks.push(chunk));
    response.on('end', () => done(null, Buffer.concat(chunks)));
  });

beforeAll(async () => {
  t = await createTestApp();
  await truncateAllTables(t.prisma);
  redis = new Redis(process.env.REDIS_URL!);
  categoryId = (await t.prisma.category.create({ data: { slug: 'buyurtma-kat', nameUz: 'Buyurtma kategoriyasi' } })).id;
  await t.prisma.setting.createMany({
    data: [
      { key: 'delivery', value: { tashkentCity: 30_000, tashkentRegion: 45_000, otherRegions: null, freeFrom: 500_000 } },
      { key: 'telegram', value: { chatId: GROUP_CHAT, notifyNewOrder: true } },
    ],
  });
  const menejer = await createAdmin(t.prisma, { role: 'MANAGER' });
  managerId = menejer.id;
  manager = await loginAgent(t.server, menejer.login, menejer.password);
});

beforeEach(async () => {
  await clearRateLimits(redis);
});

afterAll(async () => {
  await redis?.quit();
  await t?.app.close();
});

describe('TC1–TC4: buyurtma berish', () => {
  it('TC1: 2 mahsulot → raqam, jami 468 000; adminda va Telegram guruhida', async () => {
    const a = await product(279_000);
    const b = await product(189_000);
    const res = await order({ items: [{ productId: a.id, quantity: 1 }, { productId: b.id, quantity: 1 }] }).expect(201);
    expect(res.body).toMatchObject({ status: 'NEW', subtotal: 468_000, deliveryFee: 0, total: 468_000, priceChanges: [] });
    expect(res.body.number).toBeGreaterThanOrEqual(1001);
    expect(res.body.tracking).toMatchObject({ value: 468_000, currency: 'UZS', contentIds: [String(a.id), String(b.id)], numItems: 2 });

    const list = await manager.get('/admin/orders').query({ q: String(res.body.number) }).expect(200);
    expect(list.body.items[0]).toMatchObject({ number: res.body.number, total: 468_000, statusLabel: 'Yangi', sourceLabel: 'Savat' });

    const message = await t.telegram.waitFor(GROUP_CHAT);
    expect(message.text).toContain(`Yangi buyurtma #${res.body.number}`);
    expect(message.text).toContain('Jami: 468 000 soʻm');
    expect(message.text).toMatch(/Telefon: \+99890\d{7}/);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect((await t.prisma.order.findUniqueOrThrow({ where: { id: res.body.number } })).telegramSentAt).not.toBeNull();
  });

  it('TC2: narxni 1 so‘m qilib yuborish → server haqiqiy narxni yozadi, mijozga «narx o‘zgardi»', async () => {
    const item = await product(239_000);
    const res = await order({ items: [{ productId: item.id, quantity: 2, price: 1 }] }).expect(201);
    expect(res.body).toMatchObject({ subtotal: 478_000, total: 478_000, message: "Ba'zi mahsulotlar narxi o'zgardi — buyurtma yangi narx bilan qabul qilindi" });
    expect(res.body.priceChanges).toEqual([{ productId: item.id, name: item.nameUz, was: 1, now: 239_000 }]);
    const saved = await t.prisma.orderItem.findFirstOrThrow({ where: { orderId: res.body.number } });
    expect(saved).toMatchObject({ unitPrice: 239_000, lineTotal: 478_000 });
  });

  it('TC3: telefon 901234567 → saqlanadi; 12345 yoki harf → 400, qaysi maydon', async () => {
    const item = await product(100_000);
    const ok = await order({ phone: '901234567', items: [{ productId: item.id, quantity: 1 }] }).expect(201);
    expect((await t.prisma.order.findUniqueOrThrow({ where: { id: ok.body.number } })).customerPhone).toBe('+998901234567');
    for (const phone of ['12345', '90123456a']) {
      const bad = await order({ phone, items: [{ productId: item.id, quantity: 1 }] }).expect(400);
      expect(bad.body.fields).toEqual([{ field: 'phone', message: "Telefon raqam noto'g'ri. Masalan: 90 123 45 67" }]);
    }
  });

  it('TC4: kuryer manzilsiz → 400; olib ketish manzilsiz → qabul; kuryer narxi sozlamadan', async () => {
    const item = await product(100_000);
    const noAddress = await order({ deliveryMethod: 'COURIER', items: [{ productId: item.id, quantity: 1 }] }).expect(400);
    expect(noAddress.body.fields).toEqual([{ field: 'address', message: 'Kuryer uchun manzilni kiriting' }]);
    await order({ deliveryMethod: 'PICKUP', items: [{ productId: item.id, quantity: 1 }] }).expect(201);
    const courier = await order({ deliveryMethod: 'COURIER', address: 'Toshkent, Chilonzor 9', items: [{ productId: item.id, quantity: 1 }] }).expect(201);
    expect(courier.body).toMatchObject({ subtotal: 100_000, deliveryFee: 30_000, total: 130_000 });
    const free = await order({ deliveryMethod: 'COURIER', address: 'Toshkent', items: [{ productId: item.id, quantity: 5 }] }).expect(201);
    expect(free.body).toMatchObject({ deliveryFee: 0, total: 500_000 });
    // «Bir klikda» — usulsiz: yetkazish menejer bilan kelishiladi
    const oneClick = await order({ source: 'ONE_CLICK', deliveryMethod: undefined, items: [{ productId: item.id, quantity: 1 }] }).expect(201);
    expect(oneClick.body).toMatchObject({ deliveryFee: null, total: 100_000 });
  });

  it('C: bo‘sh savat → 400; ism yoki izohda skript → matn sifatida saqlanadi', async () => {
    const empty = await order({ items: [] }).expect(400);
    expect(empty.body.fields).toEqual([{ field: 'items', message: "Savat bo'sh" }]);
    const item = await product(100_000);
    const res = await order({ customerName: '<script>alert(1)</script>', comment: '<img src=x onerror=alert(1)> 😀 '.repeat(20), items: [{ productId: item.id, quantity: 1 }] }).expect(201);
    const saved = await t.prisma.order.findUniqueOrThrow({ where: { id: res.body.number } });
    expect(saved.customerName).toBe('<script>alert(1)</script>');
    expect(saved.comment).toContain('<img src=x onerror=alert(1)> 😀');
  });
});

describe('TC5, TC6: holatlar va qoldiq', () => {
  const patch = (id: number, body: Record<string, unknown>) => manager.patch(`/admin/orders/${id}`).send(body);

  it('TC5: Yangi → Tasdiqlandi → Yuborildi → Yetkazildi; Yetkazildi → Yangi → rad', async () => {
    const item = await product(100_000);
    const { body } = await order({ items: [{ productId: item.id, quantity: 1 }] }).expect(201);
    let version = 1;
    for (const status of ['CONFIRMED', 'SHIPPED', 'DELIVERED']) {
      const res = await patch(body.number, { version, status }).expect(200);
      expect(res.body.status).toBe(status);
      version = res.body.version;
    }
    const back = await patch(body.number, { version, status: 'NEW' }).expect(400);
    expect(back.body).toMatchObject({ code: 'INVALID_TRANSITION', message: "«Yetkazildi» holatidan «Yangi»ga o'tib bo'lmaydi", details: { allowed: [] } });

    const detail = (await manager.get(`/admin/orders/${body.number}`).expect(200)).body;
    expect(detail).toMatchObject({ confirmedAt: expect.any(String), shippedAt: expect.any(String), deliveredAt: expect.any(String) });
    expect(detail.history.map((entry: { action: string }) => entry.action)).toEqual([
      'Buyurtma qabul qilindi',
      "Buyurtma holati o'zgardi",
      "Buyurtma holati o'zgardi",
      "Buyurtma holati o'zgardi",
    ]);
    const statusLogs = await t.prisma.auditLog.findMany({ where: { action: 'order.status', entityId: String(body.number) } });
    expect(statusLogs.every((log) => log.actorId === managerId)).toBe(true);
    const phone = (await t.prisma.order.findUniqueOrThrow({ where: { id: body.number } })).customerPhone;
    expect(JSON.stringify(await t.prisma.auditLog.findMany({ where: { entityType: 'order' } }))).not.toContain(phone);
  });

  it('yangidan to‘g‘ri yuborilganga sakrab bo‘lmaydi; bekor qilish sababsiz → 400', async () => {
    const item = await product(100_000);
    const { body } = await order({ items: [{ productId: item.id, quantity: 1 }] }).expect(201);
    await patch(body.number, { version: 1, status: 'SHIPPED' }).expect(400);
    const noReason = await patch(body.number, { version: 1, status: 'CANCELLED' }).expect(400);
    expect(noReason.body.fields).toEqual([{ field: 'cancelReason', message: 'Bekor qilish sababini yozing' }]);
  });

  it('TC6: tasdiqlanganda qoldiq kamayadi, bekor qilinsa qaytadi; yangi buyurtmani bekor qilish qoldiqqa tegmaydi', async () => {
    const item = await product(100_000, 10);
    const { body } = await order({ items: [{ productId: item.id, quantity: 3 }] }).expect(201);
    expect((await t.prisma.product.findUniqueOrThrow({ where: { id: item.id } })).stock).toBe(10);

    await patch(body.number, { version: 1, status: 'CONFIRMED' }).expect(200);
    expect((await t.prisma.product.findUniqueOrThrow({ where: { id: item.id } })).stock).toBe(7);
    const cancelled = await patch(body.number, { version: 2, status: 'CANCELLED', cancelReason: 'Mijoz fikridan qaytdi' }).expect(200);
    expect(cancelled.body).toMatchObject({ status: 'CANCELLED', cancelReason: 'Mijoz fikridan qaytdi' });
    expect((await t.prisma.product.findUniqueOrThrow({ where: { id: item.id } })).stock).toBe(10);

    const { body: fresh } = await order({ items: [{ productId: item.id, quantity: 2 }] }).expect(201);
    await patch(fresh.number, { version: 1, status: 'CANCELLED', cancelReason: 'Qayta buyurtma' }).expect(200);
    expect((await t.prisma.product.findUniqueOrThrow({ where: { id: item.id } })).stock).toBe(10);
  });

  it('tasdiqlashda qoldiq yetmasa → 409; «buyurtma asosida» — bor qismi ayriladi va aynan o‘sha qaytadi', async () => {
    const scarce = await product(100_000, 2);
    const first = await order({ items: [{ productId: scarce.id, quantity: 2 }] }).expect(201);
    const second = await order({ items: [{ productId: scarce.id, quantity: 2 }] }).expect(201);
    await patch(first.body.number, { version: 1, status: 'CONFIRMED' }).expect(200);
    const short = await patch(second.body.number, { version: 1, status: 'CONFIRMED' }).expect(409);
    expect(short.body).toMatchObject({ code: 'INSUFFICIENT_STOCK', details: { shortages: [{ productId: scarce.id, requested: 2, available: 0 }] } });

    const madeToOrder = await product(100_000, 1, { isMadeToOrder: true });
    const { body } = await order({ items: [{ productId: madeToOrder.id, quantity: 3 }] }).expect(201);
    await patch(body.number, { version: 1, status: 'CONFIRMED' }).expect(200);
    expect((await t.prisma.product.findUniqueOrThrow({ where: { id: madeToOrder.id } })).stock).toBe(0);
    expect((await t.prisma.orderItem.findFirstOrThrow({ where: { orderId: body.number } })).stockDeducted).toBe(1);
    await patch(body.number, { version: 2, status: 'CANCELLED', cancelReason: 'Tekshiruv' }).expect(200);
    expect((await t.prisma.product.findUniqueOrThrow({ where: { id: madeToOrder.id } })).stock).toBe(1);
  });

  it('C: ikki menejer bir vaqtda → ikkinchisiga xabar; yetkazish narxi o‘zgarsa jami qayta hisoblanadi', async () => {
    const item = await product(100_000);
    const { body } = await order({ items: [{ productId: item.id, quantity: 1 }] }).expect(201);
    await patch(body.number, { version: 1, adminNote: 'Kechqurun qo‘ng‘iroq' }).expect(200);
    const late = await patch(body.number, { version: 1, status: 'CONFIRMED' }).expect(409);
    expect(late.body).toMatchObject({ code: 'VERSION_CONFLICT', details: { currentVersion: 2, status: 'NEW' } });

    const fee = await patch(body.number, { version: 2, deliveryMethod: 'COURIER', address: 'Samarqand', deliveryFee: 60_000 }).expect(200);
    expect(fee.body).toMatchObject({ deliveryFee: 60_000, total: 160_000, address: 'Samarqand' });
  });
});

describe('TC7, TC8: manba va takror himoyasi', () => {
  it('TC7: utm_source=instagram&fbclid=abc → manba saqlanadi; juda uzun utm kesib saqlanadi', async () => {
    const item = await product(100_000);
    const res = await order({
      source: 'ORDER_PAGE',
      deliveryMethod: undefined,
      items: [{ productId: item.id, quantity: 1 }],
      utm: { source: 'instagram', medium: 'paid_social', campaign: 'kuzgi_aksiya', content: 'x'.repeat(2_000) },
      fbclid: 'abc',
      landingPath: `/uz/order/${item.slug}?utm_source=instagram`,
    }).expect(201);
    const saved = await t.prisma.order.findUniqueOrThrow({ where: { id: res.body.number } });
    expect(saved).toMatchObject({ source: 'ORDER_PAGE', utmSource: 'instagram', utmMedium: 'paid_social', utmCampaign: 'kuzgi_aksiya', fbclid: 'abc' });
    expect(saved.utmContent).toHaveLength(255);
    const detail = (await manager.get(`/admin/orders/${saved.id}`).expect(200)).body;
    expect(detail).toMatchObject({ sourceLabel: 'Buyurtma sahifasi', utm: 'instagram / kuzgi_aksiya' });
  });

  it('TC8: bir xil Idempotency-Key bilan 3 marta (va parallel) → bitta buyurtma', async () => {
    const item = await product(100_000);
    const body = { items: [{ productId: item.id, quantity: 1 }] };
    const first = await order(body, { 'Idempotency-Key': 'savat-abc-12345' }).expect(201);
    const second = await order(body, { 'Idempotency-Key': 'savat-abc-12345' }).expect(200);
    const third = await order(body, { 'Idempotency-Key': 'savat-abc-12345' }).expect(200);
    expect(new Set([first.body.number, second.body.number, third.body.number]).size).toBe(1);

    const parallel = await Promise.all([1, 2, 3].map(() => order(body, { 'Idempotency-Key': 'parallel-key-67890' })));
    expect(new Set(parallel.map((res) => res.body.number)).size).toBe(1);
    expect(parallel.map((res) => res.status).filter((status) => status === 201)).toHaveLength(1);
    expect(await t.prisma.order.count({ where: { idempotencyKey: { in: ['savat-abc-12345', 'parallel-key-67890'] } } })).toBe(2);
  });
});

describe('Chekka holatlar', () => {
  it('C: qoldiqdan ko‘p miqdor yoki yashirilgan mahsulot → 409, qaysi mahsulot ekani bilan (savat tozalanmaydi)', async () => {
    const few = await product(100_000, 2);
    const hidden = await product(100_000, 10, { status: 'HIDDEN' });
    const res = await order({ items: [{ productId: few.id, quantity: 5 }, { productId: hidden.id, quantity: 1 }] }).expect(409);
    expect(res.body).toMatchObject({ code: 'CART_PROBLEMS' });
    expect(res.body.details.problems).toEqual([
      { productId: few.id, code: 'INSUFFICIENT_STOCK', message: `«${few.nameUz}» dan faqat 2 dona bor`, available: 2 },
      { productId: hidden.id, code: 'UNAVAILABLE', message: 'Mahsulot sotuvda yo‘q' },
    ]);
    expect(await t.prisma.order.count({ where: { items: { some: { productId: few.id } } } })).toBe(0);
  });

  it('C: bitta IP dan daqiqada ko‘p buyurtma → 429', async () => {
    const item = await product(100_000);
    const send = (n: number) =>
      request(t.server)
        .post('/orders')
        .set('X-Forwarded-For', '203.0.113.50')
        .send({ customerName: 'Bot', phone: `9711122${10 + n}`, deliveryMethod: 'PICKUP', items: [{ productId: item.id, quantity: 1 }] });
    for (let i = 0; i < 5; i++) await send(i).expect(201);
    const blocked = await send(9).expect(429);
    expect(blocked.body.code).toBe('TOO_MANY_REQUESTS');
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('C: Telegram ishlamasa → buyurtma saqlanadi, xabar keyin yuboriladi', async () => {
    const item = await product(100_000);
    t.telegram.failNext = 1;
    const before = t.telegram.messages.length;
    const res = await order({ items: [{ productId: item.id, quantity: 1 }] }).expect(201);
    expect(await t.prisma.order.findUnique({ where: { id: res.body.number } })).not.toBeNull();

    const started = Date.now();
    while (!t.telegram.messages.slice(before).some((message) => message.text.includes(`#${res.body.number}`))) {
      if (Date.now() - started > 15_000) throw new Error('Qayta yuborilmadi');
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    expect(t.telegram.failNext).toBe(0);
  }, 20_000);

  it('BE-08 TC9: savatga qo‘shilgandan keyin aksiya tugasa — savatda va buyurtmada yangi narx, mijozga xabar', async () => {
    const item = await product(239_000);
    const promotion = await t.prisma.promotion.create({
      data: {
        nameUz: 'Qisqa aksiya',
        type: 'PERCENT',
        value: 20,
        scope: 'PRODUCTS',
        status: 'ACTIVE',
        startsAt: new Date(Date.now() - 3_600_000),
        endsAt: new Date(Date.now() + 3_600_000),
        products: { create: { productId: item.id } },
      },
    });
    const engine = t.app.get(PromotionEngine);
    await engine.recalculate([item.id]);
    const inCart = (await request(t.server).post('/cart/quote').send({ items: [{ productId: item.id, quantity: 1 }] }).expect(200)).body;
    expect(inCart.items[0].unitPrice).toBe(191_000);

    // Aksiya tugadi
    await t.prisma.promotion.update({ where: { id: promotion.id }, data: { endsAt: new Date(Date.now() - 1_000) } });
    await engine.tick();
    const quote = (await request(t.server).post('/cart/quote').send({ items: [{ productId: item.id, quantity: 1, price: 191_000 }] }).expect(200)).body;
    expect(quote.priceChanges).toEqual([{ productId: item.id, name: item.nameUz, was: 191_000, now: 239_000 }]);
    const res = await order({ items: [{ productId: item.id, quantity: 1, price: 191_000 }] }).expect(201);
    expect(res.body).toMatchObject({ total: 239_000, message: "Ba'zi mahsulotlar narxi o'zgardi — buyurtma yangi narx bilan qabul qilindi" });
  });
});

describe('TC9: filtr va Excel', () => {
  it('holat + sana + manba → son va summa ro‘yxat bilan Excel’da bir xil', async () => {
    const item = await product(50_000);
    // Boshqa testlarning buyurtmalari aralashmasin — alohida utm_source
    for (const [utm, source] of [
      ['tc9-instagram', 'ORDER_PAGE'],
      ['tc9-instagram', 'ORDER_PAGE'],
      ['tc9-facebook', 'ORDER_PAGE'],
      [null, 'CART'],
    ] as const) {
      await order({ source, deliveryMethod: source === 'CART' ? 'PICKUP' : undefined, items: [{ productId: item.id, quantity: 2 }], ...(utm ? { utm: { source: utm } } : {}) }).expect(201);
    }
    const today = toTashkentInput(new Date()).slice(0, 10);
    const filter = { status: 'NEW', from: today, to: today, utmSource: 'tc9-instagram', source: 'ORDER_PAGE' };
    const list = (await manager.get('/admin/orders').query(filter).expect(200)).body;
    expect(list).toMatchObject({ total: 2, totalSum: 200_000 });
    expect((await manager.get('/admin/orders').query({ ...filter, utmSource: 'direct', source: 'CART' }).expect(200)).body.total).toBeGreaterThanOrEqual(1);

    const res = await binary(manager.get('/admin/orders/export').query(filter)).expect(200);
    expect(res.headers['content-disposition']).toMatch(/filename="buyurtmalar-\d{4}-\d{2}-\d{2}\.xlsx"/);
    const rows = await xlsxRows(res);
    expect(rows).toHaveLength(list.total);
    expect(rows.reduce((sum, row) => sum + Number(row[9]), 0)).toBe(list.totalSum);
    expect(rows[0][10]).toBe('Buyurtma sahifasi');
    expect(rows[0][11]).toBe('tc9-instagram');
  });

  it('fbclid — Excel’da alohida ustun, utm_content dan keyin (TZ 4.1: buyurtma UTM va fbclid bilan)', async () => {
    const item = await product(50_000);
    await order({ source: 'ORDER_PAGE', deliveryMethod: undefined, items: [{ productId: item.id, quantity: 1 }], utm: { source: 'tc9-fbclid' }, fbclid: 'IwAR-tc9-klik' }).expect(201);
    await order({ source: 'ORDER_PAGE', deliveryMethod: undefined, items: [{ productId: item.id, quantity: 1 }], utm: { source: 'tc9-fbclid' } }).expect(201);

    const res = await binary(manager.get('/admin/orders/export').query({ utmSource: 'tc9-fbclid' })).expect(200);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(res.body as ExcelJS.Buffer);
    const header = (workbook.worksheets[0].getRow(1).values as ExcelJS.CellValue[]).slice(1);
    const column = header.indexOf('fbclid');
    expect(column).toBe(header.indexOf('utm_content') + 1);
    expect(header.at(-1)).toBe('Izoh');
    const rows = await xlsxRows(res);
    // Yangisi birinchi: fbclid'siz buyurtmada katak bo'sh
    expect(rows.map((row) => row[column] ?? null)).toEqual([null, 'IwAR-tc9-klik']);
  });

  it('telefonning oxirgi 4 raqami bo‘yicha qidiruv; Menejerga ochiq, kirmaganga 401', async () => {
    const item = await product(50_000);
    const res = await order({ phone: '93 777 81 42', items: [{ productId: item.id, quantity: 1 }] }).expect(201);
    const found = (await manager.get('/admin/orders').query({ q: '8142' }).expect(200)).body;
    expect(found.items.map((row: { number: number }) => row.number)).toContain(res.body.number);
    await request(t.server).get('/admin/orders').expect(401);
  });
});
