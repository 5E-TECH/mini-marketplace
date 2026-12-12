import { formatPhoneDigits, isUzPhone, parsePhoneInput, phoneDigits, toE164 } from './phone';

/** Maydondagidek tugmama-tugma yozish: har tugmada ko'rinib turgan niqobli matn + yangi belgi */
function typeKeys(text: string): string[] {
  const shown: string[] = [];
  let digits = '';
  for (const key of text) {
    digits = phoneDigits(formatPhoneDigits(digits) + key);
    shown.push(formatPhoneDigits(digits));
  }
  return shown;
}

describe('telefon niqobi', () => {
  it('raqamlarni «90 123 45 67» ko‘rinishiga keltiradi', () => {
    expect(formatPhoneDigits('901234567')).toBe('90 123 45 67');
    expect(formatPhoneDigits('9012')).toBe('90 12');
    expect(formatPhoneDigits('')).toBe('');
  });

  it("harf va belgilarni olib tashlaydi, 9 tadan ortig'ini kesadi", () => {
    expect(phoneDigits('(90) 123-45-67')).toBe('901234567');
    expect(phoneDigits('9012345678999')).toBe('901234567');
  });

  it("to'liq raqam nusxalab qo'yilsa +998 olib tashlanadi", () => {
    expect(phoneDigits('+998 90 123 45 67')).toBe('901234567');
    expect(phoneDigits('998901234567')).toBe('901234567');
    expect(phoneDigits('+998 90 12')).toBe('9012');
  });

  it('99 8xx raqamiga bitta ortiqcha raqam — buzilmaydi (mamlakat kodi deb olinmaydi)', () => {
    expect(phoneDigits('99 812 34 567')).toBe('998123456');
    expect(phoneDigits('9981234567')).toBe('998123456');
    expect(phoneDigits('99812345678')).toBe('998123456');
  });

  it("API uchun +998… faqat to'liq raqamda", () => {
    expect(toE164('901234567')).toBe('+998901234567');
    expect(toE164('9012')).toBeNull();
  });

  it('QA s3-01 / s4-01: 998 yoki +998 bilan tugmama-tugma yozilgan raqam — to‘g‘ri raqam (nusxalanganidek)', () => {
    const typed = typeKeys('998901234567');
    // 9 raqamgacha mijoz yozgani ko'rinadi, 10-raqamda 998 mamlakat kodi deb olinadi va yozish davom etadi
    expect(typed[8]).toBe('99 890 12 34');
    expect(typed[9]).toBe('90 123 45');
    expect(typed.at(-1)).toBe('90 123 45 67');
    expect(typeKeys('+998901234567').at(-1)).toBe('90 123 45 67');
    expect(typeKeys('+998 90 123 45 67').at(-1)).toBe('90 123 45 67');
    // 99 8xx raqami ham 998 bilan yozilsa buzilmaydi
    expect(typeKeys('998998123456').at(-1)).toBe('99 812 34 56');
    // Bitta raqam kam yozildi — «to'liq» bo'lib qolmaydi
    expect(phoneDigits(typeKeys('99890123456').at(-1)!)).toBe('90123456');
  });

  it('eski «8» prefiksi bilan yozilgan raqam (API ham qabul qiladi): 8 90 123 45 67, 8 88 123 45 67', () => {
    expect(typeKeys('8901234567').at(-1)).toBe('90 123 45 67');
    expect(typeKeys('8881234567').at(-1)).toBe('88 123 45 67');
    expect(phoneDigits('8 90 123 45 67')).toBe('901234567');
  });

  it("to'liq raqamga ortiqcha raqam — prefiks deb olinmaydi, ortig'i kesiladi (99 80x, 99 81x, 88)", () => {
    expect(typeKeys('9981234567').at(-1)).toBe('99 812 34 56');
    expect(typeKeys('9980123456').at(-1)).toBe('99 801 23 45');
    expect(typeKeys('8812345678').at(-1)).toBe('88 123 45 67');
    expect(typeKeys('9012345678').at(-1)).toBe('90 123 45 67');
  });

  it('olib tashlangan prefiks uzunligi — maydon kursorini surish uchun', () => {
    expect(parsePhoneInput('99 890 12 345')).toEqual({ digits: '9012345', prefix: 3 });
    expect(parsePhoneInput('+998 90 123 45 67')).toEqual({ digits: '901234567', prefix: 3 });
    expect(parsePhoneInput('89 012 34 567')).toEqual({ digits: '901234567', prefix: 1 });
    expect(parsePhoneInput('90 123 45 67')).toEqual({ digits: '901234567', prefix: 0 });
  });

  it("bunday raqam bo'lmaydi (0 yoki 1 bilan boshlanadi) — to'liq hisoblanmaydi, API ga ketmaydi", () => {
    // «0901234567» tugmama-tugma: oldiga 0 qo'shilgan raqam
    expect(typeKeys('0901234567').at(-1)).toBe('09 012 34 56');
    expect(isUzPhone('090123456')).toBe(false);
    expect(isUzPhone('190123456')).toBe(false);
    expect(toE164('090123456')).toBeNull();
    expect(isUzPhone('901234567')).toBe(true);
    expect(isUzPhone('881234567')).toBe(true);
    expect(isUzPhone('90123456')).toBe(false);
  });

  it('eski «8» bilan yozilib bitta raqam tushib qolgan («89 012 34 56») — 8 bilan faqat 88 kodi bor, to‘liq hisoblanmaydi', () => {
    // 8 90 123 45 6 — 9 raqam, «8» prefiks deb olinmaydi (10 raqam emas): maydonda to'liq ko'rinadi, lekin bunday kod yo'q
    expect(typeKeys('890123456').at(-1)).toBe('89 012 34 56');
    expect(isUzPhone('890123456')).toBe(false);
    expect(toE164('890123456')).toBeNull();
    for (const code of ['80', '81', '82', '83', '84', '85', '86', '87', '89'])
      expect(isUzPhone(`${code}1234567`), code).toBe(false);
    expect(isUzPhone('881234567')).toBe(true);
    expect(toE164('881234567')).toBe('+998881234567');
    // Yetishmagan raqam yozilsa — eski «8» prefiksi olib tashlanadi, to'g'ri raqam
    expect(typeKeys('8901234567').at(-1)).toBe('90 123 45 67');
  });
});
