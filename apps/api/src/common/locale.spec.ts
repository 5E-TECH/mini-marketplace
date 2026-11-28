import { isLocale, localized } from './locale.js';

describe('localized', () => {
  it('ruscha so‘rovda ruscha matn', () => {
    expect(localized('Paxta futbolka', 'Хлопковая футболка', 'ru')).toBe('Хлопковая футболка');
  });

  it('ruscha nom bo‘sh yoki yo‘q bo‘lsa — o‘zbekchasi', () => {
    expect(localized('Paxta futbolka', null, 'ru')).toBe('Paxta futbolka');
    expect(localized('Paxta futbolka', undefined, 'ru')).toBe('Paxta futbolka');
    expect(localized('Paxta futbolka', '   ', 'ru')).toBe('Paxta futbolka');
  });

  it('o‘zbekcha so‘rovda doim o‘zbekcha', () => {
    expect(localized('Paxta futbolka', 'Хлопковая футболка', 'uz')).toBe('Paxta futbolka');
  });

  it('muharrir hujjati (JSON) uchun ham ishlaydi', () => {
    const uz = { type: 'doc', content: [] };
    const ru = { type: 'doc', content: [{ type: 'paragraph' }] };
    expect(localized(uz, ru, 'ru')).toBe(ru);
    expect(localized(uz, null, 'ru')).toBe(uz);
  });

  it('isLocale faqat uz va ru ni qabul qiladi', () => {
    expect(isLocale('uz')).toBe(true);
    expect(isLocale('ru')).toBe(true);
    expect(isLocale('en')).toBe(false);
    expect(isLocale(undefined)).toBe(false);
  });
});
