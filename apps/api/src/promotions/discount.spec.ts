import { fromTashkentTime } from '../common/time.js';
import { bestSale, type EnginePromotion, promotionBadge, salePriceFor, statusAt } from './discount.js';

describe('chegirmali narx', () => {
  it.each([
    // [narx, tur, qiymat, yaxlitlash, natija]
    [239_000, 'PERCENT', 20, 1_000, 191_000], // TC1: 191 200 → «1 000 so'mgacha» → 191 000
    [239_000, 'PERCENT', 20, 1, 191_200], // TC1: yaxlitlamasdan
    [239_000, 'PERCENT', 20, 10_000, 190_000],
    [239_000, 'AMOUNT', 50_000, 1_000, 189_000], // TC2
    [239_000, 'FIXED_PRICE', 189_000, 1, 189_000], // TC3
    [199_000, 'PERCENT', 20, 1_000, 159_000],
  ] as const)('%i, %s %i (yaxlitlash %i) → %i', (price, type, value, rounding, expected) => {
    expect(salePriceFor(price, { type, value, rounding })).toBe(expected);
  });

  it('chegirma bo‘lmasa — null (yangi narx eskisidan katta, summa narxdan katta, natija 0)', () => {
    expect(salePriceFor(150_000, { type: 'FIXED_PRICE', value: 189_000, rounding: 1 })).toBeNull();
    expect(salePriceFor(40_000, { type: 'AMOUNT', value: 50_000, rounding: 1_000 })).toBeNull();
    expect(salePriceFor(1_400, { type: 'PERCENT', value: 10, rounding: 10_000 })).toBeNull();
    expect(salePriceFor(0, { type: 'PERCENT', value: 10, rounding: 1 })).toBeNull();
  });
});

const promo = (id: number, over: Partial<EnginePromotion>): EnginePromotion => ({
  id,
  type: 'PERCENT',
  value: 10,
  rounding: 1_000,
  scope: 'ALL',
  productIds: new Set(),
  categoryIds: new Set(),
  endsAt: new Date('2026-12-31T18:59:00Z'),
  ...over,
});
const product = { id: 1, price: 239_000, categoryId: 11, parentCategoryId: 1 };

describe('eng katta chegirma (to‘qnashuv)', () => {
  it('TC5: −20% va −15% → −20%, chegirmalar qo‘shilmaydi', () => {
    const best = bestSale(product, [promo(1, { value: 15 }), promo(2, { value: 20 })]);
    expect(best).toMatchObject({ salePrice: 191_000, promotion: { id: 2 } });
  });

  it('har xil tur: eng past narx yutadi', () => {
    const best = bestSale(product, [promo(1, { value: 20 }), promo(2, { type: 'AMOUNT', value: 60_000 }), promo(3, { type: 'FIXED_PRICE', value: 200_000, rounding: 1 })]);
    expect(best).toMatchObject({ salePrice: 179_000, promotion: { id: 2 } });
  });

  it('teng chegirma — avval yaratilgani', () => {
    expect(bestSale(product, [promo(5, { value: 20 }), promo(3, { value: 20 })])?.promotion.id).toBe(3);
  });

  it('TC6: kategoriya qamrovi — ota kategoriyaga e‘lon qilingani bolalariga ham, boshqa kategoriyaga tegmaydi', () => {
    const parentPromo = promo(1, { scope: 'CATEGORIES', categoryIds: new Set([1]) });
    expect(bestSale(product, [parentPromo])).not.toBeNull();
    expect(bestSale({ ...product, categoryId: 21, parentCategoryId: 2 }, [parentPromo])).toBeNull();
    expect(bestSale({ ...product, categoryId: null, parentCategoryId: null }, [parentPromo])).toBeNull();
  });

  it('mahsulot qamrovi — faqat tanlanganlar', () => {
    const chosen = promo(1, { scope: 'PRODUCTS', productIds: new Set([1]) });
    expect(bestSale(product, [chosen])).not.toBeNull();
    expect(bestSale({ ...product, id: 2 }, [chosen])).toBeNull();
  });
});

describe('holat va belgi', () => {
  it('C: Toshkent yarim tuni — bir kun adashmaydi', () => {
    const startsAt = fromTashkentTime('2026-12-20T00:00');
    const endsAt = fromTashkentTime('2026-12-31T23:59');
    expect(statusAt(startsAt, endsAt, new Date('2026-12-19T18:59:59Z'))).toBe('SCHEDULED'); // 19-dekabr 23:59:59 Toshkent
    expect(statusAt(startsAt, endsAt, new Date('2026-12-19T19:00:00Z'))).toBe('ACTIVE'); // 20-dekabr 00:00 Toshkent
    expect(statusAt(startsAt, endsAt, new Date('2026-12-31T18:58:59Z'))).toBe('ACTIVE');
    expect(statusAt(startsAt, endsAt, new Date('2026-12-31T18:59:00Z'))).toBe('ENDED');
  });

  it('belgilar', () => {
    expect(promotionBadge({ type: 'PERCENT', value: 20 })).toBe('−20%');
    expect(promotionBadge({ type: 'AMOUNT', value: 50_000 })).toBe("−50 000 so'm");
    expect(promotionBadge({ type: 'AMOUNT', value: 50_000 }, 'ru')).toBe('−50 000 сум');
    expect(promotionBadge({ type: 'FIXED_PRICE', value: 189_000 })).toBe('Maxsus narx');
  });
});
