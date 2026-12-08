/**
 * Yangi parol talablari — API bilan bir xil (apps/api/src/auth/auth.schemas.ts → `newPassword`):
 * kamida 8 belgi, kamida bitta harf va bitta raqam, ko'pi bilan 128 belgi.
 * Parolni tiklash (ADM-02) va o'z parolini almashtirish / yangi admin (ADM-13) shu ro'yxatni ko'rsatadi.
 */
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

export type PasswordRuleKey = 'length' | 'letterAndDigit' | 'match';

export interface PasswordRule {
  key: PasswordRuleKey;
  label: string;
  met: boolean;
}

const LETTER = /\p{L}/u;
const DIGIT = /\d/;

/** Talablar ro'yxati (ekranda shu tartibda). `repeat` berilmasa «Ikkala parol bir xil» qatori bo'lmaydi. */
export function passwordRules(password: string, repeat?: string): PasswordRule[] {
  // Uzunlik API kabi `string.length` bo'yicha
  const length = password.length;
  const rules: PasswordRule[] = [
    { key: 'length', label: `Kamida ${PASSWORD_MIN_LENGTH} belgi`, met: length >= PASSWORD_MIN_LENGTH },
    { key: 'letterAndDigit', label: 'Harf va raqam bor', met: LETTER.test(password) && DIGIT.test(password) },
  ];
  if (repeat !== undefined) {
    rules.push({ key: 'match', label: 'Ikkala parol bir xil', met: password.length > 0 && password === repeat });
  }
  return rules;
}

/** Parol juda uzun (API 128 dan uzunini qabul qilmaydi) */
export const passwordTooLong = (password: string) => password.length > PASSWORD_MAX_LENGTH;

/** Hamma talab bajarilgan va parol juda uzun emas — saqlash tugmasi faol */
export function passwordAccepted(password: string, repeat?: string): boolean {
  return passwordRules(password, repeat).every((rule) => rule.met) && !passwordTooLong(password);
}

/**
 * «Takrorlang» maydoni yangi paroldan farq qilishi aniq bo'lganda (hali yozilayotgan boshlanishi emas) — xabar.
 * Masalan: parol `nafis2026`, takror `naf` — hali yozilyapti; `nafx` yoki `nafis20267` — mos emas.
 */
export function repeatMismatch(password: string, repeat: string): boolean {
  if (!repeat) return false;
  return repeat.length >= password.length ? repeat !== password : !password.startsWith(repeat);
}
