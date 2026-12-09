import { buildApiUrl } from '@/lib/api/client';
import type { OrderUtm } from '@/lib/api/orders';
import { newEventId } from '@/lib/meta/track';

/**
 * Sayt statistikasi (docs/analytics.md, BE-14): faqat brauzerdan yuboriladi (SSR'da emas — botlar va keshlar
 * sanalmasin), javob kutilmaydi va hech qachon xato tashlamaydi.
 */

const SESSION_KEY = 'nafis:session:v1';
/** API talabi: 8–64 belgi, lotin harfi, raqam, - yoki _ */
const SESSION_ID = /^[A-Za-z0-9_-]{8,64}$/;

let memorySession: string | null = null;

/**
 * Sessiya identifikatori: `sessionStorage` da (tab yopilguncha). Cookie va xotira o'chirilgan bo'lsa ham shu sahifa
 * ichida bitta qiymat ishlaydi. META-05 (UTM, `POST /track/visit`) ham shuni ishlatadi.
 */
export function analyticsSessionId(): string {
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
    // Safari maxfiy rejimi — xotiradagi qiymat qoladi
  }
  return id;
}

/** `POST /track/product-view` — mahsulot sahifasi ochildi (bir sessiyada bir kunda bir marta sanaladi) */
export function trackProductView(productId: number): void {
  if (typeof window === 'undefined') return;
  try {
    void fetch(buildApiUrl('/track/product-view'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sessionId: analyticsSessionId(), productId }),
      keepalive: true,
      credentials: 'omit',
    }).catch(() => undefined);
  } catch {
    // fetch yo'q — sanalmaydi
  }
}

/**
 * `POST /track/visit` — sayt reklama havolasi (UTM) bilan ochildi (META-05). «Reklama havolalari» jadvalidagi
 * bosishlar shundan: API bitta sessiyada bir kunda bir xil manba va sahifani bir marta sanaydi, botlarni sanamaydi.
 * `path` — mijoz tushgan sahifa (utm'siz, `?promotion=3` kabi parametrlar bilan); `utm_source` siz — yuborilmaydi.
 * Hujjat uchun bir marta chaqiriladi (`captureOnLoad` — StrictMode va til almashtirishda qayta qaytarmaydi).
 */
export function trackVisit(path: string, utm: OrderUtm | undefined): void {
  if (typeof window === 'undefined' || !utm?.source || !path) return;
  const sessionId = analyticsSessionId();
  try {
    void fetch(buildApiUrl('/track/visit'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sessionId, path, utm }),
      keepalive: true,
      credentials: 'omit',
    }).catch(() => undefined);
  } catch {
    // fetch yo'q — sanalmaydi
  }
}
