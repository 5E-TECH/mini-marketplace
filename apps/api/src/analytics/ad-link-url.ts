import { slugify } from '../common/slug.js';

/** Manbalar (dizayndagi tugmalar). Telegram — o'z kanali/posti, pullik reklama emas */
export const AD_SOURCES = ['instagram', 'facebook', 'telegram'] as const;
export type AdSource = (typeof AD_SOURCES)[number];

/** Meta har bir e'lon nomini shu belgi o'rniga o'zi qo'yadi (TZ 7.4) — havolada aynan shunday, kodlanmasdan */
export const AD_NAME_TOKEN = '{{ad.name}}';

export const mediumFor = (source: AdSource) => (source === 'telegram' ? 'social' : 'paid_social');

/**
 * Kampaniya nomi havolaga xavfsiz ko'rinishda: kichik lotin harflari, raqam va «_».
 * «Kuzgi aksiya & chegirma» → kuzgi_aksiya_chegirma, «Осенняя акция» → osennyaya_aktsiya.
 */
export const normalizeCampaign = (input: string): string => slugify(input, 100).replace(/-/g, '_');

/** Tayyor havola. Qiymatlar oldindan tozalangan (manba — ro'yxatdan, kampaniya — normalizeCampaign) */
export function adLinkUrl(siteUrl: string, locale: string, path: string, utm: { source: string; medium: string; campaign: string; content?: string | null }): string {
  const params = [`utm_source=${utm.source}`, `utm_medium=${utm.medium}`, `utm_campaign=${utm.campaign}`];
  if (utm.content) params.push(`utm_content=${utm.content}`);
  return `${siteUrl}/${locale}${path}${path.includes('?') ? '&' : '?'}${params.join('&')}`;
}
