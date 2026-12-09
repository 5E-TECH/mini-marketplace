import type { OrderUtm } from '@/lib/api/orders';

/**
 * Reklama manbasi buyurtmaga (META-05; BE-09 `POST /orders`: `utm`, `fbclid`, `landingPath`, `referrer`;
 * docs/analytics.md). Savat (FE-10), «Bir klikda» (FE-09) va buyurtma sahifasi (FE-08) — bitta qoida, bitta xotira.
 *
 * Qoida:
 * - Sayt UTM yoki `fbclid` bilan ochilganda manba saqlanadi va `ATTRIBUTION_TTL_MS` (7 kun — Meta reklamasining
 *   standart bosish oynasi) davomida buyurtmaga qo'shiladi: mijoz 3 sahifa aylanib yoki ertasi kuni UTMsiz qaytib
 *   buyurtma bersa ham manba yo'qolmaydi.
 * - Oxirgi manba yutadi: yangi reklama havolasi eskisining ustidan yoziladi (boshqa tabda bo'lsa ham).
 * - UTMsiz kirish (to'g'ridan-to'g'ri, qidiruv) va sayt ichidagi o'tishlar saqlangan manbani o'chirmaydi. Faqat `fbclid`
 *   bilan kirish — yangi Meta bosishi (UTMsiz reklama, masalan boosted post): oxirgi manba, eski UTM unga yopishmaydi.
 *   O'z saytimizdagi havola UTM bilan bo'lsa ham (`document.referrer` — o'z domenimiz) reklama kirishi emas: manba
 *   almashmaydi.
 * - Manzildagi UTM hujjat ochilganda bir marta olinadi (`captureOnLoad`): sayt ichidagi o'tishda va til almashtirishda
 *   `document.referrer` hujjatni ochgan tashqi sahifa bo'lib qoladi, manzildagi UTM esa qayta «reklama kirishi» emas.
 *   Sahifa yangilanganda va «Orqaga» bilan qayta ochilganda ham amaldagi manba ustidan yozilmaydi. Reklama sahifasida JS
 *   yuklanmasdan (hydration'gacha) havola yoki til almashtirgich bosilsa — manba keyingi sahifada referrer'dan olinadi
 *   (faol manbani faqat `fbclid` li, avval olinmagan reklama almashtiradi: eski reklama tabi va ichki banner — yo'q).
 * - Manba yo'q yoki muddati o'tgan — buyurtmada `utm` yo'q, admin panelda «To'g'ridan-to'g'ri». Bunda faqat
 *   sessiyaning birinchi sahifasi (`landingPath`) va tashqi `referrer` yuboriladi.
 * - `localStorage`/`sessionStorage` ishlamasa (cookie o'chirilgan, maxfiy rejim) — sahifa xotirasida: sayt ichidagi
 *   o'tishlar (Next `Link`, til almashtirish) davomida ishlaydi, xato chiqmaydi.
 *
 * Qiymatlar tozalanadi (`cleanUtm`): boshqaruv va ko'rinmas belgilar, `<`, `>`, `` ` `` (skript) olib tashlanadi,
 * 255 belgigacha kesiladi (API chegarasi; emoji yarmidan bo'linmaydi). Manba, kanal va kampaniya — kichik harfda va
 * qo'shtirnoqsiz: `/track/visit` ham shunday saqlaydi, dashboard va havolalar jadvali ularni guruhlaydi («Instagram» va
 * «instagram» bitta manba). `utm_content` (Meta qo'ygan e'lon nomi) va `utm_term` — yozilganidek (registr, apostrof).
 * Meta o'rniga qo'ymagan makros (`{{ad.name}}`) — qiymat emas.
 */

const STORAGE_KEY = 'nafis:attribution:v1';
const SESSION_KEY = 'nafis:landing:v1';
/** Shu brauzerda olingan reklamalar imzosi (eski reklama tabidan ochilgan yangi tab ularni qayta olmasin) */
const SEEN_KEY = 'nafis:attribution-seen:v1';
const SEEN_MAX = 20;
const SEEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** Kelishilgan muddat: Meta reklamasining standart oynasi — 7 kun */
export const ATTRIBUTION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const UTM_KEYS = ['source', 'medium', 'campaign', 'content', 'term'] as const;
type UtmKey = (typeof UTM_KEYS)[number];
/** Guruhlanadigan kalitlar (identifikator) */
const UTM_IDS: ReadonlySet<UtmKey> = new Set(['source', 'medium', 'campaign']);
/** API chegaralari (`order.schemas.ts`): utm — 255, fbclid/landingPath/referrer — 500 */
export const UTM_MAX = 255;
const LONG_MAX = 500;

/**
 * Boshqaruv (C0, DEL, C1) va ko'rinmas belgilar: yumshoq defis, nol kenglikdagi va yo'nalish (bidi) belgilari, BOM.
 * ZWJ (U+200D) qoladi — qo'shma emoji (oila, bayroq) e'lon nomida bo'linmasin.
 */
const INVISIBLE =
  // eslint-disable-next-line no-control-regex
  /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b\u200c\u200e\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g;
/** HTML/skript belgilari */
const MARKUP = /[<>`]/g;
const QUOTES = /["']/g;
/** Meta o'rniga qo'ymagan dinamik parametr: `{{ad.name}}`, `{{campaign.name}}` */
const MACRO = /^\{\{[^{}]*\}\}$/;

export interface Attribution {
  utm?: OrderUtm;
  fbclid?: string;
  /** Mijoz tushgan sahifa: yo'l va (utm'siz) so'rov satri — «/uz/product/paxta-futbolka», «/uz/promotions?promotion=3» */
  landingPath?: string;
  /** Tashqi sahifa (o'z saytimiz emas) */
  referrer?: string;
}

interface Stored extends Attribution {
  at: number;
}

interface Seen {
  /** `signatureOf` */
  s: string;
  at: number;
}

/** Sahifa (JS) xotirasi: sayt ichidagi o'tishlarda saqlanadi, to'liq yuklanishda tozalanadi */
let memory: { stored?: Stored; landing?: Attribution; loaded?: boolean; seen?: Seen[] } = {};

/** `max` UTF-16 birlikkacha; surrogat juftligi (emoji) yarmidan bo'linmaydi */
function cut(text: string, max: number): string {
  if (text.length <= max) return text;
  const last = text.charCodeAt(max - 1);
  return text.slice(0, last >= 0xd800 && last <= 0xdbff ? max - 1 : max);
}

/** UTM qiymati: tozalangan va kesilgan; bo'sh yoki makros — undefined */
export function cleanUtm(key: UtmKey, value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  let text = value.replace(INVISIBLE, '').replace(MARKUP, '');
  if (UTM_IDS.has(key)) text = text.replace(QUOTES, '').toLowerCase();
  text = text.trim();
  if (!text || MACRO.test(text)) return undefined;
  return cut(text, UTM_MAX).trim() || undefined;
}

/** `fbclid` (Meta bosish identifikatori): bo'shliq, qo'shtirnoq va skript belgilarisiz */
function cleanFbclid(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const text = value.replace(INVISIBLE, '').replace(MARKUP, '').replace(QUOTES, '').replace(/\s+/g, '');
  return text && !MACRO.test(text) ? cut(text, LONG_MAX) : undefined;
}

function cleanLong(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const text = value.replace(INVISIBLE, '').trim();
  return text ? cut(text, LONG_MAX) : undefined;
}

function utmOf(value: unknown): OrderUtm | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const utm: OrderUtm = {};
  for (const key of UTM_KEYS) {
    const text = cleanUtm(key, (value as Record<string, unknown>)[key]);
    if (text) utm[key] = text;
  }
  return Object.keys(utm).length ? utm : undefined;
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
    // Xotira yo'q yoki to'la — `memory` dagi qiymat ishlaydi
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
  return cut(`${url.pathname}${query ? `?${query}` : ''}`, LONG_MAX);
}

function originOf(href: string): string | undefined {
  try {
    return new URL(href).origin;
  } catch {
    return undefined;
  }
}

/**
 * Manzil va referrer'dan manba (sof funksiya). Tozalangan utm va fbclid, tushgan sahifa, tashqi referrer.
 * Buzuq manzil — null.
 */
export function attributionFromUrl(href: string, referrer = ''): Attribution | null {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  const utm: OrderUtm = {};
  for (const key of UTM_KEYS) {
    const value = cleanUtm(key, url.searchParams.get(`utm_${key}`));
    if (value) utm[key] = value;
  }
  const fbclid = cleanFbclid(url.searchParams.get('fbclid'));
  const referrerOrigin = referrer ? originOf(referrer) : undefined;
  const external = referrerOrigin && referrerOrigin !== url.origin ? cleanLong(referrer) : undefined;
  return {
    ...(Object.keys(utm).length ? { utm } : {}),
    ...(fbclid ? { fbclid } : {}),
    landingPath: landingOf(url),
    ...(external ? { referrer: external } : {}),
  };
}

/**
 * Hujjat ochilishi (sof qoida, `captureOnLoad` chaqiradi): UTM yoki `fbclid` bo'lsa — yangi manba (oxirgi manba); har
 * holda sessiyaning birinchi sahifasi (bir marta) yoziladi.
 *
 * @param repeat sahifa yangilandi yoki «Orqaga» bilan qayta ochildi — amaldagi manba ustidan yozilmaydi
 * @returns yangi reklama kirishi (saqlangan manba) — `/track/visit` uchun; reklama belgisi yo'q, ichki havola yoki
 *   saqlanmadi — null
 */
export function captureAttribution(
  href: string = window.location.href,
  referrer: string = document.referrer,
  { repeat = false }: { repeat?: boolean } = {},
): Attribution | null {
  const current = attributionFromUrl(href, referrer);
  if (!current) return null;

  // O'z saytimizdagi havola (referrer — o'z domenimiz) reklama kirishi emas
  const internal = Boolean(referrer) && originOf(referrer) === originOf(href);
  const firstInTab = !memory.landing && !readJson<Attribution>(session, SESSION_KEY);
  let campaign = (current.utm || current.fbclid) && !internal ? current : undefined;
  if (internal && firstInTab && !current.utm && !current.fbclid) {
    // Oldingi sahifamiz manbani yozib ulgurmagan (tabda hali hech narsa yozilmagan): reklama sahifasida JS yuklanmasdan
    // havola yoki til almashtirgich bosildi. O'z domenimizga referrer to'liq manzil bilan keladi — manba o'sha yerda.
    // Yangi tab ham shunday ochiladi (sessiya bo'sh). Eski reklama tabidan bo'lsa — bu reklama avval olingan (imzosi
    // bor), qayta olinmaydi. UTM li ichki sahifadan (banner) bo'lsa — faol manbani faqat Meta bosishi (`fbclid`)
    // almashtiradi.
    const previous = attributionFromUrl(referrer);
    if (previous?.utm || previous?.fbclid) {
      const now = Date.now();
      const active = activeStored(now);
      const signature = signatureOf(previous);
      const known =
        (active && signatureOf(active) === signature) || seenCampaigns(now).some((item) => item.s === signature);
      if (!known && (!active || previous.fbclid)) campaign = previous;
    }
  }

  let landed: Attribution | null = null;
  // Qayta ochilgan sahifa — yangi bosish emas
  if (campaign && !(repeat && activeStored(Date.now()))) {
    const stored: Stored = { at: Date.now(), ...campaign };
    memory.stored = stored;
    writeJson(local, STORAGE_KEY, stored);
    rememberCampaign(campaign, stored.at);
    landed = campaign;
  }

  if (firstInTab) {
    const entry = campaign ?? current;
    const landing: Attribution = { landingPath: entry.landingPath };
    if (entry.referrer) landing.referrer = entry.referrer;
    memory.landing = landing;
    writeJson(session, SESSION_KEY, landing);
  }
  return landed;
}

/** Hujjat qanday ochilgan (Navigation Timing): 'navigate', 'reload', 'back_forward', 'prerender' */
function navigationType(): string | undefined {
  try {
    const entry = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    return entry?.type;
  } catch {
    return undefined;
  }
}

/**
 * `AttributionCapture` (`[locale]` layout) chaqiradi — hujjat uchun bir marta. Sayt ichidagi o'tishda layout qayta
 * o'rnatilsa (til almashtirish) `document.referrer` hali hujjatni ochgan tashqi sahifa: manzildagi UTM (ichki banner,
 * til almashtirgich saqlagan so'rov satri) qayta olinmaydi, boshqa tabdagi yangiroq reklama ustidan yozilmaydi va bosish
 * qayta yuborilmaydi.
 */
export function captureOnLoad(): Attribution | null {
  if (memory.loaded) return null;
  memory.loaded = true;
  const type = navigationType();
  return captureAttribution(window.location.href, document.referrer, {
    repeat: type === 'reload' || type === 'back_forward',
  });
}

/** Reklama imzosi: tozalangan utm (5 kalit) va `fbclid` (Meta har bosishga yangisini beradi) */
function signatureOf(value: Attribution): string {
  return JSON.stringify([utmOf(value.utm) ?? null, cleanFbclid(value.fbclid) ?? null]);
}

/** Shu brauzerda oxirgi 30 kunda olingan reklamalar: `localStorage` va sahifa xotirasidan */
function seenCampaigns(now: number): Seen[] {
  const fromStorage = readJson<unknown>(local, SEEN_KEY);
  const list: unknown[] = [...(Array.isArray(fromStorage) ? fromStorage : []), ...(memory.seen ?? [])];
  return list.filter(
    (item): item is Seen =>
      Boolean(item) &&
      typeof (item as Seen).s === 'string' &&
      typeof (item as Seen).at === 'number' &&
      now >= (item as Seen).at &&
      now - (item as Seen).at < SEEN_TTL_MS,
  );
}

function rememberCampaign(value: Attribution, now: number) {
  const s = signatureOf(value);
  const seen = [{ s, at: now }, ...seenCampaigns(now).sort((a, b) => b.at - a.at)]
    .filter((item, index, all) => all.findIndex((other) => other.s === item.s) === index)
    .slice(0, SEEN_MAX);
  memory.seen = seen;
  writeJson(local, SEEN_KEY, seen);
}

function isStored(value: unknown): value is Stored {
  return Boolean(value) && typeof value === 'object' && typeof (value as Stored).at === 'number';
}

/** Amaldagi reklama manbasi: `localStorage` va sahifa xotirasidan eng yangisi (boshqa tabdagi yangi reklama ham) */
function activeStored(now: number): Stored | undefined {
  const fromStorage = readJson<unknown>(local, STORAGE_KEY);
  const candidates = [fromStorage, memory.stored].filter(isStored);
  const latest = candidates.sort((a, b) => b.at - a.at)[0];
  if (!latest || now < latest.at || now - latest.at >= ATTRIBUTION_TTL_MS) return undefined;
  return latest;
}

/** Buyurtmaga qo'shiladigan manba: amaldagi reklama manbasi, bo'lmasa — sessiyaning birinchi sahifasi («To'g'ridan-to'g'ri») */
export function readAttribution(now: number = Date.now()): Attribution {
  if (typeof window === 'undefined') return {};
  const stored = activeStored(now);
  if (stored) {
    const result: Attribution = {};
    const utm = utmOf(stored.utm);
    if (utm) result.utm = utm;
    const fbclid = cleanFbclid(stored.fbclid);
    if (fbclid) result.fbclid = fbclid;
    const landingPath = cleanLong(stored.landingPath);
    if (landingPath) result.landingPath = landingPath;
    const referrer = cleanLong(stored.referrer);
    if (referrer) result.referrer = referrer;
    if (result.utm || result.fbclid) return result;
  }
  const landing = readJson<Attribution>(session, SESSION_KEY) ?? memory.landing;
  const result: Attribution = {};
  const landingPath = cleanLong(landing?.landingPath);
  if (landingPath) result.landingPath = landingPath;
  const referrer = cleanLong(landing?.referrer);
  if (referrer) result.referrer = referrer;
  return result;
}

/** Testlar uchun */
export function resetAttributionMemory() {
  memory = {};
}
