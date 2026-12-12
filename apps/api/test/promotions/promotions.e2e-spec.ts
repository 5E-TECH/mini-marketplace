import { Redis } from 'ioredis';
import request from 'supertest';
import { fromTashkentTime, toTashkentInput } from '../../src/common/time.js';
import { truncateAllTables } from '../../src/prisma/seed/seed.js';
import { PromotionEngine } from '../../src/promotions/promotion-engine.js';
import { clearRateLimits, createAdmin, createTestApp, loginAgent, type TestApp } from '../support/app.js';

/** BE-08: aksiyalar — hisob, qamrov, vaqtida yoqilish, to'qnashuv, ogohlantirishlar, hamma joyda bir xil narx. */
let t: TestApp;
let redis: Redis;
let engine: PromotionEngine;
let agent: ReturnType<typeof request.agent>;
let managerId: number;
let kiyim: number;
let futbolka: number;
let poyabzal: number;
/** Boshqa testlarga aralashmaydigan umumiy kategoriya */
let aralash: number;

const MINUTE = 60_000;
const local = (offsetMs: number, from = Date.now()) => toTashkentInput(new Date(from + offsetMs));
/** Hozir faol: bir soat oldin boshlangan, bir kundan keyin tugaydi */
const activeNow = () => ({ startsAt: local(-60 * MINUTE), endsAt: local(24 * 60 * MINUTE) });

let counter = 0;
async function product(price: number, categoryId?: number, costPrice: number | null = null) {
  const n = ++counter;
  return t.prisma.product.create({
    data: { sku: `PR-${n}`, slug: `aksiya-mahsulot-${n}`, nameUz: `Aksiya mahsulot ${n}`, price, costPrice, categoryId: categoryId ?? aralash, status: 'PUBLISHED', stock: 10 },
  });
}
const site = async (slug: string) => (await request(t.server).get(`/catalog/products/${slug}`).expect(200)).body;
const create = (body: Record<string, unknown>) =>
  agent.post('/admin/promotions').send({ nameUz: `Aksiya ${++counter}`, type: 'PERCENT', value: 20, scope: 'PRODUCTS', ...activeNow(), ...body });

beforeAll(async () => {
  t = await createTestApp();
  await truncateAllTables(t.prisma);
  redis = new Redis(process.env.REDIS_URL!);
  engine = t.app.get(PromotionEngine);
  const manager = await createAdmin(t.prisma, { role: 'MANAGER' });
  managerId = manager.id;
  agent = await loginAgent(t.server, manager.login, manager.password);
  kiyim = (await t.prisma.category.create({ data: { slug: 'kiyim', nameUz: 'Kiyim' } })).id;
  futbolka = (await t.prisma.category.create({ data: { slug: 'futbolkalar', nameUz: 'Futbolkalar', parentId: kiyim } })).id;
  poyabzal = (await t.prisma.category.create({ data: { slug: 'poyabzal', nameUz: 'Poyabzal' } })).id;
  aralash = (await t.prisma.category.create({ data: { slug: 'aralash', nameUz: 'Aralash' } })).id;
});

beforeEach(async () => {
  await clearRateLimits(redis);
});

afterAll(async () => {
  await redis?.quit();
  await t?.app.close();
});

describe('TC1–TC3: hisob va yaxlitlash — saytda xuddi shu narx', () => {
  it('TC1: 239 000 ga 20% → 191 200; «1 000 so‘mgacha» yaxlitlash → 191 000', async () => {
    const rounded = await product(239_000);
    const exact = await product(239_000);
    await create({ productIds: [rounded.id], rounding: 1_000 }).expect(201);
    await create({ productIds: [exact.id], rounding: 1 }).expect(201);
    expect(await site(rounded.slug)).toMatchObject({ price: 239_000, salePrice: 191_000, discountPercent: 20 });
    expect(await site(exact.slug)).toMatchObject({ price: 239_000, salePrice: 191_200, discountPercent: 20 });
  });

  it('TC2: qat‘iy 50 000 so‘m → 189 000', async () => {
    const item = await product(239_000);
    await create({ productIds: [item.id], type: 'AMOUNT', value: 50_000 }).expect(201);
    expect(await site(item.slug)).toMatchObject({ salePrice: 189_000 });
  });

  it('TC3: yangi narx 189 000 → aynan 189 000, foiz −21%', async () => {
    const item = await product(239_000);
    await create({ productIds: [item.id], type: 'FIXED_PRICE', value: 189_000, rounding: 1 }).expect(201);
    expect(await site(item.slug)).toMatchObject({ salePrice: 189_000, discountPercent: 21 });
    const card = (await request(t.server).get('/catalog/products').query({ onSale: true, pageSize: 60 }).expect(200)).body.items.find(
      (row: { slug: string }) => row.slug === item.slug,
    );
    expect(card).toMatchObject({ salePrice: 189_000, discountPercent: 21 });
  });
});

describe('TC4: vaqtida o‘zi yoqiladi va o‘chadi', () => {
  it('2 daqiqadan keyin boshlanadigan → «Rejalashtirilgan»; vaqti kelganda «Faol» va narx o‘zgaradi; tugaganda eski narx («Tizim» nomidan)', async () => {
    const item = await product(239_000);
    const now = Date.now();
    const { body } = await create({ productIds: [item.id], startsAt: local(2 * MINUTE, now), endsAt: local(10 * MINUTE, now) }).expect(201);
    expect(body).toMatchObject({ status: 'SCHEDULED', statusLabel: 'Rejalashtirilgan' });
    expect((await site(item.slug)).salePrice).toBeNull();

    await engine.tick(new Date(fromTashkentTime(body.startsAtLocal).getTime() + 1_000));
    expect((await t.prisma.promotion.findUniqueOrThrow({ where: { id: body.id } })).status).toBe('ACTIVE');
    expect(await site(item.slug)).toMatchObject({ salePrice: 191_000, saleEndsAt: fromTashkentTime(body.endsAtLocal).toISOString() });

    await engine.tick(new Date(fromTashkentTime(body.endsAtLocal).getTime() + 1_000));
    expect((await t.prisma.promotion.findUniqueOrThrow({ where: { id: body.id } })).status).toBe('ENDED');
    expect(await site(item.slug)).toMatchObject({ price: 239_000, salePrice: null, discountPercent: null });

    const logs = await t.prisma.auditLog.findMany({ where: { entityType: 'promotion', entityId: String(body.id) }, orderBy: { id: 'asc' } });
    expect(logs.map((log) => [log.action, log.actorType, log.actorName])).toEqual([
      ['promotion.create', 'ADMIN', expect.any(String)],
      ['promotion.activate', 'SYSTEM', 'Tizim'],
      ['promotion.end', 'SYSTEM', 'Tizim'],
    ]);
    expect(logs[0].actorId).toBe(managerId);
  });

  it('C: server o‘chib yongan bo‘lsa — ishga tushganda holat va narx tiklanadi', async () => {
    const item = await product(239_000);
    const { body } = await create({ productIds: [item.id], startsAt: local(5 * MINUTE), endsAt: local(60 * MINUTE) }).expect(201);
    // Server o'chiq turgan paytda boshlanish vaqti o'tib ketdi
    await t.prisma.promotion.update({ where: { id: body.id }, data: { startsAt: new Date(Date.now() - MINUTE) } });
    expect((await site(item.slug)).salePrice).toBeNull();

    const restarted = await createTestApp();
    try {
      expect((await t.prisma.promotion.findUniqueOrThrow({ where: { id: body.id } })).status).toBe('ACTIVE');
      expect((await site(item.slug)).salePrice).toBe(191_000);
    } finally {
      await restarted.app.close();
    }
  });
});

describe('TC5: to‘qnashuv — eng katta chegirma, qo‘shilmaydi', () => {
  it('−20% va −15% → −20%; mahsulot faqat katta chegirmali aksiyada sanaladi', async () => {
    const item = await product(239_000);
    const { body: small } = await create({ nameUz: 'Kichik', productIds: [item.id], value: 15 }).expect(201);
    const { body: big } = await create({ nameUz: 'Katta', productIds: [item.id], value: 20 }).expect(201);
    expect(big.warnings).toContainEqual(expect.objectContaining({ code: 'OVERLAP', message: "1 ta mahsulot «Kichik» aksiyasida ham bor — eng katta chegirma qo'llanadi" }));
    expect(await site(item.slug)).toMatchObject({ salePrice: 191_000, promotion: { id: big.id } });

    const { body } = await request(t.server).get('/catalog/promotions').expect(200);
    const byId = Object.fromEntries(body.active.map((row: { id: number; productCount: number }) => [row.id, row.productCount]));
    expect(byId[big.id]).toBe(1);
    expect(byId[small.id]).toBeUndefined(); // mahsuloti yo'q — sahifada ko'rinmaydi
  });
});

describe('TC6: kategoriya qamrovi', () => {
  it('ota kategoriya aksiyasi bolalaridagi va yangi qo‘shilgan mahsulotga ham tegadi, boshqa kategoriyaga tegmaydi', async () => {
    const shirt = await product(100_000, futbolka);
    const shoe = await product(100_000, poyabzal);
    const { body } = await create({ scope: 'CATEGORIES', categoryIds: [kiyim], value: 10 }).expect(201);
    expect(body.analysis).toMatchObject({ affectedCount: 1 });
    expect((await site(shirt.slug)).salePrice).toBe(90_000);
    expect((await site(shoe.slug)).salePrice).toBeNull();

    const { body: fresh } = await agent.post('/admin/products').send({ nameUz: 'Yangi futbolka', price: 200_000, categoryId: futbolka, status: 'PUBLISHED' }).expect(201);
    expect(fresh).toMatchObject({ salePrice: 180_000, activePromotion: { id: body.id } });

    // Boshqa kategoriyaga ko'chirilsa — chegirma olib tashlanadi
    const { body: moved } = await agent.patch(`/admin/products/${fresh.id}`).send({ version: fresh.version, categoryId: poyabzal }).expect(200);
    expect(moved).toMatchObject({ salePrice: null, activePromotion: null });
    await agent.delete(`/admin/promotions/${body.id}`).expect(204);
  });
});

describe('TC7, TC8: ogohlantirish va «Saytda» tugmasi', () => {
  it('TC7: chegirma tannarxdan past → javobda ogohlantirish va mahsulotlar ro‘yxati', async () => {
    const low = await product(239_000, undefined, 200_000);
    const ok = await product(239_000, undefined, 100_000);
    const { body } = await create({ productIds: [low.id, ok.id] }).expect(201);
    const warning = body.warnings.find((item: { code: string }) => item.code === 'SALE_BELOW_COST');
    expect(warning.message).toBe("1 ta mahsulotda chegirmali narx tannarxdan past bo'ladi");
    // Menejer qaysi mahsulot ekanini ko'radi, tannarx summasini emas (a2-01: tannarx faqat Administratorga)
    expect(warning.products).toEqual([{ id: low.id, nameUz: low.nameUz, sku: low.sku, price: 239_000, salePrice: 191_000 }]);
    expect(JSON.stringify(body)).not.toContain('costPrice');
    const list = (await agent.get('/admin/promotions').expect(200)).body.items.find((row: { id: number }) => row.id === body.id);
    expect(list).toMatchObject({ belowCostCount: 1, belowCost: [{ id: low.id, salePrice: 191_000 }] });
    expect(list.belowCost[0]).not.toHaveProperty('costPrice');

    const admin = await createAdmin(t.prisma, { role: 'ADMIN' });
    const adminAgent = await loginAgent(t.server, admin.login, admin.password);
    const { body: full } = await adminAgent.get(`/admin/promotions/${body.id}`).expect(200);
    expect(full.analysis.belowCost).toEqual([{ id: low.id, nameUz: low.nameUz, sku: low.sku, price: 239_000, salePrice: 191_000, costPrice: 200_000 }]);
  });

  it('TC8: faol aksiyani o‘chirish → narx darhol qaytadi, holat «O‘chirilgan»; qayta yoqish', async () => {
    const item = await product(239_000);
    const { body } = await create({ productIds: [item.id] }).expect(201);
    expect((await site(item.slug)).salePrice).toBe(191_000);

    const { body: off } = await agent.post(`/admin/promotions/${body.id}/disable`).expect(200);
    expect(off).toMatchObject({ status: 'DISABLED', statusLabel: "O'chirilgan", enabled: false, appliedCount: 0 });
    expect((await site(item.slug)).salePrice).toBeNull();
    // Vaqt bo'yicha tekshiruv o'chirilganini qayta yoqmaydi
    await engine.tick();
    expect((await site(item.slug)).salePrice).toBeNull();

    const { body: on } = await agent.post(`/admin/promotions/${body.id}/enable`).expect(200);
    expect(on.status).toBe('ACTIVE');
    expect((await site(item.slug)).salePrice).toBe(191_000);
  });

  it('faol aksiyani tahrirlash → saytda darhol; o‘chirib tashlash → narx qaytadi', async () => {
    const item = await product(200_000);
    const { body } = await create({ productIds: [item.id], value: 10 }).expect(201);
    await agent.patch(`/admin/promotions/${body.id}`).send({ value: 30 }).expect(200);
    expect((await site(item.slug)).salePrice).toBe(140_000);
    const log = await t.prisma.auditLog.findFirst({ where: { action: 'promotion.update', entityId: String(body.id) } });
    expect(log?.changes).toEqual({ value: { old: 10, new: 30 } });
    await agent.delete(`/admin/promotions/${body.id}`).expect(204);
    expect((await site(item.slug)).salePrice).toBeNull();
  });
});

describe('Chekka holatlar va tekshiruvlar', () => {
  it('tugash boshlanishdan oldin, 0% / 100%, mahsulotsiz → 400 maydon bilan', async () => {
    const item = await product(100_000);
    const reversed = await create({ productIds: [item.id], startsAt: local(60 * MINUTE), endsAt: local(30 * MINUTE) }).expect(400);
    expect(reversed.body.fields).toEqual([{ field: 'endsAt', message: "Tugash vaqti boshlanishdan keyin bo'lishi kerak" }]);
    expect((await create({ productIds: [item.id], value: 100 }).expect(400)).body.fields).toEqual([{ field: 'value', message: "Foiz 1 dan 99 gacha bo'lishi kerak" }]);
    expect((await create({ productIds: [item.id], value: 0 }).expect(400)).body.fields).toContainEqual({ field: 'value', message: "0 dan katta bo'lishi kerak" });
    expect((await create({ productIds: [] }).expect(400)).body.fields).toEqual([{ field: 'productIds', message: 'Kamida bitta mahsulot tanlang' }]);
    expect((await create({ productIds: [999_999] }).expect(400)).body.fields).toEqual([{ field: 'productIds', message: '1 ta mahsulot topilmadi' }]);
  });

  it('narxdan katta summa → rad', async () => {
    const cheap = await product(40_000);
    const res = await create({ productIds: [cheap.id], type: 'AMOUNT', value: 50_000 }).expect(400);
    expect(res.body.fields[0]).toMatchObject({ field: 'value' });
    expect(res.body.fields[0].message).toContain('1 ta mahsulot narxidan katta');
  });

  it('o‘tgan sanadagi aksiya → rad; boshlanishi o‘tgan, tugashi kelmagan → darhol «Faol»', async () => {
    const item = await product(100_000);
    const past = await create({ productIds: [item.id], startsAt: local(-3 * 60 * MINUTE), endsAt: local(-60 * MINUTE) }).expect(400);
    expect(past.body.fields).toEqual([{ field: 'endsAt', message: "Tugash vaqti o'tib ketgan" }]);
    const { body } = await create({ productIds: [item.id], startsAt: local(-60 * MINUTE), endsAt: local(60 * MINUTE) }).expect(201);
    expect(body.status).toBe('ACTIVE');
  });

  it('C: Toshkent yarim tuni — 00:00 va 23:59 to‘g‘ri UTC ga, admin formasiga xuddi shunday qaytadi', async () => {
    const item = await product(100_000);
    const { body } = await create({ productIds: [item.id], startsAt: '2027-01-01T00:00', endsAt: '2027-01-31T23:59' }).expect(201);
    expect(body).toMatchObject({
      startsAt: '2026-12-31T19:00:00.000Z',
      endsAt: '2027-01-31T18:59:00.000Z',
      startsAtLocal: '2027-01-01T00:00',
      endsAtLocal: '2027-01-31T23:59',
      status: 'SCHEDULED',
    });
    const fake = await create({ productIds: [item.id], startsAt: '2027-02-30T00:00', endsAt: '2027-03-01T00:00' }).expect(400);
    expect(fake.body.fields).toEqual([{ field: 'startsAt', message: "Bunday sana-vaqt yo'q" }]);
  });
});

describe('Oldindan ko‘rish, ro‘yxat va sayt', () => {
  it('oldindan ko‘rish: nechta mahsulotga, saytdagi narx, saqlamasdan', async () => {
    const before = await t.prisma.promotion.count();
    const { body } = await agent
      .post('/admin/promotions/preview')
      .send({ type: 'AMOUNT', value: 10_000, scope: 'CATEGORIES', categoryIds: [kiyim], rounding: 1_000 })
      .expect(200);
    const inScope = await t.prisma.product.count({ where: { status: 'PUBLISHED', category: { OR: [{ id: kiyim }, { parentId: kiyim }] } } });
    expect(body).toMatchObject({ scopeCount: inScope, affectedCount: inScope, notDiscountedCount: 0 });
    expect(body.sample[0]).toMatchObject({ salePrice: body.sample[0].price - 10_000 });
    expect(await t.prisma.promotion.count()).toBe(before);
  });

  it('ro‘yxat: holat tablari; sayt: faol va «Tez orada», aksiya filtri va eng katta chegirma saralashi', async () => {
    const { body } = await agent.get('/admin/promotions').expect(200);
    expect(body.statusCounts.all).toBe(body.items.length);
    expect(body.statusCounts.ACTIVE).toBe(body.items.filter((row: { status: string }) => row.status === 'ACTIVE').length);

    const item = await product(500_000);
    const { body: promo } = await create({ nameUz: 'Katta chegirma', productIds: [item.id], value: 50 }).expect(201);
    const { body: upcoming } = await create({ nameUz: 'Yangi yil', productIds: [item.id], startsAt: '2027-01-01T00:00', endsAt: '2027-01-31T23:59' }).expect(201);

    const page = (await request(t.server).get('/catalog/promotions').query({ lang: 'uz' }).expect(200)).body;
    expect(page.active.find((row: { id: number }) => row.id === promo.id)).toMatchObject({ name: 'Katta chegirma', badge: '−50%', productCount: 1, showTimer: true });
    expect(page.upcoming.map((row: { id: number }) => row.id)).toContain(upcoming.id);
    expect(page.totals.products).toBe(page.active.reduce((sum: number, row: { productCount: number }) => sum + row.productCount, 0));

    // QA s2-catalog-promos-04: «Tez orada» belgisi — «soʻm» (ʻ U+02BB), saytdagi narxlar bilan bir xil; ruschasi «сум»
    const { body: amount } = await create({
      nameUz: 'Krossovka haftaligi',
      type: 'AMOUNT',
      value: 50_000,
      productIds: [(await product(459_000)).id],
      startsAt: '2027-02-01T00:00',
      endsAt: '2027-02-07T23:59',
    }).expect(201);
    const badgeOf = async (lang: string) =>
      ((await request(t.server).get('/catalog/promotions').query({ lang }).expect(200)).body.upcoming as { id: number; badge: string }[]).find((row) => row.id === amount.id)?.badge;
    expect(await badgeOf('uz')).toBe('−50 000 soʻm');
    expect(await badgeOf('ru')).toBe('−50 000 сум');

    const filtered = (await request(t.server).get('/catalog/products').query({ promotion: promo.id }).expect(200)).body;
    expect(filtered.items.map((row: { slug: string }) => row.slug)).toEqual([item.slug]);
    const byDiscount = (await request(t.server).get('/catalog/products').query({ onSale: true, sort: 'discount', pageSize: 60 }).expect(200)).body.items;
    expect(byDiscount[0].slug).toBe(item.slug);
    const percents = byDiscount.map((row: { discountPercent: number }) => row.discountPercent);
    expect(percents).toEqual(percents.toSorted((a: number, b: number) => b - a));
  });

  it('rollar: Menejer ishlaydi, kirmagan → 401', async () => {
    await agent.get('/admin/promotions').expect(200);
    await request(t.server).get('/admin/promotions').expect(401);
  });
});

describe('C: 5,000 mahsulotga aksiya', () => {
  it('1 daqiqadan tez qo‘llanadi, katalog sekinlashmaydi', async () => {
    const rows = Array.from({ length: 5_000 }, (_, i) => ({
      sku: `BULKPR-${i}`,
      slug: `bulk-aksiya-${i}`,
      nameUz: `Ommaviy ${i}`,
      price: 50_000 + (i % 100) * 1_000,
      categoryId: futbolka,
      status: 'PUBLISHED' as const,
      stock: 5,
    }));
    for (let start = 0; start < rows.length; start += 1_000) await t.prisma.product.createMany({ data: rows.slice(start, start + 1_000) });

    const started = Date.now();
    const { body } = await create({ nameUz: 'Butun do‘kon', scope: 'ALL', value: 15 }).expect(201);
    const elapsed = Date.now() - started;
    console.info(`[BE-08] 5 000+ mahsulotga aksiya yaratish va qo'llash: ${elapsed} ms`);
    expect(elapsed).toBeLessThan(60_000);
    expect(await t.prisma.product.count({ where: { sku: { startsWith: 'BULKPR-' }, salePrice: { not: null } } })).toBe(5_000);

    const listStarted = performance.now();
    await request(t.server).get('/catalog/products').query({ onSale: true, sort: 'discount' }).expect(200);
    expect(performance.now() - listStarted).toBeLessThan(300);

    const recalc = await engine.recalculate();
    console.info(`[BE-08] to'liq qayta hisob: ${recalc.checked} ta mahsulot, ${recalc.changed} o'zgardi, ${recalc.ms} ms`);
    expect(recalc.changed).toBe(0); // takror hisob hech narsani o'zgartirmaydi
    await agent.delete(`/admin/promotions/${body.id}`).expect(204);
  }, 120_000);
});
