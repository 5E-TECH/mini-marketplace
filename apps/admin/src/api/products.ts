import { api } from './client';
import type { FieldError } from './types';

/** apps/api/src/products — admin mahsulotlari (BE-05). */

export type ProductStatus = 'DRAFT' | 'PUBLISHED' | 'HIDDEN';
export const PRODUCT_STATUSES: readonly ProductStatus[] = ['PUBLISHED', 'DRAFT', 'HIDDEN'];

/** Qoldiq filtri: bor (> 0), kam (1–5), tugagan (0) */
export type StockFilter = 'in' | 'low' | 'out';
export const STOCK_FILTERS: readonly StockFilter[] = ['in', 'low', 'out'];

export type ProductSort = 'updated' | 'new' | 'name' | 'price_asc' | 'price_desc' | 'stock' | 'views';
export const PRODUCT_SORTS: readonly ProductSort[] = [
  'updated',
  'new',
  'name',
  'price_asc',
  'price_desc',
  'stock',
  'views',
];

export type AvailabilityCode = 'IN_STOCK' | 'LOW_STOCK' | 'MADE_TO_ORDER' | 'OUT_OF_STOCK';

/** «Kam qoldi» chegarasi — API bilan bir xil (apps/api/src/products/availability.ts) */
export const LOW_STOCK_LABEL_AT = 5;

export interface ProductImage {
  url: string;
  thumbnailUrl: string | null;
  alt: string | null;
  width: number | null;
  height: number | null;
}

/** Ro'yxat qatori (GET /admin/products → items) */
export interface ProductListItem {
  id: number;
  sku: string;
  slug: string;
  nameUz: string;
  nameRu: string | null;
  status: ProductStatus;
  statusLabel: string;
  category: { id: number; name: string; path: string | null } | null;
  price: number;
  salePrice: number | null;
  effectivePrice: number;
  discountPercent: number | null;
  /** Tannarx — faqat Administratorga: Menejer javobida maydon yo'q (API `cost-visibility.ts`) */
  costPrice?: number | null;
  stock: number;
  isMadeToOrder: boolean;
  availability: { code: AvailabilityCode; label: string; canOrder: boolean; maxQuantity: number };
  isNew: boolean;
  isHit: boolean;
  viewCount: number;
  orderCount: number;
  image: ProductImage | null;
  version: number;
  publishedAt: string | null;
  updatedAt: string;
}

export type StatusCounts = Record<ProductStatus | 'all', number>;

export interface ProductList {
  items: ProductListItem[];
  total: number;
  page: number;
  pageSize: number;
  /** Tablar uchun: holat filtrisiz (qolgan filtrlar bilan) */
  statusCounts: StatusCounts;
}

/** Ro'yxat va Excel uchun umumiy filtr */
export interface ProductFilter {
  q?: string;
  status?: ProductStatus;
  categoryId?: number;
  stock?: StockFilter;
  onSale?: boolean;
  sort?: ProductSort;
}

export interface ProductListQuery extends ProductFilter {
  page: number;
  pageSize: number;
}

/** To'liq mahsulot (GET /admin/products/:id) — tez tahrirlash uchun kerakli qismi */
export interface ProductDetails extends Omit<ProductListItem, 'image' | 'category'> {
  category: { id: number; slug: string; name: string; path: string | null } | null;
  activePromotion: { id: number; nameUz: string; endsAt: string | null; showTimer: boolean } | null;
  images: { mediaId: number; url: string; thumbnailUrl: string | null; altUz: string | null }[];
  /** Tannarxdan past narx (`PRICE_BELOW_COST`, `SALE_BELOW_COST`) — saqlanadi, lekin admin ogohlantiriladi */
  warnings?: ProductWarning[];
}

export interface ProductWarning {
  code: string;
  message: string;
}

export type BulkAction = 'publish' | 'hide' | 'draft' | 'delete' | 'setCategory';

export interface BulkFailure {
  id: number;
  code: string;
  message: string;
  fields?: FieldError[];
}

export interface BulkResult {
  action: BulkAction;
  succeeded: number[];
  failed: BulkFailure[];
}

/** API bir so'rovda ko'pi bilan shuncha mahsulot qabul qiladi */
export const BULK_LIMIT = 500;

export interface QuickEdit {
  version: number;
  price?: number;
  stock?: number;
  status?: ProductStatus;
}

export interface CategoryNode {
  id: number;
  parentId: number | null;
  nameUz: string;
  productCount: number;
  children: CategoryNode[];
}

const filterQuery = (filter: ProductFilter) => ({
  q: filter.q,
  status: filter.status,
  categoryId: filter.categoryId,
  stock: filter.stock,
  onSale: filter.onSale === undefined ? undefined : String(filter.onSale),
  sort: filter.sort,
});

export function fetchProducts(query: ProductListQuery, signal?: AbortSignal): Promise<ProductList> {
  return api.get<ProductList>('/admin/products', {
    query: { ...filterQuery(query), page: query.page, pageSize: query.pageSize },
    signal,
  });
}

export function fetchProduct(id: number, signal?: AbortSignal): Promise<ProductDetails> {
  return api.get<ProductDetails>(`/admin/products/${id}`, { signal });
}

/** Narx, qoldiq va holat (telefonda «Tez tahrirlash»). Boshqa admin orada saqlagan bo'lsa — 409 VERSION_CONFLICT */
export function quickUpdateProduct(id: number, body: QuickEdit): Promise<ProductDetails> {
  return api.patch<ProductDetails>(`/admin/products/${id}`, body);
}

/** Nusxa: yangi qoralama, yangi artikul (NF-1042 → NF-1042-2) */
export function duplicateProduct(id: number): Promise<ProductDetails> {
  return api.post<ProductDetails>(`/admin/products/${id}/duplicate`);
}

/**
 * Ommaviy amal: har bir mahsulot alohida bajariladi, xatolari `failed` da qaysi mahsulot ekani bilan.
 * Ko'p mahsulotda server uzoqroq ishlaydi — kutish vaqti 2 daqiqa.
 */
export function bulkProducts(ids: number[], action: BulkAction, categoryId?: number): Promise<BulkResult> {
  return api.post<BulkResult>(
    '/admin/products/bulk',
    { ids, action, ...(categoryId === undefined ? {} : { categoryId }) },
    { timeoutMs: 120_000 },
  );
}

/** Excel (.xlsx) — ro'yxatdagi filtrlar bilan (sahifasiz: hamma mos qatorlar). Kirill va oʻ/gʻ API'da UTF-8. */
export function exportProducts(filter: ProductFilter): Promise<Blob> {
  return api.get<Blob>('/admin/products/export', {
    query: filterQuery(filter),
    responseType: 'blob',
    timeoutMs: 60_000,
  });
}

/** Kategoriyalar daraxti (filtr va «Kategoriyaga koʻchirish» uchun) */
export async function fetchCategoryTree(signal?: AbortSignal): Promise<CategoryNode[]> {
  const body = await api.get<{ items: CategoryNode[] }>('/admin/categories', { signal });
  return body.items;
}

// --- qo'shish/tahrirlash formasi (ADM-05) -------------------------------------------

/** TipTap hujjati (docs/editor.md). Server saqlashdan oldin tozalaydi; HTML matn ham qabul qilinadi */
export interface EditorNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: EditorNode[];
  text?: string;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
}

export interface EditorDoc extends EditorNode {
  type: 'doc';
}

/** Muharrir maydoni: hujjat yoki HTML matn */
export type EditorContent = EditorDoc | string;

export interface ProductAttribute {
  nameUz: string;
  nameRu: string | null;
  valueUz: string;
  valueRu: string | null;
}

export interface ProductFullImage {
  mediaId: number;
  position: number;
  url: string;
  thumbnailUrl: string | null;
  width: number | null;
  height: number | null;
  /** PENDING — siqilmoqda (asl rasm ko'rinadi), READY, FAILED */
  status: 'PENDING' | 'READY' | 'FAILED';
  altUz: string | null;
  altRu: string | null;
}

/** Saytdagi manzillar (til prefiksi bilan, domensiz) — reklama havolasi uchun */
export interface ProductLinks {
  productPage: { uz: string; ru: string };
  orderPage: { uz: string; ru: string };
}

/** To'liq mahsulot (GET /admin/products/:id) — tahrirlash formasi */
export interface ProductFull extends Omit<ProductDetails, 'images' | 'warnings'> {
  categoryId: number | null;
  shortDescriptionUz: string | null;
  shortDescriptionRu: string | null;
  descriptionUz: EditorDoc | null;
  descriptionRu: EditorDoc | null;
  /** null — sozlamalardagi umumiy matn */
  deliveryTermsUz: EditorDoc | null;
  deliveryTermsRu: EditorDoc | null;
  brand: string | null;
  videoUrl: string | null;
  seoTitleUz: string | null;
  seoTitleRu: string | null;
  seoDescriptionUz: string | null;
  seoDescriptionRu: string | null;
  /** Qidiruv sinonimlari (vergul bilan) — saytda ko'rinmaydi, faqat qidiruvga qo'shiladi */
  searchKeywords: string | null;
  saleEndsAt: string | null;
  createdAt: string;
  images: ProductFullImage[];
  attributes: ProductAttribute[];
  /** Eski havolalar — saytda yangisiga 301 bilan o'tadi */
  oldSlugs: string[];
  links: ProductLinks;
  /** Avtosaqlangan forma holati (PUT /admin/products/:id/draft) — saytdagi mahsulotga tegmaydi */
  draft: Record<string, unknown> | null;
  draftSavedAt: string | null;
  warnings: ProductWarning[];
}

/** POST /admin/products va PATCH tanasi (apps/api/src/products/product.schemas.ts) */
export interface ProductInput {
  nameUz: string;
  nameRu?: string | null;
  /** Bo'sh bo'lsa avtomatik: NF-1051… */
  sku?: string;
  /** Bo'sh bo'lsa nomdan */
  slug?: string;
  categoryId?: number | null;
  shortDescriptionUz?: string | null;
  shortDescriptionRu?: string | null;
  descriptionUz?: EditorContent | null;
  descriptionRu?: EditorContent | null;
  deliveryTermsUz?: EditorContent | null;
  deliveryTermsRu?: EditorContent | null;
  brand?: string | null;
  videoUrl?: string | null;
  price: number;
  /** Faqat Administrator ko'radi va o'zgartiradi */
  costPrice?: number | null;
  stock?: number;
  isMadeToOrder?: boolean;
  isNew?: boolean;
  isHit?: boolean;
  seoTitleUz?: string | null;
  seoTitleRu?: string | null;
  seoDescriptionUz?: string | null;
  seoDescriptionRu?: string | null;
  searchKeywords?: string | null;
  attributes?: ProductAttribute[];
  /** Tartibi — saytdagi tartib, birinchisi asosiy rasm */
  images?: { mediaId: number; altUz?: string | null; altRu?: string | null }[];
  status?: ProductStatus;
}

/** Tahrirlash: faqat o'zgargan maydonlar + ochilgandagi versiya (boshqa admin orada saqlagan bo'lsa — 409) */
export type ProductPatch = Partial<ProductInput> & { version: number };

/** Mahsulot xato kodlari (apps/api/src/products/products.service.ts) */
export const ProductErrorCode = {
  SkuTaken: 'SKU_TAKEN',
  SlugTaken: 'SLUG_TAKEN',
  VersionConflict: 'VERSION_CONFLICT',
  NotPublishable: 'NOT_PUBLISHABLE',
} as const;

export function fetchProductFull(id: number, signal?: AbortSignal): Promise<ProductFull> {
  return api.get<ProductFull>(`/admin/products/${id}`, { signal });
}

export function createProduct(body: ProductInput): Promise<ProductFull> {
  return api.post<ProductFull>('/admin/products', body);
}

export function updateProduct(id: number, body: ProductPatch): Promise<ProductFull> {
  return api.patch<ProductFull>(`/admin/products/${id}`, body);
}

/** Avtosaqlash: forma holati serverda (versiya oshmaydi, saytga chiqmaydi, «Saqlash» dan keyin o'chadi) */
export function saveProductDraft(id: number, data: Record<string, unknown>, signal?: AbortSignal) {
  return api.put<{ draftSavedAt: string }>(`/admin/products/${id}/draft`, { data }, { signal });
}
