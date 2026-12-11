import request from 'supertest';
import type { Prisma } from '../../src/generated/prisma/client.js';
import { truncateAllTables } from '../../src/prisma/seed/seed.js';
import { StorageService } from '../../src/storage/storage.service.js';
import { createAdmin, createTestApp, loginAgent, type TestApp } from '../support/app.js';

/** BE-13: muharrir matnini tozalash (XSS), shablonlar va umumiy bloklar, to'lov matni, avtosaqlash. */
let t: TestApp;
let admin: ReturnType<typeof request.agent>;
let manager: ReturnType<typeof request.agent>;
let categoryId: number;
let base: string;

type Node = { type: string; attrs?: Record<string, unknown>; content?: Node[]; text?: string; marks?: unknown[] };
const text = (value: string): Node => ({ type: 'text', text: value });
const p = (value: string): Node => ({ type: 'paragraph', content: [text(value)] });
const doc = (...content: unknown[]) => ({ type: 'doc', content });
const media = (n: number, ext = 'jpg') => `${base}media/2026/12/0b6f3a4e-1c2d-4e5f-8a9b-${String(n).padStart(12, '0')}/original.${ext}`;
const json = (value: unknown) => JSON.stringify(value);

let productCounter = 0;
async function product(data: Record<string, unknown> = {}) {
  const res = await admin
    .post('/admin/products')
    .send({ nameUz: `Mahsulot ${++productCounter}`, price: 100_000, categoryId, status: 'PUBLISHED', ...data })
    .expect(201);
  return res.body as { id: number; slug: string; version: number; descriptionUz: Node | null };
}
const site = async (slug: string, lang = 'uz') => (await request(t.server).get(`/catalog/products/${slug}`).query({ lang }).expect(200)).body;
const adminProduct = async (id: number) => (await admin.get(`/admin/products/${id}`).expect(200)).body;
const patch = async (id: number, data: Record<string, unknown>, status = 200) => {
  const { version } = await adminProduct(id);
  return admin.patch(`/admin/products/${id}`).send({ version, ...data }).expect(status);
};

beforeAll(async () => {
  t = await createTestApp();
  await truncateAllTables(t.prisma);
  base = t.app.get(StorageService).publicUrl('');
  const administrator = await createAdmin(t.prisma);
  const menejer = await createAdmin(t.prisma, { role: 'MANAGER' });
  admin = await loginAgent(t.server, administrator.login, administrator.password);
  manager = await loginAgent(t.server, menejer.login, menejer.password);
  categoryId = (await t.prisma.category.create({ data: { slug: 'kiyim', nameUz: 'Kiyim', nameRu: 'Одежда' } })).id;
});

afterAll(async () => {
  await t?.app.close();
});

describe('XSS tozalash (TC1–TC3)', () => {
  it('TC1: <script>alert(1)</script> saqlash → bazada ham, saytda ham yo‘q', async () => {
    const created = await product({ descriptionUz: '<p>Yumshoq paxta</p><script>alert(1)</script>' });
    expect(created.descriptionUz).toEqual(doc(p('Yumshoq paxta')));
    const stored = await t.prisma.product.findUniqueOrThrow({ where: { id: created.id } });
    expect(json(stored.descriptionUz)).not.toMatch(/script|alert/);
    expect(json((await site(created.slug)).description)).not.toMatch(/script|alert/);

    // Faqat skript — matn bo'sh (null)
    expect((await patch(created.id, { descriptionUz: '<script>alert(1)</script>' })).body.descriptionUz).toBeNull();
  });

  it('TC2: <img onerror>, javascript: havola, begona iframe → tozalanadi (HTML ham, JSON ham)', async () => {
    const html = await product({ descriptionUz: '<p>Bu <a href="javascript:alert(1)">havola</a><img src=x onerror="alert(1)"></p><iframe src="https://evil.example/x"></iframe>' });
    expect(html.descriptionUz).toEqual(doc(p('Bu havola')));

    const fromJson = await product({
      descriptionUz: doc(
        { type: 'paragraph', attrs: { onclick: 'alert(1)' }, content: [{ type: 'text', text: 'bos', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] }] },
        { type: 'image', attrs: { src: media(1), alt: 'x', onerror: 'alert(1)' } },
        { type: 'image', attrs: { src: 'https://evil.example/pixel.gif' } },
        { type: 'iframe', attrs: { src: 'https://evil.example' } },
      ),
    });
    expect(fromJson.descriptionUz).toEqual(doc(p('bos'), { type: 'image', attrs: { src: media(1), alt: 'x' } }));
    expect(json((await site(fromJson.slug)).description)).not.toMatch(/alert|evil|onerror|onclick|javascript/);
  });

  it('TC3: YouTube va Instagram Reels → o‘tadi; boshqa iframe → o‘chiriladi', async () => {
    const created = await product({
      descriptionUz:
        '<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ"></iframe><iframe src="https://www.instagram.com/reel/C9abcDEF123/embed"></iframe><iframe src="https://player.vimeo.com/video/1"></iframe>',
    });
    const content = (await site(created.slug)).description.content as Node[];
    expect(content).toEqual([
      { type: 'youtube', attrs: { src: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' } },
      { type: 'instagram', attrs: { src: 'https://www.instagram.com/reel/C9abcDEF123/' } },
    ]);
  });

  it('bazaga to‘g‘ridan-to‘g‘ri yozilgan zararli matn ham saytga tozalanib chiqadi', async () => {
    const created = await product({ descriptionUz: doc(p('toza')) });
    await t.prisma.product.update({
      where: { id: created.id },
      data: { descriptionUz: doc(p('eski'), { type: 'script', content: [text('alert(1)')] }, { type: 'image', attrs: { src: 'https://evil.example/a.jpg' } }) as Prisma.InputJsonValue },
    });
    expect((await site(created.slug)).description).toEqual(doc(p('eski')));
  });

  it('POST /admin/editor/clean — toza hujjat va nima olib tashlangani (admin ogohlantirishi uchun)', async () => {
    const res = await manager.post('/admin/editor/clean').send({ content: '<p onclick="x()">Salom <a href="javascript:alert(1)">bos</a></p><script>alert(1)</script>' }).expect(200);
    expect(res.body.doc).toEqual(doc(p('Salom bos')));
    expect(Object.fromEntries((res.body.removed as { code: string; count: number }[]).map((item) => [item.code, item.count]))).toEqual({ SCRIPT: 2, UNSAFE_LINK: 1 });
  });
});

describe('TC4: barcha bloklar saqlanib qayta ochilganda o‘zgarmaydi', () => {
  it('jadval (birlashgan katak), galereya, eslatma, savol-javob, tugma — admin va saytda bir xil', async () => {
    const cell = (type: string, value: string, attrs: Record<string, unknown> = {}) => ({ type, attrs: { colspan: 1, rowspan: 1, colwidth: null, ...attrs }, content: [p(value)] });
    const rich = doc(
      { type: 'heading', attrs: { textAlign: null, level: 3 }, content: [text('Oʻlchamlar')] },
      {
        type: 'table',
        content: [
          { type: 'tableRow', content: [cell('tableHeader', 'Oʻlcham'), cell('tableHeader', 'Koʻkrak'), cell('tableHeader', 'Boʻy')] },
          { type: 'tableRow', content: [cell('tableCell', 'S/M', { rowspan: 2 }), cell('tableCell', '88–100', { colspan: 2 })] },
          { type: 'tableRow', content: [cell('tableCell', '96'), cell('tableCell', '176')] },
        ],
      },
      { type: 'gallery', content: [1, 2, 3].map((n) => ({ type: 'image', attrs: { src: media(n), alt: `Rasm ${n}` } })) },
      { type: 'callout', attrs: { variant: 'warning' }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Oldindan toʻlov — 50%', marks: [{ type: 'bold' }] }] }] },
      { type: 'details', content: [{ type: 'detailsSummary', content: [text('Qaytarsa boʻladimi?')] }, { type: 'detailsContent', content: [p('Ha, 14 kun ichida')] }] },
      { type: 'button', attrs: { kind: 'telegram', text: 'Telegramda yozish', href: 'https://t.me/nafis_uz' } },
      { type: 'button', attrs: { kind: 'whatsapp', text: 'WhatsApp', href: 'https://wa.me/998901234567' } },
    );
    const created = await product({ descriptionUz: rich });
    expect(created.descriptionUz).toEqual(rich);
    expect((await adminProduct(created.id)).descriptionUz).toEqual(rich);
    expect((await site(created.slug)).description).toEqual(rich);
    // Qayta saqlash (forma o'zgartirilmagan) — matn o'sha-o'sha
    await patch(created.id, { descriptionUz: (await adminProduct(created.id)).descriptionUz });
    expect((await adminProduct(created.id)).descriptionUz).toEqual(rich);
  });
});

describe('Shablonlar va umumiy bloklar (TC5, chekka holatlar)', () => {
  const warranty = doc({ type: 'callout', attrs: { variant: 'success' }, content: [p('Kafolat 12 oy')] });
  const block = (templateId: number, value = 'eski nusxa') => ({ type: 'sharedBlock', attrs: { templateId }, content: [p(value)] });

  it('TC5: umumiy blokni o‘zgartirish → uni ishlatgan 3 mahsulotda yangilanadi; ishlatmagani o‘zgarmaydi', async () => {
    const template = (await manager.post('/admin/editor/templates').send({ name: 'Kafolat', isShared: true, contentUz: warranty, contentRu: doc(p('Гарантия 12 месяцев')) }).expect(201)).body;
    expect(template).toMatchObject({ isShared: true, usageCount: 0, products: [] });

    // Mijoz (admin panel) blok ichiga eski nusxani yuborsa ham — shablonning joriy matni qo'yiladi
    const users = [];
    for (let i = 0; i < 3; i++) {
      users.push(await product({ descriptionUz: doc(p(`Tavsif ${i}`), block(template.id)), descriptionRu: doc(p(`Описание ${i}`), block(template.id)) }));
    }
    expect(users[0].descriptionUz).toEqual(doc(p('Tavsif 0'), { type: 'sharedBlock', attrs: { templateId: template.id }, content: warranty.content }));
    const other = await product({ descriptionUz: doc(p('Blok yoʻq')) });
    expect((await manager.get(`/admin/editor/templates/${template.id}`).expect(200)).body).toMatchObject({ usageCount: 3 });
    const versions = await Promise.all(users.map(async (user) => (await adminProduct(user.id)).version as number));

    const updated = await manager.patch(`/admin/editor/templates/${template.id}`).send({ contentUz: doc(p('Kafolat 24 oy')) }).expect(200);
    expect(updated.body).toMatchObject({ updatedProducts: 3, usageCount: 3 });

    for (const [index, user] of users.entries()) {
      const view = await site(user.slug);
      expect(view.description).toEqual(doc(p(`Tavsif ${index}`), p('Kafolat 24 oy')));
      // Ruscha tavsifda — ruscha matn (o'zgarmagan)
      expect((await site(user.slug, 'ru')).description).toEqual(doc(p(`Описание ${index}`), p('Гарантия 12 месяцев')));
      // Versiya oshmaydi — ochiq formadan saqlash 409 bermaydi
      expect((await adminProduct(user.id)).version).toBe(versions[index]);
    }
    expect((await site(other.slug)).description).toEqual(doc(p('Blok yoʻq')));

    // Ochiq formadagi eski nusxa bilan saqlansa ham — joriy matn qoladi
    await patch(users[0].id, { descriptionUz: doc(p('Tavsif 0 (tahrir)'), block(template.id, 'Kafolat 12 oy')) });
    expect((await site(users[0].slug)).description).toEqual(doc(p('Tavsif 0 (tahrir)'), p('Kafolat 24 oy')));

    // Nusxa olingan mahsulot ham kuzatiladi
    const copy = (await admin.post(`/admin/products/${users[1].id}/duplicate`).expect(201)).body;
    expect((await manager.get(`/admin/editor/templates/${template.id}`).expect(200)).body.usageCount).toBe(4);

    // Blok olib tashlansa — ro'yxatdan chiqadi
    await patch(copy.id, { descriptionUz: doc(p('Bloksiz')), descriptionRu: null });
    expect((await manager.get(`/admin/editor/templates/${template.id}`).expect(200)).body.usageCount).toBe(3);
  });

  it('umumiy blok o‘chirilsa → ishlatilgan mahsulotlar soni ko‘rsatilib tasdiq so‘raladi; tasdiqdan keyin matn oddiy matn bo‘lib qoladi', async () => {
    const template = (await manager.post('/admin/editor/templates').send({ name: 'Yetkazish eslatmasi', isShared: true, contentUz: doc(p('Toshkent boʻylab 1 kunda')) }).expect(201)).body;
    const users = [];
    for (let i = 0; i < 3; i++) users.push(await product({ descriptionUz: doc(p(`M${i}`), block(template.id)) }));

    const conflict = await manager.delete(`/admin/editor/templates/${template.id}`).expect(409);
    expect(conflict.body).toMatchObject({ code: 'TEMPLATE_IN_USE', details: { usageCount: 3 } });
    expect(conflict.body.message).toContain('3 ta mahsulotda');
    expect(conflict.body.details.products).toHaveLength(3);
    expect(await t.prisma.editorTemplate.count({ where: { id: template.id } })).toBe(1);

    await manager.delete(`/admin/editor/templates/${template.id}`).query({ confirm: 'true' }).expect(204);
    expect(await t.prisma.editorTemplate.count({ where: { id: template.id } })).toBe(0);
    for (const [index, user] of users.entries()) {
      const stored = (await adminProduct(user.id)).descriptionUz;
      expect(stored).toEqual(doc(p(`M${index}`), p('Toshkent boʻylab 1 kunda')));
    }
    const audit = await t.prisma.auditLog.findFirstOrThrow({ where: { action: 'template.delete' }, orderBy: { id: 'desc' } });
    expect(audit.changes).toMatchObject({ usageCount: 3, updatedProducts: 3 });
  });

  it('o‘chirishda content=remove — mahsulotlardan ham olib tashlanadi; oddiy shablon — tasdiqsiz', async () => {
    const template = (await manager.post('/admin/editor/templates').send({ name: 'Eskirgan aksiya', isShared: true, contentUz: doc(p('−20% faqat bugun')) }).expect(201)).body;
    const user = await product({ descriptionUz: doc(p('Asosiy'), block(template.id)) });
    await manager.delete(`/admin/editor/templates/${template.id}`).query({ confirm: 'true', content: 'remove' }).expect(204);
    expect((await adminProduct(user.id)).descriptionUz).toEqual(doc(p('Asosiy')));

    const plain = (await manager.post('/admin/editor/templates').send({ name: 'Parvarish', contentUz: '<p>30° da yuving</p>' }).expect(201)).body;
    expect(plain).toMatchObject({ isShared: false, usageCount: null, contentUz: doc(p('30° da yuving')) });
    await manager.delete(`/admin/editor/templates/${plain.id}`).expect(204);
  });

  it('yo‘q yoki umumiy bo‘lmagan shablonga havola — oddiy matnga aylanadi', async () => {
    const plain = (await manager.post('/admin/editor/templates').send({ name: 'Oddiy', contentUz: doc(p('nusxa')) }).expect(201)).body;
    const created = await product({ descriptionUz: doc(block(999_999, 'yoʻq shablon'), block(plain.id, 'oddiy shablon')) });
    expect(created.descriptionUz).toEqual(doc(p('yoʻq shablon'), p('oddiy shablon')));
    expect(await t.prisma.productTemplateUsage.count({ where: { productId: created.id } })).toBe(0);
  });

  it('ro‘yxat, nom bandligi, tur o‘zgarmaydi, noto‘g‘ri kiritma → 400/409', async () => {
    const list = (await manager.get('/admin/editor/templates').expect(200)).body.items as { name: string; isShared: boolean; preview: string }[];
    expect(list.find((item) => item.name === 'Kafolat')).toMatchObject({ isShared: true, preview: 'Kafolat 24 oy' });
    expect((await manager.get('/admin/editor/templates').query({ shared: 'false' }).expect(200)).body.items.every((item: { isShared: boolean }) => !item.isShared)).toBe(true);

    const taken = await manager.post('/admin/editor/templates').send({ name: 'kafolat', contentUz: doc(p('x')) }).expect(409);
    expect(taken.body).toMatchObject({ code: 'TEMPLATE_NAME_TAKEN', fields: [{ field: 'name', message: 'Bu nom band' }] });
    const empty = await manager.post('/admin/editor/templates').send({ name: 'Boʻsh', contentUz: '<p> </p><script>x</script>' }).expect(400);
    expect(empty.body.fields).toEqual([{ field: 'contentUz', message: "Shablon matni bo'sh — matn, rasm yoki boshqa blok qo'shing" }]);
    const shared = list.find((item) => item.name === 'Kafolat') as unknown as { id: number };
    expect((await manager.patch(`/admin/editor/templates/${shared.id}`).send({ isShared: false }).expect(400)).body.fields[0]).toEqual({ field: 'isShared', message: "Bunday maydon yo'q" });
    expect((await manager.delete(`/admin/editor/templates/${shared.id}`).query({ content: 'hammasi' }).expect(400)).body.fields[0].field).toBe('content');
    await manager.get('/admin/editor/templates/999999').expect(404);
    expect((await manager.post('/admin/editor/templates').send({ name: 'X', contentUz: { type: 'paragraph' } }).expect(400)).body.fields[0].field).toBe('contentUz');
  });
});

describe('TC6: to‘lov va yetkazish matni — umumiy yoki mahsulotga alohida', () => {
  it('mahsulotda alohida matn → o‘sha chiqadi; o‘chirilsa (null yoki bo‘sh) → umumiy matn qaytadi', async () => {
    await admin.patch('/admin/settings/deliveryTerms').send({ uz: '<p>Umumiy: Toshkent boʻylab 30 000 soʻm</p><script>x</script>', ru: doc(p('Общие условия')) }).expect(200);
    const stored = (await t.prisma.setting.findUniqueOrThrow({ where: { key: 'deliveryTerms' } })).value;
    expect(stored).toEqual({ uz: doc(p('Umumiy: Toshkent boʻylab 30 000 soʻm')), ru: doc(p('Общие условия')) });

    const created = await product({ deliveryTermsUz: doc(p('Bu mahsulot: faqat oldindan toʻlov')) });
    expect((await site(created.slug)).deliveryTerms).toEqual({ source: 'product', content: doc(p('Bu mahsulot: faqat oldindan toʻlov')) });
    // Ruscha alohida matn yo'q — o'zbekchasi (mahsulotniki)
    expect((await site(created.slug, 'ru')).deliveryTerms.source).toBe('product');

    await patch(created.id, { deliveryTermsUz: null });
    expect((await site(created.slug)).deliveryTerms).toEqual({ source: 'default', content: doc(p('Umumiy: Toshkent boʻylab 30 000 soʻm')) });
    expect((await site(created.slug, 'ru')).deliveryTerms).toEqual({ source: 'default', content: doc(p('Общие условия')) });

    // Muharrirda matn o'chirib tashlansa — bo'sh hujjat keladi: u ham «yo'q» deb olinadi
    await patch(created.id, { deliveryTermsUz: doc({ type: 'paragraph' }) });
    expect((await adminProduct(created.id)).deliveryTermsUz).toBeNull();
    expect((await site(created.slug)).deliveryTerms.source).toBe('default');
  });
});

describe('TC7: avtosaqlash nashr qilingan versiyaga tegmaydi', () => {
  it('avtosaqlash → saytda eski matn; «Saqlash»dan keyin yangisi; qoralama ham tozalanadi', async () => {
    const created = await product({ descriptionUz: doc(p('Eski matn')) });
    const draft = { nameUz: 'Yangi nom', descriptionUz: '<p>Yangi matn</p><script>alert(1)</script>', price: 120_000 };
    const saved = await admin.put(`/admin/products/${created.id}/draft`).send({ data: draft }).expect(200);
    expect(saved.body.draftSavedAt).toBeTruthy();

    expect((await site(created.slug)).description).toEqual(doc(p('Eski matn')));
    const view = await adminProduct(created.id);
    expect(view.descriptionUz).toEqual(doc(p('Eski matn')));
    expect(view.draft).toEqual({ nameUz: 'Yangi nom', descriptionUz: doc(p('Yangi matn')), price: 120_000 });
    expect(view.version).toBe(created.version);

    await patch(created.id, { descriptionUz: view.draft.descriptionUz });
    expect((await site(created.slug)).description).toEqual(doc(p('Yangi matn')));
    expect((await adminProduct(created.id)).draft).toBeNull();
  });
});

describe('Katta kontent, sahifalar, rollar, xatolar', () => {
  it('juda katta kontent (50 rasm, ~100 000 belgi) → saqlanadi, sekinlashmaydi', async () => {
    const blocks: unknown[] = [];
    for (let i = 0; i < 2000; i++) {
      blocks.push(p(`${i}. Paxtali futbolka, yumshoq va qulay, har kuni kiyish uchun.`.slice(0, 50)));
      if (i % 40 === 0) blocks.push({ type: 'image', attrs: { src: media(i / 40 + 1), alt: null } });
    }
    const big = doc(...blocks);
    expect(json(big).length).toBeGreaterThan(100_000);
    const created = await product();
    const started = performance.now();
    await patch(created.id, { descriptionUz: big });
    const view = await site(created.slug);
    const elapsed = performance.now() - started;
    expect((view.description.content as Node[]).filter((node) => node.type === 'image')).toHaveLength(50);
    expect(view.description).toEqual(big);
    expect(elapsed).toBeLessThan(3000);
  });

  it('statik sahifa: HTML matn tozalanadi, saytda zararli kod yo‘q', async () => {
    const page = await admin.post('/admin/pages').send({ titleUz: 'Kafolat shartlari', status: 'PUBLISHED', contentUz: '<h2>Kafolat</h2><p>12 oy</p><img src=x onerror=alert(1)><script>alert(1)</script>' }).expect(201);
    expect(page.body.contentUz).toEqual(doc({ type: 'heading', attrs: { level: 2 }, content: [text('Kafolat')] }, p('12 oy')));
    const view = await request(t.server).get(`/site/pages/${page.body.slug}`).expect(200);
    expect(json(view.body.content)).not.toMatch(/alert|onerror|script/);
  });

  it('rollar: tokensiz 401; Menejer — shablonlar va tozalash 2xx; sahifa va umumiy matn — faqat Administrator', async () => {
    await request(t.server).get('/admin/editor/templates').expect(401);
    await request(t.server).post('/admin/editor/clean').send({ content: '<p>x</p>' }).expect(401);
    await manager.get('/admin/editor/templates').expect(200);
    await manager.post('/admin/editor/clean').send({ content: '<p>x</p>' }).expect(200);
    await manager.patch('/admin/settings/deliveryTerms').send({ uz: '<p>x</p>' }).expect(403);
    await manager.post('/admin/pages').send({ titleUz: 'X', contentUz: '<p>x</p>' }).expect(403);
  });

  it('noto‘g‘ri kiritma → 400 maydon nomi bilan (500 emas)', async () => {
    const created = await product();
    const wrongType = await patch(created.id, { descriptionUz: 42 }, 400);
    expect(wrongType.body.fields[0]).toEqual({ field: 'descriptionUz', message: 'Muharrir hujjati ({ type: "doc", content: [...] }) yoki HTML matn kutilgan' });

    let deep: unknown = text('chuqur');
    for (let i = 0; i < 200; i++) deep = { type: 'blockquote', content: [deep] };
    const tooDeep = await patch(created.id, { descriptionUz: doc(deep) }, 400);
    expect(tooDeep.body.fields[0]).toEqual({ field: 'descriptionUz', message: "Matn juda chuqur joylashgan: ichma-ich 40 qavatdan ko'p" });

    const draft = await admin.put(`/admin/products/${created.id}/draft`).send({ data: { descriptionRu: doc(deep) } }).expect(400);
    expect(draft.body.fields[0].field).toBe('data.descriptionRu');

    expect((await manager.post('/admin/editor/clean').send({ content: null }).expect(400)).body.fields[0].field).toBe('content');
  });
});

describe('FE-12, FE-14 TC7: saytda muharrir rasmlari — siqilgan AVIF/WebP variantlari va asl o‘lchami bilan', () => {
  it('mahsulot tavsifi, to‘lov matni, buyurtma sahifasi va statik sahifa: rasmga sources, naturalWidth/Height; bazada saqlanmaydi', async () => {
    const folder = 'media/2026/12/7a1c2d3e-4f5a-4b6c-8d7e-000000000001';
    const variant = (format: string, width: number) => ({ format, purpose: 'responsive', width, height: (width * 3) / 4, key: `${folder}/w${width}.${format}`, sizeBytes: width });
    await t.prisma.media.create({
      data: {
        storageKey: `${folder}/original.jpg`,
        mimeType: 'image/jpeg',
        sizeBytes: 1_060_000,
        width: 2560,
        height: 1920,
        status: 'READY',
        variants: [variant('webp', 400), variant('avif', 400), variant('webp', 800), variant('avif', 800)],
      },
    });
    // Siqilishi hali tugamagan rasm: o'lchami bor, variant yo'q — sayt asl faylni ko'rsatadi
    const pending = 'media/2026/12/7a1c2d3e-4f5a-4b6c-8d7e-000000000002';
    await t.prisma.media.create({ data: { storageKey: `${pending}/original.png`, mimeType: 'image/png', sizeBytes: 900_000, width: 1200, height: 900 } });

    const ready = `${base}${folder}/original.jpg`;
    const description = doc(
      { type: 'image', attrs: { src: ready, alt: 'Sumka', caption: 'Yaqindan', width: '50%' } },
      { type: 'gallery', content: [{ type: 'image', attrs: { src: ready } }, { type: 'image', attrs: { src: `${base}${pending}/original.png` } }, { type: 'image', attrs: { src: media(9) } }] },
    );
    const terms = doc(p('Toshkent boʻylab'), { type: 'image', attrs: { src: ready } });
    const created = await product({ descriptionUz: description, deliveryTermsUz: terms });

    const sources = [
      { type: 'image/avif', srcset: `${base}${folder}/w400.avif 400w, ${base}${folder}/w800.avif 800w` },
      { type: 'image/webp', srcset: `${base}${folder}/w400.webp 400w, ${base}${folder}/w800.webp 800w` },
    ];
    const withFile = { naturalWidth: 2560, naturalHeight: 1920, sources };
    const expected = doc(
      { type: 'image', attrs: { src: ready, alt: 'Sumka', caption: 'Yaqindan', width: '50%', ...withFile } },
      {
        type: 'gallery',
        content: [
          { type: 'image', attrs: { src: ready, ...withFile } },
          { type: 'image', attrs: { src: `${base}${pending}/original.png`, naturalWidth: 1200, naturalHeight: 900, sources: [] } },
          // Bazada yo'q fayl — o'zgarishsiz (asl manzil)
          { type: 'image', attrs: { src: media(9) } },
        ],
      },
    );
    const view = await site(created.slug);
    expect(view.description).toEqual(expected);
    expect(view.deliveryTerms).toEqual({ source: 'product', content: doc(p('Toshkent boʻylab'), { type: 'image', attrs: { src: ready, ...withFile } }) });
    // Ruscha tavsif yo'q — o'zbekchasi, rasmlari bilan
    expect((await site(created.slug, 'ru')).description).toEqual(expected);

    // Reklama buyurtma sahifasi ham xuddi shunday
    const orderPage = (await request(t.server).get(`/catalog/order-page/${created.slug}`).query({ lang: 'uz' }).expect(200)).body;
    expect(orderPage.product.description).toEqual(expected);

    // Bazada (admin panel) — faqat muharrir atributlari; sayt javobi qayta saqlansa ham qo'shimcha atributlar tushib qoladi
    expect((await adminProduct(created.id)).descriptionUz).toEqual(description);
    await patch(created.id, { descriptionUz: view.description });
    expect((await adminProduct(created.id)).descriptionUz).toEqual(description);

    // Statik sahifa (ADM-11) — o'sha renderer, o'sha variantlar
    const page = await admin.post('/admin/pages').send({ titleUz: 'Biz haqimizda rasm bilan', status: 'PUBLISHED', contentUz: doc(p('Ustaxona'), { type: 'image', attrs: { src: ready, alt: 'Ustaxona' } }) }).expect(201);
    const pageView = (await request(t.server).get(`/site/pages/${page.body.slug}`).expect(200)).body;
    expect(pageView.content).toEqual(doc(p('Ustaxona'), { type: 'image', attrs: { src: ready, alt: 'Ustaxona', ...withFile } }));
    expect(page.body.contentUz.content[1].attrs).not.toHaveProperty('sources');
  });
});
