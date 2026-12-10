import { api } from '@/api/client';
import { MEDIA_LIMITS, uploadMedia } from '@/api/media';
import type { EditorContent, EditorDoc } from './doc';

/*
 * Muharrir API'si (BE-13 `apps/api/src/editor/admin-editor.controller.ts`, BE-06 `media.controller.ts`).
 * Administrator va Menejer uchun.
 */

/** Olib tashlash sabablari (API `REMOVED_MESSAGES`) */
export type RemovedCode =
  | 'SCRIPT'
  | 'UNKNOWN_NODE'
  | 'EMBED'
  | 'EXTERNAL_IMAGE'
  | 'EXTERNAL_VIDEO'
  | 'UNSAFE_LINK'
  | 'BUTTON'
  | 'FORMAT'
  | 'STRUCTURE';

export interface RemovedItem {
  code: RemovedCode;
  message: string;
  count: number;
}

export interface CleanResult {
  /** Ko'rinadigan narsa qolmasa — null */
  doc: EditorDoc | null;
  removed: RemovedItem[];
}

/** HTML (Word, Google Docs, Telegram nusxasi) → toza hujjat; saqlamaydi. `product` — umumiy bloklar saqlanadi */
export function cleanContent(content: EditorContent, options: { product?: boolean; signal?: AbortSignal } = {}) {
  return api.post<CleanResult>(
    '/admin/editor/clean',
    { content, ...(options.product ? { product: true } : {}) },
    { signal: options.signal, timeoutMs: 15_000 },
  );
}

// --- Shablonlar ---------------------------------------------------------------------

export interface TemplateSummary {
  id: number;
  name: string;
  /** Umumiy blok: o'zgarsa, qo'yilgan hamma mahsulotda yangilanadi */
  isShared: boolean;
  /** Umumiy blok nechta mahsulotda (oddiy shablon — null) */
  usageCount: number | null;
  preview: string;
  updatedAt: string;
}

export interface TemplateProduct {
  id: number;
  name: string;
  sku: string | null;
}

export interface Template {
  id: number;
  name: string;
  isShared: boolean;
  contentUz: EditorDoc;
  contentRu: EditorDoc | null;
  usageCount: number | null;
  products: TemplateProduct[];
  createdAt: string;
  updatedAt: string;
  /** PATCH javobida: umumiy blok yangilangan mahsulotlar soni */
  updatedProducts?: number;
}

export interface TemplateInput {
  name?: string;
  contentUz?: EditorContent;
  contentRu?: EditorContent | null;
  isShared?: boolean;
}

const TEMPLATES = '/admin/editor/templates';

export const templatesApi = {
  list: (signal?: AbortSignal) => api.get<{ items: TemplateSummary[] }>(TEMPLATES, { signal }),
  get: (id: number, signal?: AbortSignal) => api.get<Template>(`${TEMPLATES}/${id}`, { signal }),
  create: (input: TemplateInput & { name: string; contentUz: EditorContent }) => api.post<Template>(TEMPLATES, input),
  update: (id: number, input: TemplateInput) => api.patch<Template>(`${TEMPLATES}/${id}`, input),
  /** Umumiy blok mahsulotlarda bo'lsa — 409 `TEMPLATE_IN_USE` (`details.usageCount`), tasdiqlagach `confirm` */
  remove: (id: number, options: { confirm?: boolean; content?: 'keep' | 'remove' } = {}) =>
    api.delete(`${TEMPLATES}/${id}`, {
      query: options.confirm ? { confirm: true, content: options.content ?? 'keep' } : undefined,
    }),
};

export const TEMPLATE_IN_USE = 'TEMPLATE_IN_USE';
export const TEMPLATE_NAME_TAKEN = 'TEMPLATE_NAME_TAKEN';

// --- Fayl yuklash (BE-06) ---------------------------------------------------------------

export interface EditorMedia {
  id: number;
  kind: 'image' | 'video';
  mimeType: string;
  originalName: string;
  width: number | null;
  height: number | null;
  /** Tozalangan asl fayl — muharrir shu manzilni qo'yadi */
  url: string;
}

const MB = 1024 * 1024;

/** API chegaralari (`media.constants.ts`) — umumiy `@/api/media` dagi */
export { MEDIA_LIMITS };

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/svg+xml'];
const VIDEO_TYPES = ['video/mp4', 'video/webm'];

const formatSize = (bytes: number) =>
  bytes < MB ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / MB).toFixed(1).replace('.', ',')} MB`;

/** Yuklashdan oldin brauzerda: tur va hajm (API fayl ichini ham tekshiradi). Xato bo'lsa — matn */
export function mediaFileProblem(file: File, kind: 'image' | 'video'): string | null {
  const type = file.type.toLowerCase();
  const allowed = kind === 'image' ? IMAGE_TYPES : VIDEO_TYPES;
  if (type && !allowed.includes(type)) {
    return kind === 'image'
      ? `«${file.name}»: rasm emas. Rasm: JPG, PNG, WebP, AVIF yoki SVG`
      : `«${file.name}»: video MP4 yoki WebM boʻlishi kerak`;
  }
  const limit =
    kind === 'video'
      ? MEDIA_LIMITS.videoBytes
      : type === 'image/svg+xml'
        ? MEDIA_LIMITS.svgBytes
        : MEDIA_LIMITS.imageBytes;
  if (file.size > limit) return `«${file.name}» — ${formatSize(file.size)}. Koʻpi bilan ${formatSize(limit)}`;
  return null;
}

export const isImageFile = (file: File) => file.type.startsWith('image/');
export const isVideoFile = (file: File) => file.type.startsWith('video/');

/**
 * `POST /admin/media` — umumiy yuklash (`@/api/media`, ADM-05 bilan bir xil): foiz, 401 — «Sessiya tugadi» oynasi,
 * 403 — rol qayta o'qiladi. Bittasi yaroqsiz bo'lsa — hech biri saqlanmaydi (API), xato `ApiError`. Aloqa uzilsa —
 * `NetworkError`, bekor qilinsa — `AbortError`.
 */
export function uploadEditorMedia(
  files: File[],
  options: { onProgress?(fraction: number): void; signal?: AbortSignal } = {},
): Promise<EditorMedia[]> {
  return uploadMedia(files, options);
}
