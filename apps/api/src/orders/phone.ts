/**
 * O'zbekiston raqami: «901234567», «+998 90 123-45-67», «998901234567», «8 90 123 45 67» → «+998901234567».
 * Noto'g'ri bo'lsa `null` (harf, kam yoki ortiq raqam).
 */
export function normalizeUzPhone(input: string): string | null {
  if (/[^\d\s()+-]/.test(input)) return null;
  let digits = input.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('998')) digits = digits.slice(3);
  else if (digits.length === 10 && digits.startsWith('8')) digits = digits.slice(1);
  if (digits.length !== 9) return null;
  return `+998${digits}`;
}

/** Logda va jurnalda to'liq raqam ko'rinmasin: +998 90 *** ** 67 */
export function maskPhone(phone: string): string {
  return phone.length >= 13 ? `${phone.slice(0, 4)} ${phone.slice(4, 6)} *** ** ${phone.slice(-2)}` : '***';
}
