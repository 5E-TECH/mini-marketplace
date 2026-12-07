import { isLocale, localePath, switchLocalePath } from './config';
import { getMessages, getT } from './index';
import { ru } from './messages/ru';
import { uz } from './messages/uz';
import { createTranslator, interpolate, mergeMessages, type Messages } from './translator';

function leafKeys(tree: object, prefix = ''): string[] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === 'string' ? [`${prefix}${key}`] : leafKeys(value as object, `${prefix}${key}.`),
  );
}

describe('til sozlamalari', () => {
  it('faqat uz va ru', () => {
    expect(isLocale('uz')).toBe(true);
    expect(isLocale('ru')).toBe(true);
    expect(isLocale('en')).toBe(false);
    expect(isLocale('UZ')).toBe(false);
    expect(isLocale(undefined)).toBe(false);
  });

  it('TC4: til almashtirilganda shu sahifa ochiladi, bosh sahifaga otmaydi', () => {
    expect(switchLocalePath('/uz/catalog/kiyim', 'ru')).toBe('/ru/catalog/kiyim');
    expect(switchLocalePath('/ru/product/paxta-futbolka', 'uz')).toBe('/uz/product/paxta-futbolka');
    expect(switchLocalePath('/uz', 'ru')).toBe('/ru');
    expect(switchLocalePath('/uz/', 'ru')).toBe('/ru');
    expect(switchLocalePath('/catalog', 'ru')).toBe('/ru/catalog');
  });

  it('localePath', () => {
    expect(localePath('uz')).toBe('/uz');
    expect(localePath('ru', '/catalog')).toBe('/ru/catalog');
    expect(localePath('ru', 'cart')).toBe('/ru/cart');
  });
});

describe('tarjima', () => {
  it('TC1: har bir til o‘z matnini beradi', () => {
    expect(getT('uz')('common.cart')).toBe('Savat');
    expect(getT('ru')('common.cart')).toBe('Корзина');
  });

  it("C: ruschada kalit yetishmasa — kalit nomi emas, o'zbekchasi chiqadi", () => {
    const messages = mergeMessages(uz as unknown as Messages, { common: { cart: 'Корзина' } });
    const t = createTranslator(messages);
    expect(t('common.cart')).toBe('Корзина');
    expect(t('common.catalog')).toBe('Katalog');
    expect(t('notFound.title')).toBe('Bu sahifa topilmadi');
  });

  it("bo'sh tarjima ham yetishmagan deb hisoblanadi", () => {
    const t = createTranslator(mergeMessages(uz as unknown as Messages, { common: { cart: '  ' } }));
    expect(t('common.cart')).toBe('Savat');
  });

  it("noma'lum kalit — kalit nomi ko'rinmaydi", () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const t = getT('uz') as (key: string) => string;
    expect(t('yoq.kalit')).toBe('');
    warn.mockRestore();
  });

  it("o'rniga qo'yish: {count}, {name}", () => {
    expect(getT('uz')('common.pieces', { count: 12 })).toBe('12 dona');
    expect(getT('ru')('common.pieces', { count: 12 })).toBe('12 шт.');
    expect(interpolate('{a} va {b}', { a: 1 })).toBe('1 va {b}');
  });

  it("ruscha lug'atda o'zbekchada yo'q ortiqcha kalit yo'q", () => {
    const uzKeys = new Set(leafKeys(uz));
    expect(leafKeys(ru).filter((key) => !uzKeys.has(key))).toEqual([]);
  });

  it("ruscha lug'at to'liq (hozircha barcha kalitlar tarjima qilingan)", () => {
    const ruKeys = new Set(leafKeys(ru));
    expect(leafKeys(uz).filter((key) => !ruKeys.has(key))).toEqual([]);
  });

  it("birlashtirilgan lug'at keshlanadi", () => {
    expect(getMessages('ru')).toBe(getMessages('ru'));
  });
});
