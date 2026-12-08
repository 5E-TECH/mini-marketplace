import { act, renderHook } from '@testing-library/react';
import {
  addToCart,
  CART_MAX_ITEMS,
  CART_STORAGE_KEY,
  cartCount,
  clearCart,
  formatCartCount,
  getCart,
  parseCart,
  removeCartItems,
  removeFromCart,
  setCartQuantity,
  updateCartItems,
  useCartCount,
} from './store';

beforeEach(() => {
  window.localStorage.clear();
});

describe('savat (localStorage)', () => {
  it("TC3: ikki mahsulot → soni 2, sahifa yangilangandan keyin ham (localStorage'dan o'qiladi)", () => {
    addToCart(1);
    addToCart(2);
    expect(cartCount(getCart())).toBe(2);

    // «Yangilash»: xotiradagi nusxa emas, saqlangan matn o'qiladi
    const saved = window.localStorage.getItem(CART_STORAGE_KEY);
    expect(cartCount(parseCart(saved))).toBe(2);
  });

  it("bir mahsulot qayta qo'shilsa — miqdori oshadi, 99 dan oshmaydi", () => {
    addToCart(7, 2, 150_000);
    addToCart(7, 3);
    expect(getCart()).toEqual([{ productId: 7, quantity: 5, price: 150_000 }]);
    addToCart(7, 500);
    expect(getCart()[0]?.quantity).toBe(99);
  });

  it("miqdorni o'zgartirish, olib tashlash va tozalash", () => {
    addToCart(1, 2);
    addToCart(2, 1);
    setCartQuantity(1, 4);
    expect(cartCount(getCart())).toBe(5);
    setCartQuantity(2, 0);
    expect(getCart().map((item) => item.productId)).toEqual([1]);
    removeFromCart(1);
    expect(getCart()).toEqual([]);
    addToCart(3);
    clearCart();
    expect(window.localStorage.getItem(CART_STORAGE_KEY)).toBeNull();
  });

  it("buzilgan yoki begona qiymat — bo'sh savat, noto'g'ri qatorlar tashlab yuboriladi", () => {
    expect(parseCart('{buzilgan')).toEqual([]);
    expect(parseCart('[1,2]')).toEqual([]);
    expect(parseCart('null')).toEqual([]);
    expect(
      parseCart(
        JSON.stringify({
          items: [
            { productId: 1, quantity: 2 },
            { productId: 1, quantity: 5 },
            { productId: -3, quantity: 1 },
            { productId: 4, quantity: 0 },
            { productId: 5, quantity: 1.5 },
            { productId: 6, quantity: 300, price: -1 },
            null,
          ],
        }),
      ),
    ).toEqual([
      { productId: 1, quantity: 2 },
      { productId: 6, quantity: 99 },
    ]);
  });

  it(`ko'pi bilan ${CART_MAX_ITEMS} xil mahsulot (API cheklovi)`, () => {
    for (let id = 1; id <= CART_MAX_ITEMS + 5; id++) addToCart(id);
    expect(getCart()).toHaveLength(CART_MAX_ITEMS);
  });

  it("o'zgarmagan savat uchun bir xil massiv qaytadi (qayta chizish bo'lmaydi)", () => {
    addToCart(1);
    expect(getCart()).toBe(getCart());
  });

  it('C: savatda 120 ta → «99+»', () => {
    expect(formatCartCount(120)).toBe('99+');
    expect(formatCartCount(99)).toBe('99');
    expect(formatCartCount(2)).toBe('2');
  });

  it("useCartCount qo'shilganda va boshqa oynadagi o'zgarishda yangilanadi", () => {
    const { result } = renderHook(() => useCartCount());
    expect(result.current).toBe(0);

    act(() => addToCart(1, 2));
    expect(result.current).toBe(2);

    // Boshqa oyna: localStorage o'zgaradi va `storage` hodisasi keladi
    act(() => {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({ items: [{ productId: 9, quantity: 120 }] }));
      window.dispatchEvent(new StorageEvent('storage', { key: CART_STORAGE_KEY }));
    });
    expect(result.current).toBe(99);
  });
});

describe('savat: mahsulot nusxasi va server narxi (FE-10)', () => {
  it("qo'shilganda nom, slug, rasm va chegirmasiz narx saqlanadi; noto'g'ri qiymatlar tashlab yuboriladi", () => {
    addToCart(1, 1, 189_000, {
      name: '  Futbolka  ',
      slug: 'paxta-futbolka',
      image: '/media/1.webp',
      basePrice: 239_000,
    });
    expect(getCart()).toEqual([
      {
        productId: 1,
        quantity: 1,
        price: 189_000,
        name: 'Futbolka',
        slug: 'paxta-futbolka',
        image: '/media/1.webp',
        basePrice: 239_000,
      },
    ]);
    addToCart(2, 1, undefined, { name: '', slug: 'Yomon Slug', image: 'javascript:alert(1)', basePrice: -5 });
    expect(getCart()[1]).toEqual({ productId: 2, quantity: 1 });

    const saved = JSON.stringify({
      items: [
        { productId: 3, quantity: 1, name: 'x'.repeat(400), image: 'data:image/png;base64,AAAA', slug: 'ok-slug' },
      ],
    });
    expect(parseCart(saved)).toEqual([{ productId: 3, quantity: 1, name: 'x'.repeat(300), slug: 'ok-slug' }]);
  });

  it("updateCartItems — narx, nom va miqdor yangilanadi; o'zgarish bo'lmasa saqlanmaydi", () => {
    addToCart(1, 3, 189_000, { name: 'Eski nom' });
    addToCart(2, 1, 279_000);
    const before = getCart();
    updateCartItems([{ productId: 1, price: 189_000, name: 'Eski nom' }]);
    expect(getCart()).toBe(before);

    updateCartItems([
      { productId: 1, price: 199_000, basePrice: 239_000, name: 'Yangi nom', quantity: 2 },
      { productId: 99, price: 1 },
    ]);
    expect(getCart()).toEqual([
      { productId: 1, quantity: 2, price: 199_000, basePrice: 239_000, name: 'Yangi nom' },
      { productId: 2, quantity: 1, price: 279_000 },
    ]);
  });

  it('removeCartItems — faqat berilganlari olib tashlanadi', () => {
    addToCart(1);
    addToCart(2);
    addToCart(3);
    removeCartItems([1, 3, 42]);
    expect(getCart().map((item) => item.productId)).toEqual([2]);
  });
});
