import { z } from 'zod';
import { fromTashkentTime } from '../common/time.js';
import { orderMetaSchema } from '../meta/meta.schemas.js';
import { normalizeUzPhone } from './phone.js';

/** Boshqaruv belgilari olib tashlanadi, uzun qiymat kesiladi (xato emas), bo'sh → null */
const clean = (max: number) =>
  z
    .string()
    .max(5_000)
    .transform((value) => {
      // eslint-disable-next-line no-control-regex
      const text = value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);
      return text === '' ? null : text;
    })
    .nullable()
    .optional();

const phone = z
  .string({ error: 'Telefon raqamni kiriting' })
  .trim()
  .max(30)
  .transform((value, ctx) => {
    const normalized = normalizeUzPhone(value);
    if (!normalized) {
      ctx.addIssue({ code: 'custom', message: "Telefon raqam noto'g'ri. Masalan: 90 123 45 67" });
      return z.NEVER;
    }
    return normalized;
  });

const cartItem = z.strictObject({
  productId: z.number().int().positive(),
  quantity: z.number().int('Butun son').min(1, 'Kamida 1 dona').max(99, "Ko'pi bilan 99 dona"),
  /** Mijoz ko'rgan narx — hisobga olinmaydi, faqat «narx o'zgardi» xabari uchun */
  price: z.number().int().min(0).optional(),
});

const items = z.array(cartItem, { error: "Savat bo'sh" }).min(1, "Savat bo'sh").max(50, "Ko'pi bilan 50 xil mahsulot");
const lang = z.enum(['uz', 'ru']).default('uz');
const deliveryMethod = z.enum(['PICKUP', 'COURIER'], { error: 'Qabul qilish usuli: PICKUP yoki COURIER' }).nullable().optional();
const deliveryZone = z.enum(['TASHKENT_CITY', 'TASHKENT_REGION', 'OTHER']).default('TASHKENT_CITY');

export const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{8,100}$/;

export const createOrderSchema = z
  .strictObject({
    /** CART — savat, ONE_CLICK — «Bir klikda», ORDER_PAGE — reklama uchun buyurtma sahifasi */
    source: z.enum(['CART', 'ONE_CLICK', 'ORDER_PAGE']).default('CART'),
    lang,
    customerName: z.string({ error: 'Ismingizni kiriting' }).trim().min(2, 'Ismingizni kiriting').max(100, "Ko'pi bilan 100 belgi"),
    phone,
    deliveryMethod,
    deliveryZone,
    address: clean(500),
    comment: clean(1_000),
    items,
    /** Reklama manbasi; juda uzun qiymat kesib saqlanadi */
    utm: z
      .strictObject({ source: clean(255), medium: clean(255), campaign: clean(255), content: clean(255), term: clean(255) })
      .partial()
      .optional(),
    fbclid: clean(500),
    landingPath: clean(500),
    referrer: clean(500),
    /**
     * Meta Conversions API uchun (META-03): brauzerdagi `_fbp`, `_fbc` va buyurtma berilgan sahifa (`location.href`).
     * Ixtiyoriy; noto'g'ri bo'lsa e'tiborga olinmaydi — buyurtma to'xtamaydi. Cookie'lar so'rovda kelsa, ular ham olinadi
     */
    meta: orderMetaSchema,
    /** Takroriy yuborishdan himoya (yoki `Idempotency-Key` sarlavhasi) */
    idempotencyKey: z.string().trim().regex(IDEMPOTENCY_KEY, "8–100 belgi: lotin harflari, raqam, - yoki _").optional(),
    /** Shu raqamdan 1 daqiqa ichida buyurtma bo'lsa ham yaratish (mijoz ogohlantirishni tasdiqladi) */
    confirmDuplicate: z.boolean().default(false),
    /** Narx o'zgargan bo'lsa: accept — yangi narx bilan yaratish (xabar bilan); ask — avval 409 va yangi narxni ko'rsatish */
    onPriceChange: z.enum(['accept', 'ask']).default('accept'),
  })
  .superRefine((body, ctx) => {
    if (body.deliveryMethod === 'COURIER' && !body.address) {
      ctx.addIssue({ code: 'custom', path: ['address'], message: 'Kuryer uchun manzilni kiriting' });
    }
  });
export type CreateOrderBody = z.infer<typeof createOrderSchema>;

export const quoteSchema = z.strictObject({ lang, items, deliveryMethod, deliveryZone });
export type QuoteBody = z.infer<typeof quoteSchema>;

// ───────────── Admin ─────────────

const isRealDay = (value: string) => {
  try {
    fromTashkentTime(`${value}T00:00`);
    return true;
  } catch {
    return false;
  }
};
const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Sana YYYY-MM-DD ko‘rinishida (Toshkent vaqti)')
  .refine(isRealDay, "Bunday sana yo'q");

const filterShape = {
  status: z.enum(['NEW', 'CONFIRMED', 'SHIPPED', 'DELIVERED', 'CANCELLED']).optional(),
  source: z.enum(['CART', 'ONE_CLICK', 'ORDER_PAGE']).optional(),
  /** utm_source; `direct` — UTMsiz (to'g'ridan-to'g'ri) */
  utmSource: z.string().trim().min(1).max(255).optional(),
  from: day.optional(),
  to: day.optional(),
  /** Ism, telefon (oxirgi raqamlari ham) yoki buyurtma raqami */
  q: z.string().trim().min(1).max(100).optional(),
};
const periodValid = (filter: { from?: string; to?: string }) => !filter.from || !filter.to || filter.from <= filter.to;
const periodError = { path: ['to'], message: "«gacha» sanasi «dan» sanasidan oldin bo'lmasligi kerak" };

export const orderFilterSchema = z.strictObject(filterShape).refine(periodValid, periodError);
export type OrderFilter = z.infer<typeof orderFilterSchema>;

export const orderListSchema = z
  .strictObject({ ...filterShape, page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20) })
  .refine(periodValid, periodError);
export type OrderListQuery = z.infer<typeof orderListSchema>;

export const updateOrderSchema = z
  .strictObject({
    /** Ochilgandagi versiya: boshqa menejer orada o'zgartirgan bo'lsa — 409 */
    version: z.number({ error: 'version majburiy' }).int().positive(),
    status: z.enum(['NEW', 'CONFIRMED', 'SHIPPED', 'DELIVERED', 'CANCELLED']).optional(),
    /** Bekor qilishda majburiy */
    cancelReason: z.string().trim().min(3, 'Sababini yozing').max(500).optional(),
    adminNote: clean(2_000),
    /** null — «menejer bilan kelishiladi» */
    deliveryFee: z.number().int().min(0).max(100_000_000).nullable().optional(),
    deliveryMethod,
    address: clean(500),
  })
  .refine((body) => Object.keys(body).length > 1, { message: "Kamida bitta maydonni o'zgartiring" });
export type UpdateOrderBody = z.infer<typeof updateOrderSchema>;

export const orderIdSchema = z.coerce.number().int().positive();

export const thankYouTokenSchema = z.uuid({ error: 'Havola noto‘g‘ri' });
