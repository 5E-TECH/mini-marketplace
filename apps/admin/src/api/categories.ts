import type { BannerState } from './banners';
import { api } from './client';

/**
 * Kategoriyalar (BE-07, `apps/api/src/categories`): 2 darajali daraxt. O'qish — Administrator va Menejer,
 * o'zgartirish — faqat Administrator. Mahsulot formasi va ro'yxat filtri uchun `products.ts` dagi
 * `fetchCategoryTree` ham shu manzilni o'qiydi.
 */

export interface AdminCategory {
  id: number;
  /** `null` — asosiy (1-daraja) kategoriya */
  parentId: number | null;
  slug: string;
  nameUz: string;
  /** Bo'sh bo'lsa rus saytida o'zbekcha nom chiqadi */
  nameRu: string | null;
  position: number;
  /** Saytda va menyuda ko'rinadi (bola — otasi ham ko'rinsa) */
  isVisible: boolean;
  /** Bosh sahifadagi kategoriyalar qatorida (faqat asosiy kategoriyada ishlatiladi) */
  showOnHome: boolean;
  /** `null` — standart ikonka */
  icon: { id: number; url: string } | null;
  /** Eski havolalar — saytda 301 bilan yangisiga olib boradi; boshqa kategoriya ularni ololmaydi */
  oldSlugs: string[];
  /** Qidiruv sinonimlari (vergul bilan): saytda ko'rinmaydi — shu so'zlar bilan qidirilsa kategoriya mahsulotlari chiqadi */
  searchKeywords: string | null;
  /** Google sarlavhasi; `null` — kategoriya nomi (oxiriga « — Tarvuz market» saytda qo'shiladi) */
  seoTitleUz: string | null;
  seoTitleRu: string | null;
  /** Google tavsifi; `null` — saytdagi umumiy matn */
  seoDescriptionUz: string | null;
  seoDescriptionRu: string | null;
  /** O'zi va bolalaridagi mahsulotlar (hamma holatda) */
  productCount: number;
  /** Saytda ko'rinadiganlari (nashr etilgan) */
  publishedCount: number;
  /** Shu kategoriyaga olib boradigan bosh sahifa bannerlari — bor bo'lsa o'chirib bo'lmaydi (409 `CATEGORY_HAS_BANNERS`) */
  banners: CategoryBanner[];
  children: AdminCategory[];
}

/** Kategoriyaga olib boradigan banner (categories.service.ts `CategoryBanner`) */
export interface CategoryBanner {
  id: number;
  title: string;
  /** CATEGORY — «Qayerga olib boradi: Kategoriya»; URL — «Boshqa havola» shu kategoriya sahifasiga (/catalog/…) */
  targetType: 'CATEGORY' | 'URL';
  url: string | null;
  state: BannerState;
  stateLabel: string;
}

export interface CategoryTree {
  items: AdminCategory[];
  totals: { parents: number; children: number };
}

export interface CategoryInput {
  nameUz: string;
  nameRu: string | null;
  slug: string;
  parentId: number | null;
  iconId: number | null;
  isVisible: boolean;
  showOnHome: boolean;
  /** Qidiruv va Google matnlari: yuborilmasa — o'zgarmaydi, bo'sh — `null` */
  searchKeywords?: string | null;
  seoTitleUz?: string | null;
  seoTitleRu?: string | null;
  seoDescriptionUz?: string | null;
  seoDescriptionRu?: string | null;
}

/** API xato kodlari (categories.service.ts `CategoryErrorCode`) */
export const CategoryErrorCode = {
  SlugTaken: 'SLUG_TAKEN',
  HasChildren: 'CATEGORY_HAS_CHILDREN',
  NotEmpty: 'CATEGORY_NOT_EMPTY',
  HasBanners: 'CATEGORY_HAS_BANNERS',
  InvalidParent: 'INVALID_PARENT',
} as const;

/** API bilan bir xil cheklovlar (category.schemas.ts, common/slug.ts) */
export const CATEGORY_NAME_MAX = 120;
export const CATEGORY_SLUG_MAX = 120;
export const CATEGORY_KEYWORDS_MAX = 500;
export const CATEGORY_SEO_TITLE_MAX = 200;
export const CATEGORY_SEO_DESCRIPTION_MAX = 500;
export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
/** Bir ota ichida tartiblash so'rovi ko'pi bilan shuncha kategoriya qabul qiladi */
export const REORDER_LIMIT = 200;

export function fetchCategories(signal?: AbortSignal): Promise<CategoryTree> {
  return api.get<CategoryTree>('/admin/categories', { signal });
}

/** Qo'shish: tartibda oxiriga. Band havola — 409 `SLUG_TAKEN` (`fields: [{ field: 'slug' }]`). */
export function createCategory(body: CategoryInput): Promise<AdminCategory> {
  return api.post<AdminCategory>('/admin/categories', body);
}

/**
 * Tahrirlash — faqat o'zgargan maydonlar. `parentId` o'zgarsa yangi otaning oxiriga qo'yiladi;
 * ichida bola bor kategoriyani bola qilib bo'lmaydi (400 `CATEGORY_HAS_CHILDREN`).
 */
export function updateCategory(id: number, body: Partial<CategoryInput>): Promise<AdminCategory> {
  return api.patch<AdminCategory>(`/admin/categories/${id}`, body);
}

/** Bitta ota ichidagi hamma kategoriyalar yangi tartibda (`parentId: null` — asosiylar). */
export function reorderCategories(
  parentId: number | null,
  ids: number[],
): Promise<{ parentId: number | null; ids: number[] }> {
  return api.put('/admin/categories/order', { parentId, ids });
}

/**
 * O'chirish. Ichida kategoriya bo'lsa — 409 `CATEGORY_HAS_CHILDREN`. Mahsulotlari bo'lsa — `moveProductsTo` siz
 * 409 `CATEGORY_NOT_EMPTY` (`details.productCount`), bilan — mahsulotlar o'sha kategoriyaga ko'chadi.
 */
export function deleteCategory(id: number, moveProductsTo?: number): Promise<void> {
  return api.delete<void>(`/admin/categories/${id}`, {
    query: moveProductsTo === undefined ? undefined : { moveProductsTo },
  });
}

// --- rasm yoki ikonka (BE-06 media) ------------------------------------------------

export interface UploadedMedia {
  id: number;
  url: string;
  mimeType: string;
  status: string;
}

/** API qabul qiladigan rasm turlari (media: JPG, PNG, WebP, AVIF, SVG) */
export const ICON_ACCEPT = 'image/jpeg,image/png,image/webp,image/avif,image/svg+xml';
export const ICON_MAX_BYTES = 15 * 1024 * 1024;
export const SVG_MAX_BYTES = 1024 * 1024;

/** Kategoriya rasmi: `POST /admin/media` (`files`). Turi baytlar bo'yicha serverda tekshiriladi. */
export async function uploadCategoryIcon(file: File): Promise<UploadedMedia> {
  const form = new FormData();
  form.append('files', file);
  const [media] = await api.post<UploadedMedia[]>('/admin/media', form);
  if (!media) throw new Error('Rasm yuklanmadi');
  return media;
}
