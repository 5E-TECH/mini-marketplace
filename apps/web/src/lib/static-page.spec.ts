import { getT } from '@/i18n';
import type { DeliveryPrices } from './api/types';
import { deliveryRows, formatPageDate, mapLinks } from './static-page';

const NOW = Date.parse('2026-12-07T10:00:00.000Z');

describe('formatPageDate — «Oxirgi yangilanish»', () => {
  it('joriy yil — yilsiz: «3-noyabr» / «3 ноября»', () => {
    expect(formatPageDate('2026-11-03T08:00:00.000Z', getT('uz'), NOW)).toBe('3-noyabr');
    expect(formatPageDate('2026-11-03T08:00:00.000Z', getT('ru'), NOW)).toBe('3 ноября');
  });

  it('Toshkent vaqti bo‘yicha (UTC+5): 7-dekabr 20:00 UTC — 8-dekabr', () => {
    expect(formatPageDate('2026-12-07T20:00:00.000Z', getT('uz'), NOW)).toBe('8-dekabr');
    expect(formatPageDate('2026-12-07T18:59:00.000Z', getT('uz'), NOW)).toBe('7-dekabr');
  });

  it('boshqa yil — yili bilan', () => {
    expect(formatPageDate('2025-05-01T08:00:00.000Z', getT('uz'), NOW)).toBe('2025-yil 1-may');
    expect(formatPageDate('2025-05-01T08:00:00.000Z', getT('ru'), NOW)).toBe('1 мая 2025 г.');
  });

  it('noto‘g‘ri sana — null (qator chiqmaydi)', () => {
    expect(formatPageDate('yoq', getT('uz'), NOW)).toBeNull();
  });
});

describe('deliveryRows — TC4: jadval faqat sozlamalardan', () => {
  const delivery: DeliveryPrices = {
    tashkentCity: 30_000,
    tashkentRegion: 45_000,
    otherRegions: null,
    freeFrom: 500_000,
    pickupAddress: 'Toshkent, Chilonzor tumani',
  };

  it('uch hudud sozlamadagi narx bilan, olib ketish — bepul, manzili bilan', () => {
    expect(deliveryRows(delivery)).toEqual([
      { key: 'tashkentCity', price: 30_000 },
      { key: 'tashkentRegion', price: 45_000 },
      { key: 'otherRegions', price: null },
      { key: 'pickup', price: 0, note: 'Toshkent, Chilonzor tumani' },
    ]);
  });

  it('olib ketish manzili yo‘q — olib ketish qatori yo‘q', () => {
    expect(deliveryRows({ ...delivery, pickupAddress: null }).map((row) => row.key)).toEqual([
      'tashkentCity',
      'tashkentRegion',
      'otherRegions',
    ]);
  });

  // API `deliveryFeeFor` (apps/api/src/orders/order-pricing.ts) bilan bir xil: subtotal >= freeFrom → 0
  it('freeFrom 0 — checkout har qanday buyurtmani bepul yetkazadi: hamma hudud 0 (narxi yo‘q hudud ham)', () => {
    expect(deliveryRows({ ...delivery, freeFrom: 0 })).toEqual([
      { key: 'tashkentCity', price: 0 },
      { key: 'tashkentRegion', price: 0 },
      { key: 'otherRegions', price: 0 },
      { key: 'pickup', price: 0, note: 'Toshkent, Chilonzor tumani' },
    ]);
  });

  it('freeFrom yo‘q yoki 0 dan katta — hudud narxlari o‘zgarmaydi (chegara ostida eslatma bilan)', () => {
    const prices = (freeFrom: number | null) => deliveryRows({ ...delivery, freeFrom }).map((row) => row.price);
    expect(prices(null)).toEqual([30_000, 45_000, null, 0]);
    expect(prices(1)).toEqual([30_000, 45_000, null, 0]);
  });

  it('sozlama umuman to‘ldirilmagan — bo‘sh (jadval chiqmaydi)', () => {
    expect(
      deliveryRows({
        tashkentCity: null,
        tashkentRegion: null,
        otherRegions: null,
        freeFrom: null,
        pickupAddress: null,
      }),
    ).toEqual([]);
  });
});

describe('mapLinks — TC2: xarita va «Xaritada ochish»', () => {
  it('manzil kodlanadi; vidjet faqat manzil qidiradi (ol=geo), tili sahifa tili', () => {
    const links = mapLinks(' Toshkent, Bunyodkor koʻchasi 1 & 2 ', 'ru');
    const query = encodeURIComponent('Toshkent, Bunyodkor koʻchasi 1 & 2');
    expect(links.embed).toBe(`https://yandex.uz/map-widget/v1/?text=${query}&z=16&ol=geo&lang=ru_RU`);
    expect(links.yandex).toBe(`https://yandex.uz/maps/?text=${query}`);
    expect(links.google).toBe(`https://www.google.com/maps/search/?api=1&query=${query}`);
    expect(new URL(links.embed).searchParams.get('text')).toBe('Toshkent, Bunyodkor koʻchasi 1 & 2');
    expect(mapLinks('Toshkent', 'uz').embed).toContain('lang=uz_UZ');
  });
});
