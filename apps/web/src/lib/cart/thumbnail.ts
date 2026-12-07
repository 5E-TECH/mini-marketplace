import type { SiteImage } from '@/lib/api/types';

/**
 * Savatdagi kichik rasm (84–96 px) uchun manzil: WebP variantlarining eng kichigi (400w), siqilmagan bo'lsa — asl
 * fayl. Asl fayl bir necha MB bo'lishi mumkin, savatda esa 10–50 ta rasm chiqadi.
 */
export function cartThumbnail(image: Pick<SiteImage, 'url' | 'sources'> | null | undefined): string | undefined {
  if (!image) return undefined;
  const preferred = image.sources.find((source) => source.type === 'image/webp') ?? image.sources[0];
  let best: { url: string; width: number } | null = null;
  for (const candidate of preferred?.srcset.split(',') ?? []) {
    const [url, descriptor] = candidate.trim().split(/\s+/);
    const width = Number.parseInt(descriptor ?? '', 10);
    if (!url || !Number.isFinite(width)) continue;
    if (!best || width < best.width) best = { url, width };
  }
  return best?.url ?? image.url;
}
