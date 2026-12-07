import { z } from 'zod';

/** Brauzer sessiyasi: sayt yaratadi (sessionStorage), 8–64 belgi */
const sessionId = z
  .string({ error: 'sessionId majburiy' })
  .regex(/^[A-Za-z0-9_-]{8,64}$/, 'sessionId: 8–64 belgi (lotin harflari, raqam, - yoki _)');

/** UTM qiymati: boshqaruv belgilari va <>"' olib tashlanadi, 255 belgigacha kesiladi, kichik harf */
const utmValue = z
  .string()
  .max(2000, "Ko'pi bilan 2000 belgi")
  // eslint-disable-next-line no-control-regex -- boshqaruv belgilari
  .transform((value) => value.replace(/[\u0000-\u001f\u007f<>"'`]/g, '').trim().toLowerCase().slice(0, 255))
  .optional();

export const productViewSchema = z.strictObject({
  sessionId,
  productId: z.number({ error: 'productId — mahsulot ID si (son)' }).int().positive(),
});
export type ProductViewBody = z.infer<typeof productViewSchema>;

export const visitSchema = z.strictObject({
  sessionId,
  /** Mijoz tushgan sahifa: `location.pathname + location.search` (UTM'siz ham bo'ladi), masalan `/uz/order/paxta-futbolka` */
  path: z.string({ error: 'path — sahifa yo‘li' }).trim().min(1, 'path — sahifa yo‘li').max(2000),
  utm: z.strictObject({ source: utmValue, medium: utmValue, campaign: utmValue, content: utmValue, term: utmValue }).partial().optional(),
});
export type VisitBody = z.infer<typeof visitSchema>;

export const searchTrackSchema = z.strictObject({
  sessionId,
  /** Mijoz qidirgan matn (natijalar sahifasi ochilganda) */
  query: z.string({ error: 'query — qidirilgan matn' }).max(2000, "Ko'pi bilan 2000 belgi"),
  lang: z.enum(['uz', 'ru'], { error: 'Til: uz yoki ru' }).default('uz'),
});
export type SearchTrackBody = z.infer<typeof searchTrackSchema>;
