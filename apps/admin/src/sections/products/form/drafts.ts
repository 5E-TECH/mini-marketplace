import type { Admin } from '@/api/types';
import { comparableFields, withDefaults, type ProductFormValues } from './values';

/**
 * Avtosaqlangan qoralama (TC9, C: «Internet uzilsa → yozilgani yo'qolmaydi»):
 * - mavjud mahsulot — serverda (`PUT /admin/products/:id/draft`, saytga chiqmaydi) va shu qurilmada (zaxira);
 * - yangi mahsulot — faqat shu qurilmada (serverda hali mahsulot yo'q: nom va narxsiz yaratib bo'lmaydi).
 * Kim va qaysi versiya ustida yozgani ham saqlanadi: boshqa adminning yoki eskirgan qoralama o'zi tiklanmaydi.
 */

export interface DraftMeta {
  adminId: number;
  adminName: string;
  /** Qaysi versiya ustida tahrirlangan (yangi mahsulot — null) */
  version: number | null;
  savedAt: string;
}

export interface DraftData {
  v: 1;
  values: ProductFormValues;
  /** Tahrirlash boshlangan holat — qaysi maydonlar o'zgargani shundan bilinadi (eskirgan qoralamani birlashtirish) */
  base: ProductFormValues | null;
  meta: DraftMeta;
}

export function makeDraft(
  values: ProductFormValues,
  base: ProductFormValues,
  admin: Admin,
  version: number | null,
): DraftData {
  return {
    v: 1,
    values,
    base,
    meta: { adminId: admin.id, adminName: admin.fullName, version, savedAt: new Date().toISOString() },
  };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Maydon o'zgarganmi — forma «saqlanmagan o'zgarish» deb hisoblaydigan qoida bilan (`comparableFields`): faqat
 * bo'shliq, bo'sh xususiyat qatori yoki «Umumiy matn» tanlanganda yashirin qolgan matn — o'zgarish emas.
 */
function changedFields(a: ProductFormValues, b: ProductFormValues) {
  const left = comparableFields(a);
  const right = comparableFields(b);
  return (key: keyof ProductFormValues) => !same(left[key], right[key]);
}

/**
 * Uch tomonlama birlashtirish (maydon darajasida): `ours` da `from` ga nisbatan o'zgargan maydonlar — `ours` dan,
 * qolganlari — `onto` dan. Boshqa admin orada saqlagan bo'lsa, uning o'zgarishlari bosib ketilmaydi, bu formada
 * yozilganlar esa yo'qolmaydi.
 */
export function mergeChanges(
  from: ProductFormValues,
  ours: ProductFormValues,
  onto: ProductFormValues,
): ProductFormValues {
  const changed = changedFields(ours, from);
  const merged = { ...onto } as Record<keyof ProductFormValues, unknown>;
  for (const key of Object.keys(onto) as (keyof ProductFormValues)[]) {
    if (changed(key)) merged[key] = ours[key];
  }
  return merged as unknown as ProductFormValues;
}

/** Qoralamani joriy holatga qo'llash: o'zgartirilgan maydonlari (asosi bo'lmasa — hammasi) */
export const applyDraft = (draft: DraftData, current: ProductFormValues): ProductFormValues =>
  draft.base ? mergeChanges(draft.base, draft.values, current) : draft.values;

/**
 * Saqlanadigan shakl: forma qiymatlari yuqori darajada (API avtosaqlashda muharrir maydonlarini — `descriptionUz` va
 * boshqalar — shu darajada tozalaydi), xizmat ma'lumoti — `_draft` ichida.
 */
export function draftToJson(draft: DraftData): Record<string, unknown> {
  return { ...draft.values, _draft: { v: draft.v, base: draft.base, meta: draft.meta } };
}

/** Server yoki xotiradan kelgan qoralama (shakli tekshiriladi — eski yoki buzilgan yozuv e'tiborsiz qoladi) */
export function parseDraft(raw: unknown): DraftData | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const info = record._draft as { v?: unknown; base?: unknown; meta?: Partial<DraftMeta> } | undefined;
  const meta = info?.meta;
  if (!info || info.v !== 1 || !meta || typeof meta !== 'object') return null;
  if (typeof meta.adminId !== 'number' || typeof meta.savedAt !== 'string' || Number.isNaN(Date.parse(meta.savedAt))) {
    return null;
  }
  return {
    v: 1,
    values: withDefaults(record),
    base: info.base && typeof info.base === 'object' ? withDefaults(info.base as Record<string, unknown>) : null,
    meta: {
      adminId: meta.adminId,
      adminName: typeof meta.adminName === 'string' ? meta.adminName : '',
      version: typeof meta.version === 'number' ? meta.version : null,
      savedAt: meta.savedAt,
    },
  };
}

const PREFIX = 'nafis-admin:product-draft:';

/** Kalit admin bo'yicha: bir kompyuterda ikki admin navbat bilan ishlasa, birining qoralamasi ikkinchisiga chiqmaydi */
export const localDraftKey = (productId: number | null, adminId: number) => `${PREFIX}${productId ?? 'new'}:${adminId}`;

export function readLocalDraft(key: string): DraftData | null {
  try {
    const text = localStorage.getItem(key);
    return text ? parseDraft(JSON.parse(text)) : null;
  } catch {
    return null;
  }
}

/** Yozib bo'lmasa (maxfiy rejim, joy tugagan) — `false` */
export function writeLocalDraft(key: string, draft: DraftData): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(draftToJson(draft)));
    return true;
  } catch {
    return false;
  }
}

export function removeLocalDraft(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    // xotira yopiq — o'chiradigan narsa ham yo'q
  }
}

export type DraftSource = 'server' | 'local';

export interface DraftChoice {
  draft: DraftData;
  source: DraftSource;
  /** O'zi tiklanadimi: shu adminniki va saytdagi versiya o'zgarmagan */
  automatic: boolean;
  /** Nega o'zi tiklanmadi */
  reason: 'other-admin' | 'outdated' | null;
}

/**
 * Qaysi qoralamani taklif qilish: avval o'ziniki (eng yangisi), bo'lmasa — boshqa adminniki. Boshqa adminning
 * qoralamasi yoki eski versiya ustidagisi (masalan, internet yo'qligida yozilgan, orada boshqa admin saqlagan)
 * o'zi tiklanmaydi — taklif qilinadi.
 */
export function chooseDraft(
  candidates: { draft: DraftData | null; source: DraftSource }[],
  options: { adminId: number; version: number | null },
): DraftChoice | null {
  const own = (item: { draft: DraftData }) => (item.draft.meta.adminId === options.adminId ? 0 : 1);
  const usable = candidates
    .filter((item): item is { draft: DraftData; source: DraftSource } => item.draft !== null)
    .sort((a, b) => own(a) - own(b) || Date.parse(b.draft.meta.savedAt) - Date.parse(a.draft.meta.savedAt));
  const best = usable[0];
  if (!best) return null;
  const mine = own(best) === 0;
  const current = best.draft.meta.version === options.version;
  return {
    draft: best.draft,
    source: best.source,
    automatic: mine && current,
    reason: !mine ? 'other-admin' : current ? null : 'outdated',
  };
}

/**
 * Ikki tomon ham bir maydonni har xil o'zgartirgan (birlashtirishda `ours` qoladi) — admin tekshirishi uchun ro'yxat.
 */
export function conflictingFields(
  from: ProductFormValues,
  ours: ProductFormValues,
  theirs: ProductFormValues,
): (keyof ProductFormValues)[] {
  const oursChanged = changedFields(ours, from);
  const theirsChanged = changedFields(theirs, from);
  const differ = changedFields(ours, theirs);
  return (Object.keys(from) as (keyof ProductFormValues)[]).filter(
    (key) => oursChanged(key) && theirsChanged(key) && differ(key),
  );
}

/** Boshqa admin yaqinda (shu vaqt ichida) avtosaqlagan bo'lsa — «u ham tahrirlayapti» */
export const EDITING_NOW_MS = 15 * 60_000;

export function otherEditor(raw: unknown, adminId: number, now = Date.now()): DraftMeta | null {
  const draft = parseDraft(raw);
  if (!draft || draft.meta.adminId === adminId) return null;
  return now - Date.parse(draft.meta.savedAt) <= EDITING_NOW_MS ? draft.meta : null;
}

/**
 * Yangilangan mahsulotdagi «kim tahrirlayapti». Avval ko'rilgan boshqa admin qoralamasi endi serverda bo'lmasa ham
 * (masalan uni o'zimiznikiga almashtirgan bo'lsak), mahsulot orada saqlanmagan bo'lsa 15 daqiqa eslab qolinadi.
 */
export function nextEditor(
  previous: DraftMeta | null,
  raw: unknown,
  adminId: number,
  sameVersion: boolean,
  now = Date.now(),
): DraftMeta | null {
  const current = otherEditor(raw, adminId, now);
  if (current) return current;
  if (previous && sameVersion && now - Date.parse(previous.savedAt) <= EDITING_NOW_MS) return previous;
  return null;
}

/** «14:05» (Toshkent vaqti) yoki boshqa kun bo'lsa «3-dekabr, 14:05» */
export function savedAtLabel(iso: string, now = new Date()): string {
  const date = new Date(iso);
  const day = (value: Date) => value.toLocaleDateString('en-CA', { timeZone: 'Asia/Tashkent' });
  const time = date.toLocaleTimeString('en-GB', { timeZone: 'Asia/Tashkent', hour: '2-digit', minute: '2-digit' });
  if (day(date) === day(now)) return time;
  const months = [
    'yanvar',
    'fevral',
    'mart',
    'aprel',
    'may',
    'iyun',
    'iyul',
    'avgust',
    'sentabr',
    'oktabr',
    'noyabr',
    'dekabr',
  ];
  const [, month, dayOfMonth] = day(date).split('-').map(Number);
  return `${dayOfMonth}-${months[(month ?? 1) - 1]}, ${time}`;
}
