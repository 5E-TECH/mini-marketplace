import ExcelJS from 'exceljs';
import { Redis } from 'ioredis';
import request from 'supertest';
import { truncateAllTables } from '../../src/prisma/seed/seed.js';
import { clearRateLimits, createAdmin, createTestApp, loginAgent, type TestApp } from '../support/app.js';

/** BE-05: admin tomoni — CRUD, holatlar, havola, nusxa, ommaviy amallar, Excel, parallel saqlash. */
let t: TestApp;
let redis: Redis;
let admin: Awaited<ReturnType<typeof createAdmin>>;
let manager: Awaited<ReturnType<typeof createAdmin>>;
let agent: ReturnType<typeof request.agent>;
/** Administrator: tannarxni faqat u ko'radi va o'zgartiradi */
let adminAgent: ReturnType<typeof request.agent>;
let categoryId: number;
let parentId: number;

beforeAll(async () => {
  t = await createTestApp();
  await truncateAllTables(t.prisma);
  redis = new Redis(process.env.REDIS_URL!);
  admin = await createAdmin(t.prisma, { role: 'ADMIN' });
  manager = await createAdmin(t.prisma, { role: 'MANAGER' });
  const parent = await t.prisma.category.create({ data: { slug: 'kiyim', nameUz: 'Kiyim', nameRu: 'Одежда' } });
  const child = await t.prisma.category.create({ data: { slug: 'kurtkalar', nameUz: 'Kurtkalar', nameRu: 'Куртки', parentId: parent.id } });
  parentId = parent.id;
  categoryId = child.id;
  agent = await loginAgent(t.server, manager.login, manager.password);
  adminAgent = await loginAgent(t.server, admin.login, admin.password);
});

beforeEach(async () => {
  await clearRateLimits(redis);
});

afterAll(async () => {
  await redis?.quit();
  await t?.app.close();
});

let counter = 0;
const create = (body: Record<string, unknown> = {}) =>
  agent.post('/admin/products').send({ nameUz: `Mahsulot ${++counter}`, price: 100_000, categoryId, stock: 10, ...body });

const publicGet = (slug: string, query = '') => request(t.server).get(`/catalog/products/${slug}${query}`);

/** Excel javobi → varaq qatorlari (1-qator — sarlavhalar) */
async function exportRows(as: ReturnType<typeof request.agent>, query: Record<string, string | number>) {
  const res = await as
    .get('/admin/products/export')
    .query(query)
    .buffer(true)
    .parse((response, done) => {
      const chunks: Buffer[] = [];
      response.on('data', (chunk: Buffer) => chunks.push(chunk));
      response.on('end', () => done(null, Buffer.concat(chunks)));
    })
    .expect(200);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(res.body as ExcelJS.Buffer);
  return { res, rows: workbook.worksheets[0].getSheetValues().slice(1).map((row) => (row as ExcelJS.CellValue[]).slice(1)) };
}

describe('TC1: qoralama → nashr → yashirish (Menejer bilan)', () => {
  it('yaratish → qoralama, saytda yo‘q; nashr → saytda; yashirish → saytda 404, adminda bor', async () => {
    const { body: draft } = await create({ nameUz: 'Kuzgi kurtka, qora', nameRu: 'Осенняя куртка, чёрная', price: 689_000 }).expect(201);
    expect(draft).toMatchObject({ status: 'DRAFT', version: 1, slug: 'kuzgi-kurtka-qora', sku: expect.stringMatching(/^NF-\d+$/), publishedAt: null });
    await publicGet(draft.slug).expect(404);

    const { body: published } = await agent.patch(`/admin/products/${draft.id}`).send({ version: 1, status: 'PUBLISHED' }).expect(200);
    expect(published).toMatchObject({ status: 'PUBLISHED', version: 2, publishedAt: expect.any(String) });
    const site = await publicGet(draft.slug).expect(200);
    expect(site.body).toMatchObject({ name: 'Kuzgi kurtka, qora', price: 689_000 });

    await agent.patch(`/admin/products/${draft.id}`).send({ version: 2, status: 'HIDDEN' }).expect(200);
    await publicGet(draft.slug).expect(404);
    const { body: inAdmin } = await agent.get(`/admin/products/${draft.id}`).expect(200);
    expect(inAdmin.status).toBe('HIDDEN');
  });

  it('majburiy maydonsiz nashr → 400 va maydonlar ro‘yxati', async () => {
    const res = await create({ categoryId: null, price: 0, status: 'PUBLISHED' }).expect(400);
    expect(res.body.code).toBe('NOT_PUBLISHABLE');
    expect(res.body.fields).toEqual([
      { field: 'categoryId', message: 'Nashr uchun kategoriya tanlang' },
      { field: 'price', message: 'Nashr uchun narx 0 dan katta boʻlishi kerak' },
    ]);
  });

  it('kirmagan → 401; Administrator ham ishlaydi', async () => {
    await request(t.server).get('/admin/products').expect(401);
    await adminAgent.get('/admin/products').expect(200);
  });
});

describe('TC2: nom o‘zgarsa — yangi havola, eskisi 301', () => {
  it('eski havola → 301, utm saqlanadi; ikki marta o‘zgarsa ham birinchi havola bir sakrashda oxirgisiga', async () => {
    const { body: product } = await create({ nameUz: 'Qora krossovka', status: 'PUBLISHED' }).expect(201);
    const first = product.slug;
    const { body: renamed } = await agent.patch(`/admin/products/${product.id}`).send({ version: 1, nameUz: 'Qora krossovka, charm' }).expect(200);
    expect(renamed.slug).toBe('qora-krossovka-charm');
    expect(renamed.oldSlugs).toEqual([first]);

    const moved = await publicGet(first, '?lang=uz&utm_source=instagram&utm_campaign=kuzgi_aksiya').expect(301);
    expect(moved.headers.location).toBe('/catalog/products/qora-krossovka-charm?lang=uz&utm_source=instagram&utm_campaign=kuzgi_aksiya');
    expect(moved.body).toMatchObject({ code: 'MOVED_PERMANENTLY', slug: 'qora-krossovka-charm' });

    const { body: again } = await agent.patch(`/admin/products/${product.id}`).send({ version: 2, nameUz: 'Krossovka Stride' }).expect(200);
    const hop = await publicGet(first).expect(301);
    expect(hop.body.slug).toBe(again.slug);
    await publicGet(again.slug).expect(200);
  });

  it('eski nomiga qaytsa — havola yana o‘ziniki, ortiqcha yo‘naltirish qolmaydi', async () => {
    const { body: product } = await create({ nameUz: 'Sport soat', status: 'PUBLISHED' }).expect(201);
    await agent.patch(`/admin/products/${product.id}`).send({ version: 1, nameUz: 'Sport soat, yangi' }).expect(200);
    const { body: back } = await agent.patch(`/admin/products/${product.id}`).send({ version: 2, nameUz: 'Sport soat' }).expect(200);
    expect(back.slug).toBe('sport-soat');
    expect(back.oldSlugs).toEqual(['sport-soat-yangi']);
  });

  it('qoralamada nom o‘zgarsa eski havola saqlanmaydi (saytda ko‘rinmagan)', async () => {
    const { body: product } = await create({ nameUz: 'Lofer' }).expect(201);
    const { body } = await agent.patch(`/admin/products/${product.id}`).send({ version: 1, nameUz: 'Lofer, qora' }).expect(200);
    expect(body.oldSlugs).toEqual([]);
  });

  it('C: ikkita mahsulot nomi bir xil → havolalar farqli; band havolani qo‘lda berish → 409', async () => {
    const { body: a } = await create({ nameUz: 'Paxta futbolka' }).expect(201);
    const { body: b } = await create({ nameUz: 'Paxta futbolka' }).expect(201);
    expect(a.slug).toBe('paxta-futbolka');
    expect(b.slug).toBe('paxta-futbolka-2');
    const res = await agent.patch(`/admin/products/${b.id}`).send({ version: 1, slug: 'paxta-futbolka' }).expect(409);
    expect(res.body).toMatchObject({ code: 'SLUG_TAKEN', fields: [{ field: 'slug', message: 'Bu havola boshqa mahsulotda bor' }] });
  });
});

describe('TC6: nusxa olish', () => {
  it('yangi qoralama, artikul takrorlanmaydi, rasmlar va xususiyatlar bor', async () => {
    const media = await Promise.all(
      [1, 2].map((n) => t.prisma.media.create({ data: { storageKey: `products/test/${n}.jpg`, mimeType: 'image/jpeg', sizeBytes: 1000, status: 'READY' } })),
    );
    const { body: source } = await create({
      nameUz: 'Charm sumka',
      sku: 'NF-7001',
      status: 'PUBLISHED',
      images: media.map((item) => ({ mediaId: item.id, altUz: 'Sumka' })),
      attributes: [{ nameUz: 'Material', valueUz: 'Charm', nameRu: 'Материал', valueRu: 'Кожа' }],
    }).expect(201);

    const { body: copy } = await agent.post(`/admin/products/${source.id}/duplicate`).expect(201);
    expect(copy).toMatchObject({ status: 'DRAFT', nameUz: 'Charm sumka (nusxa)', sku: 'NF-7001-2', publishedAt: null, viewCount: 0, orderCount: 0 });
    expect(copy.slug).not.toBe(source.slug);
    expect(copy.images.map((image: { mediaId: number }) => image.mediaId)).toEqual(media.map((item) => item.id));
    expect(copy.attributes).toEqual(source.attributes);

    const { body: second } = await agent.post(`/admin/products/${source.id}/duplicate`).expect(201);
    expect(second.sku).toBe('NF-7001-3');
    // Nusxadan nusxa ham asl artikul bo'yicha davom etadi
    const { body: third } = await agent.post(`/admin/products/${copy.id}/duplicate`).expect(201);
    expect(third.sku).toBe('NF-7001-4');
  });
});

describe('TC7: ommaviy amallar', () => {
  it('10 tasini yashirish → hammasi yashirinadi', async () => {
    const ids = [];
    for (let i = 0; i < 10; i++) ids.push((await create({ status: 'PUBLISHED' }).expect(201)).body.id);
    const { body } = await agent.post('/admin/products/bulk').send({ ids, action: 'hide' }).expect(200);
    expect(body).toEqual({ action: 'hide', succeeded: ids, failed: [] });
    expect(await t.prisma.product.count({ where: { id: { in: ids }, status: 'HIDDEN' } })).toBe(10);
  });

  it('bittasi xato bo‘lsa — qolganlari bajariladi, xatosi qaysi mahsulot ekani bilan', async () => {
    const good = (await create().expect(201)).body.id;
    const noCategory = (await create({ categoryId: null }).expect(201)).body.id;
    const { body } = await agent.post('/admin/products/bulk').send({ ids: [good, noCategory, 999_999], action: 'publish' }).expect(200);
    expect(body.succeeded).toEqual([good]);
    expect(body.failed).toEqual([
      { id: noCategory, code: 'NOT_PUBLISHABLE', message: 'Nashr qilish uchun majburiy maydonlar toʻldirilmagan', fields: [{ field: 'categoryId', message: 'Nashr uchun kategoriya tanlang' }] },
      { id: 999_999, code: 'NOT_FOUND', message: 'Mahsulot topilmadi' },
    ]);
  });

  it('kategoriyaga ko‘chirish; mavjud bo‘lmagan kategoriya → 400', async () => {
    const ids = [(await create({ categoryId: null }).expect(201)).body.id, (await create({ categoryId: null }).expect(201)).body.id];
    await agent.post('/admin/products/bulk').send({ ids, action: 'setCategory', categoryId }).expect(200);
    expect(await t.prisma.product.count({ where: { id: { in: ids }, categoryId } })).toBe(2);
    await agent.post('/admin/products/bulk').send({ ids, action: 'setCategory', categoryId: 999_999 }).expect(400);
    await agent.post('/admin/products/bulk').send({ ids, action: 'setCategory' }).expect(400);
  });

  it('BE-04: 50 tasini yashirish → har biri bo‘yicha jurnal yozuvi (Menejer nomidan)', async () => {
    const ids = [];
    for (let i = 0; i < 50; i++) ids.push((await create({ nameUz: `Ommaviy ${i}`, status: 'PUBLISHED' }).expect(201)).body.id);
    await agent.post('/admin/products/bulk').send({ ids, action: 'hide' }).expect(200);
    const logs = await t.prisma.auditLog.findMany({ where: { action: 'product.update', entityId: { in: ids.map(String) } } });
    expect(logs).toHaveLength(50);
    for (const log of logs) {
      expect(log.changes).toEqual({ status: { old: 'PUBLISHED', new: 'HIDDEN' } });
      expect(log.actorId).toBe(manager.id);
    }
  });
});

describe('Tahrirlash va jurnal', () => {
  it('BE-04 TC1: narx 239 000 → 189 000 → jurnalda eski va yangi qiymat; tannarxdan past → ogohlantirish', async () => {
    // Tannarxni Administrator kiritadi; Menejer narxni tushirsa ham ogohlantiriladi (summasini ko'rmaydi)
    const { body: product } = await adminAgent.post('/admin/products').send({ nameUz: 'Jun sviter', price: 239_000, costPrice: 200_000, categoryId }).expect(201);
    const { body } = await agent.patch(`/admin/products/${product.id}`).send({ version: 1, price: 189_000 }).expect(200);
    expect(body.warnings).toEqual([{ code: 'PRICE_BELOW_COST', message: 'Narx tannarxdan past' }]);

    const [log] = await t.prisma.auditLog.findMany({ where: { action: 'product.update', entityId: String(product.id) } });
    expect(log).toMatchObject({ actorId: manager.id, actorName: manager.fullName, entityLabel: 'Jun sviter' });
    expect(log.changes).toEqual({ price: { old: 239_000, new: 189_000 } });
  });

  it('aksiyadagi mahsulot narxi tushirilsa — chegirmali narx aksiya bo‘yicha qayta hisoblanadi (500 emas)', async () => {
    const day = 86_400_000;
    const { body: product } = await create({ nameUz: 'Jinsi shim, qora', price: 359_000, status: 'PUBLISHED' }).expect(201);
    // Faqat shu mahsulotga e'lon qilingan faol aksiya
    const promotion = await t.prisma.promotion.create({
      data: {
        nameUz: 'Kuzgi aksiya',
        type: 'PERCENT',
        value: 20,
        rounding: 1_000,
        scope: 'PRODUCTS',
        status: 'ACTIVE',
        startsAt: new Date(Date.now() - day),
        endsAt: new Date(Date.now() + day),
        products: { create: { productId: product.id } },
      },
    });
    await t.prisma.product.update({ where: { id: product.id }, data: { salePrice: 287_000, activePromotionId: promotion.id } });

    const { body } = await agent.patch(`/admin/products/${product.id}`).send({ version: 1, price: 199_000 }).expect(200);
    expect(body).toMatchObject({ price: 199_000, salePrice: 159_000, effectivePrice: 159_000, discountPercent: 20 });
    const site = await publicGet(body.slug).expect(200);
    expect(site.body).toMatchObject({ price: 199_000, salePrice: 159_000, discountPercent: 20 });
    const [log] = await t.prisma.auditLog.findMany({ where: { action: 'product.update', entityId: String(product.id) } });
    expect(log.changes).toEqual({ price: { old: 359_000, new: 199_000 }, salePrice: { old: 287_000, new: 159_000 } });

    // Faol aksiyasiz eskirgan chegirma — olib tashlanadi
    const { body: stale } = await create({ price: 300_000 }).expect(201);
    await t.prisma.product.update({ where: { id: stale.id }, data: { salePrice: 250_000 } });
    const { body: cleared } = await agent.patch(`/admin/products/${stale.id}`).send({ version: 1, price: 200_000 }).expect(200);
    expect(cleared).toMatchObject({ price: 200_000, salePrice: null, effectivePrice: 200_000 });
  });

  it('o‘zgarishsiz saqlash → jurnalga yozilmaydi; tavsif o‘zgarsa — matn emas, belgi yoziladi', async () => {
    const { body: product } = await create({ descriptionUz: { type: 'doc', content: [{ type: 'paragraph' }] } }).expect(201);
    const before = await t.prisma.auditLog.count();
    await agent.patch(`/admin/products/${product.id}`).send({ version: 1, price: product.price }).expect(200);
    expect(await t.prisma.auditLog.count()).toBe(before);

    await agent
      .patch(`/admin/products/${product.id}`)
      .send({ version: 2, descriptionUz: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Uzun matn' }] }] } })
      .expect(200);
    const [log] = await t.prisma.auditLog.findMany({ where: { action: 'product.update', entityId: String(product.id) } });
    expect(Object.keys(log.changes as object)).toEqual(['descriptionUz']);
    expect(JSON.stringify(log.changes)).not.toContain('Uzun matn');
  });

  it('xususiyatlar va rasmlar to‘liq almashtiriladi, tartib saqlanadi', async () => {
    const media = await Promise.all(
      [3, 4, 5].map((n) => t.prisma.media.create({ data: { storageKey: `products/test/${n}.jpg`, mimeType: 'image/jpeg', sizeBytes: 1000 } })),
    );
    const { body: product } = await create({ images: [{ mediaId: media[0].id }] }).expect(201);
    const order = [media[2].id, media[0].id, media[1].id];
    const { body } = await agent
      .patch(`/admin/products/${product.id}`)
      .send({ version: 1, images: order.map((mediaId) => ({ mediaId })), attributes: [{ nameUz: 'Rang', valueUz: 'Qora' }] })
      .expect(200);
    expect(body.images.map((image: { mediaId: number; position: number }) => [image.mediaId, image.position])).toEqual(order.map((id, i) => [id, i]));
    expect(body.attributes).toEqual([{ nameUz: 'Rang', nameRu: null, valueUz: 'Qora', valueRu: null }]);

    const missing = await agent.patch(`/admin/products/${product.id}`).send({ version: 2, images: [{ mediaId: 999_999 }] }).expect(400);
    expect(missing.body.fields).toEqual([{ field: 'images.0.mediaId', message: 'Rasm topilmadi' }]);
    const tooMany = await agent.patch(`/admin/products/${product.id}`).send({ version: 2, images: Array.from({ length: 11 }, () => ({ mediaId: media[0].id })) }).expect(400);
    expect(tooMany.body.fields[0]).toEqual({ field: 'images', message: 'Koʻpi bilan 10 ta rasm' });
  });

  it('noto‘g‘ri ma‘lumot → 400 maydonlar bilan; band artikul → 409', async () => {
    const bad = await agent
      .post('/admin/products')
      .send({ nameUz: '', price: -1, stock: 1.5, shortDescriptionUz: 'a'.repeat(161), videoUrl: 'javascript:alert(1)' })
      .expect(400);
    expect(new Set(bad.body.fields.map((field: { field: string }) => field.field))).toEqual(new Set(['nameUz', 'price', 'stock', 'shortDescriptionUz', 'videoUrl']));
    const letters = await agent.post('/admin/products').send({ nameUz: 'X', price: '12abc' }).expect(400);
    expect(letters.body.fields).toEqual([{ field: 'price', message: 'Narx son boʻlishi kerak' }]);

    await create({ sku: 'nf-9100' }).expect(201);
    const taken = await create({ sku: 'NF-9100' }).expect(409);
    expect(taken.body).toMatchObject({ code: 'SKU_TAKEN', fields: [{ field: 'sku', message: 'Bu artikul boshqa mahsulotda bor' }] });
  });
});

describe('C: ikki admin bir vaqtda saqlasa', () => {
  it('eski versiya bilan saqlash → 409 va ogohlantirish, ustidan yozilmaydi', async () => {
    const { body: product } = await create({ price: 100_000 }).expect(201);
    await agent.patch(`/admin/products/${product.id}`).send({ version: 1, price: 120_000 }).expect(200);
    const late = await agent.patch(`/admin/products/${product.id}`).send({ version: 1, price: 90_000 }).expect(409);
    expect(late.body).toMatchObject({ code: 'VERSION_CONFLICT', details: { currentVersion: 2 } });
    expect((await t.prisma.product.findUniqueOrThrow({ where: { id: product.id } })).price).toBe(120_000);
  });

  it('bir vaqtda ikkita saqlash → bittasi o‘tadi, ikkinchisi 409', async () => {
    const { body: product } = await create().expect(201);
    const adminAgent = await loginAgent(t.server, admin.login, admin.password);
    const results = await Promise.all([
      agent.patch(`/admin/products/${product.id}`).send({ version: 1, price: 111_000 }),
      adminAgent.patch(`/admin/products/${product.id}`).send({ version: 1, price: 222_000 }),
    ]);
    expect(results.map((res) => res.status).toSorted((a, b) => a - b)).toEqual([200, 409]);
  });

  it('version yuborilmasa → 400', async () => {
    const { body: product } = await create().expect(201);
    const res = await agent.patch(`/admin/products/${product.id}`).send({ price: 1 }).expect(400);
    expect(res.body.fields).toEqual([{ field: 'version', message: 'version majburiy' }]);
  });
});

describe('Avtosaqlash', () => {
  it('qoralama saqlanadi, saytdagi ma‘lumotga tegmaydi; «Saqlash»dan keyin tozalanadi', async () => {
    const { body: product } = await create({ nameUz: 'Avto saqlash', status: 'PUBLISHED' }).expect(201);
    await agent.put(`/admin/products/${product.id}/draft`).send({ data: { nameUz: 'Yangi nom (yozilmoqda)' } }).expect(200);
    const { body: withDraft } = await agent.get(`/admin/products/${product.id}`).expect(200);
    expect(withDraft.draft).toEqual({ nameUz: 'Yangi nom (yozilmoqda)' });
    expect(withDraft.version).toBe(1);
    expect((await publicGet(product.slug).expect(200)).body.name).toBe('Avto saqlash');

    const { body: saved } = await agent.patch(`/admin/products/${product.id}`).send({ version: 1, nameUz: 'Avto saqlash 2' }).expect(200);
    expect(saved.draft).toBeNull();
  });
});

describe('Ro‘yxat, qidiruv va Excel', () => {
  let ids: number[] = [];

  beforeAll(async () => {
    await t.prisma.product.deleteMany({});
    const rows = [
      { nameUz: 'Qoʻl kremi, limonli', nameRu: 'Крем для рук, лимон', sku: 'NF-1042', price: 79_000, stock: 0, status: 'PUBLISHED' },
      { nameUz: 'Zigʻir koʻylak', nameRu: 'Льняная рубашка', sku: 'NF-1043', price: 349_000, stock: 3, status: 'DRAFT' },
      { nameUz: 'Jinsi shim', nameRu: null, sku: 'NF-1044', price: 359_000, stock: 30, status: 'PUBLISHED' },
    ];
    ids = [];
    for (const row of rows) ids.push((await create(row).expect(201)).body.id);
  });

  it('artikul bo‘yicha qidiruv → bitta mahsulot; oʻ/o‘ yozilishi farq qilmaydi', async () => {
    const bySku = await agent.get('/admin/products').query({ q: 'NF-1042' }).expect(200);
    expect(bySku.body.items.map((item: { sku: string }) => item.sku)).toEqual(['NF-1042']);
    const apostrophe = await agent.get('/admin/products').query({ q: 'qo‘l kremi' }).expect(200);
    expect(apostrophe.body.total).toBe(1);
    const percent = await agent.get('/admin/products').query({ q: '%' }).expect(200);
    expect(percent.body.total).toBe(0);
  });

  it('holat tablari soni, qoldiq va kategoriya filtri (bolalari bilan)', async () => {
    const { body } = await agent.get('/admin/products').query({ status: 'DRAFT' }).expect(200);
    expect(body.total).toBe(1);
    expect(body.statusCounts).toEqual({ all: 3, DRAFT: 1, PUBLISHED: 2, HIDDEN: 0 });
    expect((await agent.get('/admin/products').query({ stock: 'out' }).expect(200)).body.total).toBe(1);
    expect((await agent.get('/admin/products').query({ stock: 'low' }).expect(200)).body.total).toBe(1);
    expect((await agent.get('/admin/products').query({ categoryId: parentId }).expect(200)).body.total).toBe(3);
    const item = (await agent.get('/admin/products').query({ q: 'NF-1042' }).expect(200)).body.items[0];
    expect(item.availability).toMatchObject({ code: 'OUT_OF_STOCK', label: 'Tugagan' });
  });

  it('TC9: Excel → nom, artikul, narx, qoldiq to‘g‘ri, harflar buzilmagan, qatorlar soni filtrga teng', async () => {
    const { res, rows } = await exportRows(adminAgent, { categoryId: parentId, sort: 'name' });
    expect(res.headers['content-disposition']).toMatch(/filename="mahsulotlar-\d{4}-\d{2}-\d{2}\.xlsx"/);
    expect(rows).toHaveLength(1 + 3);
    const bySku = Object.fromEntries(rows.slice(1).map((row) => [row[1], row]));
    expect(bySku['NF-1042'].slice(0, 11)).toEqual([ids[0], 'NF-1042', 'Qoʻl kremi, limonli', 'Крем для рук, лимон', 'Kiyim › Kurtkalar', 79_000, undefined, undefined, 0, 'Nashr etilgan', 'qol-kremi-limonli']);
    expect(bySku['NF-1043'][2]).toBe('Zigʻir koʻylak');
    expect(bySku['NF-1043'][9]).toBe('Qoralama');

    // Menejer fayli ham filtrga mos, faqat «Tannarx» ustunisiz
    const manager = await exportRows(agent, { categoryId: parentId, sort: 'name' });
    expect(manager.rows).toHaveLength(1 + 3);
    expect(manager.rows[0]).toEqual(['ID', 'Artikul', 'Nomi (uz)', 'Nomi (ru)', 'Kategoriya', 'Narx, soʻm', 'Chegirmali narx, soʻm', 'Qoldiq', 'Holat', 'Havola (slug)']);
  });

  it('o‘chirish → 204, saytda 404, jurnalda yozuv', async () => {
    const { body: product } = await create({ nameUz: 'O‘chiriladigan', status: 'PUBLISHED' }).expect(201);
    await agent.delete(`/admin/products/${product.id}`).expect(204);
    await publicGet(product.slug).expect(404);
    await agent.get(`/admin/products/${product.id}`).expect(404);
    expect(await t.prisma.auditLog.count({ where: { action: 'product.delete', entityId: String(product.id) } })).toBe(1);
  });
});

describe('a2-01: tannarx faqat Administratorga (Menejer ko‘rmaydi va o‘zgartirmaydi)', () => {
  it('ro‘yxat, to‘liq mahsulot, qoralama, saqlash javobi va Excel — Menejerda tannarxsiz; Administratorda bor', async () => {
    const { body: product } = await adminAgent
      .post('/admin/products')
      .send({ nameUz: 'Tannarx tekshiruvi', sku: 'QA-COST-1', price: 250_000, costPrice: 200_000, categoryId, stock: 5, status: 'PUBLISHED' })
      .expect(201);
    expect(product.costPrice).toBe(200_000);
    // Administratorning avtosaqlangan qoralamasida ham tannarx bor (forma holati)
    await adminAgent
      .put(`/admin/products/${product.id}/draft`)
      .send({ data: { nameUz: 'Tannarx tekshiruvi', costPrice: 190_000, _draft: { v: 1, base: { costPrice: 200_000 }, meta: { adminId: admin.id } } } })
      .expect(200);

    const { body: adminView } = await adminAgent.get(`/admin/products/${product.id}`).expect(200);
    expect(adminView).toMatchObject({ costPrice: 200_000, draft: { costPrice: 190_000 } });
    expect((await adminAgent.get('/admin/products').query({ q: 'QA-COST-1' }).expect(200)).body.items[0].costPrice).toBe(200_000);

    const { body: list } = await agent.get('/admin/products').query({ q: 'QA-COST-1' }).expect(200);
    expect(list.items).toHaveLength(1);
    expect(list.items[0]).not.toHaveProperty('costPrice');
    const { body: details } = await agent.get(`/admin/products/${product.id}`).expect(200);
    expect(details).toMatchObject({ id: product.id, price: 250_000, draft: { nameUz: 'Tannarx tekshiruvi' } });
    expect(JSON.stringify(details)).not.toContain('costPrice');
    expect(JSON.stringify(details)).not.toContain('200000');

    const manager = await exportRows(agent, { q: 'QA-COST-1' });
    expect(manager.rows[0]).not.toContain('Tannarx, soʻm');
    expect(manager.rows[1]).toEqual([product.id, 'QA-COST-1', 'Tannarx tekshiruvi', undefined, 'Kiyim › Kurtkalar', 250_000, undefined, 5, 'Nashr etilgan', 'tannarx-tekshiruvi']);
    const full = await exportRows(adminAgent, { q: 'QA-COST-1' });
    expect(full.rows[0][7]).toBe('Tannarx, soʻm');
    expect(full.rows[1][7]).toBe(200_000);
  });

  it('Menejer yuborgan costPrice e‘tiborga olinmaydi; narx tannarxdan past bo‘lsa — ogohlantirish (summasiz)', async () => {
    const { body: product } = await adminAgent.post('/admin/products').send({ nameUz: 'Tannarx o‘zgarmaydi', price: 250_000, costPrice: 200_000, categoryId }).expect(201);

    const { body: saved } = await agent.patch(`/admin/products/${product.id}`).send({ version: 1, price: 150_000, costPrice: 1 }).expect(200);
    expect(saved).not.toHaveProperty('costPrice');
    expect(saved.warnings).toEqual([{ code: 'PRICE_BELOW_COST', message: 'Narx tannarxdan past' }]);
    expect((await t.prisma.product.findUniqueOrThrow({ where: { id: product.id } })).costPrice).toBe(200_000);
    const [log] = await t.prisma.auditLog.findMany({ where: { action: 'product.update', entityId: String(product.id) } });
    expect(log.changes).toEqual({ price: { old: 250_000, new: 150_000 } });

    // Faqat tannarx yuborilsa — hech narsa o'zgarmaydi
    await agent.patch(`/admin/products/${product.id}`).send({ version: 2, costPrice: null }).expect(200);
    expect((await t.prisma.product.findUniqueOrThrow({ where: { id: product.id } })).costPrice).toBe(200_000);

    // Menejer qoralamasida ham tannarx saqlanmaydi (Administrator uni tiklasa, formaga tushmasin)
    await agent
      .put(`/admin/products/${product.id}/draft`)
      .send({ data: { nameUz: 'Menejer qoralamasi', costPrice: 1, _draft: { v: 1, base: { costPrice: 2 }, meta: { adminId: manager.id } } } })
      .expect(200);
    expect((await t.prisma.product.findUniqueOrThrow({ where: { id: product.id } })).draft).toEqual({
      nameUz: 'Menejer qoralamasi',
      _draft: { v: 1, base: {}, meta: { adminId: manager.id } },
    });

    const { body: created } = await create({ nameUz: 'Menejer qo‘shdi', costPrice: 50_000 }).expect(201);
    expect(created).not.toHaveProperty('costPrice');
    expect((await t.prisma.product.findUniqueOrThrow({ where: { id: created.id } })).costPrice).toBeNull();

    // Nusxada tannarx saqlanadi (Administrator ko'radi), Menejer javobida yo'q
    const { body: copy } = await agent.post(`/admin/products/${product.id}/duplicate`).expect(201);
    expect(copy).not.toHaveProperty('costPrice');
    expect((await adminAgent.get(`/admin/products/${copy.id}`).expect(200)).body.costPrice).toBe(200_000);
  });
});

describe('Qidiruv so‘zlari (sinonimlar)', () => {
  it('qo‘shish va o‘zgartirish: trim, bo‘sh → null, 500 belgigacha; nusxaga o‘tadi; jurnalga yoziladi; saytda ko‘rinmaydi', async () => {
    const { body: created } = await create({ nameUz: 'Silk Touch gel, 50 ml', status: 'PUBLISHED', searchKeywords: '  смазка, lubrikant  ' }).expect(201);
    expect(created.searchKeywords).toBe('смазка, lubrikant');
    expect((await agent.get(`/admin/products/${created.id}`).expect(200)).body.searchKeywords).toBe('смазка, lubrikant');
    const createLog = await t.prisma.auditLog.findFirstOrThrow({ where: { action: 'product.create', entityId: String(created.id) } });
    expect(createLog.changes).toMatchObject({ searchKeywords: { old: null, new: 'смазка, lubrikant' } });
    expect(await t.prisma.product.count({ where: { id: created.id, searchText: { contains: 'smazka lubrikant' } } })).toBe(1);

    // Faqat qidiruv so'zlari — jurnalda faqat shu maydon
    const { body: updated } = await agent.patch(`/admin/products/${created.id}`).send({ version: 1, searchKeywords: 'смазка, lubrikant, интим гель' }).expect(200);
    expect(updated).toMatchObject({ version: 2, searchKeywords: 'смазка, lubrikant, интим гель' });
    const [log] = await t.prisma.auditLog.findMany({ where: { action: 'product.update', entityId: String(created.id) } });
    expect(log.changes).toEqual({ searchKeywords: { old: 'смазка, lubrikant', new: 'смазка, lubrikant, интим гель' } });

    const { body: copy } = await agent.post(`/admin/products/${created.id}/duplicate`).expect(201);
    expect(copy.searchKeywords).toBe('смазка, lubrikant, интим гель');
    expect((await t.prisma.product.findUniqueOrThrow({ where: { id: copy.id } })).searchText).toContain('smazka lubrikant intim gel');

    // Saytda — na maydon, na so'zlarning o'zi
    for (const res of [await publicGet(created.slug).expect(200), await publicGet(created.slug).query({ lang: 'ru' }).expect(200), await request(t.server).get(`/catalog/products/${created.slug}/similar`).expect(200)]) {
      expect(JSON.stringify(res.body)).not.toMatch(/searchKeywords|searchText|смазка|lubrikant/);
    }

    const { body: cleared } = await agent.patch(`/admin/products/${created.id}`).send({ version: 2, searchKeywords: '   ' }).expect(200);
    expect(cleared.searchKeywords).toBeNull();
    const tooLong = await agent.patch(`/admin/products/${created.id}`).send({ version: 3, searchKeywords: 'a'.repeat(501) }).expect(400);
    expect(tooLong.body.fields).toEqual([{ field: 'searchKeywords', message: 'Koʻpi bilan 500 belgi' }]);
    await agent.patch(`/admin/products/${created.id}`).send({ version: 3, searchKeywords: 'a'.repeat(500) }).expect(200);
    await create({ searchKeywords: ['смазка'] }).expect(400);
  });
});
