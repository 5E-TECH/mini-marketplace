import { z } from 'zod';
import { SLUG_MAX_LENGTH, SLUG_PATTERN } from '../common/slug.js';
import { editorContent } from '../editor/editor-content.schema.js';

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Ko'pi bilan ${max} belgi`)
    .transform((value) => (value === '' ? null : value))
    .nullable()
    .optional();
/** Muharrir hujjati yoki HTML — saqlashdan oldin tozalanadi (BE-13) */
const editorDoc = editorContent.nullable().optional();

const fields = {
  /** Bo'sh (yoki faqat bo'sh joy) bo'lsa — yaratishda o'zbekcha nomdan, tahrirlashda o'zgarmaydi */
  slug: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z
      .string()
      .trim()
      .toLowerCase()
      .max(SLUG_MAX_LENGTH)
      .regex(SLUG_PATTERN, 'Manzil: kichik lotin harflari, raqam va «-» (masalan, qaytarish-shartlari)')
      .optional(),
  ),
  titleUz: z.string({ error: 'Sarlavhani kiriting' }).trim().min(1, 'Sarlavhani kiriting').max(200, "Ko'pi bilan 200 belgi"),
  titleRu: text(200),
  contentUz: editorDoc,
  contentRu: editorDoc,
  status: z.enum(['DRAFT', 'PUBLISHED'], { error: 'Holat: DRAFT yoki PUBLISHED' }).optional(),
  showInFooter: z.boolean().optional(),
  position: z.number().int().min(0).max(1000).optional(),
  seoTitleUz: text(200),
  seoTitleRu: text(200),
  seoDescriptionUz: text(500),
  seoDescriptionRu: text(500),
};

export const createPageSchema = z.strictObject(fields);
export type CreatePageBody = z.infer<typeof createPageSchema>;

export const updatePageSchema = z.strictObject({
  ...fields,
  titleUz: fields.titleUz.optional(),
  /** Ochilgandagi versiya: boshqa admin orada saqlagan bo'lsa — 409 */
  version: z.number({ error: 'version majburiy' }).int().positive(),
});
export type UpdatePageBody = z.infer<typeof updatePageSchema>;

export const pageDraftSchema = z.strictObject({ data: z.record(z.string(), z.unknown()) });
export type PageDraftBody = z.infer<typeof pageDraftSchema>;

export const pageIdSchema = z.coerce.number({ error: 'Sahifa raqami noto‘g‘ri' }).int('Sahifa raqami noto‘g‘ri').positive('Sahifa raqami noto‘g‘ri');
export const pageSlugSchema = z.string().trim().toLowerCase().min(1).max(SLUG_MAX_LENGTH);
