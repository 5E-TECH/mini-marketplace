import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { searchKey } from '../../src/common/search.js';
import { truncateAllTables } from '../../src/prisma/seed/seed.js';
import { REDIS } from '../../src/redis/redis.module.js';
import { clearRateLimits, createAdmin, createTestApp, loginAgent, type TestApp } from '../support/app.js';

/** BE-15: qidiruv (nom va artikul, uz/ru, lotin/kirill), takliflar va mashhur so'rovlar. */
let t: TestApp;
let ids: Record<string, number>;

const BROWSER = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Mobile/15E148 Safari/604.1';
const search = async (query: Record<string, unknown>) => (await request(t.server).get('/catalog/search').query(query).expect(200)).body;
const suggest = async (q: string, lang = 'uz') => (await request(t.server).get('/catalog/search/suggest').query({ q, lang }).expect(200)).body;
const skus = (body: { items: { id: number }[] }) => body.items.map((item) => Object.keys(ids).find((sku) => ids[sku] === item.id));
const trackSearch = (query: string, sessionId = randomUUID(), ua = BROWSER, lang = 'uz') =>
  request(t.server).post('/track/search').set('User-Agent', ua).send({ sessionId, query, lang }).expect(202);

beforeAll(async () => {
  t = await createTestApp();
  await truncateAllTables(t.prisma);
  await clearRateLimits(t.app.get(REDIS));
  const kiyim = await t.prisma.category.create({ data: { slug: 'kiyim', nameUz: 'Kiyim', nameRu: 'Одежда', position: 0 } });
  const poyabzal = await t.prisma.category.create({ data: { slug: 'poyabzal', nameUz: 'Poyabzal', nameRu: 'Обувь', position: 1 } });
  const futbolkalar = await t.prisma.category.create({ data: { slug: 'futbolkalar', nameUz: 'Futbolkalar', nameRu: 'Футболки', parentId: kiyim.id } });
  const toplamlar = await t.prisma.category.create({ data: { slug: 'toplamlar', nameUz: 'Toʻplamlar', nameRu: 'Комплекты', parentId: kiyim.id } });
  const krossovkalar = await t.prisma.category.create({ data: { slug: 'krossovkalar', nameUz: 'Krossovkalar', nameRu: 'Кроссовки', parentId: poyabzal.id } });
  const yashirin = await t.prisma.category.create({ data: { slug: 'yashirin', nameUz: 'Yashirin kategoriya', parentId: kiyim.id, isVisible: false } });

  const rows = [
    { sku: 'NF-1042', nameUz: 'Paxta futbolka, oversize', nameRu: 'Хлопковая футболка оверсайз', categoryId: futbolkalar.id, price: 239_000, salePrice: 189_000, orderCount: 5 },
    { sku: 'NF-1011', nameUz: 'Basic futbolka, qora', nameRu: null, categoryId: futbolkalar.id, price: 129_000, orderCount: 30 },
    { sku: 'NF-1027', nameUz: 'Polo futbolka, oq', nameRu: 'Футболка поло, белая', categoryId: futbolkalar.id, price: 159_000, orderCount: 1 },
    { sku: 'NF-10421', nameUz: 'Futbolkalar toʻplami, 3 dona', nameRu: 'Комплект футболок, 3 шт', categoryId: toplamlar.id, price: 349_000, orderCount: 0 },
    { sku: 'NF-2001', nameUz: 'Klassik krossovka, oq', nameRu: 'Классические кроссовки, белые', categoryId: krossovkalar.id, price: 459_000, orderCount: 3 },
    { sku: 'NF-2002', nameUz: 'Oq krossovka, yengil', nameRu: null, categoryId: krossovkalar.id, price: 399_000, orderCount: 2 },
    { sku: 'NF-3001', nameUz: 'Qoʻl kremi, limonli', nameRu: 'Крем для рук', categoryId: kiyim.id, price: 79_000, orderCount: 0 },
    // Saytda ko'rinmasligi kerak
    { sku: 'NF-9001', nameUz: 'Qoralama futbolka', nameRu: null, categoryId: futbolkalar.id, price: 100_000, status: 'DRAFT' as const },
    { sku: 'NF-9002', nameUz: 'Yashirilgan futbolka', nameRu: null, categoryId: futbolkalar.id, price: 100_000, status: 'HIDDEN' as const },
    { sku: 'NF-9003', nameUz: 'Futbolka yashirin kategoriyada', nameRu: null, categoryId: yashirin.id, price: 100_000 },
  ];
  ids = {};
  for (const [index, row] of rows.entries()) {
    const { status = 'PUBLISHED', ...data } = row;
    ids[row.sku] = (await t.prisma.product.create({ data: { ...data, slug: `m-${index}`, stock: 10, status, publishedAt: new Date(Date.UTC(2026, 10, index + 1)) } })).id;
  }
});

afterAll(async () => {
  await t?.app.close();
});

describe('Qidiruv kaliti: baza va TypeScript bir xil', () => {
  it('search_key() (SQL) = searchKey() (TS) — lotin, kirill, apostroflar, belgilar', async () => {
    const samples = ['Хлопковая ФУТБОЛКА оверсайз', 'Oʻzbek o‘zbek O’zbek O`zbek', 'Ёлка щука жук цех юла яблоко объём', 'Ўзбекча қўйлак ғишт ҳа', 'NF-1042 <script>%_\\', '  ', 'Café № 5'];
    for (const sample of samples) {
      const [row] = await t.prisma.$queryRaw<{ key: string }[]>`SELECT search_key(${sample}) AS key`;
      expect(row.key).toBe(searchKey(sample));
    }
    const product = await t.prisma.product.findUniqueOrThrow({ where: { id: ids['NF-1042'] } });
    expect(product.searchText).toBe('nf 1042 paxta futbolka oversize xlopkovaya futbolka oversayz');
  });
});

describe('Natijalar (TC1–TC4, TC6)', () => {
  it('TC1: «futbolka» → futbolkalar (qoralama, yashirilgan va yashirin kategoriyadagi yo‘q); «NF-1042» → aynan o‘sha birinchi', async () => {
    const body = await search({ q: 'futbolka' });
    expect(new Set(skus(body))).toEqual(new Set(['NF-1042', 'NF-1011', 'NF-1027', 'NF-10421']));
    expect(body.total).toBe(4);
    expect(body.fuzzy).toBe(false);
    expect(body.popularQueries).toBeNull();
    expect(JSON.stringify(body)).not.toMatch(/searchText|orderCount|costPrice/);

    const bySku = await search({ q: 'NF-1042' });
    expect(skus(bySku)[0]).toBe('NF-1042');
    expect(skus(bySku)).toEqual(['NF-1042', 'NF-10421']);
    // Tiresiz va kichik harf bilan ham
    expect(skus(await search({ q: 'nf1042' }))[0]).toBe('NF-1042');
  });

  it('TC2: «футболка» (kirill) va «futbolk» (chala) → topadi', async () => {
    const latin = new Set(skus(await search({ q: 'futbolka' })));
    expect(new Set(skus(await search({ q: 'футболка' })))).toEqual(latin);
    expect(new Set(skus(await search({ q: 'futbolk' })))).toEqual(latin);
    expect(new Set(skus(await search({ q: 'ФУТБОЛ' })))).toEqual(latin);
    // Ruscha nom bo'yicha: «кроссовки» (uz nomida yo'q so'z) — nomida bor NF-2001 birinchi,
    // NF-2002 (ruscha nomi yo'q) — «Кроссовки» kategoriyasi orqali
    expect(skus(await search({ q: 'кроссовки', lang: 'ru' }))).toEqual(['NF-2001', 'NF-2002']);
  });

  it('TC3: «oq krossovka» va «krossovka oq» → bir xil (tartibi ham)', async () => {
    const a = skus(await search({ q: 'oq krossovka' }));
    expect(new Set(a)).toEqual(new Set(['NF-2001', 'NF-2002']));
    expect(skus(await search({ q: 'krossovka oq' }))).toEqual(a);
  });

  it('TC4: oʻ, o‘, o’, o` va o\' yozilishlari → bir xil natija', async () => {
    for (const q of ['qoʻl kremi', 'qo‘l kremi', 'qo’l kremi', 'qo`l kremi', "qo'l kremi", 'qol kremi']) {
      expect(skus(await search({ q }))).toEqual(['NF-3001']);
    }
  });

  it('xato yozilgan so‘z → yaqinlari (fuzzy); TC6: topilmasa → bo‘sh ro‘yxat va mashhur so‘rovlar', async () => {
    const typo = await search({ q: 'futbilka' });
    expect(typo.fuzzy).toBe(true);
    expect(skus(typo)).toContain('NF-1042');
    expect(typo.items.length).toBeGreaterThan(0);

    const none = await search({ q: 'velosiped' });
    expect(none).toMatchObject({ total: 0, items: [], fuzzy: false });
    expect(none.popularQueries.length).toBeGreaterThan(0);
  });

  it('tablar, filtr va saralash: kategoriya (ota — bolalari bilan), aksiyadagilar, arzon/qimmat/yangi', async () => {
    const all = await search({ q: 'futbolka' });
    expect(all.facets).toEqual({ categories: [{ slug: 'futbolkalar', name: 'Futbolkalar', count: 3 }, { slug: 'toplamlar', name: 'Toʻplamlar', count: 1 }], onSale: 1 });
    expect((await search({ q: 'futbolka', category: 'futbolkalar' })).total).toBe(3);
    expect((await search({ q: 'futbolka', category: 'kiyim' })).total).toBe(4);
    expect(skus(await search({ q: 'futbolka', onSale: 'true' }))).toEqual(['NF-1042']);
    expect(skus(await search({ q: 'futbolka', sort: 'cheap' }))).toEqual(['NF-1011', 'NF-1027', 'NF-1042', 'NF-10421']);
    expect(skus(await search({ q: 'futbolka', sort: 'expensive' }))[0]).toBe('NF-10421');
    expect(skus(await search({ q: 'futbolka', sort: 'new' }))[0]).toBe('NF-10421');
    const page2 = await search({ q: 'futbolka', pageSize: 3, page: 2 });
    expect(page2).toMatchObject({ total: 4, page: 2 });
    expect(page2.items).toHaveLength(1);
    // Ruscha sayt — ruscha nom
    expect((await search({ q: 'NF-1042', lang: 'ru' })).items[0].name).toBe('Хлопковая футболка оверсайз');
  });
});

describe('Takliflar (TC5) va chekka holatlar', () => {
  it('TC5: guruhlar — so‘rovlar, kategoriyalar (ota nomi, mahsulotlar soni), mahsulotlar (rasm, narx, artikul)', async () => {
    await trackSearch('futbolka oversize');
    await trackSearch('Futbolka oq');
    const body = await suggest('fut');
    expect(body.query).toBe('fut');
    expect(body.queries).toEqual(expect.arrayContaining(['futbolka oversize', 'futbolka oq']));
    expect(body.categories).toEqual([{ slug: 'futbolkalar', name: 'Futbolkalar', parent: 'Kiyim', productCount: 3 }]);
    expect(body.total).toBe(4);
    expect(body.products).toHaveLength(4);
    expect(body.products[0]).toMatchObject({ sku: expect.stringMatching(/^NF-/), price: expect.any(Number), thumbnailUrl: null });
    expect(body.products.find((product: { sku: string }) => product.sku === 'NF-1042')).toMatchObject({ price: 239_000, salePrice: 189_000, discountPercent: 21 });
    // Kirill bilan ham; ota kategoriya — bolalari bilan sanaladi
    expect((await suggest('одеж', 'ru')).categories).toEqual([{ slug: 'kiyim', name: 'Одежда', parent: null, productCount: 5 }]);
  });

  it('1 harf, bo‘sh joy, 500 belgi → xato yo‘q; bo‘sh — mashhur so‘rovlar', async () => {
    const one = await suggest('f');
    expect(one.products).toEqual([]);
    expect(one.categories.map((category: { slug: string }) => category.slug)).toEqual(['futbolkalar']);
    const empty = await suggest('   ');
    expect(empty).toMatchObject({ query: '', categories: [], products: [], total: 0 });
    expect(empty.queries.length).toBeGreaterThan(0);
    expect((await suggest('x'.repeat(500))).total).toBe(0);
    expect((await search({ q: 'f'.repeat(500) })).total).toBe(0);
    await request(t.server).get('/catalog/search').query({ q: 'x'.repeat(2001) }).expect(400);
  });

  it('`%`, `_`, `\'`, `<script>` → oddiy matn: hamma narsa topilmaydi, javobda bajarilmaydigan matn', async () => {
    for (const q of ['%', '_', "'", '\\', '<script>alert(1)</script>']) {
      const body = await search({ q });
      expect(body.total).toBe(0);
      expect(body.query).toBe(q);
    }
    expect((await suggest('%')).products).toEqual([]);
  });

  it('ketma-ket tez yozish: har javob o‘z so‘rovini qaytaradi (eskisini tashlab yuborish mumkin)', async () => {
    const queries = ['f', 'fu', 'fut', 'futb', 'futbo'];
    const bodies = await Promise.all(queries.map((q) => suggest(q)));
    expect(bodies.map((body) => body.query)).toEqual(queries);
  });

  it('400 — tushunarli xabar; yo‘q kategoriya — 404', async () => {
    expect((await request(t.server).get('/catalog/search').query({ q: 'a', sort: 'popular' }).expect(400)).body.fields[0].field).toBe('sort');
    expect((await request(t.server).get('/catalog/search/suggest').query({ q: 'a', lang: 'en' }).expect(400)).body.fields[0]).toEqual({ field: 'lang', message: 'Til: uz yoki ru' });
    await request(t.server).get('/catalog/search').query({ q: 'futbolka', category: 'yoq' }).expect(404);
    await request(t.server).get('/catalog/search').query({ q: 'futbolka', category: 'yashirin' }).expect(404);
  });
});

describe('Mashhur so‘rovlar', () => {
  it('sanaladi: bitta sessiyada bir marta, botlar va 1 harf — yo‘q; natijasiz so‘rov ro‘yxatga chiqmaydi', async () => {
    const session = randomUUID();
    expect((await trackSearch('Krossovka', session)).body).toEqual({ counted: true, results: 2 });
    expect((await trackSearch('krossovka!', session)).body).toEqual({ counted: false, reason: 'duplicate' });
    await trackSearch('krossovka');
    await trackSearch('krossovka');
    expect((await trackSearch('krossovka', randomUUID(), 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)')).body).toEqual({ counted: false, reason: 'bot' });
    expect((await trackSearch('k')).body).toEqual({ counted: false, reason: 'too_short' });
    for (let i = 0; i < 5; i++) expect((await trackSearch('velosiped')).body).toEqual({ counted: true, results: 0 });

    const stored = await t.prisma.searchQueryStat.findMany({ where: { query: { in: ['krossovka', 'velosiped'] } } });
    expect(Object.fromEntries(stored.map((row) => [row.query, row.searches]))).toEqual({ krossovka: 3, velosiped: 5 });

    const popular = (await request(t.server).get('/catalog/search/popular').query({ lang: 'uz' }).expect(200)).body.items as string[];
    expect(popular[0]).toBe('krossovka');
    expect(popular).not.toContain('velosiped');
    // Ruscha sayt — o'z ro'yxati (qidiruv yo'q — kategoriyalar bilan to'ldiriladi)
    expect((await request(t.server).get('/catalog/search/popular').query({ lang: 'ru', limit: 2 }).expect(200)).body.items).toEqual(['одежда', 'обувь']);
  });
});

describe('QA s1-home-nav-02: kategoriya nomi bilan qidiruv, mashhur so‘rovlar natija beradi', () => {
  const KIYIM = ['NF-1042', 'NF-1011', 'NF-1027', 'NF-10421', 'NF-3001'];

  it('kategoriya nomi (uz/ru, lotin/kirill) → kategoriya va bolalaridagi mahsulotlar; takliflardagi son bilan bir xil', async () => {
    for (const [q, lang] of [['kiyim', 'uz'], ['KIYIM', 'uz'], ['одежда', 'ru'], ['odejda', 'ru'], ['kiy', 'uz']]) {
      const body = await search({ q, lang });
      expect(new Set(skus(body))).toEqual(new Set(KIYIM));
      expect(body).toMatchObject({ total: 5, fuzzy: false, popularQueries: null });
    }
    const suggested = await suggest('kiyim');
    expect(suggested.categories).toEqual([{ slug: 'kiyim', name: 'Kiyim', parent: null, productCount: 5 }]);
    expect(suggested.total).toBe(5);
    expect(new Set(skus(await search({ q: 'обувь', lang: 'ru' })))).toEqual(new Set(['NF-2001', 'NF-2002']));
    expect(new Set(skus(await search({ q: 'poyabzal' })))).toEqual(new Set(['NF-2001', 'NF-2002']));
    // Kategoriya + mahsulot so'zi: har bir so'z nomda yoki kategoriyada
    expect(skus(await search({ q: 'kiyim qora' }))).toEqual(['NF-1011']);
    expect(new Set(skus(await search({ q: 'oq poyabzal' })))).toEqual(new Set(['NF-2001', 'NF-2002']));
    expect((await search({ q: 'kiyim krossovka' })).total).toBe(0);
    // Yashirin kategoriya nomi bilan — yashirin mahsulot chiqmaydi
    expect((await search({ q: 'yashirin kategoriya' })).total).toBe(0);
    // Sanash ham shu qoida bilan: «kiyim» natijali so'rov sifatida yoziladi
    expect((await trackSearch('kiyim', randomUUID())).body).toEqual({ counted: true, results: 5 });
  });

  it('saytdagi har bir mashhur so‘rov (uz va ru, «topilmadi» sahifasidagilari ham) natija beradi; mahsulotsiz kategoriya taklif qilinmaydi', async () => {
    const empty = await t.prisma.category.create({ data: { slug: 'gozallik', nameUz: 'Goʻzallik', nameRu: 'Красота', position: 2 } });
    try {
      for (const lang of ['uz', 'ru']) {
        const popular = (await request(t.server).get('/catalog/search/popular').query({ lang }).expect(200)).body.items as string[];
        const nothing = (await search({ q: 'velosiped', lang })).popularQueries as string[];
        expect(popular.length).toBeGreaterThan(0);
        expect(nothing).toEqual(popular);
        expect(popular).toEqual(expect.arrayContaining([lang === 'uz' ? 'kiyim' : 'одежда', lang === 'uz' ? 'poyabzal' : 'обувь']));
        expect(popular).not.toContain(lang === 'uz' ? 'goʻzallik' : 'красота');
        for (const q of popular) expect({ q, found: (await search({ q, lang })).total > 0 }).toEqual({ q, found: true });
      }
    } finally {
      await t.prisma.category.delete({ where: { id: empty.id } });
    }
  });
});

describe('Admin qidiruvi ham yangi kalit bilan', () => {
  it('kirill, apostrof va so‘zlar tartibi — admin mahsulotlar ro‘yxatida ham (qoralama ham topiladi)', async () => {
    const admin = await createAdmin(t.prisma, { role: 'MANAGER' });
    const agent = await loginAgent(t.server, admin.login, admin.password);
    const list = async (q: string) => ((await agent.get('/admin/products').query({ q }).expect(200)).body.items as { sku: string }[]).map((item) => item.sku).sort();
    expect(await list('футболка')).toEqual(['NF-1011', 'NF-1027', 'NF-1042', 'NF-10421', 'NF-9001', 'NF-9002', 'NF-9003']);
    expect(await list('krossovka oq')).toEqual(['NF-2001', 'NF-2002']);
    expect(await list('qo‘l kremi')).toEqual(['NF-3001']);
    expect(await list('%')).toEqual([]);
  });
});

describe('Qidiruv so‘zlari: mahsulot va kategoriya sinonimlari («духи», «смазка»)', () => {
  let owner: ReturnType<typeof request.agent>;
  let atirlar: number;
  const kw: Record<string, number> = {};
  const found = (body: { items: { id: number }[] }) => body.items.map((item) => Object.keys(kw).find((key) => kw[key] === item.id));
  const searchText = async (id: number) => (await t.prisma.product.findUniqueOrThrow({ where: { id } })).searchText;

  beforeAll(async () => {
    await clearRateLimits(t.app.get(REDIS));
    const administrator = await createAdmin(t.prisma, { role: 'ADMIN' });
    owner = await loginAgent(t.server, administrator.login, administrator.password);
    atirlar = (await owner.post('/admin/categories').send({ nameUz: 'Atirlar', nameRu: 'Парфюмерия', slug: 'atirlar', searchKeywords: 'духи, aromat' }).expect(201)).body.id;
    const intim = (await owner.post('/admin/categories').send({ nameUz: 'Intim mahsulotlar 18+', nameRu: 'Интимные товары 18+', slug: 'intim' }).expect(201)).body.id;
    const add = async (key: string, body: Record<string, unknown>) => {
      kw[key] = (await owner.post('/admin/products').send({ price: 150_000, stock: 5, status: 'PUBLISHED', ...body }).expect(201)).body.id;
    };
    await add('chanel', { sku: 'KW-1', nameUz: 'Chanel N5, 100 ml', categoryId: atirlar });
    await add('sauvage', { sku: 'KW-2', nameUz: 'Dior Sauvage, 60 ml', categoryId: atirlar });
    await add('silk', { sku: 'KW-3', nameUz: 'Silk Touch, 50 ml', nameRu: 'Silk Touch, 50 мл', categoryId: intim, searchKeywords: 'смазка, lubrikant' });
    await add('halqa', { sku: 'KW-4', nameUz: 'Vibro halqa', categoryId: intim });
  });

  it('mahsulot so‘zlari: kirill va lotin, chala so‘z ham → topiladi (natijalar va takliflar); so‘zlarning o‘zi javobda yo‘q', async () => {
    for (const [q, lang] of [['смазка', 'ru'], ['smazka', 'uz'], ['СМАЗ', 'ru'], ['lubrikant', 'uz'], ['лубрикант', 'ru'], ['lubrik', 'uz']]) {
      const body = await search({ q, lang });
      expect({ q, found: found(body) }).toEqual({ q, found: ['silk'] });
      expect(body).toMatchObject({ total: 1, fuzzy: false });
      expect(JSON.stringify(body)).not.toMatch(/searchKeywords|searchText/);
    }
    const hint = await suggest('смаз', 'ru');
    expect(hint.products.map((product: { sku: string }) => product.sku)).toEqual(['KW-3']);
    expect(hint.total).toBe(1);
    expect(JSON.stringify(hint)).not.toMatch(/searchKeywords|lubrikant/);
    expect((await suggest('lubrikant')).products.map((product: { sku: string }) => product.sku)).toEqual(['KW-3']);
    // Sanash ham shu qoida bilan
    expect((await trackSearch('смазка', randomUUID(), BROWSER, 'ru')).body).toEqual({ counted: true, results: 1 });
  });

  it('faqat qidiruv so‘zlari o‘zgarsa (PATCH) → search_text qayta hisoblanadi; bo‘sh satr → o‘chadi', async () => {
    expect(await searchText(kw.silk)).toBe('kw 3 silk touch 50 ml silk touch 50 ml smazka lubrikant');
    const { body } = await owner.patch(`/admin/products/${kw.silk}`).send({ version: 1, searchKeywords: 'гель, gel' }).expect(200);
    expect(body).toMatchObject({ version: 2, searchKeywords: 'гель, gel' });
    expect(await searchText(kw.silk)).toBe('kw 3 silk touch 50 ml silk touch 50 ml gel gel');
    expect(found(await search({ q: 'гель', lang: 'ru' }))).toEqual(['silk']);
    expect(found(await search({ q: 'smazka' }))).not.toContain('silk');

    const { body: cleared } = await owner.patch(`/admin/products/${kw.silk}`).send({ version: 2, searchKeywords: '' }).expect(200);
    expect(cleared.searchKeywords).toBeNull();
    expect(await searchText(kw.silk)).toBe('kw 3 silk touch 50 ml silk touch 50 ml');
    expect(found(await search({ q: 'гель', lang: 'ru' }))).not.toContain('silk');
  });

  it('kategoriya so‘zlari («духи, aromat») → nomdek: so‘z boshi bo‘yicha kategoriya mahsulotlari, takliflarda — kategoriya', async () => {
    const ATIRLAR = new Set(['chanel', 'sauvage']);
    for (const [q, lang] of [['духи', 'ru'], ['DUXI', 'uz'], ['dux', 'uz'], ['aromat', 'uz'], ['аромат', 'ru'], ['arom', 'uz'], ['atir', 'uz'], ['парфюм', 'ru']]) {
      const body = await search({ q, lang });
      expect({ q, found: new Set(found(body)) }).toEqual({ q, found: ATIRLAR });
      expect(body).toMatchObject({ total: 2, fuzzy: false, popularQueries: null });
    }
    // Kategoriya so'zi + mahsulot nomi: har bir so'z mahsulotda yoki kategoriyasida
    expect(found(await search({ q: 'духи dior', lang: 'ru' }))).toEqual(['sauvage']);
    // So'z boshi qoidasi: so'z o'rtasi kategoriyaga mos kelmaydi
    expect(found(await search({ q: 'uxi' }))).not.toContain('chanel');

    expect((await suggest('духи', 'ru')).categories).toEqual([{ slug: 'atirlar', name: 'Парфюмерия', parent: null, productCount: 2 }]);
    expect((await suggest('arom')).categories).toEqual([{ slug: 'atirlar', name: 'Atirlar', parent: null, productCount: 2 }]);
    expect((await suggest('dux')).total).toBe(2);
    expect(JSON.stringify(await suggest('духи', 'ru'))).not.toMatch(/searchKeywords|aromat/);
    expect((await trackSearch('духи', randomUUID(), BROWSER, 'ru')).body).toEqual({ counted: true, results: 2 });

    // So'zlar olib tashlansa — endi topilmaydi
    await owner.patch(`/admin/categories/${atirlar}`).send({ searchKeywords: null }).expect(200);
    expect(found(await search({ q: 'духи', lang: 'ru' })).filter(Boolean)).toEqual([]);
    expect((await suggest('духи', 'ru')).categories).toEqual([]);
  });
});
