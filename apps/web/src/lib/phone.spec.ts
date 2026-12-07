import { formatPhoneDigits, phoneDigits, toE164 } from './phone';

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
});
