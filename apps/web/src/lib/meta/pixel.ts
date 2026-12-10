import { isIndexingEnabled } from '@/lib/seo/indexing';

/**
 * Meta Pixel (META-02): qaysi Pixel'ga yuborilishi va uni yuklovchi skript. Faqat serverda (layout) ishlatiladi.
 */

/** Pixel ID — API qoidasi bilan bir xil (admin › Sozlamalar › Meta): 10–20 ta raqam */
export const PIXEL_ID = /^\d{10,20}$/;

/** Meta'ning rasmiy skripti */
export const PIXEL_SCRIPT_URL = 'https://connect.facebook.net/en_US/fbevents.js';

/**
 * Sayt qaysi Pixel'ga yuboradi. `null` — Pixel yo'q: skript yuklanmaydi, hodisalar ham, ularning server nusxasi
 * (`/track/meta`) ham yuborilmaydi.
 *
 * - `META_PIXEL_ID` (server env, so'rov paytida o'qiladi) berilgan bo'lsa — faqat shu ID. Staging yoki test server
 *   test Pixel bilan tekshirilganda. ID emas qiymat (masalan `off`) — Pixel o'chiq.
 * - Aks holda faqat productionda (`SITE_INDEXING=true`) — admin sozlamalaridagi ID (`loadSettingsId`).
 *   Staging va lokal muhitda production Pixel'ga hech narsa ketmaydi, sozlamalar so'ralmaydi ham.
 * - Sozlamalarni olib bo'lmasa — Pixel yo'q (sahifa o'zi xatoni ko'rsatadi, bu yerda tashlanmaydi).
 */
export async function resolvePixelId(loadSettingsId: () => Promise<string | null | undefined>): Promise<string | null> {
  const override = (process.env.META_PIXEL_ID ?? '').trim();
  if (override) return PIXEL_ID.test(override) ? override : null;
  if (!isIndexingEnabled()) return null;
  let id: string | null | undefined;
  try {
    id = await loadSettingsId();
  } catch {
    return null;
  }
  const trimmed = id?.trim() ?? '';
  return PIXEL_ID.test(trimmed) ? trimmed : null;
}

/**
 * Sahifa HTML idagi yuklovchi (gidratsiyadan oldin bajariladi, shuning uchun komponentlar effektlarida `fbq` doim
 * bor). Meta'ning rasmiy snippeti: `fbevents.js` yuklanguncha chaqiruvlar navbatda turadi.
 *
 * - `nafisMeta` — birinchi qatorda: bloklovchi `fbq` ni o'chirib qo'ysa ham server nusxasi (`/track/meta`)
 *   yuboriladi (`metaEnabled()`).
 * - `disablePushState` — Pixel SPA o'tishlarida o'zi PageView yubormaydi: uni `MetaPageView` eventID bilan
 *   yuboradi (o'zi yuborganida server nusxasi bilan birlashmas va ikki marta sanalardi).
 * - `autoConfig: false` — Pixel tugma bosishlarini o'zi hodisa qilib yubormaydi (`SubscribedButtonClick`,
 *   `Microdata`): faqat TZ dagi 6 hodisa ketadi.
 * - PageView bu yerda yuborilmaydi — `MetaPageView` (birinchi ochilish ham).
 * - Bloklovchi skriptni to'xtatsa yoki `fbq` ga yozishni taqiqlasa — xato tashlanmaydi.
 */
export function pixelScript(pixelId: string): string {
  if (!PIXEL_ID.test(pixelId)) throw new Error('Pixel ID — 10–20 ta raqam');
  const id = JSON.stringify(pixelId);
  return [
    `(function(w,d){w.nafisMeta={pixelId:${id}};try{`,
    '!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};',
    "if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;",
    `s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(w,d,'script',${JSON.stringify(PIXEL_SCRIPT_URL)});`,
    'var q=w.fbq;q.disablePushState=!0;q.allowDuplicatePageViews=!0;',
    `q('set','autoConfig',!1,${id});q('init',${id})`,
    '}catch(e){}})(window,document);',
  ].join('');
}
