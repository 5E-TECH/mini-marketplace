import { z } from 'zod';
import { editorContent } from './editor-content.schema.js';

const name = z.string({ error: 'Shablon nomini kiriting' }).trim().min(1, 'Shablon nomini kiriting').max(100, "Ko'pi bilan 100 belgi");
const bool = z.enum(['true', 'false', '1', '0'], { error: 'true yoki false' }).transform((value) => value === 'true' || value === '1');

export const createTemplateSchema = z.strictObject({
  name,
  /** O'zbekcha matn (majburiy) */
  contentUz: editorContent,
  /** Ruscha matn; bo'lmasa ruscha tavsifga o'zbekchasi qo'yiladi */
  contentRu: editorContent.nullable().optional(),
  /** Umumiy blok: o'zgarsa, qo'yilgan hamma mahsulotda yangilanadi. Keyin o'zgartirib bo'lmaydi */
  isShared: z.boolean({ error: 'true yoki false' }).optional(),
});
export type CreateTemplateBody = z.infer<typeof createTemplateSchema>;

/** `isShared` o'zgarmaydi: umumiy blokni oddiy shablonga (yoki aksincha) aylantirish o'rniga yangisini yarating */
export const updateTemplateSchema = z.strictObject({
  name: name.optional(),
  contentUz: editorContent.optional(),
  contentRu: editorContent.nullable().optional(),
});
export type UpdateTemplateBody = z.infer<typeof updateTemplateSchema>;

export const templateIdSchema = z.coerce.number().int().positive();

export const templateListQuerySchema = z.strictObject({
  /** true — faqat umumiy bloklar, false — faqat oddiy shablonlar */
  shared: bool.optional(),
});
export type TemplateListQuery = z.infer<typeof templateListQuerySchema>;

export const deleteTemplateQuerySchema = z.strictObject({
  /** Umumiy blok mahsulotlarda ishlatilgan bo'lsa — admin tasdig'i (soni ko'rsatilgandan keyin) */
  confirm: bool.optional(),
  /** keep — mahsulotlarda matn oddiy matn bo'lib qoladi (yangilanmaydi); remove — mahsulotlardan ham olib tashlanadi */
  content: z.enum(['keep', 'remove'], { error: 'content: keep yoki remove' }).default('keep'),
});
export type DeleteTemplateQuery = z.infer<typeof deleteTemplateQuerySchema>;

export const cleanContentSchema = z.strictObject({
  content: editorContent,
  /** Mahsulot matni uchun (umumiy bloklar saqlanadi) */
  product: z.boolean().optional(),
});
export type CleanContentBody = z.infer<typeof cleanContentSchema>;
