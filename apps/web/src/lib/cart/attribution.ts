import type { OrderUtm } from '@/lib/api/orders';

/**
 * Reklama manbasi buyurtmaga (BE-09: `utm`, `fbclid`, `landingPath`, `referrer`; docs/analytics.md).
 *
 * Sayt UTM yoki `fbclid` bilan ochilganda manba brauzerda saqlanadi (oxirgi manba yutadi) va `ATTRIBUTION_TTL_MS`
 * davomida buyurtmaga qo'shiladi: mijoz 3 sahifa aylanib, ertasi kuni UTMsiz qaytib buyurtma bersa ham manba
 * yo'qolmaydi. UTMsiz kirishda — faqat sessiyaning birinchi sahifasi (`landingPath`) va tashqi `referrer`.
 * `localStorage`/`sessionStorage` ishlamasa (maxfiy rejim) — shu sahifa xotirasida.
 *
 * Muddat va qoida META-05 kartasida aniqlanadi; o'sha karta shu funksiyalarni kengaytiradi.
 */

const STORAGE_KEY = 'nafis:attribution:v1';
const SESSION_KEY = 'nafis:landing:v1';
/** Meta reklamasining standart oynasi — 7 kun */
export const ATTRIBUTION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const UTM_KEYS = ['source', 'medium', 'campaign', 'content', 'term'] as const;
const TEXT_MAX = 255;
const LONG_MAX = 500;

export interface Attribution {
  utm?: OrderUtm;
  fbclid?: string;
  /** Mijoz tushgan sahifa: yo'l va (utm'siz) so'rov satri — «/uz/product/paxta-futbolka» */
  landingPath?: string;
  /** Tashqi sahifa (o'z saytimiz emas) */
  referrer?: string;
}

interface Stored extends Attribution {
  at: number;
}

let memory: { stored?: Stored; landing?: Attribution } = {};

function clean(value: string | null | undefined, max: number): string | undefined {
  if (!value) return undefined;
  // eslint-disable-next-line no-control-regex
  const text = value.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return text ? text.slice(0, max) : undefined;
}

function readJson<T>(storage: () => Storage, key: string): T | undefined {
  try {
    const raw = storage().getItem(key);
    return raw ? (JSON.parse(raw) as T) : undefined;
  } catch {
    return undefined;
  }
}

function writeJson(storage: () => Storage, key: string, value: unknown) {
  try {
    storage().setItem(key, JSON.stringify(value));
  } catch {
    // Xotira yo'q — `memory` dagi qiymat ishlaydi
  }
}

const local = () => window.localStorage;
const session = () => window.sessionStorage;

/** Yo'l + so'rov satri, utm va fbclid'siz (havolalar statistikasi sahifani shu bo'yicha taniydi) */
function landingOf(url: URL): string {
  const params = new URLSearchParams(url.search);
  for (const key of [...params.keys()]) {
    if (key.startsWith('utm_') || key === 'fbclid') params.delete(key);
  }
  const query = params.toString();
  return `${url.pathname}${query ? `?${query}` : ''}`.slice(0, LONG_MAX);
}

function externalReferrer(referrer: string, origin: string): string | undefined {
  if (!referrer) return undefined;
  try {
    return new URL(referrer).origin === origin ? undefined : clean(referrer, LONG_MAX);
  } catch {
    return undefined;
  }
}

/**
 * Sahifa ochilganda chaqiriladi (`AttributionCapture`, `[locale]` layoutida — har bir sahifada, buyurtma sahifasi ham). UTM yoki `fbclid` bo'lsa —
 * yangi manba sifatida saqlanadi; bo'lmasa — sessiyaning birinchi sahifasi (bir marta).
 */
export function captureAttribution(href: string = window.location.href, referrer: string = document.referrer) {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return;
  }
  const utm: OrderUtm = {};
  for (const key of UTM_KEYS) {
    const value = clean(url.searchParams.get(`utm_${key}`), TEXT_MAX);
    if (value) utm[key] = value;
  }
  const fbclid = clean(url.searchParams.get('fbclid'), LONG_MAX);
  const landingPath = landingOf(url);
  const ref = externalReferrer(referrer, url.origin);

  if (Object.keys(utm).length || fbclid) {
    const stored: Stored = { at: Date.now(), landingPath };
    if (Object.keys(utm).length) stored.utm = utm;
    if (fbclid) stored.fbclid = fbclid;
    if (ref) stored.referrer = ref;
    memory.stored = stored;
    writeJson(local, STORAGE_KEY, stored);
  }

  if (!memory.landing && !readJson<Attribution>(session, SESSION_KEY)) {
    const landing: Attribution = { landingPath };
    if (ref) landing.referrer = ref;
    memory.landing = landing;
    writeJson(session, SESSION_KEY, landing);
  }
}

function validUtm(value: unknown): OrderUtm | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const utm: OrderUtm = {};
  for (const key of UTM_KEYS) {
    const text = clean((value as Record<string, unknown>)[key] as string | undefined, TEXT_MAX);
    if (typeof (value as Record<string, unknown>)[key] === 'string' && text) utm[key] = text;
  }
  return Object.keys(utm).length ? utm : undefined;
}

function textOf(value: unknown, max: number): string | undefined {
  return typeof value === 'string' ? clean(value, max) : undefined;
}

/** Buyurtmaga qo'shiladigan manba: amaldagi reklama manbasi, bo'lmasa — sessiyaning birinchi sahifasi */
export function readAttribution(now: number = Date.now()): Attribution {
  if (typeof window === 'undefined') return {};
  const stored = readJson<Stored>(local, STORAGE_KEY) ?? memory.stored;
  if (stored && typeof stored.at === 'number' && now - stored.at < ATTRIBUTION_TTL_MS && now >= stored.at) {
    const result: Attribution = {};
    const utm = validUtm(stored.utm);
    if (utm) result.utm = utm;
    const fbclid = textOf(stored.fbclid, LONG_MAX);
    if (fbclid) result.fbclid = fbclid;
    const landingPath = textOf(stored.landingPath, LONG_MAX);
    if (landingPath) result.landingPath = landingPath;
    const referrer = textOf(stored.referrer, LONG_MAX);
    if (referrer) result.referrer = referrer;
    if (result.utm || result.fbclid) return result;
  }
  const landing = readJson<Attribution>(session, SESSION_KEY) ?? memory.landing;
  const result: Attribution = {};
  const landingPath = textOf(landing?.landingPath, LONG_MAX);
  if (landingPath) result.landingPath = landingPath;
  const referrer = textOf(landing?.referrer, LONG_MAX);
  if (referrer) result.referrer = referrer;
  return result;
}

/** Testlar uchun */
export function resetAttributionMemory() {
  memory = {};
}
