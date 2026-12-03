import { salePriceFor } from './discount.js';

describe('chegirmali narx', () => {
  it.each([
    // [narx, tur, qiymat, yaxlitlash, natija]
    [239_000, 'PERCENT', 20, 1_000, 191_000],
    [239_000, 'PERCENT', 20, 1, 191_200],
    [239_000, 'PERCENT', 20, 10_000, 190_000],
    [239_000, 'AMOUNT', 50_000, 1_000, 189_000],
    [239_000, 'FIXED_PRICE', 189_000, 1, 189_000],
    [199_000, 'PERCENT', 20, 1_000, 159_000],
  ] as const)('%i, %s %i (yaxlitlash %i) → %i', (price, type, value, rounding, expected) => {
    expect(salePriceFor(price, { type, value, rounding })).toBe(expected);
  });

  it('chegirma bo‘lmasa — null', () => {
    expect(salePriceFor(150_000, { type: 'FIXED_PRICE', value: 189_000, rounding: 1 })).toBeNull();
    expect(salePriceFor(40_000, { type: 'AMOUNT', value: 50_000, rounding: 1_000 })).toBeNull();
    expect(salePriceFor(1_400, { type: 'PERCENT', value: 10, rounding: 10_000 })).toBeNull();
    expect(salePriceFor(0, { type: 'PERCENT', value: 10, rounding: 1 })).toBeNull();
  });
});
