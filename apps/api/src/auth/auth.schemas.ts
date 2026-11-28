import { z } from 'zod';

/** Login: kichik harfga o'tkaziladi. Format faqat yangi admin yaratishda tekshiriladi. */
export const loginInput = z.string().trim().toLowerCase().min(1, 'Loginni kiriting').max(50, 'Login juda uzun');

/** Kirishda parol formatiga qaralmaydi, faqat uzunligi cheklanadi (juda uzun parol serverni band qilmasin). */
const passwordInput = z.string().min(1, 'Parolni kiriting').max(256, 'Parol juda uzun');

/**
 * Yangi parol talablari (admin panelda ham shu ro'yxat ko'rinadi):
 * kamida 8 belgi, kamida bitta harf va bitta raqam, ko'pi bilan 128 belgi.
 */
export const newPassword = z
  .string()
  .min(8, "Kamida 8 belgi bo'lishi kerak")
  .max(128, "Ko'pi bilan 128 belgi")
  .regex(/\p{L}/u, "Kamida bitta harf bo'lishi kerak")
  .regex(/\d/, "Kamida bitta raqam bo'lishi kerak");

export const loginSchema = z.strictObject({
  login: loginInput,
  password: passwordInput,
  /** «Eslab qolish» */
  remember: z.boolean().default(false),
});
export type LoginBody = z.infer<typeof loginSchema>;

export const changePasswordSchema = z.strictObject({
  currentPassword: passwordInput,
  newPassword,
});
export type ChangePasswordBody = z.infer<typeof changePasswordSchema>;

export const resetRequestSchema = z.strictObject({ login: loginInput });
export type ResetRequestBody = z.infer<typeof resetRequestSchema>;

export const resetVerifySchema = z.strictObject({
  login: loginInput,
  code: z.string().trim().regex(/^\d{6}$/, "Kod 6 ta raqamdan iborat"),
});
export type ResetVerifyBody = z.infer<typeof resetVerifySchema>;

export const resetConfirmSchema = z.strictObject({
  resetToken: z.string().min(20).max(100),
  newPassword,
  /** Boshqa qurilmalardagi sessiyalarni yopish (standart: ha) */
  logoutOtherDevices: z.boolean().default(true),
});
export type ResetConfirmBody = z.infer<typeof resetConfirmSchema>;
