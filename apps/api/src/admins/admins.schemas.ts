import { z } from 'zod';
import { newPassword } from '../auth/auth.schemas.js';

const login = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9._-]{3,50}$/, "3–50 belgi: lotin harflari, raqamlar, nuqta, tire yoki pastki chiziq");
const fullName = z.string().trim().min(2, 'Ism kamida 2 belgi').max(100, 'Ism juda uzun');
const role = z.enum(['ADMIN', 'MANAGER'], { error: 'Rol: ADMIN (Administrator) yoki MANAGER (Menejer)' });
/** Telegram chat ID: shaxsiy chat — musbat, guruh — manfiy son */
const telegramChatId = z
  .string()
  .trim()
  .regex(/^-?\d{5,20}$/, "Telegram chat ID raqamlardan iborat (masalan: 123456789)")
  .nullable();

export const createAdminSchema = z.strictObject({
  login,
  fullName,
  role,
  password: newPassword,
  telegramChatId: telegramChatId.optional(),
});
export type CreateAdminBody = z.infer<typeof createAdminSchema>;

export const updateAdminSchema = z
  .strictObject({
    fullName: fullName.optional(),
    role: role.optional(),
    /** false — bloklash: kira olmaydi, ochiq sessiyalari yopiladi */
    isActive: z.boolean().optional(),
    telegramChatId: telegramChatId.optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { message: "Kamida bitta maydonni o'zgartiring" });
export type UpdateAdminBody = z.infer<typeof updateAdminSchema>;

export const setAdminPasswordSchema = z.strictObject({ password: newPassword });
export type SetAdminPasswordBody = z.infer<typeof setAdminPasswordSchema>;

export const adminIdSchema = z.coerce.number().int().positive();
