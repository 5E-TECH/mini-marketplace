import request from 'supertest';
import { toTashkentInput } from '../../src/common/time.js';
import { truncateAllTables } from '../../src/prisma/seed/seed.js';
import { SettingsService } from '../../src/settings/settings.service.js';
import { createAdmin, createTestApp, loginAgent, type TestApp } from '../support/app.js';

/** BE-12: bannerlar, bosh sahifa bloklari, statik sahifalar va sozlamalar — admin va sayt. */
let t: TestApp;
let admin: ReturnType<typeof request.agent>;
let manager: ReturnType<typeof request.agent>;
let image: number;
let promotionId: number;
let categoryId: number;

const doc = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
const local = (offsetMs: number) => toTashkentInput(new Date(Date.now() + offsetMs));
const HOUR = 3600_000;
const site = (path: string, lang = 'uz') => request(t.server).get(path).query({ lang });
const homeBanners = async (lang = 'uz') => ((await site('/site/home', lang).expect(200)).body.banners as { id: number; title: string; path: string | null }[]);

let mediaCounter = 0;
/** Bazadagi rasm yozuvi (fayl xotirada bo'lmasa ham ko'rinishlar uchun yetarli) */
async function newImage(width = 1440, height = 560) {
  const n = String(++mediaCounter).padStart(12, '0');
  return (await t.prisma.media.create({ data: { storageKey: `media/2026/12/00000000-0000-4000-8000-${n}/original.jpg`, mimeType: 'image/jpeg', sizeBytes: 1000, width, height, status: 'READY' } })).id;
}

async function banner(data: Record<string, unknown> = {}) {
  return (await admin.post('/admin/banners').send({ titleUz: 'Banner', targetType: 'PROMOTION', promotionId, desktopImageId: image, ...data }).expect(201)).body as { id: number; state: string };
}

beforeAll(async () => {
  t = await createTestApp();
  await truncateAllTables(t.prisma);
  const administrator = await createAdmin(t.prisma);
  const menejer = await createAdmin(t.prisma, { role: 'MANAGER' });
  admin = await loginAgent(t.server, administrator.login, administrator.password);
  manager = await loginAgent(t.server, menejer.login, menejer.password);
  image = await newImage();
  categoryId = (await t.prisma.category.create({ data: { slug: 'kiyim', nameUz: 'Kiyim', nameRu: 'Одежда' } })).id;
  promotionId = (
    await t.prisma.promotion.create({
      data: { nameUz: 'Kuzgi aksiya', type: 'PERCENT', value: 20, scope: 'ALL', status: 'ACTIVE', startsAt: new Date(Date.now() - 24 * HOUR), endsAt: new Date(Date.now() + 24 * HOUR) },
    })
  ).id;
  await t.prisma.setting.createMany({
    data: [
      { key: 'delivery', value: { tashkentCity: 30_000, tashkentRegion: 45_000, otherRegions: null, freeFrom: 500_000, pickupAddress: { uz: 'Chilonzor 1', ru: null } } },
      { key: 'shop', value: { name: 'Nafis', phone: '+998712000000', telegram: 'nafis_uz', address: { uz: 'Toshkent', ru: 'Ташкент' } } },
    ],
  });
  await t.prisma.page.createMany({
    data: [
      { slug: 'biz-haqimizda', titleUz: 'Biz haqimizda', titleRu: 'О нас', contentUz: doc('Biz haqimizda matn'), contentRu: doc('О нас текст'), status: 'PUBLISHED', position: 0 },
      { slug: 'yetkazib-berish-va-tolov', titleUz: 'Yetkazib berish va toʻlov', titleRu: 'Доставка и оплата', contentUz: doc('Yetkazish'), contentRu: doc('Доставка'), status: 'PUBLISHED', position: 1 },
      { slug: 'aloqa', titleUz: 'Aloqa', contentUz: doc('Aloqa'), status: 'PUBLISHED', position: 2 },
      { slug: 'ommaviy-oferta', titleUz: 'Ommaviy oferta', contentUz: doc('Oferta matni'), status: 'PUBLISHED', position: 3 },
      { slug: 'maxfiylik-siyosati', titleUz: 'Maxfiylik siyosati', contentUz: doc('Maxfiylik'), status: 'PUBLISHED', position: 4 },
    ],
  });
});

afterAll(async () => {
  await t?.app.close();
});

describe('Rollar (TC7)', () => {
  it.each([
    ['get', '/admin/settings'],
    ['patch', '/admin/settings/delivery'],
    ['get', '/admin/banners'],
    ['post', '/admin/banners'],
    ['put', '/admin/banners/order'],
    ['get', '/admin/pages'],
    ['post', '/admin/pages'],
    ['get', '/admin/home-blocks'],
    ['put', '/admin/home-blocks'],
  ] as const)('%s %s: tokensiz 401, Menejer 403', async (method, path) => {
    await request(t.server)[method](path).send({}).expect(401);
    const res = await manager[method](path).send({ tashkentCity: 35_000 }).expect(403);
    expect(res.body).toMatchObject({ code: 'FORBIDDEN' });
  });

  it('TC7: Menejer yetkazish narxini o‘zgartirmoqchi → 403, narx o‘zgarmaydi; Administrator → 200', async () => {
    await manager.patch('/admin/settings/delivery').send({ tashkentCity: 1 }).expect(403);
    expect((await admin.get('/admin/settings').expect(200)).body.delivery.tashkentCity).toBe(30_000);
    await admin.get('/admin/banners').expect(200);
    await admin.get('/admin/pages').expect(200);
    await admin.get('/admin/home-blocks').expect(200);
  });

  it('/admin/settings/telegram (BE-11) — sozlamalar bo‘limlari bilan to‘qnashmaydi', async () => {
    expect((await admin.get('/admin/settings/telegram').expect(200)).body).toHaveProperty('notifyNewOrder');
    expect((await admin.get('/admin/settings/delivery').expect(200)).body).toMatchObject({ tashkentCity: 30_000 });
    expect((await admin.get('/admin/settings/yoq').expect(400)).body.fields[0]).toMatchObject({ field: 'section' });
  });
});

describe('Bannerlar (TC1, TC2, chekka holatlar)', () => {
  it('TC1: muddatli banner → boshlanishda chiqadi, tugaganda yo‘qoladi', async () => {
    const own = await newImage(1200, 500);
    const scheduled = await banner({ titleUz: 'Kelasi hafta', desktopImageId: own, startsAt: local(HOUR), endsAt: local(3 * HOUR) });
    expect(scheduled.state).toBe('SCHEDULED');
    expect((await homeBanners()).map((item) => item.id)).not.toContain(scheduled.id);

    // Boshlanish vaqti keldi
    await admin.patch(`/admin/banners/${scheduled.id}`).send({ startsAt: local(-HOUR) }).expect(200);
    expect((await homeBanners()).map((item) => item.id)).toContain(scheduled.id);

    // Tugash vaqti o'tdi
    const ended = (await admin.patch(`/admin/banners/${scheduled.id}`).send({ endsAt: local(-60_000) }).expect(200)).body;
    expect(ended).toMatchObject({ state: 'ENDED', stateLabel: 'Tugagan' });
    expect((await homeBanners()).map((item) => item.id)).not.toContain(scheduled.id);

    // O'chirilgan bannerning rasmi boshqa joyda ishlatilmasa — tozalanadi
    await admin.delete(`/admin/banners/${scheduled.id}`).expect(204);
    expect(await t.prisma.media.findUnique({ where: { id: own } })).toBeNull();
  });

  it('almashtirilgan rasm: boshqa bannerda ham bo‘lsa — qoladi, bo‘lmasa — o‘chadi', async () => {
    const shared = await newImage();
    const first = await banner({ titleUz: 'Birinchi', desktopImageId: shared, isActive: false });
    const second = await banner({ titleUz: 'Ikkinchi', desktopImageId: shared, isActive: false });
    await admin.patch(`/admin/banners/${first.id}`).send({ desktopImageId: image }).expect(200);
    expect(await t.prisma.media.findUnique({ where: { id: shared } })).not.toBeNull();
    await admin.delete(`/admin/banners/${second.id}`).expect(204);
    expect(await t.prisma.media.findUnique({ where: { id: shared } })).toBeNull();
    await admin.delete(`/admin/banners/${first.id}`).expect(204);
    // Birinchi bannerdagi rasm ham endi hech qayerda yo'q — o'chdi; keyingi testlar uchun yangisi
    expect(await t.prisma.media.findUnique({ where: { id: image } })).toBeNull();
    image = await newImage();
  });

  it('a1-03: banner o‘zgarsa jurnalda faqat formadagi maydonlar — rasm, aksiya yozuvi butunligicha yozilmaydi', async () => {
    const created = await banner({ titleUz: 'Jurnal banneri', isActive: false });
    const mobile = await newImage(750, 560);
    await admin.patch(`/admin/banners/${created.id}`).send({ titleRu: 'Журнал', mobileImageId: mobile, targetType: 'CATEGORY', categoryId }).expect(200);
    const log = await t.prisma.auditLog.findFirstOrThrow({ where: { action: 'banner.update', entityId: String(created.id) }, orderBy: { id: 'desc' } });
    expect(log.changes).toEqual({
      titleRu: { old: null, new: 'Журнал' },
      mobileImageId: { old: null, new: mobile },
      targetType: { old: 'PROMOTION', new: 'CATEGORY' },
      promotionId: { old: promotionId, new: null },
      categoryId: { old: null, new: categoryId },
    });
    // Faqat muddat o'zgarsa — boshqa hech narsa (avval har safar «desktopImage › …», «promotion › …» ham yozilardi)
    await admin.patch(`/admin/banners/${created.id}`).send({ endsAt: '2027-01-31T23:59' }).expect(200);
    const second = await t.prisma.auditLog.findFirstOrThrow({ where: { action: 'banner.update', entityId: String(created.id) }, orderBy: { id: 'desc' } });
    expect(second.changes).toEqual({ endsAt: { old: null, new: '2027-01-31T18:59:00.000Z' } });
    await admin.delete(`/admin/banners/${created.id}`).expect(204);
    // Banner o'chsa, boshqa joyda ishlatilmagan rasmi ham o'chadi — keyingi testlar uchun yangisi
    if (!(await t.prisma.media.findUnique({ where: { id: image } }))) image = await newImage();
  });

  it('bitta ham faol banner yo‘q → bosh sahifa buzilmaydi (bo‘sh ro‘yxat)', async () => {
    const res = await site('/site/home').expect(200);
    expect(res.body.banners).toEqual([]);
    expect(res.body.blocks.length).toBeGreaterThan(0);
    expect(res.headers['cache-control']).toBe('public, max-age=60');
  });

  it('TC2 + ustma-ust muddatlar: hammasi, admin tartibida; tartib o‘zgarsa saytda ham', async () => {
    const a = await banner({ titleUz: 'A', startsAt: local(-2 * HOUR), endsAt: local(2 * HOUR) });
    const b = await banner({ titleUz: 'B', targetType: 'CATEGORY', promotionId: null, categoryId, startsAt: local(-HOUR), endsAt: local(3 * HOUR) });
    const c = await banner({ titleUz: 'C', targetType: 'URL', promotionId: null, url: 'https://t.me/nafis_uz' });
    expect((await homeBanners()).map((item) => item.title)).toEqual(['A', 'B', 'C']);

    await admin.put('/admin/banners/order').send({ ids: [c.id, a.id, b.id] }).expect(200);
    const order = await homeBanners();
    expect(order.map((item) => item.title)).toEqual(['C', 'A', 'B']);
    expect(order.map((item) => item.path)).toEqual(['https://t.me/nafis_uz', `/promotions?promotion=${promotionId}`, '/catalog/kiyim']);
    expect((await admin.get('/admin/banners').expect(200)).body.items.map((item: { id: number }) => item.id)).toEqual([c.id, a.id, b.id]);

    // Tartibda hamma banner bo'lmasa — rad
    expect((await admin.put('/admin/banners/order').send({ ids: [c.id, a.id] }).expect(400)).body.fields[0].field).toBe('ids');
  });

  it('TC2: bosh sahifa bloklari tartibi va yashirish → saytda bir xil', async () => {
    const blocks = [
      { type: 'CATEGORIES', isVisible: true, titleUz: 'Kategoriyalar', titleRu: 'Категории' },
      { type: 'BANNERS', isVisible: true },
      { type: 'HIT_PRODUCTS', isVisible: true, titleUz: 'Xit', titleRu: 'Хиты' },
      { type: 'PROMOTIONS', isVisible: false, titleUz: 'Aksiyalar' },
      { type: 'NEW_PRODUCTS', isVisible: true, titleUz: 'Yangi' },
    ];
    await admin.put('/admin/home-blocks').send({ blocks }).expect(200);
    expect((await site('/site/home', 'ru').expect(200)).body.blocks).toEqual([
      { type: 'CATEGORIES', title: 'Категории' },
      { type: 'BANNERS', title: null },
      { type: 'HIT_PRODUCTS', title: 'Хиты' },
      { type: 'NEW_PRODUCTS', title: 'Yangi' },
    ]);
    expect((await admin.put('/admin/home-blocks').send({ blocks: blocks.slice(0, 4) }).expect(400)).body.fields[0].field).toBe('blocks');
  });

  it('havola `javascript:` va boshqa xavfli havolalar → rad; maqsad va rasm tekshiriladi', async () => {
    for (const url of ['javascript:alert(1)', 'data:text/html,x', '//evil.example', 'http://nafis.uz']) {
      const res = await admin.post('/admin/banners').send({ titleUz: 'X', targetType: 'URL', url, desktopImageId: image }).expect(400);
      expect(res.body.fields).toEqual([{ field: 'url', message: expect.stringContaining('https://') }]);
    }
    expect((await admin.post('/admin/banners').send({ titleUz: 'X', targetType: 'PRODUCT', desktopImageId: image }).expect(400)).body.fields).toEqual([
      { field: 'productId', message: 'Qayerga olib borishini tanlang' },
    ]);
    expect((await admin.post('/admin/banners').send({ titleUz: 'X', targetType: 'PRODUCT', productId: 999_999, desktopImageId: 999_999 }).expect(400)).body.fields).toEqual([
      { field: 'productId', message: 'Topilmadi' },
      { field: 'desktopImageId', message: 'Rasm topilmadi' },
    ]);
    const period = await admin.post('/admin/banners').send({ titleUz: 'X', targetType: 'PROMOTION', promotionId, desktopImageId: image, startsAt: local(HOUR), endsAt: local(-HOUR) }).expect(400);
    expect(period.body.fields).toEqual([{ field: 'endsAt', message: 'Tugash vaqti boshlanishdan keyin boʻlishi kerak' }]);
    expect((await admin.post('/admin/banners').send({ titleUz: 'X', targetType: 'PROMOTION', promotionId, desktopImageId: image, startsAt: '31.12.2026' }).expect(400)).body.fields[0].field).toBe('startsAt');
    await admin.get('/admin/banners/abc').expect(400);
    await admin.patch('/admin/banners/999999').send({ titleUz: 'Y' }).expect(404);
  });

  it('ruscha saytda — ruscha sarlavha, bo‘lmasa o‘zbekcha; adminda ogohlantirish', async () => {
    const ru = await banner({ titleUz: 'Qora juma', titleRu: 'Чёрная пятница', buttonTextUz: 'Koʻrish' });
    const list = await homeBanners('ru');
    expect(list.find((item) => item.id === ru.id)).toMatchObject({ title: 'Чёрная пятница', buttonText: 'Koʻrish' });
    const plain = (await admin.get('/admin/banners').expect(200)).body.items.find((item: { titleUz: string }) => item.titleUz === 'A');
    expect(plain.warnings.map((warning: { code: string }) => warning.code)).toEqual(['NO_MOBILE_IMAGE', 'RU_MISSING']);
  });
});

describe('Statik sahifalar (TC3, TC4, TC8, chekka)', () => {
  const pageId = async (slug: string) => (await t.prisma.page.findUniqueOrThrow({ where: { slug } })).id;
  const version = async (slug: string) => (await t.prisma.page.findUniqueOrThrow({ where: { slug } })).version;

  it('TC3: sahifani qoralama qilish → saytda 404, adminda bor', async () => {
    const id = await pageId('biz-haqimizda');
    await site('/site/pages/biz-haqimizda').expect(200);
    await admin.patch(`/admin/pages/${id}`).send({ version: await version('biz-haqimizda'), status: 'DRAFT' }).expect(200);
    await site('/site/pages/biz-haqimizda').expect(404);
    expect((await admin.get(`/admin/pages/${id}`).expect(200)).body).toMatchObject({ slug: 'biz-haqimizda', status: 'DRAFT', statusLabel: 'Qoralama' });
    expect((await site('/site/config').expect(200)).body.footerPages.map((page: { slug: string }) => page.slug)).not.toContain('biz-haqimizda');
    await admin.patch(`/admin/pages/${id}`).send({ version: await version('biz-haqimizda'), status: 'PUBLISHED' }).expect(200);
  });

  it('TC4: ruscha matni yo‘q sahifa → ru saytda o‘zbekcha matn, admin ogohlantiriladi', async () => {
    const res = await site('/site/pages/ommaviy-oferta', 'ru').expect(200);
    expect(res.body).toMatchObject({ title: 'Ommaviy oferta', content: doc('Oferta matni'), locale: 'uz', fallback: true });
    expect(res.headers['cache-control']).toBe('public, max-age=60');
    const ruPage = await site('/site/pages/yetkazib-berish-va-tolov', 'ru').expect(200);
    expect(ruPage.body).toMatchObject({ title: 'Доставка и оплата', content: doc('Доставка'), locale: 'ru', fallback: false });

    const view = (await admin.get(`/admin/pages/${await pageId('ommaviy-oferta')}`).expect(200)).body;
    expect(view.warnings).toContainEqual({ code: 'RU_MISSING', message: '«Ommaviy oferta» sahifasining ruscha matni yoʻq — rus tilidagi saytda oʻzbekcha matn chiqadi' });
    expect(view.languages).toEqual({ uz: true, ru: false });
    const list = (await admin.get('/admin/pages').expect(200)).body.items;
    expect(list.find((page: { slug: string }) => page.slug === 'ommaviy-oferta')).toMatchObject({ ruMissing: true, isSystem: true });
    expect(list.find((page: { slug: string }) => page.slug === 'yetkazib-berish-va-tolov')).toMatchObject({ ruMissing: false });
  });

  it('TC8: «Footerda ko‘rsatish» o‘chirilsa → footerdan yo‘qoladi, sahifa ochiladi', async () => {
    const slugs = async () => (await site('/site/config').expect(200)).body.footerPages.map((page: { slug: string }) => page.slug);
    expect(await slugs()).toContain('maxfiylik-siyosati');
    await admin.patch(`/admin/pages/${await pageId('maxfiylik-siyosati')}`).send({ version: await version('maxfiylik-siyosati'), showInFooter: false }).expect(200);
    expect(await slugs()).not.toContain('maxfiylik-siyosati');
    await site('/site/pages/maxfiylik-siyosati').expect(200);
  });

  it('yangi sahifa: band manzil → rad; doimiy sahifa manzili o‘zgarmaydi va o‘chirilmaydi; versiya to‘qnashuvi', async () => {
    expect((await admin.post('/admin/pages').send({ titleUz: 'Aloqa', slug: 'aloqa' }).expect(409)).body).toMatchObject({ code: 'SLUG_TAKEN', fields: [{ field: 'slug' }] });
    // Formadagi bo'sh manzil maydoni — sarlavhadan yaratiladi
    const created = (await admin.post('/admin/pages').send({ titleUz: 'Qaytarish shartlari', slug: '', contentUz: doc('14 kun') }).expect(201)).body;
    expect(created).toMatchObject({ slug: 'qaytarish-shartlari', status: 'DRAFT', showInFooter: false, isSystem: false, version: 1 });
    expect((await admin.patch(`/admin/pages/${created.id}`).send({ version: 1, slug: 'aloqa' }).expect(409)).body.code).toBe('SLUG_TAKEN');
    expect((await admin.patch(`/admin/pages/${created.id}`).send({ version: 1, slug: 'Yomon manzil!' }).expect(400)).body.fields[0].field).toBe('slug');

    const contacts = await pageId('aloqa');
    expect((await admin.patch(`/admin/pages/${contacts}`).send({ version: await version('aloqa'), slug: 'kontaktlar' }).expect(400)).body.code).toBe('SYSTEM_PAGE');
    expect((await admin.delete(`/admin/pages/${contacts}`).expect(409)).body.code).toBe('SYSTEM_PAGE');

    await admin.patch(`/admin/pages/${created.id}`).send({ version: 1, titleRu: 'Условия возврата' }).expect(200);
    expect((await admin.patch(`/admin/pages/${created.id}`).send({ version: 1, titleRu: 'Eski' }).expect(409)).body.code).toBe('VERSION_CONFLICT');
    await admin.put(`/admin/pages/${created.id}/draft`).send({ data: { titleUz: 'Qoralama' } }).expect(200);
    await admin.delete(`/admin/pages/${created.id}`).expect(204);
    await site('/site/pages/qaytarish-shartlari').expect(404);
  });

  it('«Aloqa» — kontaktlar bilan; mavjud bo‘lmagan sahifa — 404', async () => {
    expect((await site('/site/pages/aloqa').expect(200)).body.contacts).toMatchObject({ phone: '+998712000000', telegram: 'nafis_uz', address: 'Toshkent' });
    await site('/site/pages/yoq-sahifa').expect(404);
  });
});

describe('Sozlamalar (TC5, TC6, 1 daqiqa)', () => {
  it('TC5: yetkazish narxi 30 000 → 35 000 → savatda va statik sahifada yangilanadi', async () => {
    const product = await t.prisma.product.create({ data: { sku: 'CT-1', slug: 'ct-1', nameUz: 'Futbolka', price: 100_000, stock: 10, categoryId, status: 'PUBLISHED' } });
    const quote = async () =>
      (await request(t.server).post('/cart/quote').send({ items: [{ productId: product.id, quantity: 1 }], deliveryMethod: 'COURIER', deliveryZone: 'TASHKENT_CITY' }).expect(200)).body;
    expect((await quote()).deliveryFee).toBe(30_000);
    expect((await site('/site/pages/yetkazib-berish-va-tolov').expect(200)).body.delivery.tashkentCity).toBe(30_000);

    const updated = await admin.patch('/admin/settings/delivery').send({ tashkentCity: 35_000 }).expect(200);
    expect(updated.body).toMatchObject({ tashkentCity: 35_000, tashkentRegion: 45_000 });
    // Darhol (API keshlamaydi; sayt javobi 60 soniya keshlanadi — 1 daqiqa ichida)
    expect((await quote()).deliveryFee).toBe(35_000);
    expect((await site('/site/pages/yetkazib-berish-va-tolov').expect(200)).body.delivery).toMatchObject({ tashkentCity: 35_000, pickupAddress: 'Chilonzor 1' });
    expect((await site('/site/config').expect(200)).body.delivery.tashkentCity).toBe(35_000);
  });

  it('TC6: CAPI tokeni → bazada shifrlangan, API javobida faqat oxirgi 4 belgi; jurnalda yo‘q', async () => {
    const token = 'EAAGm0PX4ZCpsBAE2eFakeCapiTokenOnlyForTestsAbCd';
    const res = await admin.patch('/admin/settings/meta').send({ pixelId: '123456789012345', capiToken: token }).expect(200);
    expect(res.body).toEqual({ pixelId: '123456789012345', domainVerification: null, testEventCode: null, capiToken: { set: true, hint: '…AbCd', unreadable: false } });
    const stored = (await t.prisma.setting.findUniqueOrThrow({ where: { key: 'meta' } })).value;
    expect(JSON.stringify(stored)).not.toContain(token);
    expect(stored).toMatchObject({ capiTokenEnc: expect.stringMatching(/^v1\./) });
    expect(JSON.stringify((await admin.get('/admin/settings').expect(200)).body)).not.toContain(token);
    const audit = await t.prisma.auditLog.findFirstOrThrow({ where: { action: 'setting.update', entityLabel: 'Meta (Pixel, Conversions API)' }, orderBy: { id: 'desc' } });
    expect(JSON.stringify(audit.changes)).not.toContain(token);
    expect(await t.app.get(SettingsService).metaCapiToken()).toBe(token);
    // Saytga faqat Pixel ID
    expect((await site('/site/config').expect(200)).body.meta).toEqual({ pixelId: '123456789012345', domainVerification: null });
  });

  it('eʼlon satri va kontaktlar saytda; noto‘g‘ri kiritma → 400 maydon nomi bilan', async () => {
    await admin.patch('/admin/settings/announcement').send({ enabled: true, textUz: 'Qora juma: −25%', textRu: 'Чёрная пятница: −25%', path: '/promotions' }).expect(200);
    expect((await site('/site/config', 'ru').expect(200)).body).toMatchObject({ announcement: { text: 'Чёрная пятница: −25%', path: '/promotions' }, languages: { available: ['uz', 'ru'] } });
    expect((await admin.patch('/admin/settings/announcement').send({ path: 'javascript:alert(1)' }).expect(400)).body.fields[0].field).toBe('path');
    expect((await admin.patch('/admin/settings/meta').send({ pixelId: 'abc' }).expect(400)).body.fields[0].field).toBe('pixelId');
    expect((await admin.patch('/admin/settings/shop').send({ phone: '123' }).expect(400)).body.fields[0].field).toBe('phone');
    expect((await admin.patch('/admin/settings/delivery').send({ tashkentCity: 'arzon' }).expect(400)).body.fields[0].field).toBe('tashkentCity');
    expect((await admin.patch('/admin/settings/delivery').send({ narx: 1 }).expect(400)).body.fields[0]).toEqual({ field: 'narx', message: 'Bunday maydon yoʻq' });
    await admin.patch('/admin/settings/announcement').send({ enabled: false }).expect(200);
    expect((await site('/site/config').expect(200)).body.announcement).toBeNull();

    await admin.patch('/admin/settings/languages').send({ ruEnabled: false }).expect(200);
    expect((await site('/site/config').expect(200)).body.languages.available).toEqual(['uz']);
    await admin.patch('/admin/settings/languages').send({ ruEnabled: true }).expect(200);
  });

  it('bosh sahifa SEO (seo): saqlanadi va o‘qiladi; /site/config da — ru bo‘sh bo‘lsa o‘zbekchasi, kiritilmagan bo‘lsa null', async () => {
    const EMPTY = { seoTitleUz: null, seoTitleRu: null, seoDescriptionUz: null, seoDescriptionRu: null };
    expect((await site('/site/config').expect(200)).body.seo).toEqual({ title: null, description: null });
    expect((await admin.get('/admin/settings/seo').expect(200)).body).toEqual(EMPTY);
    expect((await admin.get('/admin/settings').expect(200)).body.seo).toEqual(EMPTY);

    const saved = await admin
      .patch('/admin/settings/seo')
      .send({ seoTitleUz: '  Tarvuz market — atirlar va intim mahsulotlar ', seoDescriptionUz: 'Asl atirlar va intim mahsulotlar, Toshkent boʻylab yetkazish', seoDescriptionRu: '' })
      .expect(200);
    expect(saved.body).toEqual({
      seoTitleUz: 'Tarvuz market — atirlar va intim mahsulotlar',
      seoTitleRu: null,
      seoDescriptionUz: 'Asl atirlar va intim mahsulotlar, Toshkent boʻylab yetkazish',
      seoDescriptionRu: null,
    });
    expect((await admin.get('/admin/settings/seo').expect(200)).body).toEqual(saved.body);
    const uz = { title: 'Tarvuz market — atirlar va intim mahsulotlar', description: 'Asl atirlar va intim mahsulotlar, Toshkent boʻylab yetkazish' };
    expect((await site('/site/config').expect(200)).body.seo).toEqual(uz);
    expect((await site('/site/config', 'ru').expect(200)).body.seo).toEqual(uz);

    await admin.patch('/admin/settings/seo').send({ seoTitleRu: 'Tarvuz market — парфюмерия и интим-товары', seoDescriptionRu: 'Духи и интимные товары с доставкой' }).expect(200);
    expect((await site('/site/config', 'ru').expect(200)).body.seo).toEqual({ title: 'Tarvuz market — парфюмерия и интим-товары', description: 'Духи и интимные товары с доставкой' });
    expect((await site('/site/config').expect(200)).body.seo).toEqual(uz);
    const audit = await t.prisma.auditLog.findFirstOrThrow({ where: { action: 'setting.update', entityLabel: 'Bosh sahifa: Google sarlavhasi va tavsifi' }, orderBy: { id: 'desc' } });
    expect(audit.changes).toEqual({
      seoTitleRu: { old: null, new: 'Tarvuz market — парфюмерия и интим-товары' },
      seoDescriptionRu: { old: null, new: 'Духи и интимные товары с доставкой' },
    });

    const long = await admin.patch('/admin/settings/seo').send({ seoTitleUz: 'a'.repeat(201), seoDescriptionRu: 'a'.repeat(501) }).expect(400);
    expect(long.body.fields).toEqual([
      { field: 'seoTitleUz', message: 'Koʻpi bilan 200 belgi' },
      { field: 'seoDescriptionRu', message: 'Koʻpi bilan 500 belgi' },
    ]);
    expect((await admin.patch('/admin/settings/seo').send({ title: 'x' }).expect(400)).body.fields[0]).toEqual({ field: 'title', message: 'Bunday maydon yoʻq' });
    await admin.patch('/admin/settings/seo').send({}).expect(400);
    await manager.patch('/admin/settings/seo').send({ seoTitleUz: 'Menejerdan' }).expect(403);
    expect((await admin.get('/admin/settings/seo').expect(200)).body.seoTitleUz).toBe(uz.title);

    // Hammasi o'chirilsa — sayt standart matnga qaytadi (null)
    await admin.patch('/admin/settings/seo').send({ seoTitleUz: '', seoTitleRu: null, seoDescriptionUz: ' ', seoDescriptionRu: '' }).expect(200);
    for (const lang of ['uz', 'ru']) expect((await site('/site/config', lang).expect(200)).body.seo).toEqual({ title: null, description: null });
  });

  it('bo‘limga birinchi marta ikki admin bir vaqtda saqlasa — ikkala o‘zgarish ham qoladi', async () => {
    for (let round = 1; round <= 5; round++) {
      await t.prisma.setting.deleteMany({ where: { key: 'announcement' } });
      await Promise.all([
        admin.patch('/admin/settings/announcement').send({ textUz: `Uz ${round}` }).expect(200),
        admin.patch('/admin/settings/announcement').send({ textRu: `Ru ${round}` }).expect(200),
      ]);
      const stored = (await t.prisma.setting.findUniqueOrThrow({ where: { key: 'announcement' } })).value;
      expect(stored, `${round}-urinish`).toMatchObject({ textUz: `Uz ${round}`, textRu: `Ru ${round}` });
    }
    await t.prisma.setting.deleteMany({ where: { key: 'announcement' } });
  });
});
