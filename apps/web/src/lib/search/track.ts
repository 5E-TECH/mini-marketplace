import type { Locale } from '@/i18n/config';
import { buildApiUrl } from '@/lib/api/client';
import { newEventId } from '@/lib/meta/track';

/**
 * `POST /track/search` (docs/search.md, docs/analytics.md): natijalar sahifasi brauzerda ochilganda — mashhur
 * so'rovlar hisobi uchun. Yozish paytida yuborilmaydi, SSR'da ham (botlar va keshlar sanalmasin). Javob kutilmaydi,
 * hech qachon xato tashlamaydi.
 *
 * `sessionId` — statistikadagi boshqa hodisalar bilan bitta: `sessionStorage` dagi `nafis:session:v1`
 * (FE-07 `lib/analytics/track.ts` dagi `analyticsSessionId` bilan bir xil kalit va qoida; u merge bo'lgach
 * shu funksiya o'shani chaqirishi mumkin).
 */

const SESSION_KEY = 'nafis:session:v1';
const SESSION_ID = /^[A-Za-z0-9_-]{8,64}$/;
let memorySession: string | null = null;

function sessionId(): string {
  let stored: string | null = null;
  try {
    stored = window.sessionStorage.getItem(SESSION_KEY);
  } catch {
    stored = null;
  }
  if (stored && SESSION_ID.test(stored)) return stored;
  const id = memorySession ?? newEventId();
  memorySession = id;
  try {
    window.sessionStorage.setItem(SESSION_KEY, id);
  } catch {
    // Maxfiy rejim — xotiradagi qiymat shu sahifada ishlaydi
  }
  return id;
}

export function trackSearch(query: string, locale: Locale): void {
  if (typeof window === 'undefined' || !query.trim()) return;
  try {
    void fetch(buildApiUrl('/track/search'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sessionId: sessionId(), query, lang: locale }),
      keepalive: true,
      credentials: 'omit',
    }).catch(() => undefined);
  } catch {
    // fetch yo'q — sanalmaydi
  }
}
