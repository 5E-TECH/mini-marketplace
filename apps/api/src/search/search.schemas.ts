import { z } from 'zod';

const lang = z.enum(['uz', 'ru'], { error: 'Til: uz yoki ru' }).default('uz');
const bool = z.enum(['true', 'false', '1', '0'], { error: 'true yoki false' }).transform((value) => value === 'true' || value === '1');
/** So'rov matni: bo'sh bo'lishi mumkin (natija bo'sh), 2000 belgidan uzuni — 400. Ichidagi %, _, ', <script> — oddiy matn */
const q = z.string().max(2000, "Ko'pi bilan 2000 belgi").default('');

export const searchQuerySchema = z.strictObject({
  q,
  lang,
  /** Kategoriya slugi (ota — bolalari bilan) */
  category: z.string().trim().toLowerCase().min(1).max(120).optional(),
  onSale: bool.optional(),
  /** relevance — mosligi bo'yicha (standart) */
  sort: z.enum(['relevance', 'cheap', 'expensive', 'new'], { error: 'Saralash: relevance, cheap, expensive yoki new' }).default('relevance'),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(60).default(24),
});
export type SearchQuery = z.infer<typeof searchQuerySchema>;

export const suggestQuerySchema = z.strictObject({ q, lang });
export type SuggestQuery = z.infer<typeof suggestQuerySchema>;

export const popularQuerySchema = z.strictObject({ lang, limit: z.coerce.number().int().min(1).max(20).default(8) });
export type PopularQuery = z.infer<typeof popularQuerySchema>;
