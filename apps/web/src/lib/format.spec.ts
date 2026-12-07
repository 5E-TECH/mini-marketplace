import { formatDiscount, formatNumber, formatPrice } from './format';

/** Testda bo'linmaydigan bo'sh joyni oddiy bo'sh joy bilan solishtirish uchun */
const plain = (value: string) => value.replace(/ /g, ' ');

describe('formatPrice', () => {
  it('TC5: 1250000 → «1 250 000 soʻm», ruscha «1 250 000 сум»', () => {
    expect(plain(formatPrice(1_250_000, 'uz'))).toBe('1 250 000 soʻm');
    expect(plain(formatPrice(1_250_000, 'ru'))).toBe('1 250 000 сум');
  });

  it("raqam guruhlari bo'linmaydigan bo'sh joy bilan — narx ikki qatorga bo'linmaydi", () => {
    expect(formatPrice(189_000, 'uz')).toBe('189 000 soʻm');
  });

  it('kichik va katta sonlar, kasr yaxlitlanadi', () => {
    expect(formatNumber(0)).toBe('0');
    expect(formatNumber(999)).toBe('999');
    expect(plain(formatNumber(1000))).toBe('1 000');
    expect(plain(formatNumber(12_345_678))).toBe('12 345 678');
    expect(plain(formatNumber(1999.6))).toBe('2 000');
    expect(plain(formatNumber(-15000))).toBe('-15 000');
  });
});

describe('formatDiscount', () => {
  it('minus belgisi bilan (tire emas)', () => {
    expect(formatDiscount(20)).toBe('−20%');
    expect(formatDiscount(14.6)).toBe('−15%');
  });
});
