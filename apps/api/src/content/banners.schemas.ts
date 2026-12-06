import { z } from 'zod';
import { isSafeLink, SAFE_LINK_MESSAGE } from '../common/safe-link.js';
import { localDateTime } from '../common/time-input.js';

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Ko'pi bilan ${max} belgi`)
    .transform((value) => (value === '' ? null : value))
    .nullable()
    .optional();
const id = z.number().int().positive().nullable().optional();

const fields = {
  titleUz: z.string({ error: 'Sarlavhani kiriting' }).trim().min(1, 'Sarlavhani kiriting').max(150, "Ko'pi bilan 150 belgi"),
  titleRu: text(150),
  buttonTextUz: text(50),
  buttonTextRu: text(50),
  /** Qayerga olib boradi: aksiya, kategoriya, mahsulot yoki boshqa havola */
  targetType: z.enum(['PROMOTION', 'CATEGORY', 'PRODUCT', 'URL'], { error: 'Qayerga: PROMOTION, CATEGORY, PRODUCT yoki URL' }),
  promotionId: id,
  categoryId: id,
  productId: id,
  /** Faqat https:// yoki sayt ichidagi /… (javascript:, data:, http: — rad) */
  url: z.string().trim().max(500).refine(isSafeLink, SAFE_LINK_MESSAGE).nullable().optional(),
  /** 1440×560 */
  desktopImageId: z.number({ error: 'Desktop rasmni yuklang' }).int().positive(),
  /** 750×560; bo'lmasa telefonda ham desktop rasm */
  mobileImageId: id,
  backgroundColor: z
    .string()
    .trim()
    .regex(/^#[0-9A-Fa-f]{6}$/, 'Rang #RRGGBB ko‘rinishida, masalan #1F3A2E')
    .nullable()
    .optional(),
  isActive: z.boolean().optional(),
  /** Toshkent vaqti; bo'sh — darhol / muddatsiz */
  startsAt: localDateTime.nullable().optional(),
  endsAt: localDateTime.nullable().optional(),
};

export const createBannerSchema = z.strictObject(fields);
export type CreateBannerBody = z.infer<typeof createBannerSchema>;

export const updateBannerSchema = z
  .strictObject({ ...fields, titleUz: fields.titleUz.optional(), targetType: fields.targetType.optional(), desktopImageId: fields.desktopImageId.optional() })
  .refine((body) => Object.keys(body).length > 0, { message: "Kamida bitta maydonni o'zgartiring" });
export type UpdateBannerBody = z.infer<typeof updateBannerSchema>;

export const bannerOrderSchema = z.strictObject({
  /** Hamma bannerlar yangi tartibda */
  ids: z.array(z.number().int().positive()).min(1).max(100),
});
export type BannerOrderBody = z.infer<typeof bannerOrderSchema>;

export const bannerIdSchema = z.coerce.number({ error: 'Banner raqami noto‘g‘ri' }).int('Banner raqami noto‘g‘ri').positive('Banner raqami noto‘g‘ri');
