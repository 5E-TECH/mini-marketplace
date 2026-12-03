import { z } from 'zod';
import type { FieldError } from '../common/errors.js';
import { fromTashkentTime } from '../common/time.js';

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Ko'pi bilan ${max} belgi`)
    .transform((value) => (value === '' ? null : value))
    .nullable()
    .optional();

const isRealMoment = (value: string) => {
  try {
    fromTashkentTime(value);
    return true;
  } catch {
    return false;
  }
};

/** Toshkent vaqti: «2026-12-31T23:59» */
const localDateTime = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, 'Sana-vaqt YYYY-MM-DDTHH:mm ko‘rinishida (Toshkent vaqti)')
  .refine(isRealMoment, "Bunday sana-vaqt yo'q");

const fields = {
  nameUz: z.string().trim().min(1, 'Aksiya nomini kiriting').max(120, "Ko'pi bilan 120 belgi"),
  nameRu: text(120),
  descriptionUz: text(300),
  descriptionRu: text(300),
  type: z.enum(['PERCENT', 'AMOUNT', 'FIXED_PRICE'], { error: 'Chegirma turi: PERCENT, AMOUNT yoki FIXED_PRICE' }),
  /** PERCENT: 1–99; AMOUNT: so'm; FIXED_PRICE: yangi narx, so'm */
  value: z.number({ error: "Qiymat son bo'lishi kerak" }).int('Butun son').positive("0 dan katta bo'lishi kerak").max(2_000_000_000),
  /** Yaxlitlash: 1 (yo'q), 1000 yoki 10000 so'mgacha */
  rounding: z.union([z.literal(1), z.literal(1_000), z.literal(10_000)], { error: 'Yaxlitlash: 1, 1000 yoki 10000' }),
  scope: z.enum(['PRODUCTS', 'CATEGORIES', 'ALL'], { error: 'Qamrov: PRODUCTS, CATEGORIES yoki ALL' }),
  productIds: z.array(z.number().int().positive()).max(5_000).optional(),
  categoryIds: z.array(z.number().int().positive()).max(200).optional(),
  startsAt: localDateTime,
  endsAt: localDateTime,
  showTimer: z.boolean().optional(),
  showOnHome: z.boolean().optional(),
};

export interface PromotionDraft {
  type: 'PERCENT' | 'AMOUNT' | 'FIXED_PRICE';
  value: number;
  scope: 'PRODUCTS' | 'CATEGORIES' | 'ALL';
  productIds?: number[];
  categoryIds?: number[];
  startsAt?: string;
  endsAt?: string;
}

/** Shakl ichidagi qoidalar (yaratishda ham, tahrirlangandan keyingi holatda ham) */
export function draftErrors(draft: PromotionDraft): FieldError[] {
  const errors: FieldError[] = [];
  if (draft.type === 'PERCENT' && (draft.value < 1 || draft.value > 99)) {
    errors.push({ field: 'value', message: "Foiz 1 dan 99 gacha bo'lishi kerak" });
  }
  if (draft.scope === 'PRODUCTS' && !draft.productIds?.length) errors.push({ field: 'productIds', message: 'Kamida bitta mahsulot tanlang' });
  if (draft.scope === 'CATEGORIES' && !draft.categoryIds?.length) errors.push({ field: 'categoryIds', message: 'Kamida bitta kategoriya tanlang' });
  if (draft.startsAt && draft.endsAt && isRealMoment(draft.startsAt) && isRealMoment(draft.endsAt)) {
    if (fromTashkentTime(draft.endsAt) <= fromTashkentTime(draft.startsAt)) {
      errors.push({ field: 'endsAt', message: "Tugash vaqti boshlanishdan keyin bo'lishi kerak" });
    }
  }
  return errors;
}

const withRules = <T extends z.ZodType<PromotionDraft>>(schema: T) =>
  schema.superRefine((draft, ctx) => {
    for (const error of draftErrors(draft)) ctx.addIssue({ code: 'custom', path: [error.field], message: error.message });
  });

export const createPromotionSchema = withRules(z.strictObject({ ...fields, rounding: fields.rounding.default(1_000) }));
export type CreatePromotionBody = z.infer<typeof createPromotionSchema>;

/** Faqat yuborilgan maydonlar; qoidalar birlashtirilgan holatda serverda tekshiriladi */
export const updatePromotionSchema = z
  .strictObject(z.object(fields).partial().shape)
  .refine((body) => Object.keys(body).length > 0, { message: "Kamida bitta maydonni o'zgartiring" });
export type UpdatePromotionBody = z.infer<typeof updatePromotionSchema>;

/** Oldindan ko'rish: sanalar ixtiyoriy; tahrirlashda — o'zi to'qnashuvdan chiqariladi */
export const previewPromotionSchema = withRules(
  z.strictObject({
    ...fields,
    nameUz: fields.nameUz.optional(),
    rounding: fields.rounding.default(1_000),
    startsAt: localDateTime.optional(),
    endsAt: localDateTime.optional(),
    excludePromotionId: z.number().int().positive().optional(),
  }),
);
export type PreviewPromotionBody = z.infer<typeof previewPromotionSchema>;

export const promotionListSchema = z.strictObject({
  status: z.enum(['SCHEDULED', 'ACTIVE', 'ENDED', 'DISABLED']).optional(),
  q: z.string().trim().min(1).max(100).optional(),
});
export type PromotionListQuery = z.infer<typeof promotionListSchema>;

export const promotionIdSchema = z.coerce.number().int().positive();

export const publicPromotionsSchema = z.strictObject({ lang: z.enum(['uz', 'ru']).default('uz') });
export type PublicPromotionsQuery = z.infer<typeof publicPromotionsSchema>;
