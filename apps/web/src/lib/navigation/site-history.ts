import { DEFAULT_LOCALE, switchLocalePath, type Locale } from '@/i18n/config';

/**
 * Savatning «←» (Orqaga) tugmasi qayerga olib boradi (FE-10): sahifa saytning boshqa sahifasidan ochilgan bo'lsa —
 * o'sha sahifaga (`router.back()`, skroll joyi bilan), aks holda (reklamadan to'g'ridan-to'g'ri, yangi tabda) — bosh
 * sahifaga.
 *
 * `document.referrer` yetarli emas: Next klientda o'tganda (havola, `router.push`) u o'zgarmaydi — reklamadan mahsulotga
 * tushib, savatga o'tgan mijozda u bo'sh yoki Instagram bo'lib qoladi. Shuning uchun har tarix yozuviga belgi
 * qo'yiladi (`SiteHistory`, `[locale]` layoutida): hujjat yuklangandagi birinchi yozuvda oldingi sahifa yo'q (boshqa
 * sayt yoki bo'sh tab), keyingi ichki o'tishlarda — oldingi sahifaning yo'li. Belgi `history.state` da: sahifa
 * yangilansa ham, telefonning «Orqaga»/«Oldinga» si bilan qaytilganda ham o'sha yozuvda qoladi.
 */
const KEY = 'nafisBack';

/** Tarix yozuvidagi belgi (yo'llar — `location.pathname`, til prefiksi bilan) */
interface Stamp {
  /** Oldingi tarix yozuvi — saytning shu sahifasi (ichki o'tish); hujjatning birinchi yozuvi yoki noma'lum — null */
  prev: string | null;
  /**
   * «←» qaytadigan sahifa: oldingi yozuv shu sahifaning boshqa tildagi nusxasi bo'lsa (savatda til almashtirildi) —
   * undan oldingi sahifa (orqaga qaytilsa savat eski tilda qayta ochilardi); aks holda — `prev`.
   */
  back: string | null;
}

const NO_STAMP: Stamp = { prev: null, back: null };

/**
 * Oxirgi belgilangan yozuv. Next joriy yozuvni o'z holati bilan almashtirganda (`router.refresh()`, shu manzilga
 * havola — sarlavhadagi savat belgisi savatda turib bosilsa) belgi o'chadi — o'sha sahifada turgan bo'lsak, shu
 * xotiradan olinadi.
 */
let current: { path: string; stamp: Stamp } | null = null;

const historyState = () => window.history.state as Record<string, unknown> | null;

const isPath = (value: unknown): value is string | null => value === null || typeof value === 'string';

function readStamp(state: Record<string, unknown> | null): Stamp | null {
  const value = state?.[KEY] as Partial<Stamp> | undefined;
  return value && typeof value === 'object' && isPath(value.prev) && isPath(value.back)
    ? { prev: value.prev, back: value.back }
    : null;
}

/**
 * Belgini joriy yozuvga yozadi — faqat Next yozgan yozuvga (`__NA`). Holati yo'q yozuvga (masalan, `#xesh` havolasi)
 * yozilsa, Next unga qaytilganda uni «boshqa router yozuvi» deb sahifani qayta yuklardi.
 */
function writeStamp(state: Record<string, unknown> | null, stamp: Stamp): void {
  if (!state?.__NA) return;
  try {
    window.history.replaceState({ ...state, [KEY]: stamp }, '');
  } catch {
    // Tarixga yozib bo'lmadi — xotira va `document.referrer`
  }
}

/** Bir sahifaning ikki tildagi nusxasi: «/uz/cart» va «/ru/cart» */
const samePage = (a: string, b: string) => switchLocalePath(a, DEFAULT_LOCALE) === switchLocalePath(b, DEFAULT_LOCALE);

/**
 * Joriy tarix yozuvini belgilaydi: sahifa ochilganda va har ichki o'tishda (yo'l o'zgarganda). Belgisiz yozuv — yangi
 * o'tish: hujjatning birinchisi bo'lsa oldingi sahifa yo'q, aks holda oldingisi — oxirgi belgilangan yozuv. Belgisi
 * bor yozuv (yangilangan sahifa, «Orqaga»/«Oldinga» — `markTraversedEntry`) o'zgarmaydi.
 */
export function markHistoryEntry(): void {
  const state = historyState();
  const path = window.location.pathname;
  let stamp = readStamp(state);
  if (!stamp) {
    stamp = current
      ? { prev: current.path, back: samePage(current.path, path) ? current.stamp.back : current.path }
      : NO_STAMP;
    writeStamp(state, stamp);
  }
  current = { path, stamp };
}

/**
 * Telefonning «Orqaga»/«Oldinga» si (`popstate`): brauzer yozuvning saqlangan holatini qaytaradi. Belgisi o'chgan
 * yozuv (Next joriy yozuvni almashtirgan edi) yangi o'tish deb olinmaydi — aks holda saytga birinchi kirilgan yozuv
 * «saytdan kelingan» bo'lib, «←» mijozni saytdan (reklamaga) chiqarib yuborardi. Qayerdan kelingani noma'lum:
 * o'sha sahifaning boshqa yozuvi (`#xesh`) — o'sha belgi, boshqa sahifa — oldingi sahifasi yo'q (bosh sahifaga).
 */
export function markTraversedEntry(): void {
  const state = historyState();
  const path = window.location.pathname;
  let stamp = readStamp(state);
  if (!stamp) {
    stamp = current?.path === path ? current.stamp : NO_STAMP;
    writeStamp(state, stamp);
  }
  current = { path, stamp };
}

/** Saytning boshqa sahifasidan to'liq yuklangan (havola yangi hujjat ochgan) — o'sha sahifaning yo'li */
function siteReferrer(): string | null {
  try {
    if (!document.referrer || window.history.length < 2) return null;
    const url = new URL(document.referrer);
    return url.origin === window.location.origin ? url.pathname : null;
  } catch {
    return null;
  }
}

/** «←» bosilganda: tarixda orqaga (oldingi yozuv — saytning boshqa sahifasi) yoki o'sha sahifani joriy tilda ochish */
export type SiteBack = { kind: 'history' } | { kind: 'page'; href: string };

/** Savatning «←» tugmasi qayerga olib boradi; null — bosh sahifaga (havolaning o'zi) */
export function siteBack(locale: Locale): SiteBack | null {
  const path = window.location.pathname;
  const stamp = readStamp(historyState()) ?? (current?.path === path ? current.stamp : null);
  if (stamp?.prev) {
    if (!samePage(stamp.prev, path)) return { kind: 'history' };
    // Oldingi yozuv — shu sahifa boshqa tilda: undan oldingi sahifa joriy tilda ochiladi
    return stamp.back ? { kind: 'page', href: switchLocalePath(stamp.back, locale) } : null;
  }
  const referrer = siteReferrer();
  return referrer && !samePage(referrer, path) ? { kind: 'history' } : null;
}

/** Testlar uchun: yangi hujjat ochilgandek */
export function resetSiteHistory(): void {
  current = null;
}
