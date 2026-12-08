/**
 * Reklama havolasi (TZ 7.4, ADM-05 — oddiy variant; ADM-12 kengaytiradi). Qoidalar API bilan bir xil
 * (apps/api/src/analytics/ad-link-url.ts): UTM qiymatlari, kampaniya nomi xavfsiz ko'rinishda, Meta uchun
 * `utm_content={{ad.name}}` kodlanmasdan (Meta e'lon nomini o'zi qo'yadi).
 */

export type AdTarget = 'order' | 'product';
export type AdSource = 'instagram' | 'facebook' | 'telegram';

export const AD_TARGETS: readonly { value: AdTarget; label: string }[] = [
  { value: 'order', label: 'Buyurtma sahifasi' },
  { value: 'product', label: 'Mahsulot sahifasi' },
];

export const AD_SOURCES: readonly { value: AdSource; label: string }[] = [
  { value: 'instagram', label: 'Instagram' },
  { value: 'facebook', label: 'Facebook' },
  { value: 'telegram', label: 'Telegram' },
];

export const AD_NAME_TOKEN = '{{ad.name}}';

/** Telegram — o'z kanali/posti (pullik reklama emas) */
export const mediumFor = (source: AdSource) => (source === 'telegram' ? 'social' : 'paid_social');

// prettier-ignore
const CYRILLIC: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'zh', з: 'z', и: 'i', й: 'y',
  к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f',
  х: 'x', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
  ў: 'o', қ: 'q', ғ: 'g', ҳ: 'h',
};

/** API'dagi `slugify` (apps/api/src/common/slug.ts) — «Kuzgi aksiya» → `kuzgi-aksiya` */
function slugify(text: string, maxLength: number): string {
  const latin = text
    .toLowerCase()
    .replace(/[ʻʼ‘’'`´]/g, '')
    .replace(/[а-яёўқғҳ]/g, (char) => CYRILLIC[char] ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (latin.length <= maxLength) return latin;
  const cut = latin.slice(0, maxLength + 1);
  const lastDash = cut.lastIndexOf('-');
  return (lastDash > 0 ? cut.slice(0, lastDash) : latin.slice(0, maxLength)).replace(/-+$/g, '');
}

/** «Kuzgi aksiya & chegirma» → `kuzgi_aksiya_chegirma`, «Осенняя акция» → `osennyaya_aktsiya` */
export const normalizeCampaign = (input: string) => slugify(input, 100).replace(/-/g, '_');

export interface AdLinkInput {
  siteUrl: string;
  /** Til prefiksi bilan yo'l: `/uz/order/paxta-futbolka` (API `links.orderPage.uz`) */
  path: string;
  source: AdSource;
  campaign: string;
}

/** Tayyor havola; kampaniya nomi bo'sh (yoki faqat belgilar) bo'lsa — `null` */
export function buildAdLink({ siteUrl, path, source, campaign }: AdLinkInput): string | null {
  const name = normalizeCampaign(campaign);
  if (!name) return null;
  const params = [`utm_source=${source}`, `utm_medium=${mediumFor(source)}`, `utm_campaign=${name}`];
  if (source !== 'telegram') params.push(`utm_content=${AD_NAME_TOKEN}`);
  return `${siteUrl.replace(/\/+$/, '')}${path}${path.includes('?') ? '&' : '?'}${params.join('&')}`;
}
