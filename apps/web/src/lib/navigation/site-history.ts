/**
 * Tarixdagi oldingi yozuv saytning o'z sahifasimi — «←» (Orqaga) tugmalari uchun (savat, FE-10): sahifa saytning
 * boshqa sahifasidan ochilgan bo'lsa — o'sha sahifaga (`router.back()`, skroll joyi bilan), aks holda (reklamadan
 * to'g'ridan-to'g'ri, yangi tabda) — bosh sahifaga.
 *
 * `document.referrer` yetarli emas: Next klientda o'tganda (havola, `router.push`) u o'zgarmaydi — reklamadan mahsulotga
 * tushib, savatga o'tgan mijozda u bo'sh yoki Instagram bo'lib qoladi. Shuning uchun har tarix yozuviga belgi
 * qo'yiladi (`SiteHistory`, `[locale]` layoutida): hujjat yuklangandagi birinchi yozuv — `false` (oldingisi boshqa
 * sayt yoki yo'q), keyingi ichki o'tishlar — `true`. Belgi `history.state` da: sahifa yangilansa ham, telefonning
 * «Orqaga»/«Oldinga» si bilan qaytilganda ham o'sha yozuvda qoladi.
 */
const KEY = 'nafisFromSite';

/**
 * Oxirgi belgilangan yozuv. `router.refresh()` Next da joriy yozuvni yangi holat bilan almashtiradi (belgi o'chadi) —
 * o'sha sahifada turgan bo'lsak, shu xotiradan olinadi.
 */
let current: { path: string; fromSite: boolean } | null = null;

const historyState = () => window.history.state as Record<string, unknown> | null;

/** Joriy tarix yozuvini belgilaydi (sahifa ochilganda va har o'tishda). Belgisi bor yozuv o'zgarmaydi. */
export function markHistoryEntry(): void {
  const state = historyState();
  const stamped = state?.[KEY];
  // Hujjatdagi birinchi yozuv — tashqaridan kelingan; keyingilari — saytning ichki o'tishi
  const fromSite = typeof stamped === 'boolean' ? stamped : current !== null;
  current = { path: window.location.pathname, fromSite };
  if (typeof stamped === 'boolean') return;
  try {
    window.history.replaceState({ ...state, [KEY]: fromSite }, '');
  } catch {
    // Tarixga yozib bo'lmadi — xotira va `document.referrer`
  }
}

/** Oldingi tarix yozuvi saytning sahifasi: ichki o'tish yoki saytning boshqa sahifasidan to'liq yuklangan */
export function cameFromSite(): boolean {
  const stamped = historyState()?.[KEY];
  if (typeof stamped === 'boolean' ? stamped : current?.path === window.location.pathname && current.fromSite)
    return true;
  try {
    return (
      Boolean(document.referrer) &&
      new URL(document.referrer).origin === window.location.origin &&
      window.history.length > 1
    );
  } catch {
    return false;
  }
}

/** Testlar uchun: yangi hujjat ochilgandek */
export function resetSiteHistory(): void {
  current = null;
}
