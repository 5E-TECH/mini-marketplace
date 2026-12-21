import { z } from 'zod';
import { SLUG_PATTERN } from '../common/slug.js';

/** Bo'sh satr → null («o'chirish» ma'nosida) */
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Koʻpi bilan ${max} belgi`)
    .transform((value) => (value === '' ? null : value))
    .nullable()
    .optional();

const fields = {
  nameUz: z.string().trim().min(1, 'Nomini kiriting').max(120, 'Koʻpi bilan 120 belgi'),
  nameRu: text(120),
  /** Bo'sh bo'lsa nomdan yasaladi */
  slug: z.string().trim().toLowerCase().max(120).regex(SLUG_PATTERN, 'Havola: kichik lotin harflari, raqamlar va tire').optional(),
  /** null — asosiy (1-daraja) kategoriya */
  parentId: z.number().int().positive().nullable().optional(),
  /** Ikonka yoki rasm (media); null — standart ikonka */
  iconId: z.number().int().positive().nullable().optional(),
  /** Saytda va menyuda ko'rsatish */
  isVisible: z.boolean().optional(),
  /** Bosh sahifadagi kategoriyalar qatorida */
  showOnHome: z.boolean().optional(),
  /** Qidiruv so'zlari (sinonimlar, vergul bilan): saytda ko'rinmaydi, qidiruvda nomdek ishlaydi */
  searchKeywords: text(500),
  /** Google sarlavhasi va tavsifi; null — kategoriya nomi va umumiy matn */
  seoTitleUz: text(200),
  seoTitleRu: text(200),
  seoDescriptionUz: text(500),
  seoDescriptionRu: text(500),
};

export const createCategorySchema = z.strictObject(fields);
export type CreateCategoryBody = z.infer<typeof createCategorySchema>;

export const updateCategorySchema = z
  .strictObject(z.object(fields).partial().shape)
  .refine((body) => Object.keys(body).length > 0, { message: 'Kamida bitta maydonni oʻzgartiring' });
export type UpdateCategoryBody = z.infer<typeof updateCategorySchema>;

/** Sudrab tartiblash: bitta ota ichidagi hamma bolalar yangi tartibda */
export const reorderSchema = z.strictObject({
  parentId: z.number().int().positive().nullable(),
  ids: z.array(z.number().int().positive()).min(1).max(200),
});
export type ReorderBody = z.infer<typeof reorderSchema>;

export const deleteCategoryQuerySchema = z.strictObject({
  /** Mahsulotlari bor kategoriya — ular shu kategoriyaga ko'chiriladi */
  moveProductsTo: z.coerce.number().int().positive().optional(),
});
export type DeleteCategoryQuery = z.infer<typeof deleteCategoryQuerySchema>;

export const categoryIdSchema = z.coerce.number().int().positive();

const bool = z.enum(['true', 'false', '1', '0']).transform((value) => value === 'true' || value === '1');

export const publicTreeSchema = z.strictObject({
  lang: z.enum(['uz', 'ru']).default('uz'),
  /** Bo'sh kategoriyalar ham (standart: yo'q — menyuda faqat mahsuloti borlari) */
  includeEmpty: bool.default(false),
});
export type PublicTreeQuery = z.infer<typeof publicTreeSchema>;

export const publicCategoryQuerySchema = z.object({ lang: z.enum(['uz', 'ru']).default('uz') }).loose();
export type PublicCategoryQuery = z.infer<typeof publicCategoryQuerySchema>;
