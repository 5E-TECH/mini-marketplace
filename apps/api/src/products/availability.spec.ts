import { availabilityOf, discountPercent } from './availability.js';

describe('mavjudlik', () => {
  it.each([
    [{ stock: 20, isMadeToOrder: false }, 'IN_STOCK', 'Bor', true, 20],
    [{ stock: 6, isMadeToOrder: false }, 'IN_STOCK', 'Bor', true, 6],
    [{ stock: 5, isMadeToOrder: false }, 'LOW_STOCK', 'Kam qoldi', true, 5],
    [{ stock: 1, isMadeToOrder: true }, 'LOW_STOCK', 'Kam qoldi', true, 99], // buyurtma asosida — qoldiqdan ko'p ham
    [{ stock: 0, isMadeToOrder: false }, 'OUT_OF_STOCK', 'Tugagan', false, 0],
    [{ stock: 0, isMadeToOrder: true }, 'MADE_TO_ORDER', 'Buyurtma asosida', true, 99],
    [{ stock: 500, isMadeToOrder: false }, 'IN_STOCK', 'Bor', true, 99],
  ])('%o → %s', (product, code, label, canOrder, maxQuantity) => {
    expect(availabilityOf(product)).toEqual({ code, label, canOrder, maxQuantity });
  });

  it('ruscha nomlar', () => {
    expect(availabilityOf({ stock: 0, isMadeToOrder: false }, 'ru').label).toBe('Нет в наличии');
    expect(availabilityOf({ stock: 0, isMadeToOrder: true }, 'ru').label).toBe('Под заказ');
  });
});

describe('chegirma foizi', () => {
  it.each([
    [239_000, 191_000, 20],
    [239_000, 189_000, 21],
    [100_000, null, null],
    [100_000, 100_000, null],
    [0, 0, null],
  ])('%i → %s = %s%%', (price, sale, percent) => {
    expect(discountPercent(price, sale)).toBe(percent);
  });
});
