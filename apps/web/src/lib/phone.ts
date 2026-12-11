/** O'zbekiston raqami: +998 dan keyin 9 ta raqam. */
export const UZ_PHONE_DIGITS = 9;

/** Mamlakat kodi: «+998 90 123 45 67» */
const COUNTRY_CODE = '998';

/**
 * Raqamlar O'zbekiston raqamiga o'xshaydimi: kodlar 0 yoki 1 bilan boshlanmaydi, 8 bilan boshlanadigani — faqat 88.
 * Prefiks olib tashlangandan keyin qolgani o'xshamasa, oldingi raqamlar prefiks emas, raqamning o'zi («99 812 34 56»
 * yoki «88 123 45 67» ga bitta ortiqcha raqam yozildi — ortig'i kesiladi). To'liq raqam tekshiruvi ham shu qoida bilan
 * (`isUzPhone`).
 */
const looksNational = (digits: string) => !/^(?:[01]|8[0-79])/.test(digits);

/**
 * Raqam oldidagi prefiksning uzunligi (shuncha raqam olib tashlanadi):
 * - to'liq raqam nusxalab qo'yilgan («+998 90 123 45 67», «998901234567») yoki matn «+998» bilan boshlanadi — 998;
 * - mijoz raqamni 998 (yoki +998) bilan tugmama-tugma teryapti: maydonda 9 raqam turibdi (niqob ortig'ini
 *   sig'dirmaydi) va 10-raqam yozildi — 998 mamlakat kodi deb olinadi, mijoz qolganini yozishda davom etadi. Aks holda
 *   oxirgi raqamlar jim tashlab yuborilib, boshqa — «99 890 12 34» — «to'liq» raqam bo'lib qolardi;
 * - eski «8» prefiksi: «8 90 123 45 67» (API ham shunday qabul qiladi, `normalizeUzPhone`).
 */
function prefixLength(input: string, digits: string): number {
  if (digits.startsWith(COUNTRY_CODE)) {
    if (digits.length >= COUNTRY_CODE.length + UZ_PHONE_DIGITS || /^\s*\+\s*998/.test(input))
      return COUNTRY_CODE.length;
    if (digits.length > UZ_PHONE_DIGITS && looksNational(digits.slice(COUNTRY_CODE.length))) return COUNTRY_CODE.length;
  }
  if (digits.length === UZ_PHONE_DIGITS + 1 && digits.startsWith('8') && looksNational(digits.slice(1))) return 1;
  return 0;
}

/**
 * Kiritilgan matn: +998 dan keyingi raqamlar (ko'pi bilan 9 ta) va olib tashlangan prefiksdagi raqamlar soni
 * (maydon kursorni shuncha raqam chapga suradi).
 */
export function parsePhoneInput(input: string): { digits: string; prefix: number } {
  const all = input.replace(/\D/g, '');
  const prefix = prefixLength(input, all);
  return { digits: all.slice(prefix, prefix + UZ_PHONE_DIGITS), prefix };
}

/** Kiritilgan matndan faqat +998 dan keyingi raqamlarni oladi (ko'pi bilan 9 ta). */
export function phoneDigits(input: string): string {
  return parsePhoneInput(input).digits;
}

/** Niqob: «901234567» → «90 123 45 67» (yozish paytida qisman ham ishlaydi). */
export function formatPhoneDigits(digits: string): string {
  const d = phoneDigits(digits);
  return [d.slice(0, 2), d.slice(2, 5), d.slice(5, 7), d.slice(7, 9)].filter(Boolean).join(' ');
}

/**
 * To'liq va bo'lishi mumkin bo'lgan raqam: 9 ta raqam, kod 0 yoki 1 bilan boshlanmaydi, 8 bilan — faqat 88
 * (`looksNational`). «09 012 34 56» — mijoz oldiga 0 qo'shib yozgan, «89 012 34 56» — eski «8» bilan yozib bitta
 * raqamni tushirib qoldirgan: bunday raqamga qo'ng'iroq qilib bo'lmaydi, jim yuborilmaydi.
 */
export function isUzPhone(digits: string): boolean {
  return /^\d{9}$/.test(digits) && looksNational(digits);
}

/** API ga yuboriladigan to'liq ko'rinish: +998901234567. To'liq yoki to'g'ri bo'lmasa — null. */
export function toE164(digits: string): string | null {
  const d = phoneDigits(digits);
  return isUzPhone(d) ? `+998${d}` : null;
}
