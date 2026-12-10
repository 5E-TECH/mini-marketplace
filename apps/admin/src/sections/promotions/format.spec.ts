import { describe, expect, it } from 'vitest';
import type { PromotionDetails } from '@/api/promotions';
import {
  discountBadge,
  formatDateTime,
  formatDuration,
  formatPeriod,
  isTashkentTime,
  salePriceFor,
  tashkentNow,
  tashkentToMs,
} from './format';
import {
  changedFields,
  emptyValues,
  endsAtError,
  isDirty,
  previewInput,
  scopeError,
  toInput,
  valueError,
  valuesFromPromotion,
} from './form-model';
import { parseCopyId, parseStatus } from './paths';

const NOW = Date.UTC(2026, 11, 8, 9, 30); // Toshkentda 8-dekabr 14:30

describe('Toshkent vaqti (brauzer mintaqasiga bog‘liq emas)', () => {
  it('«devordagi soat» ↔ UTC: doimiy +05:00', () => {
    expect(tashkentToMs('2026-12-31T23:59')).toBe(Date.UTC(2026, 11, 31, 18, 59));
    expect(tashkentToMs('2026-01-01T00:00')).toBe(Date.UTC(2025, 11, 31, 19, 0));
    expect(tashkentNow(NOW)).toBe('2026-12-08T14:30');
    expect(tashkentNow(Date.UTC(2026, 11, 31, 19, 1))).toBe('2027-01-01T00:01');
  });

  it('mavjud bo‘lmagan sana va noto‘g‘ri ko‘rinish rad etiladi', () => {
    expect(isTashkentTime('2026-02-30T10:00')).toBe(false);
    expect(isTashkentTime('2026-12-01T24:00')).toBe(false);
    expect(isTashkentTime('2026-12-01 10:00')).toBe(false);
    expect(isTashkentTime('')).toBe(false);
    expect(isTashkentTime('2028-02-29T10:00')).toBe(true);
  });

  it('muddat: bir oy, ikki oy, boshqa yil', () => {
    expect(formatPeriod('2026-11-01T00:00', '2026-11-30T23:59', NOW)).toBe('1–30-noyabr');
    expect(formatPeriod('2026-11-27T00:00', '2026-12-05T23:59', NOW)).toBe('27-noyabr – 5-dekabr');
    expect(formatPeriod('2026-12-28T00:00', '2027-01-05T23:59', NOW)).toBe('28-dekabr 2026 – 5-yanvar 2027');
    expect(formatPeriod('2025-08-01T00:00', '2025-08-31T23:59', NOW)).toBe('1–31-avgust 2025');
    expect(formatPeriod('2026-12-10T00:00', '2026-12-10T23:59', NOW)).toBe('10-dekabr');
    expect(formatDateTime('2026-11-27T09:05')).toBe('27-noyabr 2026, 09:05');
  });

  it('qolgan vaqt', () => {
    expect(formatDuration((2 * 24 + 14) * 3_600_000 + 5 * 60_000)).toBe('2 kun 14 soat');
    expect(formatDuration(3 * 24 * 3_600_000)).toBe('3 kun');
    expect(formatDuration(5 * 3_600_000 + 20 * 60_000)).toBe('5 soat 20 daqiqa');
    expect(formatDuration(12 * 60_000 + 30_000)).toBe('12 daqiqa');
    expect(formatDuration(20_000)).toBe('1 daqiqadan kam');
    expect(formatDuration(-5)).toBe('1 daqiqadan kam');
  });
});

describe('chegirma (API discount.ts bilan bir xil)', () => {
  it('foiz, summa, yangi narx va yaxlitlash (TC2)', () => {
    expect(salePriceFor(239_000, 'PERCENT', 20, 1_000)).toBe(191_000);
    expect(salePriceFor(239_000, 'PERCENT', 20, 1)).toBe(191_200);
    expect(salePriceFor(239_000, 'PERCENT', 20, 10_000)).toBe(190_000);
    expect(salePriceFor(459_000, 'AMOUNT', 100_000, 1_000)).toBe(359_000);
    expect(salePriceFor(459_000, 'FIXED_PRICE', 349_000, 1_000)).toBe(349_000);
    // narxdan katta yoki teng — chegirma yo'q
    expect(salePriceFor(90_000, 'AMOUNT', 100_000, 1_000)).toBeNull();
    expect(salePriceFor(300_000, 'FIXED_PRICE', 349_000, 1_000)).toBeNull();
  });

  it('belgi: «−20%», «−25 000 soʻm», «Maxsus narx»', () => {
    expect(discountBadge('PERCENT', 20)).toBe('−20%');
    expect(discountBadge('AMOUNT', 25_000).replace(/\s/g, ' ')).toBe('−25 000 soʻm');
    expect(discountBadge('FIXED_PRICE', 349_000)).toBe('Maxsus narx');
  });
});

describe('forma modeli', () => {
  it('C: foiz 0 yoki 100, bo‘sh, kasr → xabar; summa > 0', () => {
    expect(valueError('PERCENT', 0)).toBe('Foiz 1 dan 99 gacha boʻlishi kerak');
    expect(valueError('PERCENT', 100)).toBe('Foiz 1 dan 99 gacha boʻlishi kerak');
    expect(valueError('PERCENT', 99)).toBeNull();
    expect(valueError('PERCENT', null)).toBe('Chegirmani kiriting');
    expect(valueError('FIXED_PRICE', null)).toBe('Yangi narxni kiriting');
    expect(valueError('AMOUNT', 0)).toBe('0 dan katta boʻlishi kerak');
    expect(valueError('AMOUNT', 2.5)).toBe('Butun son kiriting');
    expect(valueError('AMOUNT', 50_000)).toBeNull();
  });

  it('C: mahsulotsiz / kategoriyasiz → xabar; tugash < boshlanish → xabar', () => {
    expect(scopeError({ scope: 'PRODUCTS', productIds: [], categoryIds: [1] })?.message).toBe(
      'Kamida bitta mahsulot tanlang',
    );
    expect(scopeError({ scope: 'CATEGORIES', productIds: [1], categoryIds: [] })?.field).toBe('categoryIds');
    expect(scopeError({ scope: 'ALL', productIds: [], categoryIds: [] })).toBeNull();
    expect(endsAtError('2026-12-10T00:00', '2026-12-09T23:59')).toBe('Tugash vaqti boshlanishdan keyin boʻlishi kerak');
    expect(endsAtError('2026-12-10T00:00', '2026-12-10T00:00')).not.toBeNull();
    expect(endsAtError('2026-12-10T00:00', '2026-12-10T00:01')).toBeNull();
  });

  it('so‘rov: faqat qamrovga tegishli ro‘yxat, bo‘sh matn → null', () => {
    const values = {
      ...emptyValues([3, 4]),
      nameUz: '  Qora juma ',
      descriptionUz: '   ',
      value: 25,
      categoryIds: [7],
      startsAt: '2026-12-10T00:00',
      endsAt: '2026-12-12T23:59',
    };
    expect(toInput(values)).toEqual({
      nameUz: 'Qora juma',
      nameRu: null,
      descriptionUz: null,
      descriptionRu: null,
      type: 'PERCENT',
      value: 25,
      rounding: 1_000,
      scope: 'PRODUCTS',
      productIds: [3, 4],
      startsAt: '2026-12-10T00:00',
      endsAt: '2026-12-12T23:59',
      showTimer: true,
      showOnHome: true,
    });
    expect(toInput({ ...values, scope: 'ALL' })).not.toHaveProperty('productIds');
  });

  it('oldindan ko‘rish: forma yetarli bo‘lgandagina; sanalar to‘g‘ri bo‘lsa — ular bilan', () => {
    const base = { ...emptyValues([1]), value: 20 };
    expect(previewInput({ ...base, value: null })).toBeNull();
    expect(previewInput({ ...base, productIds: [] })).toBeNull();
    expect(previewInput(base)).toEqual({
      type: 'PERCENT',
      value: 20,
      rounding: 1_000,
      scope: 'PRODUCTS',
      productIds: [1],
    });
    expect(previewInput({ ...base, startsAt: '2026-12-10T00:00', endsAt: '2026-12-11T00:00' }, 7)).toMatchObject({
      startsAt: '2026-12-10T00:00',
      endsAt: '2026-12-11T00:00',
      excludePromotionId: 7,
    });
    // tugash boshlanishdan oldin — sanasiz (to'qnashuv barcha faol/rejalashtirilganlar bilan)
    expect(previewInput({ ...base, startsAt: '2026-12-10T00:00', endsAt: '2026-12-09T00:00' })).not.toHaveProperty(
      'startsAt',
    );
  });

  it('tahrirlash: faqat o‘zgargan maydonlar; qamrov o‘zgarsa — yangi ro‘yxat bilan', () => {
    const promotion = {
      id: 5,
      nameUz: 'Kuzgi aksiya',
      nameRu: null,
      descriptionUz: null,
      descriptionRu: null,
      type: 'PERCENT',
      value: 20,
      rounding: 1_000,
      scope: 'PRODUCTS',
      productIds: [1, 2],
      categoryIds: [],
      startsAtLocal: '2026-12-01T00:00',
      endsAtLocal: '2026-12-31T23:59',
      showTimer: true,
      showOnHome: true,
    } as unknown as PromotionDetails;
    const initial = valuesFromPromotion(promotion);
    expect(changedFields(initial, initial)).toEqual({});
    expect(isDirty(initial, { ...initial, productIds: [2, 1] })).toBe(false);
    expect(changedFields(initial, { ...initial, value: 25, endsAt: '2027-01-05T23:59' })).toEqual({
      value: 25,
      endsAt: '2027-01-05T23:59',
    });
    expect(changedFields(initial, { ...initial, scope: 'CATEGORIES', categoryIds: [6] })).toEqual({
      scope: 'CATEGORIES',
      categoryIds: [6],
    });
    expect(changedFields(initial, { ...initial, productIds: [1, 2, 3] })).toEqual({ productIds: [1, 2, 3] });
  });

  it('TC8: nusxa — sanalar bo‘sh, nomiga «(nusxa)», qamrov saqlanadi', () => {
    const copy = valuesFromPromotion(
      {
        nameUz: 'Kuzgi aksiya',
        nameRu: 'Осенняя',
        descriptionUz: null,
        descriptionRu: null,
        type: 'AMOUNT',
        value: 50_000,
        rounding: 1,
        scope: 'CATEGORIES',
        productIds: [],
        categoryIds: [1],
        startsAtLocal: '2026-12-01T00:00',
        endsAtLocal: '2026-12-31T23:59',
        showTimer: false,
        showOnHome: true,
      } as unknown as PromotionDetails,
      { copy: true },
    );
    expect(copy).toMatchObject({
      nameUz: 'Kuzgi aksiya (nusxa)',
      nameRu: 'Осенняя',
      type: 'AMOUNT',
      value: 50_000,
      rounding: 1,
      scope: 'CATEGORIES',
      categoryIds: [1],
      startsAt: '',
      endsAt: '',
      showTimer: false,
    });
  });

  it('manzil parametrlari', () => {
    expect(parseStatus(new URLSearchParams('status=ACTIVE'))).toBe('ACTIVE');
    expect(parseStatus(new URLSearchParams('status=active'))).toBeUndefined();
    expect(parseCopyId(new URLSearchParams('copy=12'))).toBe(12);
    expect(parseCopyId(new URLSearchParams('copy=0'))).toBeNull();
    expect(parseCopyId(new URLSearchParams('copy=abc'))).toBeNull();
  });
});
