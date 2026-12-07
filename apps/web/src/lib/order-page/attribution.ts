import type { OrderUtm } from '@/lib/api/orders';

/**
 * Reklama manbasi (TZ 4.1, BE-10): buyurtma admin panelga va Telegramga UTM va fbclid bilan tushadi.
 * Mijoz reklamadan `?utm_source=…&fbclid=…` bilan keladi; tilni almashtirsa yoki oferta sahifasiga o'tib qaytsa ham
 * manba yo'qolmasin — tab (sessiya) davomida `sessionStorage` da turadi. Yangi reklama havolasi (URL da utm/fbclid)
 * eskisining ustidan yoziladi. `landingPath` — mijoz tushgan sahifa (`location.pathname`), havolalar statistikasi
 * shu bilan hisoblanadi (docs/analytics.md).
 */

export interface Attribution {
  utm?: OrderUtm;
  fbclid?: string;
  landingPath?: string;
  /** Tashqi sahifa (instagram.com va h.k.); o'z saytimiz yozilmaydi */
  referrer?: string;
}

/** Buyurtma sahifasining o'z kaliti (tab davomida) */
const STORAGE_KEY = 'nafis:order-attribution:v1';
const UTM_KEYS = ['source', 'medium', 'campaign', 'content', 'term'] as const;
/** API cheklovlari (order.schemas.ts) — uzunroq qiymat baribir kesiladi */
const UTM_MAX = 255;
const LONG_MAX = 500;

const trimTo = (value: string | null | undefined, max: number) => value?.trim().slice(0, max) || undefined;

/** Manzil va referrer'dan manba (sof funksiya) */
export function attributionFromUrl(href: string, referrer = ''): Attribution {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return {};
  }
  const utm: OrderUtm = {};
  for (const key of UTM_KEYS) {
    const value = trimTo(url.searchParams.get(`utm_${key}`), UTM_MAX);
    if (value) utm[key] = value;
  }
  const fbclid = trimTo(url.searchParams.get('fbclid'), LONG_MAX);
  let external: string | undefined;
  try {
    external = referrer && new URL(referrer).origin !== url.origin ? trimTo(referrer, LONG_MAX) : undefined;
  } catch {
    external = undefined;
  }
  return {
    ...(Object.keys(utm).length ? { utm } : {}),
    ...(fbclid ? { fbclid } : {}),
    landingPath: url.pathname.slice(0, LONG_MAX),
    ...(external ? { referrer: external } : {}),
  };
}

/** URL da reklama belgisi bormi (yangi kirish) */
function hasCampaign(value: Attribution): boolean {
  return Boolean(value.utm || value.fbclid);
}

function readStored(): Attribution | null {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    return value && typeof value === 'object' ? (value as Attribution) : null;
  } catch {
    return null;
  }
}

/**
 * Sahifa ochilganda chaqiriladi: URL da utm/fbclid bo'lsa — yangi manba yoziladi; bo'lmasa sessiyadagi saqlanadi
 * (birinchi kirish — reklamasiz bo'lsa ham `landingPath` yoziladi). Natija — buyurtmaga ketadigan manba.
 */
export function captureAttribution(): Attribution {
  if (typeof window === 'undefined') return {};
  const current = attributionFromUrl(window.location.href, document.referrer);
  const stored = readStored();
  if (stored && !hasCampaign(current)) return stored;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Xotira yopiq — shu sahifadagi URL ishlatiladi
  }
  return current;
}
