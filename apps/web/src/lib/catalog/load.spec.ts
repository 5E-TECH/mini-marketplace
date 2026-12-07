import type { CatalogQuery, ProductCardData, ProductList } from '@/lib/api/types';
import { appendUnique, countProducts, loadCatalogSlice, type FetchProductList } from './load';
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

/** `catalog` tartibida (ommabop); `soldOut` — tugaganlar id'lari */
function fakeApi(count: number, soldOut: number[]) {
  const catalog = Array.from({ length: count }, (_, index) => product(index + 1, !soldOut.includes(index + 1)));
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
  return { fetchList, calls, catalog };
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
