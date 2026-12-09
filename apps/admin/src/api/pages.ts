import type { EditorContent } from '@/components/editor';
import { api } from './client';

/**
 * Statik sahifalar (apps/api/src/content/admin-pages.controller.ts, BE-12) — faqat Administrator.
 * Saytda `/{til}/page/{slug}` (FE-11): faqat nashr etilgani, qoralama — 404. Footer va menyuda — nashr etilgan va
 * «Footerda koʻrsatish» yoqilganlari (`/site/config` → `footerPages`, `position` tartibida). Saytda 1 daqiqa ichida.
 */

export type PageStatus = 'DRAFT' | 'PUBLISHED';

/** API nomlari (`PAGE_STATUS_LABELS`) */
export const PAGE_STATUS_LABELS: Record<PageStatus, string> = { DRAFT: 'Qoralama', PUBLISHED: 'Nashr etilgan' };

/** `GET /admin/pages` qatori */
export interface PageListItem {
  id: number;
  slug: string;
  titleUz: string;
  status: PageStatus;
  statusLabel: string;
  showInFooter: boolean;
  position: number;
  /** Doimiy sahifa: manzili o'zgarmaydi, o'chirilmaydi */
  isSystem: boolean;
  /** Ruscha sarlavha yoki matn yo'q (rus tili sozlamalarda o'chirilgan bo'lsa — har doim false) */
  ruMissing: boolean;
  updatedAt: string;
}

export interface PageWarning {
  code: 'RU_MISSING' | 'LEGAL_PAGE_HIDDEN' | 'EMPTY' | (string & {});
  message: string;
}

/** `GET /admin/pages/:id` — tahrirlash uchun to'liq sahifa */
export interface Page {
  id: number;
  slug: string;
  titleUz: string;
  titleRu: string | null;
  contentUz: EditorContent | null;
  contentRu: EditorContent | null;
  status: PageStatus;
  statusLabel: string;
  showInFooter: boolean;
  position: number;
  seoTitleUz: string | null;
  seoTitleRu: string | null;
  seoDescriptionUz: string | null;
  seoDescriptionRu: string | null;
  /** Avtosaqlangan holat (`PUT …/draft`) — saytga chiqmaydi, «Saqlash» da tozalanadi */
  draft: Record<string, unknown> | null;
  draftSavedAt: string | null;
  version: number;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  isSystem: boolean;
  /** Matn bormi: uz — o'zbekcha matn, ru — ruscha sarlavha va matn */
  languages: { uz: boolean; ru: boolean };
  warnings: PageWarning[];
}

/** POST / PATCH tanasi (pages.schemas.ts). Bo'sh matn — null; `slug` berilmasa — o'zbekcha sarlavhadan */
export interface PageInput {
  slug?: string;
  titleUz?: string;
  titleRu?: string | null;
  contentUz?: EditorContent | null;
  contentRu?: EditorContent | null;
  status?: PageStatus;
  showInFooter?: boolean;
  position?: number;
  seoTitleUz?: string | null;
  seoTitleRu?: string | null;
  seoDescriptionUz?: string | null;
  seoDescriptionRu?: string | null;
}

/** Xato kodlari (`PageErrorCode`) */
export const PAGE_ERROR = {
  slugTaken: 'SLUG_TAKEN',
  versionConflict: 'VERSION_CONFLICT',
  systemPage: 'SYSTEM_PAGE',
} as const;

/** Manzil qoidasi — API `SLUG_PATTERN` (common/slug.ts) */
export const PAGE_SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
/**
 * Bazadagi ustun — `pages.slug VARCHAR(120)`. API sxemasi 200 gacha qabul qiladi, lekin 120 dan uzuni bazada
 * «Qiymat juda uzun» (maydonsiz 400) bo'ladi — shuning uchun forma 120 bilan cheklaydi.
 */
export const PAGE_SLUG_MAX = 120;

/**
 * Buyurtma formasi va footer havola qiladigan huquqiy sahifalar (API `LEGAL_SLUGS`): qoralamaga o'tkazilsa,
 * havola saytda ko'rinmaydi — admin panel oldin so'raydi.
 */
export const LEGAL_PAGE_SLUGS: ReadonlySet<string> = new Set(['ommaviy-oferta', 'maxfiylik-siyosati']);

export const fetchPages = (signal?: AbortSignal) =>
  api.get<{ items: PageListItem[] }>('/admin/pages', { signal }).then((body) => body.items);

export const fetchPage = (id: number, signal?: AbortSignal) => api.get<Page>(`/admin/pages/${id}`, { signal });

export const createPage = (input: PageInput & { titleUz: string }) => api.post<Page>('/admin/pages', input);

/** `version` — ochilgandagi versiya: orada boshqa admin saqlagan bo'lsa 409 `VERSION_CONFLICT` */
export const updatePage = (id: number, input: PageInput & { version: number }) =>
  api.patch<Page>(`/admin/pages/${id}`, input);

/** Avtosaqlash: nashr etilgan matn, versiya va sayt o'zgarmaydi */
export const savePageDraft = (id: number, data: Record<string, unknown>, signal?: AbortSignal) =>
  api.put<{ draftSavedAt: string }>(`/admin/pages/${id}/draft`, { data }, { signal });

/** Doimiy sahifa — 409 `SYSTEM_PAGE` */
export const deletePage = (id: number) => api.delete(`/admin/pages/${id}`);

/** Saytdagi yo'l (FE-11): `/uz/page/aloqa` */
export const sitePagePath = (slug: string, lang: 'uz' | 'ru' = 'uz') => `/${lang}/page/${slug}`;
