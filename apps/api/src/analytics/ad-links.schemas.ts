import { z } from 'zod';
import { AD_SOURCES, normalizeCampaign } from './ad-link-url.js';

const id = (label: string) => z.number({ error: `${label} ID si (son)` }).int().positive();

/** Qaysi sahifaga: mahsulotning buyurtma yoki mahsulot sahifasi, kategoriya, aksiya, bosh sahifa */
const target = z.discriminatedUnion(
  'type',
  [
    z.strictObject({ type: z.literal('ORDER_PAGE'), productId: id('Mahsulot') }),
    z.strictObject({ type: z.literal('PRODUCT_PAGE'), productId: id('Mahsulot') }),
    z.strictObject({ type: z.literal('CATEGORY'), categoryId: id('Kategoriya') }),
    z.strictObject({ type: z.literal('PROMOTION'), promotionId: id('Aksiya') }),
    z.strictObject({ type: z.literal('HOME') }),
  ],
  { error: 'target.type: ORDER_PAGE, PRODUCT_PAGE, CATEGORY, PROMOTION yoki HOME' },
);
export type AdLinkTargetInput = z.infer<typeof target>;

export const adLinkSchema = z.strictObject({
  target,
  source: z.enum(AD_SOURCES, { error: 'Manba: instagram, facebook yoki telegram' }),
  /** Bo'sh joy, kirill, «&» — xavfsiz ko'rinishga o'tadi (kuzgi_aksiya) */
  campaign: z
    .string({ error: 'Kampaniya nomini kiriting' })
    .trim()
    .min(1, 'Kampaniya nomini kiriting')
    .max(200, "Ko'pi bilan 200 belgi")
    .transform(normalizeCampaign)
    .pipe(z.string().min(1, 'Kampaniya nomida kamida bitta harf yoki raqam boʻlsin')),
  /** utm_content={{ad.name}} — e'lon nomi avtomatik (Telegram uchun qo'yilmaydi) */
  adName: z.boolean({ error: 'true yoki false' }).default(true),
  locale: z.enum(['uz', 'ru'], { error: 'Til: uz yoki ru' }).default('uz'),
});
export type AdLinkBody = z.infer<typeof adLinkSchema>;

export const adLinkListSchema = z.strictObject({
  period: z.enum(['today', '7d', '30d'], { error: 'Davr: today, 7d yoki 30d' }).default('7d'),
});
export type AdLinkListQuery = z.infer<typeof adLinkListSchema>;

export const adLinkIdSchema = z.coerce.number().int().positive();
