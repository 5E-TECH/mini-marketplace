import type { Locale } from '@/i18n/config';
import { analyticsSessionId } from '@/lib/analytics/track';
import { buildApiUrl } from '@/lib/api/client';

/**
 * `POST /track/search` (docs/search.md, docs/analytics.md): natijalar sahifasi brauzerda ochilganda — mashhur
 * so'rovlar hisobi uchun. Yozish paytida yuborilmaydi, SSR'da ham (botlar va keshlar sanalmasin). Javob kutilmaydi,
 * hech qachon xato tashlamaydi.
 *
 * `sessionId` — statistikadagi boshqa hodisalar bilan bitta (`analyticsSessionId`): `sessionStorage` yo'q bo'lsa
 * (maxfiy rejim) ham sahifadagi umumiy xotiradagi qiymat — mahsulot ko'rishlari bilan bir sessiya bo'lib sanaladi.
 */
export function trackSearch(query: string, locale: Locale): void {
  if (typeof window === 'undefined' || !query.trim()) return;
  try {
    void fetch(buildApiUrl('/track/search'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sessionId: analyticsSessionId(), query, lang: locale }),
      keepalive: true,
      credentials: 'omit',
    }).catch(() => undefined);
  } catch {
    // fetch yo'q — sanalmaydi
  }
}
