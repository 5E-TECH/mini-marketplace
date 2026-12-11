import type { CatalogQuery, ProductCardData, ProductList } from '@/lib/api/types';
import {
  appendUnique,
  countProducts,
  loadCatalogMore,
  loadCatalogSlice,
  loadShowcase,
  MAX_EXCLUDE,
  type FetchProductList,
} from './load';
import { CATALOG_PAGE_SIZE, catalogApiQuery, parseCatalogParams } from './params';

/* ---------- Soxta API: sxemasi qat'iy, xuddi `GET /catalog/products` dek ---------- */

const API_KEYS = new Set([
  'category',
  'priceFrom',
  'priceTo',
  'inStock',
  'onSale',
  'promotion',
  'isNew',
  'isHit',
  'sort',
  'page',
  'pageSize',
  'exclude',
]);

const product = (id: number, canOrder = true, price = 100_000 + id * 1000): ProductCardData => ({
  id,
  slug: `p-${id}`,
  name: `Mahsulot ${id}`,
  price,
  salePrice: null,
  discountPercent: null,
  saleEndsAt: null,
  availability: canOrder
    ? { code: 'IN_STOCK', label: 'Bor', canOrder: true, maxQuantity: 5 }
    : { code: 'OUT_OF_STOCK', label: 'Tugagan', canOrder: false, maxQuantity: 0 },
  isNew: false,
  isHit: false,
  image: null,
  category: { slug: 'kiyim', name: 'Kiyim' },
});

/**
 * `catalog` tartibida (ommabop); `soldOut` — tugaganlar id'lari. `reorder` — ommabop tartibni o'zgartirish
 * (yangi buyurtma: mahsulot yuqoriga chiqadi) — keyingi so'rovlar yangi tartibda.
 */
function fakeApi(count: number, soldOut: number[]) {
  let catalog = Array.from({ length: count }, (_, index) => product(index + 1, !soldOut.includes(index + 1)));
  const calls: CatalogQuery[] = [];
  const fetchList = vi.fn<FetchProductList>(async (query) => {
    calls.push(query);
    for (const key of Object.keys(query)) if (!API_KEYS.has(key)) throw new Error(`400: noma'lum kalit ${key}`);
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 24;
    if (pageSize < 1 || pageSize > 60) throw new Error('400: pageSize');
    if (query.priceFrom !== undefined && query.priceTo !== undefined && query.priceFrom > query.priceTo)
      throw new Error('400: priceFrom > priceTo');
    let items = catalog;
    if (query.exclude !== undefined) {
      if (!/^\d+(,\d+)*$/.test(query.exclude)) throw new Error('400: exclude');
      const excluded = new Set(query.exclude.split(',').map(Number));
      if (excluded.size > 500) throw new Error('400: exclude > 500');
      items = items.filter((item) => !excluded.has(item.id));
    }
    if (query.inStock) items = items.filter((item) => item.availability.canOrder);
    if (query.sort === 'cheap') items = [...items].sort((a, b) => a.price - b.price);
    if (query.sort === 'expensive') items = [...items].sort((a, b) => b.price - a.price);
    const list: ProductList = {
      items: items.slice((page - 1) * pageSize, page * pageSize),
      total: items.length,
      page,
      pageSize,
      facets: { price: { min: 0, max: 1 }, categories: [] },
    };
    return list;
  });
  /** `ids` ro'yxat boshiga (shu tartibda) chiqadi */
  const reorder = (ids: number[]) => {
    catalog = [
      ...ids.map((id) => catalog.find((item) => item.id === id)!),
      ...catalog.filter((item) => !ids.includes(item.id)),
    ];
  };
  /** Oxirgisi sotildi (tugagan bo'ldi), o'rni o'zgarmaydi */
  const sellOut = (id: number) => {
    catalog = catalog.map((item) => (item.id === id ? product(id, false, item.price) : item));
  };
  return { fetchList, calls, catalog, reorder, sellOut };
}

const ids = (items: ProductCardData[]) => items.map((item) => item.id);
const query = catalogApiQuery(parseCatalogParams(new URLSearchParams('')).filters, 'kiyim');

describe('loadCatalogSlice — tugaganlar oxirida (C)', () => {
  // 28 ta: 3 tasi tugagan, ro'yxat boshida va o'rtasida
  const SOLD_OUT = [2, 5, 13];

  it("sahifama-sahifa yuklansa: avval hamma mavjudlar, oxirida tugaganlar, takror yo'q (TC5)", async () => {
    const { fetchList, catalog } = fakeApi(28, SOLD_OUT);
    const pages = [];
    for (let page = 0; page * CATALOG_PAGE_SIZE < 28; page++) {
      pages.push(await loadCatalogSlice(fetchList, query, page * CATALOG_PAGE_SIZE, CATALOG_PAGE_SIZE));
    }
    expect(pages.map((slice) => slice.items.length)).toEqual([12, 12, 4]);
    expect(pages.every((slice) => slice.total === 28)).toBe(true);
    const all = pages.flatMap((slice) => slice.items);
    const available = catalog.filter((item) => item.availability.canOrder).map((item) => item.id);
    expect(ids(all)).toEqual([...available, ...SOLD_OUT]);
    expect(new Set(ids(all)).size).toBe(28);
  });

  it("server `?page=3` ni bir yo'la chizsa — xuddi uchta «Yana yuklash» natijasi", async () => {
    const { fetchList } = fakeApi(28, SOLD_OUT);
    const once = await loadCatalogSlice(fetchList, query, 0, 3 * CATALOG_PAGE_SIZE);
    const byPage = [];
    for (let page = 0; page < 3; page++)
      byPage.push(...(await loadCatalogSlice(fetchList, query, page * 12, 12)).items);
    expect(ids(once.items)).toEqual(ids(byPage));
  });

  it("mavjudlar sahifasi: bitta oddiy so'rov (+ jami son), tugaganlar qidirilmaydi", async () => {
    const { fetchList, calls } = fakeApi(28, SOLD_OUT);
    const slice = await loadCatalogSlice(fetchList, query, 12, 12);
    expect(slice.items).toHaveLength(12);
    expect(calls).toEqual(
      expect.arrayContaining([
        { sort: 'popular', category: 'kiyim', inStock: true, page: 2, pageSize: 12 },
        { sort: 'popular', category: 'kiyim', page: 1, pageSize: 1 },
      ]),
    );
    expect(calls).toHaveLength(2);
  });

  it("«Faqat mavjudlar» tanlangan — bitta so'rov, tugaganlar umuman yo'q", async () => {
    const { fetchList, calls } = fakeApi(28, SOLD_OUT);
    const inStock = catalogApiQuery({ inStock: true, sort: 'popular' }, 'kiyim');
    const slice = await loadCatalogSlice(fetchList, inStock, 12, 12);
    expect(slice.total).toBe(25);
    expect(calls).toHaveLength(1);
    expect(slice.items.every((item) => item.availability.canOrder)).toBe(true);
  });

  it("saralash bilan ham: mavjudlar o'z tartibida, tugaganlar ham o'sha tartibda oxirida", async () => {
    const { fetchList } = fakeApi(28, SOLD_OUT);
    const expensive = catalogApiQuery({ sort: 'expensive' });
    const slice = await loadCatalogSlice(fetchList, expensive, 0, 28);
    expect(ids(slice.items).slice(-3)).toEqual([13, 5, 2]);
    expect(ids(slice.items)[0]).toBe(28);
  });

  it("katta oraliq — 60 talik sahifalar (pageSize ≤ 60), jami sondan ortiq so'ralmaydi", async () => {
    const { fetchList, calls } = fakeApi(130, [7, 99]);
    const slice = await loadCatalogSlice(fetchList, query, 0, 20 * CATALOG_PAGE_SIZE);
    expect(slice.items).toHaveLength(130);
    expect(ids(slice.items).slice(-2)).toEqual([7, 99]);
    expect(calls.every((call) => (call.pageSize ?? 0) <= 60)).toBe(true);
    // Mavjudlar: 128 ta → 3 sahifa; tugaganlar: 130 ta ichidan → 3 sahifa; jami son → 1
    expect(calls.filter((call) => call.inStock)).toHaveLength(3);
  });

  it("ortiqcha kalitlar API ga bormaydi (sxema qat'iy)", async () => {
    const { fetchList } = fakeApi(5, []);
    const dirty = { ...query, utm_source: 'tg', lang: 'uz' } as CatalogQuery;
    await expect(loadCatalogSlice(fetchList, dirty, 0, 12)).resolves.toMatchObject({ total: 5 });
    await expect(countProducts(fetchList, dirty)).resolves.toBe(5);
  });

  it("bo'sh natija", async () => {
    const { fetchList } = fakeApi(0, []);
    await expect(loadCatalogSlice(fetchList, query, 0, 12)).resolves.toMatchObject({ items: [], total: 0 });
  });
});

describe('loadCatalogMore — «Yana yuklash» tartib o‘zgarsa ham to‘liq (s2-catalog-promos-03)', () => {
  const SOLD_OUT = [2, 5, 13];

  /**
   * Server birinchi sahifani chizdi; keyin «Yana yuklash» oxirigacha (har bosishdan oldin `between`) — ProductGrid
   * dagidek: davomi bormi — `remaining` bo'yicha
   */
  async function loadAll(
    api: ReturnType<typeof fakeApi>,
    between: (click: number) => void = () => {},
    filters: CatalogQuery = query,
  ) {
    const first = await loadCatalogSlice(api.fetchList, filters, 0, CATALOG_PAGE_SIZE);
    let shown = first.items;
    let total = first.total;
    let remaining = first.total - first.items.length;
    let pages = 1;
    for (let click = 1; click <= 10 && remaining > 0; click++) {
      between(click);
      const slice = await loadCatalogMore(
        api.fetchList,
        filters,
        ids(shown),
        pages * CATALOG_PAGE_SIZE,
        CATALOG_PAGE_SIZE,
      );
      shown = appendUnique(shown, slice.items);
      total = slice.total;
      remaining = slice.remaining ?? 0;
      pages += 1;
    }
    return { shown, total, remaining };
  }

  it('sahifalar orasida ommabop tartib o‘zgarsa — hech bir mahsulot tushib qolmaydi va takrorlanmaydi', async () => {
    const api = fakeApi(28, SOLD_OUT);
    // 1-sahifadan keyin 13- va 14-o'rindagi mavjudlar (16, 17) buyurtma qilindi — ular yuqoriga chiqdi;
    // 2-sahifadan keyin oxiridagi (28) ham
    const { shown, total } = await loadAll(api, (click) => {
      if (click === 1) api.reorder([1, 3, 16, 17]);
      if (click === 2) api.reorder([28]);
    });
    expect(total).toBe(28);
    expect(shown).toHaveLength(28);
    expect(new Set(ids(shown)).size).toBe(28);
    expect(ids(shown).slice(12, 14)).toEqual([16, 17]);
    // Tugaganlar baribir oxirida (C)
    expect(ids(shown).slice(-3)).toEqual(SOLD_OUT);
  });

  it('ko‘rsatilganlar API ga `exclude` bilan boradi: mavjudlar + ko‘rsatilmaganlar soni + jami son; oxirida tugaganlar ham ko‘rsatilmaganlardan', async () => {
    const api = fakeApi(28, SOLD_OUT);
    const shown = Array.from({ length: 24 }, (_, index) => index + 1).filter((id) => !SOLD_OUT.includes(id));
    const slice = await loadCatalogMore(api.fetchList, query, shown, 2 * CATALOG_PAGE_SIZE, CATALOG_PAGE_SIZE);
    expect(ids(slice.items)).toEqual([25, 26, 27, 28, 2, 5, 13]);
    expect(slice.total).toBe(28);
    expect(slice.remaining).toBe(0);
    const exclude = shown.join(',');
    expect(api.calls).toEqual(
      expect.arrayContaining([
        { sort: 'popular', category: 'kiyim', exclude, inStock: true, page: 1, pageSize: 12 },
        { sort: 'popular', category: 'kiyim', exclude, page: 1, pageSize: 1 },
        { sort: 'popular', category: 'kiyim', page: 1, pageSize: 1 },
        { sort: 'popular', category: 'kiyim', exclude, page: 1, pageSize: 60 },
      ]),
    );
    expect(api.calls).toHaveLength(4);
  });

  it('«Faqat mavjudlar» tanlangan — tugaganlar qidirilmaydi, ko‘rsatilmaganlar soni ro‘yxat so‘rovining o‘zidan', async () => {
    const api = fakeApi(28, SOLD_OUT);
    const inStock = catalogApiQuery({ inStock: true, sort: 'popular' }, 'kiyim');
    const slice = await loadCatalogMore(api.fetchList, inStock, [1, 3, 4], CATALOG_PAGE_SIZE, CATALOG_PAGE_SIZE);
    expect(ids(slice.items)).toEqual([6, 7, 8, 9, 10, 11, 12, 14, 15, 16, 17, 18]);
    expect(slice.total).toBe(25);
    // 25 − 3 ko'rsatilgan − 12 shu javobda
    expect(slice.remaining).toBe(10);
    expect(api.calls.every((call) => call.inStock)).toBe(true);
    expect(api.calls).toHaveLength(2);
  });

  it('«Faqat mavjudlar»: ko‘rsatilgan mahsulot sotilib filtrdan chiqsa — jami son kamayadi, lekin qolgani baribir yuklanadi', async () => {
    const api = fakeApi(28, SOLD_OUT);
    const inStock = catalogApiQuery({ inStock: true, sort: 'popular' }, 'kiyim');
    // 1-sahifadan keyin ko'rsatilgan 1-mahsulotning oxirgisi sotildi
    const sellFirst = (click: number) => {
      if (click === 1) api.sellOut(1);
    };
    const { shown, total, remaining } = await loadAll(api, sellFirst, inStock);
    expect(total).toBe(24);
    expect(remaining).toBe(0);
    // 25 tasi ham ko'rsatildi (avval: 24 ta ko'rsatilgach «24 tadan 24 tasi» — 25-mahsulot chiqmasdi)
    expect(shown).toHaveLength(25);
    expect(new Set(ids(shown)).size).toBe(25);
  });

  it(`juda ko'p ko'rsatilgan (> ${MAX_EXCLUDE}) yoki hech narsa — oddiy sahifalash, \`exclude\` siz`, async () => {
    const api = fakeApi(520, []);
    const shown = Array.from({ length: MAX_EXCLUDE + 4 }, (_, index) => index + 1);
    const slice = await loadCatalogMore(api.fetchList, query, shown, MAX_EXCLUDE + 4, CATALOG_PAGE_SIZE);
    expect(ids(slice.items)).toEqual(Array.from({ length: 12 }, (_, index) => MAX_EXCLUDE + 5 + index));
    expect(slice.remaining).toBeUndefined();
    expect(api.calls.some((call) => call.exclude !== undefined)).toBe(false);
  });

  it(`> ${MAX_EXCLUDE} da tartib o'zgarib ko'rsatilganlar qayta kelsa ham — keyingi so'rov yuklangan sahifalardan, oldinga siljiydi`, async () => {
    const api = fakeApi(530, []);
    let shown = (await loadCatalogSlice(api.fetchList, query, 0, 42 * CATALOG_PAGE_SIZE)).items;
    // Ko'rsatilmagan 520 va 521 ro'yxat boshiga chiqdi: 503- va 504-o'rindagi ko'rsatilganlar keyingi sahifaga suriladi
    api.reorder([520, 521]);
    api.calls.length = 0;
    for (let pages = 42; pages < 45; pages++) {
      const slice = await loadCatalogMore(
        api.fetchList,
        query,
        ids(shown),
        pages * CATALOG_PAGE_SIZE,
        CATALOG_PAGE_SIZE,
      );
      shown = appendUnique(shown, slice.items);
    }
    // Har bosishda keyingi sahifa (avval: takrorlar tashlanib, ko'rsatilganlar soni o'smay — o'sha joy qayta so'ralardi)
    expect(api.calls.filter((call) => call.inStock).map((call) => call.page)).toEqual([43, 44, 45]);
    expect(new Set(ids(shown)).size).toBe(shown.length);
    expect(shown).toHaveLength(528);
  });
});

describe('loadShowcase — bosh sahifa bloklari katalogdagidek (s1-home-nav-06)', () => {
  it('mavjudlar yetarli — faqat ular, tugagan o‘rnini keyingi mavjud oladi; bitta so‘rov', async () => {
    const api = fakeApi(12, [5]);
    const items = await loadShowcase(api.fetchList, { isNew: true, sort: 'new', pageSize: 8 }, 8);
    expect(ids(items)).toEqual([1, 2, 3, 4, 6, 7, 8, 9]);
    expect(api.calls).toEqual([{ isNew: true, sort: 'new', inStock: true, page: 1, pageSize: 8 }]);
    // Katalogning («Barchasi») birinchi 8 tasi bilan bir xil
    const catalog = await loadCatalogSlice(api.fetchList, { isNew: true, sort: 'new' }, 0, 8);
    expect(ids(items)).toEqual(ids(catalog.items));
  });

  it('mavjudlar kam — avval ular, keyin tugaganlar o‘sha tartibda (katalog boshidagidek)', async () => {
    const api = fakeApi(10, [1, 3, 4, 6, 7, 8, 9]);
    const items = await loadShowcase(api.fetchList, { isHit: true }, 8);
    expect(ids(items)).toEqual([2, 5, 10, 1, 3, 4, 6, 7]);
    const catalog = await loadCatalogSlice(api.fetchList, { isHit: true }, 0, 8);
    expect(ids(items)).toEqual(ids(catalog.items));
  });
});

describe('countProducts va appendUnique', () => {
  it('filtr oynasidagi son — faqat `pageSize=1`', async () => {
    const { fetchList, calls } = fakeApi(28, [2]);
    await expect(countProducts(fetchList, { ...query, onSale: true })).resolves.toBe(28);
    expect(calls).toEqual([{ sort: 'popular', category: 'kiyim', onSale: true, page: 1, pageSize: 1 }]);
  });

  it("takror kartochka qo'shilmaydi (TC5)", () => {
    const current = [product(1), product(2)];
    expect(ids(appendUnique(current, [product(2), product(3), product(3)]))).toEqual([1, 2, 3]);
  });
});
