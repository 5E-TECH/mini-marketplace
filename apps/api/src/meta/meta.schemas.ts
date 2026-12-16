import { z } from 'zod';
import { NUL } from '../common/nul-byte.js';
import { BROWSER_EVENTS } from './meta-event.js';

/** Pixel'dagi `eventID` bilan bir xil: sayt yaratadi (UUID yoki shunga o'xshash), 8–100 belgi */
const eventId = z.string({ error: 'eventId majburiy' }).regex(/^[A-Za-z0-9_-]{8,100}$/, 'eventId: 8–100 belgi (lotin harflari, raqam, - yoki _)');

/**
 * Ixtiyoriy Meta qiymati (cookie, fbclid, sahifa manzili): uzun yoki NUL li bo'lsa — xato emas, shunchaki tashlanadi.
 * NUL ni shu yerda tashlash shart: aks holda global pipe (`nulFields`) butun so'rovni 400 qilardi va `%00` li `_fbc`
 * cookie yoki fbclid li havola buyurtmani ham, hodisani ham to'xtatardi.
 */
const lenient = (max: number) =>
  z
    .string()
    .max(max)
    .refine((value) => !value.includes(NUL))
    .optional()
    .catch(undefined);

/** `_fbp` / `_fbc` noto'g'ri bo'lsa — xato emas, shunchaki yuborilmaydi */
const browserId = lenient(500);

export const trackMetaSchema = z.strictObject({
  /** Purchase bu yerda emas — u buyurtma yaratilganda serverning o'zi yuboradi */
  event: z.enum(BROWSER_EVENTS, { error: `event: ${BROWSER_EVENTS.join(', ')}` }),
  eventId,
  /** Hodisa bo'lgan sahifa — to'liq manzil (`location.href`), faqat saytning o'zi */
  sourceUrl: z.string({ error: 'sourceUrl — sahifa manzili' }).max(2000),
  fbp: browserId,
  fbc: browserId,
  /** `_fbc` cookie hali yo'q, lekin manzilda fbclid bor (reklamadan birinchi kirish) */
  fbclid: lenient(500),
  /** Mahsulot ID'lari — katalog (feed) va Pixel'dagi bilan bir xil: mahsulot ID si */
  contentIds: z.array(z.string().regex(/^\d{1,12}$/)).max(50).optional(),
  value: z.number().int().min(0).max(1_000_000_000).optional(),
  numItems: z.number().int().min(0).max(10_000).optional(),
});
export type TrackMetaBody = z.infer<typeof trackMetaSchema>;

/**
 * Buyurtma bilan keladigan Meta ma'lumoti (Purchase uchun). Hech qachon buyurtmani to'xtatmaydi:
 * noto'g'ri bo'lsa — e'tiborga olinmaydi.
 */
export const orderMetaSchema = z.object({ fbp: lenient(500), fbc: lenient(500), pageUrl: lenient(2000) }).optional().catch(undefined);
