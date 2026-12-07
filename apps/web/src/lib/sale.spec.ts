import { EXPIRY_REFRESH_DELAYS, isSaleActive, nextExpiry } from './sale';

const NOW = Date.parse('2026-12-07T10:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const at = (offsetMs: number) => new Date(NOW + offsetMs).toISOString();

describe('chegirma amaldami', () => {
  it('chegirmali narx bor, muddati o‘tmagan yoki muddatsiz — amalda', () => {
    expect(isSaleActive({ salePrice: 189_000, saleEndsAt: at(60_000) }, NOW)).toBe(true);
    expect(isSaleActive({ salePrice: 189_000, saleEndsAt: null }, NOW)).toBe(true);
  });

  it('TC4: muddati o‘tgan (API hali ~30 s qaytaradi) yoki chegirma yo‘q — oddiy narx', () => {
    expect(isSaleActive({ salePrice: 189_000, saleEndsAt: at(0) }, NOW)).toBe(false);
    expect(isSaleActive({ salePrice: 189_000, saleEndsAt: at(-5_000) }, NOW)).toBe(false);
    expect(isSaleActive({ salePrice: null, saleEndsAt: null }, NOW)).toBe(false);
  });
});

describe('eng yaqin muddat (sahifani yangilash uchun)', () => {
  it('eng erta kelajakdagi vaqt; bo‘sh va noto‘g‘ri qiymatlar tashlanadi', () => {
    expect(nextExpiry([at(DAY), null, at(60_000), undefined, 'xato', at(120_000)], NOW)).toBe(NOW + 60_000);
    expect(nextExpiry([], NOW)).toBeNull();
    expect(nextExpiry([null, undefined], NOW)).toBeNull();
  });

  it('yaqinda tugagan vaqt oxirgi yangilanish (+35 s) o‘tguncha hisobda qoladi', () => {
    expect(EXPIRY_REFRESH_DELAYS).toEqual([1_000, 35_000]);
    expect(nextExpiry([at(-10_000), at(60_000)], NOW)).toBe(NOW - 10_000);
    expect(nextExpiry([at(-35_000), at(60_000)], NOW)).toBe(NOW + 60_000);
  });
});
