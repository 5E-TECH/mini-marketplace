import { z } from 'zod';
import { isSafeLink, SAFE_LINK_MESSAGE } from '../common/safe-link.js';
import { editorContent } from '../editor/editor-content.schema.js';
import { normalizeUzPhone } from '../orders/phone.js';

/** Bo'sh satr — null */
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Koʻpi bilan ${max} belgi`)
    .transform((value) => (value === '' ? null : value))
    .nullable()
    .optional();

/** uz majburiy, ru ixtiyoriy (bo'sh bo'lsa saytda o'zbekcha chiqadi) */
const localized = (max: number, label: string) =>
  z.strictObject({ uz: z.string({ error: `${label}ni kiriting` }).trim().min(1, `${label}ni kiriting`).max(max, `Koʻpi bilan ${max} belgi`), ru: text(max) });

const price = z.number({ error: 'Narx soʻmda, butun son' }).int('Butun son').min(0, 'Manfiy boʻlmaydi').max(100_000_000).nullable();
const httpsUrl = z
  .url({ protocol: /^https$/, error: 'Havola https:// bilan boshlanishi kerak' })
  .max(300)
  .nullable()
  .optional();
const safeLink = z.string().trim().max(500).refine(isSafeLink, SAFE_LINK_MESSAGE).nullable().optional();

const phone = z
  .string()
  .trim()
  .transform((value, ctx) => {
    const normalized = normalizeUzPhone(value);
    if (!normalized) {
      ctx.addIssue({ code: 'custom', message: 'Telefon raqam notoʻgʻri. Masalan: +998 71 200 00 00' });
      return z.NEVER;
    }
    return normalized;
  });

export const shopSchema = z
  .strictObject({
    name: z.string().trim().min(1, 'Doʻkon nomini kiriting').max(100),
    phone,
    /** Telegram foydalanuvchi nomi (@ siz saqlanadi) */
    telegram: z
      .string()
      .trim()
      .regex(/^@?[A-Za-z][A-Za-z0-9_]{4,31}$/, 'Telegram nomi: 5–32 belgi, masalan tarvuz_market')
      .transform((value) => value.replace(/^@/, ''))
      .nullable()
      .optional(),
    instagram: z
      .string()
      .trim()
      .regex(/^@?[A-Za-z0-9._]{1,30}$/, 'Instagram nomi, masalan tarvuz.market')
      .transform((value) => value.replace(/^@/, ''))
      .nullable()
      .optional(),
    facebook: httpsUrl,
    youtube: httpsUrl,
    tiktok: httpsUrl,
    address: localized(300, 'Manzil'),
    workingHours: localized(100, 'Ish vaqti').nullable().optional(),
  })
  .partial();

export const deliverySchema = z
  .strictObject({
    /** so'm; null — «Menejer bilan kelishiladi» */
    tashkentCity: price,
    tashkentRegion: price,
    otherRegions: price,
    /** Shu summadan yuqori buyurtmada kuryer bepul; null — bepul yetkazish yo'q */
    freeFrom: price,
    pickupAddress: localized(300, 'Olib ketish manzili').nullable(),
  })
  .partial();

/** Muharrir hujjati yoki HTML — saqlashda tozalanadi (BE-13). null — o'chirish (mahsulotlarda umumiy matn chiqmaydi) */
export const deliveryTermsSchema = z.strictObject({ uz: editorContent.nullable(), ru: editorContent.nullable() }).partial();

export const announcementSchema = z
  .strictObject({
    enabled: z.boolean(),
    textUz: z.string().trim().min(1, 'Eʼlon matnini kiriting').max(200, 'Koʻpi bilan 200 belgi'),
    textRu: text(200),
    /** Bosilganda qayerga — /promotions yoki https://… */
    path: safeLink,
  })
  .partial();

export const metaSchema = z
  .strictObject({
    pixelId: z
      .string()
      .trim()
      .regex(/^\d{10,20}$/, 'Pixel ID — 10–20 ta raqam (Events Managerʼdan)')
      .nullable(),
    /** Conversions API tokeni — faqat yoziladi, javobda qaytmaydi; null — o'chirish */
    capiToken: z.string().trim().min(20, 'Token juda qisqa').max(500).regex(/^\S+$/, 'Token ichida boʻsh joy boʻlmaydi').nullable(),
    /** <meta name="facebook-domain-verification"> qiymati */
    domainVerification: z
      .string()
      .trim()
      .regex(/^[a-z0-9]{20,40}$/, 'Domen tasdiqlash kodi — 20–40 ta kichik harf va raqam')
      .nullable(),
    /**
     * Events Manager › Test Events kodi (masalan, TEST12345). Kiritilsa server hodisalari «Test Events» ga tushadi
     * va reklama statistikasiga kirmaydi — tekshirib bo'lgach o'chiring (null)
     */
    testEventCode: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9]{4,30}$/, 'Test Events kodi — 4–30 ta lotin harf va raqam (masalan, TEST12345)')
      .nullable(),
  })
  .partial();

export const languagesSchema = z.strictObject({ ruEnabled: z.boolean() }).partial();

export const inventorySchema = z.strictObject({ lowStockThreshold: z.number().int('Butun son').min(1, 'Kamida 1').max(1000) }).partial();

const benefit = z.strictObject({
  titleUz: z.string().trim().min(1, 'Sarlavha').max(80),
  textUz: z.string().trim().min(1, 'Matn').max(200),
  titleRu: z.string().trim().max(80).optional(),
  textRu: z.string().trim().max(200).optional(),
});
const faq = z.strictObject({
  questionUz: z.string().trim().min(1, 'Savol').max(200),
  answerUz: z.string().trim().min(1, 'Javob').max(1000),
  questionRu: z.string().trim().max(200).optional(),
  answerRu: z.string().trim().max(1000).optional(),
});
export const orderPageSchema = z
  .strictObject({ benefits: z.array(benefit).max(6, 'Koʻpi bilan 6 ta'), faq: z.array(faq).max(20, 'Koʻpi bilan 20 ta') })
  .partial();

/** Bosh sahifaning Google'dagi sarlavhasi va tavsifi; bo'sh (null) — saytdagi standart matn, ru bo'sh — o'zbekchasi */
export const seoSchema = z
  .strictObject({ seoTitleUz: text(200), seoTitleRu: text(200), seoDescriptionUz: text(500), seoDescriptionRu: text(500) })
  .partial();

/** Sozlamalar bo'limlari: kalit — bazadagi `settings.key` */
export const SETTING_SECTIONS = {
  shop: { schema: shopSchema, label: 'Doʻkon maʼlumotlari' },
  delivery: { schema: deliverySchema, label: 'Yetkazib berish narxlari' },
  deliveryTerms: { schema: deliveryTermsSchema, label: '«Toʻlov va yetkazish» umumiy matni' },
  announcement: { schema: announcementSchema, label: 'Yuqori eʼlon satri' },
  meta: { schema: metaSchema, label: 'Meta (Pixel, Conversions API)' },
  languages: { schema: languagesSchema, label: 'Tillar' },
  inventory: { schema: inventorySchema, label: 'Qoldiq chegarasi' },
  orderPage: { schema: orderPageSchema, label: 'Buyurtma sahifasi (afzalliklar, savol-javob)' },
  seo: { schema: seoSchema, label: 'Bosh sahifa: Google sarlavhasi va tavsifi' },
} as const;
export type SettingSection = keyof typeof SETTING_SECTIONS;

export const sectionParamSchema = z.enum(Object.keys(SETTING_SECTIONS) as [SettingSection, ...SettingSection[]], {
  error: `Boʻlim: ${Object.keys(SETTING_SECTIONS).join(', ')} (Telegram — /admin/settings/telegram)`,
});
