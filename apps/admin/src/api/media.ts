import { api, apiEvents, ApiError, buildUrl, NetworkError } from './client';
import { ErrorCode, type ErrorBody } from './types';

/**
 * apps/api/src/media — rasm va video yuklash (BE-06): MinIO, sharp. Mahsulot rasmlari (ADM-05), kategoriya ikonkasi
 * (ADM-07), banner (ADM-10) va muharrir ichidagi rasm (ADM-06) shu yerdan yuklanadi.
 */

export type MediaStatus = 'PENDING' | 'READY' | 'FAILED';

export interface MediaItem {
  id: number;
  kind: 'image' | 'video';
  mimeType: string;
  originalName: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  /** PENDING — WebP/AVIF va OG-rasm fon navbatida tayyorlanmoqda (asl rasm `url` da baribir ko'rinadi) */
  status: MediaStatus;
  statusLabel: string;
  error: string | null;
  /** Tozalangan asl fayl — siqish tugamasa ham ochiladi */
  url: string;
  sources: { type: string; srcset: string }[];
  variants: { format: string; purpose: string; width: number; height: number; sizeBytes: number; url: string }[];
  ogImage: { url: string; width: number; height: number } | null;
  createdAt: string;
}

const MB = 1024 * 1024;

/** API chegaralari (apps/api/src/media/media.constants.ts) */
export const MEDIA_LIMITS = {
  imageBytes: 15 * MB,
  svgBytes: 1 * MB,
  videoBytes: 50 * MB,
  /** Bir so'rovda ko'pi bilan */
  filesPerUpload: 10,
} as const;

/** Rasm sifatida qabul qilinadigan turlar (API fayl ichini ham tekshiradi — bu faqat tezkor tekshiruv) */
export const IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/svg+xml'] as const;
export const IMAGE_TYPES_TEXT = 'JPG, PNG, WebP, AVIF yoki SVG';

/** «2,4 MB» */
export function formatFileSize(bytes: number): string {
  if (bytes < MB) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / MB).toFixed(1).replace('.', ',').replace(/,0$/, '')} MB`;
}

/**
 * Yuklashdan oldin brauzerda tekshirish: tur va hajm. Xato bo'lsa — foydalanuvchiga matn, aks holda `null`.
 * Turini brauzer bilmasa (`type` bo'sh) — API o'zi tekshiradi.
 */
export function imageFileProblem(file: File): string | null {
  const type = file.type.toLowerCase();
  if (type && !(IMAGE_MIME_TYPES as readonly string[]).includes(type)) {
    return `Bu fayl turi qabul qilinmaydi. Rasm: ${IMAGE_TYPES_TEXT}`;
  }
  const limit = type === 'image/svg+xml' ? MEDIA_LIMITS.svgBytes : MEDIA_LIMITS.imageBytes;
  if (file.size > limit) return `Fayl juda katta (${formatFileSize(file.size)}). Koʻpi bilan ${formatFileSize(limit)}`;
  return null;
}

export interface UploadOptions {
  /** Yuborilgan qism, 0…1 (brauzer hajmini bilsa) */
  onProgress?(fraction: number): void;
  signal?: AbortSignal;
  /** Standart 10 daqiqa: sekin mobil internetda ham yetadi */
  timeoutMs?: number;
}

const UPLOAD_TIMEOUT_MS = 10 * 60_000;

function parseJson(text: string): unknown {
  try {
    return text ? JSON.parse(text) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Fayllarni yuklash (`POST /admin/media`, `files` maydoni). `fetch` yuborilgan qismni aytmaydi — shuning uchun
 * XMLHttpRequest: yuklash foizi `onProgress` ga. Xatolar `request()` dagi kabi: `ApiError` (401 — «Sessiya tugadi»
 * oynasi, 403 — rol qayta o'qiladi), `NetworkError` (internet yo'q, vaqt tugadi), bekor qilinsa — `AbortError`.
 */
export function uploadMedia(files: File[], options: UploadOptions = {}): Promise<MediaItem[]> {
  const { onProgress, signal, timeoutMs = UPLOAD_TIMEOUT_MS } = options;
  return new Promise<MediaItem[]>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Yuklash bekor qilindi', 'AbortError'));
      return;
    }
    const xhr = new XMLHttpRequest();
    const onAbort = () => xhr.abort();
    const done = () => signal?.removeEventListener('abort', onAbort);
    xhr.open('POST', buildUrl('/admin/media'));
    xhr.withCredentials = true;
    xhr.timeout = timeoutMs;
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) onProgress?.(Math.min(1, event.loaded / event.total));
    };
    xhr.onload = () => {
      done();
      const body = parseJson(xhr.responseText);
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(1);
        resolve(Array.isArray(body) ? (body as MediaItem[]) : []);
        return;
      }
      const error = new ApiError(xhr.status, (body && typeof body === 'object' ? body : {}) as Partial<ErrorBody>);
      if (xhr.status === 401) apiEvents.unauthorized.emit(error);
      if (xhr.status === 403 && error.code === ErrorCode.Forbidden) apiEvents.forbidden.emit(error);
      reject(error);
    };
    xhr.onerror = () => {
      done();
      reject(new NetworkError());
    };
    xhr.ontimeout = () => {
      done();
      reject(new NetworkError({ timedOut: true }));
    };
    xhr.onabort = () => {
      done();
      reject(new DOMException('Yuklash bekor qilindi', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    const form = new FormData();
    for (const file of files) form.append('files', file, file.name);
    xhr.send(form);
  });
}

/** Fayl holati (PENDING → READY) va variantlari */
export function fetchMedia(id: number, signal?: AbortSignal): Promise<MediaItem> {
  return api.get<MediaItem>(`/admin/media/${id}`, { signal });
}
