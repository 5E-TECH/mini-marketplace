import { Redis } from 'ioredis';
import request from 'supertest';
import { truncateAllTables } from '../../src/prisma/seed/seed.js';
import { clearRateLimits, createAdmin, createTestApp, loginAgent, type TestApp } from '../support/app.js';

/** BE-07: 2 darajali kategoriyalar — admin va sayt bir xil. */
let t: TestApp;
let redis: Redis;
let admin: ReturnType<typeof request.agent>;
let manager: ReturnType<typeof request.agent>;

let counter = 0;
async function product(categoryId: number | null, status: 'PUBLISHED' | 'DRAFT' | 'HIDDEN' = 'PUBLISHED') {
  const n = ++counter;
  return t.prisma.product.create({ data: { sku: `KAT-${n}`, slug: `kat-mahsulot-${n}`, nameUz: `Mahsulot ${n}`, price: 100_000, categoryId, status } });
}

const createCategory = (body: Record<string, unknown>) => admin.post('/admin/categories').send(body);
const publicTree = (query: Record<string, unknown> = {}) => request(t.server).get('/catalog/categories').query(query);
const names = (items: { name: string }[]) => items.map((item) => item.name);

beforeAll(async () => {
  t = await createTestApp();
  await truncateAllTables(t.prisma);
  redis = new Redis(process.env.REDIS_URL!);
  const owner = await createAdmin(t.prisma, { role: 'ADMIN' });
  const menejer = await createAdmin(t.prisma, { role: 'MANAGER' });
  admin = await loginAgent(t.server, owner.login, owner.password);
  manager = await loginAgent(t.server, menejer.login, menejer.password);
});

beforeEach(async () => {
  await clearRateLimits(redis);
});

afterAll(async () => {
  await redis?.quit();
  await t?.app.close();
});

describe('TC1, TC2, TC6: daraxt, tartib, tillar', () => {
  let kiyim: number;
  let poyabzal: number;
  let futbolka: number;
  let shim: number;

  beforeAll(async () => {
    kiyim = (await createCategory({ nameUz: 'Kiyim', nameRu: 'Одежда' }).expect(201)).body.id;
    poyabzal = (await createCategory({ nameUz: 'Poyabzal', nameRu: 'Обувь' }).expect(201)).body.id;
    futbolka = (await createCategory({ nameUz: 'Futbolkalar', nameRu: 'Футболки', parentId: kiyim }).expect(201)).body.id;
    shim = (await createCategory({ nameUz: 'Shimlar', nameRu: null, parentId: kiyim }).expect(201)).body.id;
    for (const id of [futbolka, shim, poyabzal]) await product(id);
  });

  it('TC1: ota va bola → daraxtda to‘g‘ri joyda; havola nomdan, tartibda oxiriga', async () => {
    const { body } = await admin.get('/admin/categories').expect(200);
    const parent = body.items.find((item: { id: number }) => item.id === kiyim);
    expect(parent).toMatchObject({ slug: 'kiyim', parentId: null, position: 0 });
    expect(parent.children.map((child: { nameUz: string; position: number }) => [child.nameUz, child.position])).toEqual([
      ['Futbolkalar', 0],
      ['Shimlar', 1],
    ]);
    expect(names((await publicTree().expect(200)).body.items)).toEqual(['Kiyim', 'Poyabzal']);
  });

  it('TC2: tartibni o‘zgartirish → adminda va saytda shu tartib', async () => {
    await admin.put('/admin/categories/order').send({ parentId: null, ids: [poyabzal, kiyim] }).expect(200);
    await admin.put('/admin/categories/order').send({ parentId: kiyim, ids: [shim, futbolka] }).expect(200);
    const site = (await publicTree().expect(200)).body.items;
    expect(names(site)).toEqual(['Poyabzal', 'Kiyim']);
    expect(names(site[1].children)).toEqual(['Shimlar', 'Futbolkalar']);
    const adminTree = (await admin.get('/admin/categories').expect(200)).body.items;
    expect(adminTree.map((item: { nameUz: string }) => item.nameUz)).toEqual(['Poyabzal', 'Kiyim']);

    const partial = await admin.put('/admin/categories/order').send({ parentId: kiyim, ids: [shim] }).expect(400);
    expect(partial.body.fields).toEqual([{ field: 'ids', message: 'Shu darajadagi hamma kategoriyalar bir martadan koʻrsatilishi kerak' }]);
    const log = await t.prisma.auditLog.findFirst({ where: { action: 'category.reorder', entityId: String(kiyim) } });
    expect(log?.changes).toEqual({ order: { old: 'Futbolkalar, Shimlar', new: 'Shimlar, Futbolkalar' } });
  });

  it('TC6: ruscha so‘rovda ruscha nom; ruschasi yo‘q bo‘lsa o‘zbekcha', async () => {
    const site = (await publicTree({ lang: 'ru' }).expect(200)).body.items;
    expect(names(site)).toEqual(['Обувь', 'Одежда']);
    expect(names(site[1].children)).toEqual(['Shimlar', 'Футболки']);
    const page = await request(t.server).get('/catalog/categories/futbolkalar').query({ lang: 'ru' }).expect(200);
    expect(page.body).toMatchObject({ name: 'Футболки', parent: { slug: 'kiyim', name: 'Одежда' } });
  });
});

describe('TC3: mahsulotlar soni', () => {
  it('ota = o‘zi + bolalari yig‘indisi; yashirilgan va qoralama sanalmaydi (adminda alohida)', async () => {
    const parent = (await createCategory({ nameUz: 'Uy uchun' }).expect(201)).body.id;
    const kitchen = (await createCategory({ nameUz: 'Oshxona', parentId: parent }).expect(201)).body.id;
    const bedroom = (await createCategory({ nameUz: 'Yotoqxona', parentId: parent }).expect(201)).body.id;
    await product(parent);
    for (let i = 0; i < 3; i++) await product(kitchen);
    await product(kitchen, 'HIDDEN');
    await product(kitchen, 'DRAFT');
    for (let i = 0; i < 2; i++) await product(bedroom);

    const site = (await publicTree().expect(200)).body.items.find((item: { slug: string }) => item.slug === 'uy-uchun');
    expect(site.children.map((child: { count: number }) => child.count)).toEqual([3, 2]);
    expect(site.count).toBe(1 + 3 + 2);

    const adminNode = (await admin.get('/admin/categories').expect(200)).body.items.find((item: { id: number }) => item.id === parent);
    expect(adminNode).toMatchObject({ productCount: 1 + 5 + 2, publishedCount: 6 });

    const catalog = await request(t.server).get('/catalog/products').query({ category: 'uy-uchun', pageSize: 60 }).expect(200);
    expect(catalog.body.total).toBe(site.count);
  });

  it('bolani boshqa otaga ko‘chirish → oxiriga qo‘yiladi, sonlar yangilanadi', async () => {
    const from = (await createCategory({ nameUz: 'Aksessuar A' }).expect(201)).body.id;
    const to = (await createCategory({ nameUz: 'Aksessuar B' }).expect(201)).body.id;
    await createCategory({ nameUz: 'Mavjud bola', parentId: to }).expect(201);
    const moving = (await createCategory({ nameUz: 'Soatlar A', parentId: from }).expect(201)).body.id;
    await product(moving);
    await product(moving);

    const { body } = await admin.patch(`/admin/categories/${moving}`).send({ parentId: to }).expect(200);
    expect(body).toMatchObject({ parentId: to, position: 1 });
    const tree = (await admin.get('/admin/categories').expect(200)).body.items;
    expect(tree.find((item: { id: number }) => item.id === from).productCount).toBe(0);
    expect(tree.find((item: { id: number }) => item.id === to).productCount).toBe(2);
  });
});

describe('TC4: band kategoriya tasodifan o‘chib ketmaydi', () => {
  it('mahsulotli → 409 va soni; ko‘chirish bilan → o‘chadi, mahsulotlar ko‘chadi va jurnalga yoziladi', async () => {
    const old = (await createCategory({ nameUz: 'Eski kategoriya' }).expect(201)).body.id;
    const target = (await createCategory({ nameUz: 'Yangi kategoriya' }).expect(201)).body.id;
    const items = [await product(old), await product(old, 'DRAFT')];

    const res = await admin.delete(`/admin/categories/${old}`).expect(409);
    expect(res.body).toMatchObject({ code: 'CATEGORY_NOT_EMPTY', details: { productCount: 2 } });
    expect(res.body.message).toContain("2 ta mahsulot bor");

    await admin.delete(`/admin/categories/${old}`).query({ moveProductsTo: old }).expect(400);
    await admin.delete(`/admin/categories/${old}`).query({ moveProductsTo: 999_999 }).expect(400);
    await admin.delete(`/admin/categories/${old}`).query({ moveProductsTo: target }).expect(204);

    expect(await t.prisma.category.findUnique({ where: { id: old } })).toBeNull();
    expect(await t.prisma.product.count({ where: { id: { in: items.map((item) => item.id) }, categoryId: target } })).toBe(2);
    expect(await t.prisma.auditLog.count({ where: { action: 'product.update', entityId: { in: items.map((item) => String(item.id)) } } })).toBe(2);
    expect(await t.prisma.auditLog.count({ where: { action: 'category.delete', entityId: String(old) } })).toBe(1);
  });

  it('ichida kategoriya bor → 409; bo‘sh kategoriya → darhol o‘chadi', async () => {
    const parent = (await createCategory({ nameUz: 'Ota bilan' }).expect(201)).body.id;
    const child = (await createCategory({ nameUz: 'Bola bilan', parentId: parent }).expect(201)).body.id;
    const res = await admin.delete(`/admin/categories/${parent}`).expect(409);
    expect(res.body).toMatchObject({ code: 'CATEGORY_HAS_CHILDREN', details: { childCount: 1 } });
    await admin.delete(`/admin/categories/${child}`).expect(204);
    await admin.delete(`/admin/categories/${parent}`).expect(204);
  });
});

describe('a3-03: bosh sahifa banneri olib boradigan kategoriya o‘chmaydi (o‘lik banner qolmasin)', () => {
  let counterImage = 0;
  async function image() {
    const n = String(++counterImage).padStart(12, '0');
    return (await t.prisma.media.create({ data: { storageKey: `media/2026/12/00000000-0000-4000-8000-${n}/kat.jpg`, mimeType: 'image/jpeg', sizeBytes: 1000, width: 1440, height: 560, status: 'READY' } })).id;
  }
  const newBanner = async (data: Record<string, unknown>) =>
    (await admin.post('/admin/banners').send({ titleUz: 'Banner', desktopImageId: await image(), ...data }).expect(201)).body as { id: number };

  it('«Kategoriya» va «Boshqa havola» (/catalog/<havola>, eski havola ham) → 409 va bannerlar ro‘yxati; daraxtda ham; banner o‘zgarsa → o‘chadi', async () => {
    const id = (await createCategory({ nameUz: 'Ochiriladigan kat' }).expect(201)).body.id;
    const other = (await createCategory({ nameUz: 'Boshqa kat' }).expect(201)).body.id;
    // Havola o'zgargan: eski havola (301) bilan yozilgan banner ham shu kategoriyaga olib boradi
    await admin.patch(`/admin/categories/${id}`).send({ slug: 'ochiriladigan-kat-yangi' }).expect(200);
    const a = await newBanner({ titleUz: 'Kategoriya banneri', targetType: 'CATEGORY', categoryId: id });
    const b = await newBanner({ titleUz: 'Havola banneri', targetType: 'URL', url: '/catalog/ochiriladigan-kat?sort=new' });
    const c = await newBanner({ titleUz: 'O‘chiq banner', targetType: 'URL', url: '/catalog/ochiriladigan-kat-yangi', isActive: false });
    // Saytning to'liq manzili bilan (SITE_URL domeni; reklama havolasidan nusxa) — ham shu kategoriya sahifasi
    const d = await newBanner({ titleUz: 'To‘liq manzil', targetType: 'URL', url: 'https://localhost:3000/ru/catalog/ochiriladigan-kat-yangi?utm_source=instagram' });
    // Boshqa kategoriyaga yoki o'xshash havolaga olib boradiganlar sanalmaydi
    await newBanner({ titleUz: 'Boshqa', targetType: 'CATEGORY', categoryId: other });
    await newBanner({ titleUz: 'O‘xshash', targetType: 'URL', url: '/catalog/ochiriladigan-kat-yangi-2' });
    await newBanner({ titleUz: 'Boshqa sayt', targetType: 'URL', url: 'https://boshqa.uz/catalog/ochiriladigan-kat-yangi' });

    const { body: tree } = await admin.get('/admin/categories').expect(200);
    const node = tree.items.find((item: { id: number }) => item.id === id);
    expect(node.banners).toEqual([
      { id: a.id, title: 'Kategoriya banneri', targetType: 'CATEGORY', url: null, state: 'ACTIVE', stateLabel: 'Faol' },
      { id: b.id, title: 'Havola banneri', targetType: 'URL', url: '/catalog/ochiriladigan-kat?sort=new', state: 'ACTIVE', stateLabel: 'Faol' },
      { id: c.id, title: 'O‘chiq banner', targetType: 'URL', url: '/catalog/ochiriladigan-kat-yangi', state: 'DISABLED', stateLabel: 'Oʻchirilgan' },
      {
        id: d.id,
        title: 'To‘liq manzil',
        targetType: 'URL',
        url: 'https://localhost:3000/ru/catalog/ochiriladigan-kat-yangi?utm_source=instagram',
        state: 'ACTIVE',
        stateLabel: 'Faol',
      },
    ]);
    expect(tree.items.find((item: { id: number }) => item.id === other).banners.map((banner: { title: string }) => banner.title)).toEqual(['Boshqa']);

    const res = await admin.delete(`/admin/categories/${id}`).expect(409);
    expect(res.body).toMatchObject({ code: 'CATEGORY_HAS_BANNERS', details: { banners: node.banners } });
    expect(res.body.message).toBe(
      'Bu kategoriyaga 4 ta banner olib boradi: «Kategoriya banneri», «Havola banneri», «O‘chiq banner», «To‘liq manzil». Avval bannerni boshqa sahifaga yoʻnaltiring yoki oʻchiring',
    );
    expect(await t.prisma.category.findUnique({ where: { id } })).not.toBeNull();
    expect((await t.prisma.banner.findUniqueOrThrow({ where: { id: a.id } })).categoryId).toBe(id);
    // Mahsulotlari bo'lsa ham avval bannerlar (mahsulotlar ko'chirilib, keyin to'xtab qolmasin)
    await product(id);
    await admin.delete(`/admin/categories/${id}`).query({ moveProductsTo: other }).expect(409);
    expect(await t.prisma.product.count({ where: { categoryId: id } })).toBe(1);

    await admin.patch(`/admin/banners/${a.id}`).send({ targetType: 'CATEGORY', categoryId: other }).expect(200);
    await admin.patch(`/admin/banners/${b.id}`).send({ targetType: 'URL', url: '/promotions' }).expect(200);
    await admin.delete(`/admin/banners/${c.id}`).expect(204);
    await admin.delete(`/admin/banners/${d.id}`).expect(204);
    await admin.delete(`/admin/categories/${id}`).query({ moveProductsTo: other }).expect(204);
  });

  it('a3-rv-R2: yashirilgan (yoki yo‘q) kategoriyaga olib boradigan banner saytda chiqmaydi — ikkala turda, ota orqali ham; adminda ogohlantirish; qayta ko‘rsatilsa — qaytadi', async () => {
    const id = (await createCategory({ nameUz: 'Yashiriladigan kat' }).expect(201)).body.id;
    const child = (await createCategory({ nameUz: 'Yashiriladigan ichki', parentId: id }).expect(201)).body.id;
    // Eski havola (301) bilan yozilgan «Boshqa havola» ham shu kategoriya sahifasi
    await admin.patch(`/admin/categories/${id}`).send({ slug: 'yashiriladigan-kat-yangi' }).expect(200);
    const a = await newBanner({ titleUz: 'A kategoriya', targetType: 'CATEGORY', categoryId: id });
    const b = await newBanner({ titleUz: 'B havola', targetType: 'URL', url: '/catalog/yashiriladigan-kat?sort=new' });
    const c = await newBanner({ titleUz: 'C ichki', targetType: 'URL', url: 'https://localhost:3000/ru/catalog/yashiriladigan-ichki' });
    const d = await newBanner({ titleUz: 'D ichki kategoriya', targetType: 'CATEGORY', categoryId: child });
    const missing = await newBanner({ titleUz: 'Yoʻq kategoriya', targetType: 'URL', url: '/catalog/bunday-kategoriya-yoq' });
    const other = await newBanner({ titleUz: 'Boshqa sahifa', targetType: 'URL', url: '/promotions' });
    const own = [a.id, b.id, c.id, d.id, missing.id, other.id];

    const shown = async () => {
      const ids: number[] = [];
      for (const lang of ['uz', 'ru']) {
        const { body } = await request(t.server).get('/site/home').query({ lang }).expect(200);
        const list = (body.banners as { id: number }[]).map((banner) => banner.id).filter((bannerId) => own.includes(bannerId));
        if (lang === 'uz') ids.push(...list);
        else expect(list).toEqual(ids);
      }
      return ids;
    };
    const warnings = async () => {
      const { body } = await admin.get('/admin/banners').expect(200);
      return Object.fromEntries(
        (body.items as { id: number; warnings: { code: string; message: string }[] }[])
          .filter((banner) => own.includes(banner.id))
          .map((banner) => [banner.id, banner.warnings.filter((warning) => warning.code.startsWith('TARGET_')).map((warning) => `${warning.code}: ${warning.message}`)]),
      );
    };
    const HIDDEN = 'TARGET_HIDDEN: Kategoriya saytda yashirin — banner saytda chiqmaydi. Kategoriya koʻrsatilsa, banner qaytadi';

    // Mavjud bo'lmagan kategoriya sahifasiga olib boradigan havola (404) — hech qachon chiqmaydi
    expect(await shown()).toEqual([a.id, b.id, c.id, d.id, other.id]);
    expect(await warnings()).toEqual({
      [a.id]: [],
      [b.id]: [],
      [c.id]: [],
      [d.id]: [],
      [missing.id]: ['TARGET_MISSING: Havoladagi kategoriya topilmadi — banner saytda chiqmaydi'],
      [other.id]: [],
    });

    // Ota yashirildi: o'ziga va bolasiga olib boradiganlar (ikkala tur) saytdan yo'qoladi, adminda — ogohlantirish
    await admin.patch(`/admin/categories/${id}`).send({ isVisible: false }).expect(200);
    expect(await shown()).toEqual([other.id]);
    expect(await warnings()).toMatchObject({ [a.id]: [HIDDEN], [b.id]: [HIDDEN], [c.id]: [HIDDEN], [d.id]: [HIDDEN], [other.id]: [] });
    // Bitta banner o'qilganda (tahrirlash formasi) ham
    expect((await admin.get(`/admin/banners/${b.id}`).expect(200)).body.warnings.map((warning: { code: string }) => warning.code)).toContain('TARGET_HIDDEN');

    // Qayta ko'rsatildi — bannerlar o'zi qaytadi
    await admin.patch(`/admin/categories/${id}`).send({ isVisible: true }).expect(200);
    expect(await shown()).toEqual([a.id, b.id, c.id, d.id, other.id]);
    expect(await warnings()).toMatchObject({ [a.id]: [], [b.id]: [], [c.id]: [], [d.id]: [] });

    // Faqat bola yashirildi — otasiga olib boradiganlar qoladi
    await admin.patch(`/admin/categories/${child}`).send({ isVisible: false }).expect(200);
    expect(await shown()).toEqual([a.id, b.id, other.id]);
    await admin.patch(`/admin/categories/${child}`).send({ isVisible: true }).expect(200);
    expect(await shown()).toEqual([a.id, b.id, c.id, d.id, other.id]);

    for (const bannerId of own) await admin.delete(`/admin/banners/${bannerId}`).expect(204);
  });
});

describe('TC5: havola o‘zgarsa eski havola 301', () => {
  it('eski → 301 (query saqlanadi), ikki marta o‘zgarsa ham bir sakrashda; katalog filtri eski havolani ham tushunadi', async () => {
    const id = (await createCategory({ nameUz: 'Kurtkalar' }).expect(201)).body.id;
    await product(id);
    await admin.patch(`/admin/categories/${id}`).send({ slug: 'ustki-kiyim' }).expect(200);
    const moved = await request(t.server).get('/catalog/categories/kurtkalar').query({ lang: 'uz', utm_source: 'instagram' }).expect(301);
    expect(moved.headers.location).toBe('/catalog/categories/ustki-kiyim?lang=uz&utm_source=instagram');

    await admin.patch(`/admin/categories/${id}`).send({ slug: 'qishki-kiyim' }).expect(200);
    expect((await request(t.server).get('/catalog/categories/kurtkalar').expect(301)).body.slug).toBe('qishki-kiyim');
    expect((await request(t.server).get('/catalog/products').query({ category: 'kurtkalar' }).expect(200)).body.total).toBe(1);

    const { body } = await admin.get('/admin/categories').expect(200);
    expect(body.items.find((item: { id: number }) => item.id === id).oldSlugs.sort()).toEqual(['kurtkalar', 'ustki-kiyim']);
  });

  it('C: bir xil havola → 409; bir xil nom → farqli havola', async () => {
    const res = await createCategory({ nameUz: 'Boshqa', slug: 'kiyim' }).expect(409);
    expect(res.body).toMatchObject({ code: 'SLUG_TAKEN', fields: [{ field: 'slug', message: 'Bu havola boshqa kategoriyada bor' }] });
    // Boshqa kategoriyaning eski havolasi ham band
    await createCategory({ nameUz: 'Boshqa', slug: 'kurtkalar' }).expect(409);
    const twin = await createCategory({ nameUz: 'Kiyim' }).expect(201);
    expect(twin.body.slug).toBe('kiyim-2');
  });
});

describe('C: 2 daraja', () => {
  it('bola kategoriyaga bola qo‘shish, bolasi bor kategoriyani bola qilish, o‘ziga ota → rad', async () => {
    const parent = (await createCategory({ nameUz: 'Daraja 1' }).expect(201)).body.id;
    const child = (await createCategory({ nameUz: 'Daraja 2', parentId: parent }).expect(201)).body.id;
    const other = (await createCategory({ nameUz: 'Boshqa ota' }).expect(201)).body.id;

    const third = await createCategory({ nameUz: 'Daraja 3', parentId: child }).expect(400);
    expect(third.body).toMatchObject({ code: 'INVALID_PARENT', fields: [{ field: 'parentId', message: 'Faqat asosiy kategoriya ota boʻla oladi' }] });
    await admin.patch(`/admin/categories/${other}`).send({ parentId: child }).expect(400);
    const withChildren = await admin.patch(`/admin/categories/${parent}`).send({ parentId: other }).expect(400);
    expect(withChildren.body.code).toBe('CATEGORY_HAS_CHILDREN');
    const self = await admin.patch(`/admin/categories/${other}`).send({ parentId: other }).expect(400);
    expect(self.body.fields).toEqual([{ field: 'parentId', message: 'Kategoriya oʻziga ota boʻla olmaydi' }]);
  });

  it('noto‘g‘ri ma‘lumot → 400 maydon bilan', async () => {
    const res = await createCategory({ nameUz: '', slug: 'Katta Harf', iconId: 999_999 }).expect(400);
    expect(new Set(res.body.fields.map((field: { field: string }) => field.field))).toEqual(new Set(['nameUz', 'slug']));
    const icon = await createCategory({ nameUz: 'Ikonkali', iconId: 999_999 }).expect(400);
    expect(icon.body.fields).toEqual([{ field: 'iconId', message: 'Rasm topilmadi' }]);
    await admin.patch('/admin/categories/999999').send({ nameUz: 'X' }).expect(404);
  });
});

describe('C: yashirilgan va bo‘sh kategoriya', () => {
  it('yashirilgan → saytda va menyuda yo‘q, ichidagi mahsulot to‘g‘ridan-to‘g‘ri havolada ishlaydi', async () => {
    const parent = (await createCategory({ nameUz: 'Yashirin ota' }).expect(201)).body.id;
    const child = (await createCategory({ nameUz: 'Yashirin bola', parentId: parent }).expect(201)).body.id;
    const item = await product(child);
    await admin.patch(`/admin/categories/${parent}`).send({ isVisible: false }).expect(200);

    expect(names((await publicTree({ includeEmpty: true }).expect(200)).body.items)).not.toContain('Yashirin ota');
    await request(t.server).get('/catalog/categories/yashirin-ota').expect(404);
    await request(t.server).get('/catalog/categories/yashirin-bola').expect(404); // otasi yashirin
    await request(t.server).get('/catalog/products').query({ category: 'yashirin-bola' }).expect(404);

    const all = (await request(t.server).get('/catalog/products').query({ pageSize: 60 }).expect(200)).body.items;
    expect(all.map((row: { slug: string }) => row.slug)).not.toContain(item.slug);
    const detail = await request(t.server).get(`/catalog/products/${item.slug}`).expect(200);
    expect(detail.body.breadcrumbs).toEqual([]);

    await admin.patch(`/admin/categories/${parent}`).send({ isVisible: true }).expect(200);
    expect(names((await publicTree().expect(200)).body.items)).toContain('Yashirin ota');
  });

  it('bo‘sh kategoriya menyuda ko‘rinmaydi (qoida), includeEmpty bilan — ko‘rinadi', async () => {
    const parent = (await createCategory({ nameUz: 'Bo‘sh ota' }).expect(201)).body.id;
    await createCategory({ nameUz: 'Bo‘sh bola', parentId: parent }).expect(201);
    expect(names((await publicTree().expect(200)).body.items)).not.toContain('Bo‘sh ota');
    const full = (await publicTree({ includeEmpty: true }).expect(200)).body.items.find((item: { name: string }) => item.name === 'Bo‘sh ota');
    expect(full).toMatchObject({ count: 0, children: [{ name: 'Bo‘sh bola', count: 0 }] });
    // To'g'ridan-to'g'ri havolada sahifa ochiladi (bo'sh holat)
    await request(t.server).get(`/catalog/categories/${full.slug}`).expect(200);
  });
});

describe('Rollar va jurnal', () => {
  it('Menejer: o‘qiy oladi (mahsulot formasi uchun), o‘zgartira olmaydi; kirmagan → 401', async () => {
    await manager.get('/admin/categories').expect(200);
    await manager.post('/admin/categories').send({ nameUz: 'Menejerdan' }).expect(403);
    await manager.patch('/admin/categories/1').send({ nameUz: 'X' }).expect(403);
    await manager.put('/admin/categories/order').send({ parentId: null, ids: [1] }).expect(403);
    await manager.delete('/admin/categories/1').expect(403);
    await request(t.server).get('/admin/categories').expect(401);
  });

  it('qo‘shish va o‘zgartirish jurnalga yoziladi (eski → yangi)', async () => {
    const id = (await createCategory({ nameUz: 'Jurnal uchun' }).expect(201)).body.id;
    await admin.patch(`/admin/categories/${id}`).send({ nameRu: 'Для журнала', showOnHome: false }).expect(200);
    const logs = await t.prisma.auditLog.findMany({ where: { entityType: 'category', entityId: String(id) }, orderBy: { id: 'asc' } });
    expect(logs.map((log) => log.action)).toEqual(['category.create', 'category.update']);
    expect(logs[1].changes).toEqual({ nameRu: { old: null, new: 'Для журнала' }, showOnHome: { old: true, new: false } });
  });
});

describe('Qidiruv so‘zlari va SEO (kategoriya)', () => {
  const TEXTS = ['searchKeywords', 'seoTitleUz', 'seoTitleRu', 'seoDescriptionUz', 'seoDescriptionRu'];

  it('admin: qo‘shish va o‘zgartirishda besh maydon (trim, bo‘sh → null), daraxtda ham; uzun → 400; jurnalga yoziladi', async () => {
    const { body: created } = await createCategory({
      nameUz: 'Atirlar',
      nameRu: 'Парфюмерия',
      searchKeywords: '  духи, aromat  ',
      seoTitleUz: 'Atirlar — erkak va ayollar uchun',
      seoTitleRu: '',
      seoDescriptionUz: 'Asl atirlar Toshkentda',
      seoDescriptionRu: null,
    }).expect(201);
    expect(created).toMatchObject({ searchKeywords: 'духи, aromat', seoTitleUz: 'Atirlar — erkak va ayollar uchun', seoTitleRu: null, seoDescriptionUz: 'Asl atirlar Toshkentda', seoDescriptionRu: null });
    const child = (await createCategory({ nameUz: 'Erkaklar atiri', parentId: created.id, searchKeywords: 'одеколон' }).expect(201)).body.id;

    const { body: updated } = await admin
      .patch(`/admin/categories/${created.id}`)
      .send({ searchKeywords: 'духи, aromat, hid', seoTitleRu: 'Парфюмерия — духи', seoDescriptionUz: '   ' })
      .expect(200);
    expect(updated).toMatchObject({ searchKeywords: 'духи, aromat, hid', seoTitleUz: 'Atirlar — erkak va ayollar uchun', seoTitleRu: 'Парфюмерия — духи', seoDescriptionUz: null, seoDescriptionRu: null });

    const node = (await manager.get('/admin/categories').expect(200)).body.items.find((item: { id: number }) => item.id === created.id);
    expect(node).toMatchObject({ searchKeywords: 'духи, aromat, hid', seoTitleUz: 'Atirlar — erkak va ayollar uchun', seoTitleRu: 'Парфюмерия — духи', seoDescriptionUz: null, seoDescriptionRu: null });
    expect(node.children).toEqual([expect.objectContaining({ id: child, searchKeywords: 'одеколон', seoTitleUz: null, seoTitleRu: null, seoDescriptionUz: null, seoDescriptionRu: null })]);

    const long = await admin
      .patch(`/admin/categories/${created.id}`)
      .send({ searchKeywords: 'a'.repeat(501), seoTitleUz: 'a'.repeat(201), seoTitleRu: 'a'.repeat(201), seoDescriptionUz: 'a'.repeat(501), seoDescriptionRu: 'a'.repeat(501) })
      .expect(400);
    expect(new Set(long.body.fields.map((field: { field: string }) => field.field))).toEqual(new Set(TEXTS));
    expect(long.body.fields.find((field: { field: string }) => field.field === 'seoTitleUz').message).toBe('Koʻpi bilan 200 belgi');
    expect((await createCategory({ nameUz: 'Uzun', searchKeywords: 'a'.repeat(501) }).expect(400)).body.fields).toEqual([{ field: 'searchKeywords', message: 'Koʻpi bilan 500 belgi' }]);
    // Chegarada — o'tadi
    await admin.patch(`/admin/categories/${child}`).send({ searchKeywords: 'a'.repeat(500), seoTitleUz: 'a'.repeat(200) }).expect(200);
    await admin.patch(`/admin/categories/${child}`).send({ searchKeywords: 1 }).expect(400);

    const logs = await t.prisma.auditLog.findMany({ where: { entityType: 'category', entityId: String(created.id) }, orderBy: { id: 'asc' } });
    expect(logs.map((log) => log.action)).toEqual(['category.create', 'category.update']);
    expect(logs[0].changes).toMatchObject({
      searchKeywords: { old: null, new: 'духи, aromat' },
      seoTitleUz: { old: null, new: 'Atirlar — erkak va ayollar uchun' },
      seoDescriptionUz: { old: null, new: 'Asl atirlar Toshkentda' },
    });
    expect(Object.keys(logs[0].changes as object)).not.toContain('seoTitleRu');
    expect(logs[1].changes).toEqual({
      searchKeywords: { old: 'духи, aromat', new: 'духи, aromat, hid' },
      seoTitleRu: { old: null, new: 'Парфюмерия — духи' },
      seoDescriptionUz: { old: 'Asl atirlar Toshkentda', new: null },
    });
  });

  it('sayt: seo.title — kiritilgani yoki nomi, seo.description — kiritilgani yoki null (ru bo‘sh → uz); qidiruv so‘zlari ko‘rinmaydi', async () => {
    const page = async (slug: string, lang: string) => (await request(t.server).get(`/catalog/categories/${slug}`).query({ lang }).expect(200)).body;
    const intim = (await createCategory({ nameUz: 'Intim mahsulotlar 18+', nameRu: 'Интимные товары 18+', slug: 'intim', searchKeywords: 'смазка, kattalar uchun' }).expect(201)).body.id;
    await product(intim);
    expect((await page('intim', 'uz')).seo).toEqual({ title: 'Intim mahsulotlar 18+', description: null });
    expect((await page('intim', 'ru')).seo).toEqual({ title: 'Интимные товары 18+', description: null });

    const hidlar = (await createCategory({ nameUz: 'Hidlar', nameRu: 'Ароматы', slug: 'hidlar', seoTitleUz: 'Hidlar — sovgʻa uchun', seoDescriptionUz: 'Uy va avtomobil uchun hidlar' }).expect(201)).body.id;
    expect((await page('hidlar', 'uz')).seo).toEqual({ title: 'Hidlar — sovgʻa uchun', description: 'Uy va avtomobil uchun hidlar' });
    expect((await page('hidlar', 'ru')).seo).toEqual({ title: 'Hidlar — sovgʻa uchun', description: 'Uy va avtomobil uchun hidlar' });
    await admin.patch(`/admin/categories/${hidlar}`).send({ seoTitleRu: 'Ароматы в подарок', seoDescriptionRu: 'Ароматы для дома и авто' }).expect(200);
    expect((await page('hidlar', 'ru')).seo).toEqual({ title: 'Ароматы в подарок', description: 'Ароматы для дома и авто' });
    expect((await page('hidlar', 'uz')).seo).toEqual({ title: 'Hidlar — sovgʻa uchun', description: 'Uy va avtomobil uchun hidlar' });
    // Sarlavha o'chirilsa — yana kategoriya nomi
    await admin.patch(`/admin/categories/${hidlar}`).send({ seoTitleUz: '', seoTitleRu: null }).expect(200);
    expect((await page('hidlar', 'ru')).seo.title).toBe('Ароматы');

    for (const res of [
      await request(t.server).get('/catalog/categories/intim').query({ lang: 'ru' }).expect(200),
      await publicTree({ includeEmpty: true }).expect(200),
      await request(t.server).get('/catalog/products').query({ category: 'intim' }).expect(200),
    ]) {
      expect(JSON.stringify(res.body)).not.toMatch(/searchKeywords|seoTitle|seoDescription|смазка|kattalar/);
    }
  });
});
