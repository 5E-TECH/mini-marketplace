/** O'zbekiston raqami: +998 dan keyin 9 ta raqam. */
export const UZ_PHONE_DIGITS = 9;

/** Kiritilgan matndan faqat +998 dan keyingi raqamlarni oladi (ko'pi bilan 9 ta). */
export function phoneDigits(input: string): string {
  let digits = input.replace(/\D/g, '');
  // Butun raqam nusxalab qo'yilgan bo'lsa (+998 90 123 45 67, 998901234567) — mamlakat kodi olib tashlanadi.
  // 10–11 raqam (to'liq «99 812 34 56» ga bitta ortiqcha raqam) — mamlakat kodi emas, ortig'i kesiladi.
  const international = digits.length >= UZ_PHONE_DIGITS + 3 || /^\s*\+\s*998/.test(input);
  if (international && digits.startsWith('998')) digits = digits.slice(3);
  return digits.slice(0, UZ_PHONE_DIGITS);
}

/** Niqob: «901234567» → «90 123 45 67» (yozish paytida qisman ham ishlaydi). */
export function formatPhoneDigits(digits: string): string {
  const d = phoneDigits(digits);
  return [d.slice(0, 2), d.slice(2, 5), d.slice(5, 7), d.slice(7, 9)].filter(Boolean).join(' ');
}

/** API ga yuboriladigan to'liq ko'rinish: +998901234567. To'liq bo'lmasa — null. */
export function toE164(digits: string): string | null {
  const d = phoneDigits(digits);
  return d.length === UZ_PHONE_DIGITS ? `+998${d}` : null;
}
