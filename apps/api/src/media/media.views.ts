import { uzApostrophes } from '../common/uz-text.js';
import type { Media } from '../generated/prisma/client.js';
import type { StorageService } from '../storage/storage.service.js';

export interface StoredVariant {
  format: 'webp' | 'avif' | 'jpeg';
  purpose: 'responsive' | 'og';
  width: number;
  height: number;
  key: string;
  sizeBytes: number;
}

export const MEDIA_STATUS_LABELS = { PENDING: 'Siqilmoqda', READY: 'Tayyor', FAILED: 'Siqib boʻlmadi' } as const;

/** Bazadagi `variants` JSON — noto'g'ri yozuvlar tashlab ketiladi */
export function parseVariants(value: unknown): StoredVariant[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is StoredVariant =>
      typeof item === 'object' && item !== null && typeof (item as StoredVariant).key === 'string' && typeof (item as StoredVariant).width === 'number',
  );
}

/** `<picture>` uchun: AVIF, keyin WebP — `srcset` kenglik bilan (`… 400w, … 800w`). Siqilmagan bo'lsa — bo'sh */
export function pictureSources(variants: StoredVariant[], storage: StorageService) {
  return (['avif', 'webp'] as const).flatMap((format) => {
    const list = variants.filter((variant) => variant.purpose === 'responsive' && variant.format === format).sort((a, b) => a.width - b.width);
    return list.length ? [{ type: `image/${format}`, srcset: list.map((variant) => `${storage.publicUrl(variant.key)} ${variant.width}w`).join(', ') }] : [];
  });
}

export function ogImageOf(variants: StoredVariant[], storage: StorageService) {
  const og = variants.find((variant) => variant.purpose === 'og');
  return og ? { url: storage.publicUrl(og.key), width: og.width, height: og.height } : null;
}

/** Admin ro'yxatidagi kichik rasm: eng kichik WebP, bo'lmasa asl */
export function thumbnailUrl(media: { storageKey: string; variants: unknown }, storage: StorageService) {
  const smallest = parseVariants(media.variants)
    .filter((variant) => variant.purpose === 'responsive' && variant.format === 'webp')
    .sort((a, b) => a.width - b.width)[0];
  return storage.publicUrl(smallest?.key ?? media.storageKey);
}

/** Sayt uchun rasm: asl manzil (har doim ishlaydi) + yengil variantlar */
export function siteImage(media: { storageKey: string; width: number | null; height: number | null; variants: unknown }, storage: StorageService) {
  return {
    url: storage.publicUrl(media.storageKey),
    width: media.width,
    height: media.height,
    sources: pictureSources(parseVariants(media.variants), storage),
  };
}

export function mediaView(media: Media, storage: StorageService) {
  const variants = parseVariants(media.variants);
  return {
    id: media.id,
    kind: media.mimeType.startsWith('video/') ? ('video' as const) : ('image' as const),
    mimeType: media.mimeType,
    originalName: media.originalName,
    sizeBytes: media.sizeBytes,
    width: media.width,
    height: media.height,
    status: media.status,
    statusLabel: MEDIA_STATUS_LABELS[media.status],
    /** Eski versiya yozgan «Siqib bo'lmadi: …» ham ʻ / ʼ bilan */
    error: media.errorMessage && uzApostrophes(media.errorMessage),
    /** Tozalangan asl fayl — siqish tugamasa ham ko'rinadi (muharrir shu manzilni qo'yadi) */
    url: storage.publicUrl(media.storageKey),
    sources: pictureSources(variants, storage),
    variants: variants.map((variant) => ({
      format: variant.format,
      purpose: variant.purpose,
      width: variant.width,
      height: variant.height,
      sizeBytes: variant.sizeBytes,
      url: storage.publicUrl(variant.key),
    })),
    ogImage: ogImageOf(variants, storage),
    createdAt: media.createdAt,
  };
}
export type MediaView = ReturnType<typeof mediaView>;
