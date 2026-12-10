import {
  PRODUCT_SORTS,
  STOCK_FILTERS,
  type ProductFilter,
  type ProductSort,
  type ProductStatus,
  type StockFilter,
} from '@/api/products';

/**
 * Ro'yxat holati URL'da (TC7: tahrirlab qaytganda filtr va sahifa saqlanadi):
 * `/products?status=draft&q=futbolka&category=6&stock=low&sale=1&sort=price_asc&page=2&size=50`.
 * Noma'lum yoki noto'g'ri qiymat e'tiborsiz qoladi (API 400 qaytarmasin).
 */
export interface ListState {
  q: string;
  status: ProductStatus | undefined;
  categoryId: number | undefined;
  stock: StockFilter | undefined;
  onSale: boolean;
  sort: ProductSort;
  page: number;
  pageSize: number;
}

export const DEFAULT_SORT: ProductSort = 'updated';
export const PAGE_SIZES = [20, 50, 100] as const;
export const DEFAULT_PAGE_SIZE = 20;
/** API: qidiruv ko'pi bilan 100 belgi */
export const MAX_QUERY_LENGTH = 100;
/** URL'dagi sahifa chegarasi (qo'lda yozilgan `?page=999999999` sahifani osib qo'ymasin) */
export const MAX_PAGE = 10_000;

const STATUS_PARAM: Record<string, ProductStatus> = { published: 'PUBLISHED', draft: 'DRAFT', hidden: 'HIDDEN' };

const positiveInt = (value: string | null): number | undefined => {
  if (!value || !/^\d{1,9}$/.test(value)) return undefined;
  const number = Number(value);
  return number > 0 ? number : undefined;
};

export function parseListState(params: URLSearchParams): ListState {
  const stock = params.get('stock');
  const sort = params.get('sort');
  const size = positiveInt(params.get('size'));
  return {
    q: (params.get('q') ?? '').slice(0, MAX_QUERY_LENGTH),
    status: STATUS_PARAM[params.get('status') ?? ''],
    categoryId: positiveInt(params.get('category')),
    stock: STOCK_FILTERS.find((item) => item === stock),
    onSale: params.get('sale') === '1',
    sort: PRODUCT_SORTS.find((item) => item === sort) ?? DEFAULT_SORT,
    page: Math.min(positiveInt(params.get('page')) ?? 1, MAX_PAGE),
    pageSize: PAGE_SIZES.find((item) => item === size) ?? DEFAULT_PAGE_SIZE,
  };
}

/** Holat → URL (standart qiymatlar yozilmaydi) */
export function toSearchParams(state: ListState): URLSearchParams {
  const params = new URLSearchParams();
  const q = state.q.trim();
  if (q) params.set('q', q);
  if (state.status) params.set('status', state.status.toLowerCase());
  if (state.categoryId) params.set('category', String(state.categoryId));
  if (state.stock) params.set('stock', state.stock);
  if (state.onSale) params.set('sale', '1');
  if (state.sort !== DEFAULT_SORT) params.set('sort', state.sort);
  if (state.page > 1) params.set('page', String(state.page));
  if (state.pageSize !== DEFAULT_PAGE_SIZE) params.set('size', String(state.pageSize));
  return params;
}

/**
 * API filtri (ro'yxat ham, Excel ham shu bilan — eksportdagi mahsulotlar ekrandagi filtrga mos).
 * Excel tartibi API'da qat'iy: avval yangilari (id kamayishi); `sort` yuboriladi, lekin hozir e'tiborga olinmaydi.
 */
export function toApiFilter(state: ListState): ProductFilter {
  const q = state.q.trim();
  return {
    q: q || undefined,
    status: state.status,
    categoryId: state.categoryId,
    stock: state.stock,
    onSale: state.onSale ? true : undefined,
    sort: state.sort,
  };
}

/** Holat tabidan tashqari filtrlar bormi (bo'sh holat matni va «Tozalash» uchun) */
export const hasFilters = (state: ListState) =>
  Boolean(state.q.trim() || state.categoryId || state.stock || state.onSale);

/** Telefondagi «Filtr» tugmasidagi son (qidiruv va holatdan tashqari) */
export const extraFilterCount = (state: ListState) =>
  [state.categoryId, state.stock, state.onSale || undefined, state.sort !== DEFAULT_SORT || undefined].filter(Boolean)
    .length;

// --- ro'yxatga qaytish ----------------------------------------------------------

const STORAGE_KEY = 'nafis-admin:products-list';
export const PRODUCTS_PATH = '/products';

/** Ro'yxatning oxirgi manzili (filtr va sahifa bilan) — tahrirlash sahifasidan qaytish uchun */
export function rememberListSearch(search: string) {
  try {
    sessionStorage.setItem(STORAGE_KEY, search);
  } catch {
    // Saqlab bo'lmasa (maxfiy rejim) — qaytishda filtrsiz ro'yxat
  }
}

/**
 * Mahsulotlar ro'yxatiga qaytish manzili: oxirgi ko'rilgan filtr va sahifa bilan.
 * ADM-05 (tahrirlash formasi) «Orqaga» va saqlagandan keyingi o'tish uchun shuni ishlatadi.
 */
export function productsListPath(): string {
  let search = '';
  try {
    search = sessionStorage.getItem(STORAGE_KEY) ?? '';
  } catch {
    search = '';
  }
  return search.startsWith('?') ? `${PRODUCTS_PATH}${search}` : PRODUCTS_PATH;
}

export const productPath = (id: number) => `${PRODUCTS_PATH}/${id}`;
