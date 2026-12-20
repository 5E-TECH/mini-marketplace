import { vi } from 'vitest';
import type {
  BulkAction,
  CategoryNode,
  ProductListItem,
  ProductSort,
  ProductStatus,
  StatusCounts,
} from '@/api/products';
import type { FakeApiState } from './fake-api';

/**
 * Mahsulotlar API'sining soxta nusxasi (apps/api/src/products bilan bir xil shakl va qoidalar):
 * ro'yxat (qidiruv, filtr, saralash, sahifalash, holat sonlari), to'liq mahsulot, tez tahrirlash (versiya),
 * nusxa, ommaviy amal (nashr — kategoriya va narx shart), Excel, kategoriyalar.
 * `installFakeApi` dan keyin o'rnatiladi; boshqa so'rovlar unga o'tadi (kirish, 401 va h.k.).
 */

export interface FakeProduct extends ProductListItem {
  activePromotion: { id: number; nameUz: string; endsAt: string | null; showTimer: boolean } | null;
}

export const CATEGORIES: CategoryNode[] = [
  {
    id: 1,
    parentId: null,
    nameUz: 'Kiyim',
    productCount: 0,
    children: [
      { id: 6, parentId: 1, nameUz: 'Futbolkalar', productCount: 0, children: [] },
      { id: 7, parentId: 1, nameUz: 'Shimlar', productCount: 0, children: [] },
    ],
  },
  { id: 2, parentId: null, nameUz: 'Poyabzal', productCount: 0, children: [] },
];

const CATEGORY = new Map<number, { id: number; name: string; path: string }>([
  [1, { id: 1, name: 'Kiyim', path: 'Kiyim' }],
  [6, { id: 6, name: 'Futbolkalar', path: 'Kiyim › Futbolkalar' }],
  [7, { id: 7, name: 'Shimlar', path: 'Kiyim › Shimlar' }],
  [2, { id: 2, name: 'Poyabzal', path: 'Poyabzal' }],
]);

const STATUS_LABELS: Record<ProductStatus, string> = {
  DRAFT: 'Qoralama',
  PUBLISHED: 'Nashr etilgan',
  HIDDEN: 'Yashirilgan',
};

function availability(stock: number, isMadeToOrder: boolean): ProductListItem['availability'] {
  if (stock > 5) return { code: 'IN_STOCK', label: 'Bor', canOrder: true, maxQuantity: Math.min(stock, 99) };
  if (stock > 0) return { code: 'LOW_STOCK', label: 'Kam qoldi', canOrder: true, maxQuantity: stock };
  return isMadeToOrder
    ? { code: 'MADE_TO_ORDER', label: 'Buyurtma asosida', canOrder: true, maxQuantity: 99 }
    : { code: 'OUT_OF_STOCK', label: 'Tugagan', canOrder: false, maxQuantity: 0 };
}

export function makeProduct(id: number, patch: Partial<FakeProduct> = {}): FakeProduct {
  const price = patch.price ?? 100_000 + (id % 50) * 1_000;
  const salePrice = patch.salePrice === undefined ? null : patch.salePrice;
  const stock = patch.stock ?? 10 + (id % 7);
  const isMadeToOrder = patch.isMadeToOrder ?? false;
  const status = patch.status ?? 'PUBLISHED';
  const categoryId = patch.category === undefined ? 6 : patch.category?.id;
  return {
    id,
    sku: `NF-${1000 + id}`,
    slug: `mahsulot-${id}`,
    nameUz: `Mahsulot ${id}`,
    nameRu: `Товар ${id}`,
    statusLabel: STATUS_LABELS[status],
    category: categoryId ? (CATEGORY.get(categoryId) ?? null) : null,
    effectivePrice: salePrice ?? price,
    discountPercent: salePrice === null ? null : Math.round((1 - salePrice / price) * 100),
    costPrice: null,
    availability: availability(stock, isMadeToOrder),
    isNew: false,
    isHit: false,
    viewCount: id * 3,
    orderCount: 0,
    image: null,
    version: 1,
    publishedAt: status === 'PUBLISHED' ? '2026-11-20T10:00:00.000Z' : null,
    updatedAt: new Date(Date.UTC(2026, 10, 1) + id * 60_000).toISOString(),
    activePromotion: null,
    ...patch,
    status,
    price,
    salePrice,
    stock,
    isMadeToOrder,
  };
}

/** `count` ta mahsulot: 1-chisi NF-1001 … (id 42 → NF-1042) */
export const makeProducts = (count: number, patch: (id: number) => Partial<FakeProduct> = () => ({})) =>
  Array.from({ length: count }, (_, index) => makeProduct(index + 1, patch(index + 1)));

export interface FakeProductsState {
  products: FakeProduct[];
  /** So'rovlar: `GET /admin/products?…`, `POST /admin/products/bulk {…}` */
  calls: string[];
  /** Keyingi ommaviy amalda shu id'lar xato bo'ladi (masalan boshqa admin o'chirgan) */
  failIds: Set<number>;
  /** Yuborilgan Excel fayllari (filtr bo'yicha qatorlar soni bilan) */
  exports: { query: URLSearchParams; rows: number }[];
}

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const apiError = (status: number, code: string, message: string, extra: object = {}) =>
  json(status, { statusCode: status, code, message, path: '/', requestId: 'test', timestamp: '', ...extra });

const descendants = (categoryId: number) => [
  categoryId,
  ...(CATEGORIES.find((parent) => parent.id === categoryId)?.children.map((child) => child.id) ?? []),
];

function filterProducts(products: FakeProduct[], params: URLSearchParams, withStatus: boolean) {
  const q = params.get('q')?.trim();
  const status = params.get('status');
  const categoryId = Number(params.get('categoryId') ?? 0);
  const stock = params.get('stock');
  const onSale = params.get('onSale');
  return products.filter((product) => {
    if (q && !product.nameUz.toLowerCase().includes(q.toLowerCase()) && product.sku !== q.toUpperCase()) return false;
    if (withStatus && status && product.status !== status) return false;
    if (categoryId && !descendants(categoryId).includes(product.category?.id ?? -1)) return false;
    if (stock === 'in' && product.stock <= 0) return false;
    if (stock === 'low' && !(product.stock > 0 && product.stock <= 5)) return false;
    if (stock === 'out' && product.stock !== 0) return false;
    if (onSale === 'true' && product.salePrice === null) return false;
    return true;
  });
}

const SORTS: Record<ProductSort, (a: FakeProduct, b: FakeProduct) => number> = {
  updated: (a, b) => b.updatedAt.localeCompare(a.updatedAt),
  new: (a, b) => b.id - a.id,
  name: (a, b) => a.nameUz.localeCompare(b.nameUz),
  price_asc: (a, b) => a.effectivePrice - b.effectivePrice,
  price_desc: (a, b) => b.effectivePrice - a.effectivePrice,
  stock: (a, b) => a.stock - b.stock,
  views: (a, b) => b.viewCount - a.viewCount,
};

const STRICT_LIST = new Set(['q', 'status', 'categoryId', 'stock', 'onSale', 'sort', 'page', 'pageSize']);
const STRICT_EXPORT = new Set(['q', 'status', 'categoryId', 'stock', 'onSale', 'sort']);

const listView = ({ activePromotion: _promo, ...item }: FakeProduct): ProductListItem => item;

/** API'dagi `priceWarnings` (product.views.ts) bilan bir xil */
function priceWarnings(product: FakeProduct) {
  const warnings: { code: string; message: string }[] = [];
  if (typeof product.costPrice !== 'number') return warnings;
  if (product.price < product.costPrice) warnings.push({ code: 'PRICE_BELOW_COST', message: 'Narx tannarxdan past' });
  if (product.salePrice !== null && product.salePrice < product.costPrice) {
    warnings.push({ code: 'SALE_BELOW_COST', message: 'Chegirmali narx tannarxdan past' });
  }
  return warnings;
}

/** To'liq mahsulot (`GET /admin/products/:id`): tahrirlash formasi (ADM-05) uchun qolgan maydonlar — standart qiymat */
const detailsView = (product: FakeProduct) => ({
  categoryId: product.category?.id ?? null,
  shortDescriptionUz: null,
  shortDescriptionRu: null,
  descriptionUz: null,
  descriptionRu: null,
  deliveryTermsUz: null,
  deliveryTermsRu: null,
  brand: null,
  videoUrl: null,
  seoTitleUz: null,
  seoTitleRu: null,
  seoDescriptionUz: null,
  seoDescriptionRu: null,
  searchKeywords: null,
  saleEndsAt: null,
  createdAt: product.updatedAt,
  images: [],
  attributes: [],
  oldSlugs: [],
  links: {
    productPage: { uz: `/uz/product/${product.slug}`, ru: `/ru/product/${product.slug}` },
    orderPage: { uz: `/uz/order/${product.slug}`, ru: `/ru/order/${product.slug}` },
  },
  draft: null,
  draftSavedAt: null,
  ...product,
  warnings: priceWarnings(product),
});

export function installFakeProducts(api: FakeApiState, products: FakeProduct[]): FakeProductsState {
  const state: FakeProductsState = { products, calls: [], failIds: new Set(), exports: [] };
  const base = globalThis.fetch;
  let nextId = Math.max(0, ...products.map((product) => product.id)) + 1;

  const touch = (product: FakeProduct, patch: Partial<FakeProduct>) => {
    Object.assign(product, patch, { version: product.version + 1, updatedAt: new Date().toISOString() });
    product.statusLabel = STATUS_LABELS[product.status];
    product.availability = availability(product.stock, product.isMadeToOrder);
    product.effectivePrice = product.salePrice ?? product.price;
  };

  const publishErrors = (product: FakeProduct) => [
    ...(product.category ? [] : [{ field: 'categoryId', message: 'Nashr uchun kategoriya tanlang' }]),
    ...(product.price > 0 ? [] : [{ field: 'price', message: 'Nashr uchun narx 0 dan katta boʻlishi kerak' }]),
  ];

  const handle = (url: URL, method: string, body: unknown): Response => {
    const path = url.pathname;
    if (path === '/admin/categories' && method === 'GET') return json(200, { items: CATEGORIES, totals: {} });

    if (path === '/admin/products' && method === 'GET') {
      const unknown = [...url.searchParams.keys()].filter((key) => !STRICT_LIST.has(key));
      if (unknown.length) return apiError(400, 'VALIDATION_ERROR', `Nomaʼlum maydon: ${unknown.join(', ')}`);
      const page = Number(url.searchParams.get('page') ?? 1);
      const pageSize = Number(url.searchParams.get('pageSize') ?? 20);
      if (pageSize > 100) return apiError(400, 'VALIDATION_ERROR', 'pageSize ≤ 100');
      const sort = (url.searchParams.get('sort') ?? 'updated') as ProductSort;
      const base = filterProducts(state.products, url.searchParams, false);
      const rows = filterProducts(state.products, url.searchParams, true).sort(
        (a, b) => SORTS[sort](a, b) || b.id - a.id,
      );
      const counts: StatusCounts = { all: base.length, DRAFT: 0, PUBLISHED: 0, HIDDEN: 0 };
      for (const product of base) counts[product.status] += 1;
      return json(200, {
        items: rows.slice((page - 1) * pageSize, page * pageSize).map(listView),
        total: rows.length,
        page,
        pageSize,
        statusCounts: counts,
      });
    }

    if (path === '/admin/products/export' && method === 'GET') {
      const unknown = [...url.searchParams.keys()].filter((key) => !STRICT_EXPORT.has(key));
      if (unknown.length) return apiError(400, 'VALIDATION_ERROR', `Nomaʼlum maydon: ${unknown.join(', ')}`);
      const rows = filterProducts(state.products, url.searchParams, true);
      state.exports.push({ query: url.searchParams, rows: rows.length });
      const csv = ['Artikul;Nomi (uz);Nomi (ru)', ...rows.map((row) => `${row.sku};${row.nameUz};${row.nameRu}`)];
      return new Response(new Blob([csv.join('\n')]), {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'X-Total-Count': String(rows.length),
        },
      });
    }

    if (path === '/admin/products/bulk' && method === 'POST') {
      const { ids, action, categoryId } = body as { ids: number[]; action: BulkAction; categoryId?: number };
      const succeeded: number[] = [];
      const failed: { id: number; code: string; message: string; fields?: unknown[] }[] = [];
      for (const id of ids) {
        const product = state.products.find((item) => item.id === id);
        if (!product || state.failIds.has(id)) {
          failed.push({ id, code: 'NOT_FOUND', message: 'Mahsulot topilmadi' });
          continue;
        }
        if (action === 'publish' && publishErrors(product).length) {
          failed.push({
            id,
            code: 'NOT_PUBLISHABLE',
            message: 'Nashr qilish uchun majburiy maydonlar toʻldirilmagan',
            fields: publishErrors(product),
          });
          continue;
        }
        if (action === 'delete') state.products = state.products.filter((item) => item.id !== id);
        else if (action === 'setCategory') touch(product, { category: CATEGORY.get(categoryId ?? 0) ?? null });
        else touch(product, { status: ({ publish: 'PUBLISHED', hide: 'HIDDEN', draft: 'DRAFT' } as const)[action] });
        succeeded.push(id);
      }
      return json(200, { action, succeeded, failed });
    }

    const match = /^\/admin\/products\/(\d+)(\/duplicate)?$/.exec(path);
    const product = match ? state.products.find((item) => item.id === Number(match[1])) : undefined;
    if (match && !product) return apiError(404, 'NOT_FOUND', 'Mahsulot topilmadi');
    if (product && match?.[2] && method === 'POST') {
      const copy: FakeProduct = {
        ...product,
        id: nextId++,
        nameUz: `${product.nameUz} (nusxa)`,
        sku: `${product.sku}-2`,
        status: 'DRAFT',
        statusLabel: STATUS_LABELS.DRAFT,
        publishedAt: null,
        version: 1,
        updatedAt: new Date().toISOString(),
        activePromotion: null,
      };
      state.products.push(copy);
      return json(201, copy);
    }
    if (product && method === 'GET') return json(200, detailsView(product));
    if (product && method === 'PATCH') {
      const patch = body as { version: number; price?: number; stock?: number; status?: ProductStatus };
      if (patch.version !== product.version) {
        return apiError(409, 'VERSION_CONFLICT', 'Bu mahsulotni boshqa admin oʻzgartirdi', {
          details: { currentVersion: product.version },
        });
      }
      if (patch.status === 'PUBLISHED' && publishErrors(product).length) {
        return apiError(400, 'NOT_PUBLISHABLE', 'Nashr qilish uchun majburiy maydonlar toʻldirilmagan', {
          fields: publishErrors(product),
        });
      }
      const { version: _version, ...changes } = patch;
      // Aksiyadagi mahsulot: chegirma foizi saqlanib, saytdagi narx yangi narxdan qayta hisoblanadi
      const discount = product.activePromotion ? product.discountPercent : null;
      touch(product, changes);
      if (changes.price !== undefined && discount !== null) {
        product.salePrice = Math.round((product.price * (100 - discount)) / 100);
        product.effectivePrice = product.salePrice;
      }
      return json(200, detailsView(product));
    }
    return apiError(404, 'NOT_FOUND', 'Topilmadi');
  };

  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const method = init.method ?? 'GET';
    const owned = url.pathname.startsWith('/admin/products') || url.pathname === '/admin/categories';
    if (!owned || typeof api.me !== 'object' || api.me === null) return base(input, init);
    const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
    state.calls.push(`${method} ${url.pathname}${url.search}${body === undefined ? '' : ` ${JSON.stringify(body)}`}`);
    return handle(url, method, body);
  });
  return state;
}
