import { deliveryFeeFor, priceCart, type PricingProduct } from './order-pricing.js';

const product = (id: number, over: Partial<PricingProduct> = {}): PricingProduct => ({
  id,
  slug: `p-${id}`,
  sku: `NF-${id}`,
  nameUz: `Mahsulot ${id}`,
  nameRu: null,
  price: 100_000,
  salePrice: null,
  activePromotionId: null,
  stock: 10,
  isMadeToOrder: false,
  published: true,
  ...over,
});
const settings = { tashkentCity: 30_000, tashkentRegion: 45_000, otherRegions: null, freeFrom: 500_000 };
const pickup = { method: 'PICKUP' as const, zone: 'TASHKENT_CITY' as const, settings };

describe('savat narxi', () => {
  it('FE-10 TC1: 2 mahsulot → 568 000, chegirma −100 000, jami 468 000', () => {
    const products = new Map([
      [1, product(1, { price: 329_000, salePrice: 279_000, activePromotionId: 7 })],
      [2, product(2, { price: 239_000, salePrice: 189_000, activePromotionId: 7 })],
    ]);
    const result = priceCart([{ productId: 1, quantity: 1 }, { productId: 2, quantity: 1 }], products, pickup);
    expect(result).toMatchObject({ itemsTotal: 568_000, discount: 100_000, subtotal: 468_000, deliveryFee: 0, total: 468_000, problems: [] });
    expect(result.lines.map((line) => line.promotionId)).toEqual([7, 7]);
  });

  it('TC2: mijoz yuborgan narx hisobga olinmaydi, faqat «narx o‘zgardi» xabari', () => {
    const result = priceCart([{ productId: 1, quantity: 2, price: 1 }], new Map([[1, product(1)]]), pickup);
    expect(result.lines[0]).toMatchObject({ unitPrice: 100_000, lineTotal: 200_000 });
    expect(result.priceChanges).toEqual([{ productId: 1, name: 'Mahsulot 1', was: 1, now: 100_000 }]);
  });

  it('bir mahsulot ikki marta — miqdorlar qo‘shiladi', () => {
    const result = priceCart([{ productId: 1, quantity: 1 }, { productId: 1, quantity: 2 }], new Map([[1, product(1)]]), pickup);
    expect(result.lines).toHaveLength(1);
    expect(result.lines[0].quantity).toBe(3);
  });

  it('C: qoldiqdan ko‘p, sotuvda yo‘q yoki topilmagan → muammo ro‘yxati, qolgani hisoblanadi', () => {
    const products = new Map([
      [1, product(1, { stock: 2 })],
      [2, product(2, { published: false })],
      [3, product(3, { stock: 0, isMadeToOrder: true })],
    ]);
    const result = priceCart(
      [{ productId: 1, quantity: 3 }, { productId: 2, quantity: 1 }, { productId: 3, quantity: 5 }, { productId: 9, quantity: 1 }],
      products,
      pickup,
    );
    expect(result.problems.map((problem) => [problem.productId, problem.code, problem.available])).toEqual([
      [1, 'INSUFFICIENT_STOCK', 2],
      [2, 'UNAVAILABLE', undefined],
      [9, 'UNAVAILABLE', undefined],
    ]);
    expect(result.lines.map((line) => line.productId)).toEqual([3]); // buyurtma asosida — qoldiqsiz ham
  });
});

describe('yetkazish narxi', () => {
  it.each([
    ['PICKUP', 'TASHKENT_CITY', 100_000, 0],
    ['COURIER', 'TASHKENT_CITY', 100_000, 30_000],
    ['COURIER', 'TASHKENT_REGION', 100_000, 45_000],
    ['COURIER', 'OTHER', 100_000, null],
    ['COURIER', 'TASHKENT_CITY', 500_000, 0],
    [null, 'TASHKENT_CITY', 100_000, null],
  ] as const)('%s, %s, %i → %s', (method, zone, subtotal, fee) => {
    expect(deliveryFeeFor(method, zone, subtotal, settings)).toBe(fee);
  });

  it('narx kelishilmagan bo‘lsa — izoh, jami faqat mahsulotlar', () => {
    const result = priceCart([{ productId: 1, quantity: 1 }], new Map([[1, product(1)]]), { method: null, zone: 'TASHKENT_CITY', settings }, 'ru');
    expect(result).toMatchObject({ deliveryFee: null, deliveryNote: 'Стоимость доставки сообщит менеджер', total: 100_000 });
  });
});
