import { api } from './client';

/**
 * Bannerlar va bosh sahifa (apps/api/src/content): slayder bannerlari (`/admin/banners`), bosh sahifa bloklari
 * (`/admin/home-blocks`), yuqori e'lon satri (`/admin/settings/announcement`). Faqat Administrator.
 * Saytda (`GET /site/home`, `GET /site/config`) o'zgarish 1 daqiqa ichida ko'rinadi — javoblar 60 s keshlanadi.
 */

export type BannerState = 'ACTIVE' | 'SCHEDULED' | 'ENDED' | 'DISABLED';
export type BannerTargetType = 'PROMOTION' | 'CATEGORY' | 'PRODUCT' | 'URL';
export type MediaStatus = 'PENDING' | 'READY' | 'FAILED';

/** API holat nomlari (banner-status.ts) */
export const BANNER_STATE_LABELS: Record<BannerState, string> = {
  ACTIVE: 'Faol',
  SCHEDULED: 'Rejalashtirilgan',
  ENDED: 'Tugagan',
  DISABLED: 'Oʻchirilgan',
};

export interface BannerImage {
  mediaId: number;
  /** Tozalangan asl rasm */
  url: string;
  /** Eng kichik WebP (siqilmagan bo'lsa — asl) */
  thumbnailUrl: string;
  width: number | null;
  height: number | null;
  status: MediaStatus;
}

/**
 * `TARGET_MISSING` — banner hech qayerga olib bormaydi (yoki havoladagi kategoriya yo'q); `TARGET_HIDDEN` — olib boradigan
 * kategoriya saytda yashirin (ikkala tur: «Kategoriya» va «Boshqa havola» /catalog/…) — banner saytda chiqmaydi
 */
export interface BannerWarning {
  code: 'DESKTOP_IMAGE_SMALL' | 'NO_MOBILE_IMAGE' | 'RU_MISSING' | 'TARGET_MISSING' | 'TARGET_HIDDEN' | (string & {});
  message: string;
}

export interface Banner {
  id: number;
  titleUz: string;
  titleRu: string | null;
  buttonTextUz: string | null;
  buttonTextRu: string | null;
  targetType: BannerTargetType;
  promotionId: number | null;
  categoryId: number | null;
  productId: number | null;
  url: string | null;
  /** `path` — saytdagi yo'l; `null` — banner hech qayerga olib bormaydi (manzil o'chirilgan yoki nashr etilmagan) */
  target: { type: BannerTargetType; name: string | null; path: string | null };
  desktopImage: BannerImage;
  mobileImage: BannerImage | null;
  backgroundColor: string | null;
  position: number;
  isActive: boolean;
  startsAt: string | null;
  endsAt: string | null;
  /** Toshkent vaqti: «2026-11-30T23:59» */
  startsAtLocal: string | null;
  endsAtLocal: string | null;
  state: BannerState;
  stateLabel: string;
  warnings: BannerWarning[];
  updatedAt: string;
}

/** POST / PATCH tanasi (banners.schemas.ts). Bo'sh matn — `null`; vaqt — Toshkent, bo'sh — darhol/muddatsiz */
export interface BannerInput {
  titleUz: string;
  titleRu: string | null;
  buttonTextUz: string | null;
  buttonTextRu: string | null;
  targetType: BannerTargetType;
  promotionId: number | null;
  categoryId: number | null;
  productId: number | null;
  url: string | null;
  desktopImageId: number;
  mobileImageId: number | null;
  backgroundColor: string | null;
  isActive: boolean;
  startsAt: string | null;
  endsAt: string | null;
}

/** API chegaralari (banners.schemas.ts, settings.schemas.ts, home-blocks.ts) */
export const BANNER_LIMITS = { title: 150, buttonText: 50, url: 500, announcement: 200, blockTitle: 120 } as const;

/** Tavsiya etilgan o'lchamlar (banners.service.ts → SIZES) */
export const BANNER_IMAGE_SIZES = {
  desktop: { width: 1440, height: 560 },
  mobile: { width: 750, height: 560 },
} as const;
export type BannerImageKind = keyof typeof BANNER_IMAGE_SIZES;

export const fetchBanners = (signal?: AbortSignal) => api.get<{ items: Banner[] }>('/admin/banners', { signal });
export const createBanner = (body: BannerInput) => api.post<Banner>('/admin/banners', body);
/** Faqat yuborilgan maydonlar o'zgaradi. Versiya yo'q: ikki admin bir vaqtda saqlasa — oxirgisi qoladi */
export const updateBanner = (id: number, body: Partial<BannerInput>) => api.patch<Banner>(`/admin/banners/${id}`, body);
export const deleteBanner = (id: number) => api.delete(`/admin/banners/${id}`);
/** Hamma banner IDlari yangi tartibda — bittasi yetishmasa 400 (`ids`) */
export const reorderBanners = (ids: number[]) => api.put<{ items: Banner[] }>('/admin/banners/order', { ids });

// --- rasm ---------------------------------------------------------------------

/** `POST /admin/media` javobidan bannerga keraklisi (to'liq tip — ADM-05 `api/media.ts`) */
interface UploadedMedia {
  id: number;
  url: string;
  width: number | null;
  height: number | null;
  status: MediaStatus;
  variants?: { format: string; purpose: string; width: number; url: string }[];
}

const MB = 1024 * 1024;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/svg+xml'];
export const BANNER_IMAGE_ACCEPT = IMAGE_TYPES.join(',');

/** Yuklashdan oldingi tezkor tekshiruv (API fayl ichini ham tekshiradi): tur va hajm (rasm 15 MB, SVG 1 MB) */
export function bannerFileProblem(file: File): string | null {
  const type = file.type.toLowerCase();
  if (type && !IMAGE_TYPES.includes(type)) return 'Bu fayl turi qabul qilinmaydi. Rasm: JPG, PNG, WebP, AVIF yoki SVG';
  const limit = type === 'image/svg+xml' ? 1 * MB : 15 * MB;
  if (file.size > limit) {
    const size = (file.size / MB).toFixed(1).replace('.', ',');
    return `Fayl juda katta (${size} MB). Koʻpi bilan ${limit / MB} MB`;
  }
  return null;
}

/** Bitta rasm yuklash (`files` maydoni). O'lchami — API tozalagan (EXIF burilishi to'g'rilangan) rasmniki */
export async function uploadBannerImage(file: File, signal?: AbortSignal): Promise<BannerImage> {
  const form = new FormData();
  form.append('files', file, file.name);
  const [media] = await api.post<UploadedMedia[]>('/admin/media', form, { signal });
  if (!media) throw new Error('Rasm yuklanmadi');
  return {
    mediaId: media.id,
    url: media.url,
    thumbnailUrl: media.url,
    width: media.width,
    height: media.height,
    status: media.status,
  };
}

// --- bosh sahifa bloklari -----------------------------------------------------------

export type HomeBlockType = 'BANNERS' | 'PROMOTIONS' | 'CATEGORIES' | 'NEW_PRODUCTS' | 'HIT_PRODUCTS';

export interface HomeBlock {
  type: HomeBlockType;
  label: string;
  isVisible: boolean;
  /** Bo'sh — saytdagi standart nom; ruschasi faqat o'zbekchasi bilan ishlaydi */
  titleUz: string | null;
  titleRu: string | null;
}

export type HomeBlockInput = Omit<HomeBlock, 'label'>;

export const fetchHomeBlocks = (signal?: AbortSignal) =>
  api.get<{ items: HomeBlock[] }>('/admin/home-blocks', { signal });
/** Hamma 5 blok yangi tartibda */
export const saveHomeBlocks = (blocks: HomeBlockInput[]) =>
  api.put<{ items: HomeBlock[] }>('/admin/home-blocks', { blocks });

// --- e'lon satri ----------------------------------------------------------------

export interface Announcement {
  enabled: boolean;
  textUz: string | null;
  textRu: string | null;
  /** Bosilganda: `/promotions` yoki `https://…`; bo'sh — bosilmaydi */
  path: string | null;
}

/** PATCH — faqat yuborilgan maydonlar. `textUz` ni o'chirib bo'lmaydi (bo'sh satr yoki null — 400) */
export type AnnouncementInput = Partial<{
  enabled: boolean;
  textUz: string;
  textRu: string | null;
  path: string | null;
}>;

export const fetchAnnouncement = (signal?: AbortSignal) =>
  api.get<Announcement>('/admin/settings/announcement', { signal });
export const saveAnnouncement = (body: AnnouncementInput) =>
  api.patch<Announcement>('/admin/settings/announcement', body);

// --- banner manzili uchun ro'yxatlar ------------------------------------------------

export interface TargetOption {
  value: number;
  label: string;
  /** Saytda ochilmaydigan manzil (aksiya tugagan/o'chirilgan, mahsulot nashr etilmagan) */
  note?: string;
}

interface PromotionRow {
  id: number;
  nameUz: string;
  status: 'SCHEDULED' | 'ACTIVE' | 'ENDED' | 'DISABLED';
  statusLabel: string;
}

export async function fetchPromotionOptions(signal?: AbortSignal): Promise<TargetOption[]> {
  const { items } = await api.get<{ items: PromotionRow[] }>('/admin/promotions', { signal });
  return items.map((row) => ({
    value: row.id,
    label: row.nameUz,
    note: row.status === 'ACTIVE' ? undefined : row.statusLabel,
  }));
}

interface CategoryRow {
  id: number;
  nameUz: string;
  isVisible: boolean;
  children?: CategoryRow[];
}

export async function fetchCategoryOptions(signal?: AbortSignal): Promise<TargetOption[]> {
  const { items } = await api.get<{ items: CategoryRow[] }>('/admin/categories', { signal });
  return items.flatMap((parent) => [
    { value: parent.id, label: parent.nameUz, note: parent.isVisible ? undefined : 'Yashirin' },
    ...(parent.children ?? []).map((child) => ({
      value: child.id,
      label: `${parent.nameUz} › ${child.nameUz}`,
      note: child.isVisible && parent.isVisible ? undefined : 'Yashirin',
    })),
  ]);
}

interface ProductRow {
  id: number;
  nameUz: string;
  sku: string | null;
  status: 'DRAFT' | 'PUBLISHED' | 'HIDDEN' | (string & {});
}

const PRODUCT_STATUS_NOTE: Record<string, string> = { DRAFT: 'Qoralama', HIDDEN: 'Yashirin' };

/** Mahsulot qidiruvi (nomi yoki artikuli bo'yicha) — birinchi 20 tasi */
export async function searchProductOptions(q: string, signal?: AbortSignal): Promise<TargetOption[]> {
  const { items } = await api.get<{ items: ProductRow[] }>('/admin/products', {
    query: { q: q.trim() || undefined, pageSize: 20, sort: 'name' },
    signal,
  });
  return items.map((row) => ({
    value: row.id,
    label: row.sku ? `${row.nameUz} · ${row.sku}` : row.nameUz,
    note: row.status === 'PUBLISHED' ? undefined : (PRODUCT_STATUS_NOTE[row.status] ?? row.status),
  }));
}
