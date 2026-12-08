import type { Metadata } from 'next';

/**
 * Sayt qidiruv tizimlariga ochiqmi. Faqat `SITE_INDEXING=true` (production serverda) — staging, test va lokal
 * muhitda standart holatda yopiq: har sahifada `noindex, nofollow`, robots.txt da `Disallow: /`.
 *
 * Server o'zgaruvchisi (`NEXT_PUBLIC_` emas): so'rov paytida o'qiladi, image qayta yig'ilmasdan almashtiriladi.
 */
export function isIndexingEnabled(): boolean {
  return /^(1|true|yes|on)$/i.test((process.env.SITE_INDEXING ?? '').trim());
}

/** Indekslash yopiq muhit uchun robots qiymati (ildiz layout va har sahifa shuni ishlatadi) */
export const CLOSED_ROBOTS: NonNullable<Metadata['robots']> = { index: false, follow: false };

export type RobotsMode = 'index' | 'noindex' | 'noindex-nofollow';

/**
 * Sahifaning robots qiymati: indekslash yopiq bo'lsa — hamma sahifa `noindex, nofollow`.
 * Ochiq bo'lsa — sahifaning o'zi so'ragani (`index` — teg qo'yilmaydi, standart holat).
 */
export function robotsFor(mode: RobotsMode = 'index'): Metadata['robots'] | undefined {
  if (!isIndexingEnabled()) return CLOSED_ROBOTS;
  if (mode === 'noindex') return { index: false, follow: true };
  if (mode === 'noindex-nofollow') return { index: false, follow: false };
  return undefined;
}
