import { getT } from '@/i18n';
import {
  promotionPeriod,
  promotionScheduled,
  promotionStarts,
  promotionsSummary,
  promotionUntil,
  showProductsLabel,
} from './format';

const uz = getT('uz');
const ru = getT('ru');
/** 2026-yil 8-dekabr, Toshkent 15:00 */
const NOW = Date.parse('2026-12-08T10:00:00.000Z');
const plain = (value: string) => value.replace(/ /g, ' ');

describe('aksiya muddatlari (Toshkent vaqti, UTC+5)', () => {
  it('bir oyda — «1–30-noyabr» / «1–30 ноября»', () => {
    expect(promotionPeriod('2026-10-31T19:00:00.000Z', '2026-11-30T18:59:00.000Z', uz, NOW)).toBe('1–30-noyabr');
    expect(promotionPeriod('2026-10-31T19:00:00.000Z', '2026-11-30T18:59:00.000Z', ru, NOW)).toBe('1–30 ноября');
  });

  it('turli oylarda — ikki sana; UTC kechasi Toshkentda ertangi kun', () => {
    // 26-noyabr 19:00 UTC = 27-noyabr 00:00 Toshkent
    expect(promotionPeriod('2026-11-26T19:00:00.000Z', '2026-12-27T18:59:00.000Z', uz, NOW)).toBe(
      '27-noyabr – 27-dekabr',
    );
    expect(promotionPeriod('2026-11-26T19:00:00.000Z', '2026-12-27T18:59:00.000Z', ru, NOW)).toBe(
      '27 ноября – 27 декабря',
    );
  });

  it('bir kunlik — bitta sana; boshqa yil — yili bilan', () => {
    expect(promotionPeriod('2026-12-10T04:00:00.000Z', '2026-12-10T18:00:00.000Z', uz, NOW)).toBe('10-dekabr');
    expect(promotionPeriod('2026-12-20T19:00:00.000Z', '2027-01-05T18:59:00.000Z', uz, NOW)).toBe(
      '21-dekabr – 2027-yil 5-yanvar',
    );
    // Bir oyda, lekin kelasi yilda — yil yo'qolmaydi
    expect(promotionPeriod('2027-01-01T00:00:00.000Z', '2027-01-10T00:00:00.000Z', ru, NOW)).toBe(
      '1 января 2027 г. – 10 января 2027 г.',
    );
  });

  it('taymeri o‘chirilgan aksiya: tugash sanasi va vaqti', () => {
    expect(promotionUntil('2026-12-15T18:59:00.000Z', uz, NOW)).toBe('15-dekabr, 23:59 gacha');
    expect(promotionUntil('2026-12-15T18:59:00.000Z', ru, NOW)).toBe('до 15 декабря, 23:59');
  });

  it('«Tez orada»: boshlanish sanasi', () => {
    expect(promotionStarts('2026-12-09T19:00:00.000Z', uz, NOW)).toBe('10-dekabrdan boshlanadi');
    expect(promotionStarts('2026-12-09T19:00:00.000Z', ru, NOW)).toBe('Начнётся 10 декабря');
    expect(promotionStarts('2027-01-02T05:00:00.000Z', uz, NOW)).toBe('2027-yil 2-yanvardan boshlanadi');
  });

  it('havoladagi aksiya hali boshlanmagan — xabar', () => {
    expect(promotionScheduled('Yangi yil', '2026-12-19T19:00:00.000Z', uz, NOW)).toBe(
      '«Yangi yil» 20-dekabrdan boshlanadi. Hozircha barcha faol aksiyalar koʻrsatilmoqda.',
    );
    expect(promotionScheduled('Новый год', '2026-12-19T19:00:00.000Z', ru, NOW)).toBe(
      '«Новый год» начнётся 20 декабря. Пока показываем все текущие акции.',
    );
    expect(promotionScheduled('X', 'xato', uz, NOW)).toBe('');
  });

  it("noto'g'ri sana — bo'sh qator (sahifa yiqilmaydi)", () => {
    expect(promotionPeriod('xato', '2026-12-15T18:59:00.000Z', uz, NOW)).toBe('');
    expect(promotionUntil('xato', uz, NOW)).toBe('');
    expect(promotionStarts('', ru, NOW)).toBe('');
  });
});

describe('sonlar', () => {
  it('sarlavha yonidagi xulosa — rus tilida ko‘plik shakllari', () => {
    expect(promotionsSummary(2, 27, 'uz', uz)).toBe('2 ta faol aksiya · 27 ta mahsulot chegirmada');
    expect(promotionsSummary(1, 21, 'ru', ru)).toBe('1 активная акция · 21 товар со скидкой');
    expect(promotionsSummary(2, 22, 'ru', ru)).toBe('2 активные акции · 22 товара со скидкой');
    expect(promotionsSummary(5, 25, 'ru', ru)).toBe('5 активных акций · 25 товаров со скидкой');
  });

  it('kartadagi tugma: «21 ta mahsulotni koʻrish» / «Смотреть 21 товар»', () => {
    expect(showProductsLabel(21, 'uz', uz)).toBe('21 ta mahsulotni koʻrish');
    expect(showProductsLabel(21, 'ru', ru)).toBe('Смотреть 21 товар');
    expect(showProductsLabel(3, 'ru', ru)).toBe('Смотреть 3 товара');
    expect(plain(showProductsLabel(1234, 'ru', ru))).toBe('Смотреть 1 234 товара');
  });
});
