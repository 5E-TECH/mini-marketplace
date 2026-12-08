import type { DeliveryPrices } from '@/lib/api/types';
import { ATTRIBUTION_TTL_MS, captureAttribution, readAttribution, resetAttributionMemory } from './attribution';
import type { CreateOrderBody } from '@/lib/api/orders';
import {
  clearCheckout,
  EMPTY_DRAFT,
  idempotencyKeyFor,
  loadCheckout,
  orderFingerprint,
  saveCheckoutDraft,
} from './checkout';
import { cartTotals, deliveryFee, discountPercent } from './pricing';
import { cartThumbnail } from './thumbnail';

const settings: DeliveryPrices = {
  tashkentCity: 30_000,
  tashkentRegion: 45_000,
  otherRegions: null,
  freeFrom: 500_000,
  pickupAddress: null,
};

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  resetAttributionMemory();
  clearCheckout();
});

describe('narx hisobi (API order-pricing bilan bir xil)', () => {
  it('yetkazish: olib ketish — 0, kuryer — hudud narxi, chegaradan yuqori — bepul, narxi yo‘q — null', () => {
    expect(deliveryFee('PICKUP', 'OTHER', 10, settings)).toBe(0);
    expect(deliveryFee('COURIER', 'TASHKENT_CITY', 468_000, settings)).toBe(30_000);
    expect(deliveryFee('COURIER', 'TASHKENT_REGION', 468_000, settings)).toBe(45_000);
    expect(deliveryFee('COURIER', 'OTHER', 468_000, settings)).toBeNull();
    expect(deliveryFee('COURIER', 'OTHER', 500_000, settings)).toBe(0);
    expect(deliveryFee(null, 'TASHKENT_CITY', 1, settings)).toBeNull();
  });

  it('TC1: 189 000 (239 000) + 279 000 (329 000) → 568 000, −100 000, 468 000', () => {
    const items = [
      { quantity: 1, unitPrice: 189_000, basePrice: 239_000 },
      { quantity: 1, unitPrice: 279_000, basePrice: 329_000 },
    ];
    expect(cartTotals(items, 'PICKUP', 'TASHKENT_CITY', settings)).toEqual({
      count: 2,
      itemsTotal: 568_000,
      discount: 100_000,
      subtotal: 468_000,
      deliveryFee: 0,
      total: 468_000,
    });
    expect(cartTotals(items, 'COURIER', 'TASHKENT_CITY', settings).total).toBe(498_000);
    expect(cartTotals(items, 'COURIER', 'OTHER', settings)).toMatchObject({ deliveryFee: null, total: 468_000 });
  });

  it('chegirma foizi; buzilgan eski narx manfiy chegirma bermaydi', () => {
    expect(discountPercent(239_000, 189_000)).toBe(21);
    expect(discountPercent(100, 100)).toBeNull();
    expect(cartTotals([{ quantity: 1, unitPrice: 200, basePrice: 100 }], 'PICKUP', 'OTHER', settings).discount).toBe(0);
  });
});

describe('UTM va fbclid (buyurtmaga)', () => {
  it('reklamadan kelgan sahifa: utm, fbclid, kirish sahifasi va tashqi referrer', () => {
    captureAttribution(
      'https://nafis.uz/uz/product/a?color=red&utm_source=facebook&utm_medium=cpc&fbclid=XYZ',
      'https://l.facebook.com/l.php',
    );
    // Keyingi sahifalar (UTM siz) oxirgi reklamani o'chirmaydi
    captureAttribution('https://nafis.uz/uz/cart', 'https://nafis.uz/uz/product/a');
    expect(readAttribution()).toEqual({
      utm: { source: 'facebook', medium: 'cpc' },
      fbclid: 'XYZ',
      landingPath: '/uz/product/a?color=red',
      referrer: 'https://l.facebook.com/l.php',
    });
  });

  it('7 kundan eski reklama yuborilmaydi — faqat sessiyaning kirish sahifasi', () => {
    captureAttribution('https://nafis.uz/uz?utm_source=ig', '');
    const later = Date.now() + ATTRIBUTION_TTL_MS + 1;
    expect(readAttribution(later)).toEqual({ landingPath: '/uz' });
  });

  it("boshqaruv belgilari tozalanadi, uzun qiymat qisqartiriladi, buzilgan xotira — bo'sh", () => {
    captureAttribution(
      `https://nafis.uz/uz?utm_campaign=${encodeURIComponent('kuz\n\u0007aksiya')}&utm_term=${'x'.repeat(300)}`,
    );
    const { utm } = readAttribution();
    expect(utm?.campaign).toBe('kuzaksiya');
    expect(utm?.term).toHaveLength(255);

    window.localStorage.setItem('nafis:attribution:v1', '{buzilgan');
    window.sessionStorage.setItem('nafis:landing:v1', 'null');
    resetAttributionMemory();
    expect(readAttribution()).toEqual({});
  });
});

describe('buyurtma urinishi (sessionStorage)', () => {
  it('kalit va forma saqlanadi; tozalangach — yangi kalit, bo‘sh forma', () => {
    const first = loadCheckout();
    expect(first.attemptKey).toMatch(/^[A-Za-z0-9_-]{8,100}$/);
    expect(first.draft).toEqual(EMPTY_DRAFT);
    saveCheckoutDraft({ ...EMPTY_DRAFT, name: 'Ali', phone: '90a1234567', method: 'PICKUP' });
    expect(loadCheckout()).toEqual({
      attemptKey: first.attemptKey,
      draft: { ...EMPTY_DRAFT, name: 'Ali', phone: '901234567', method: 'PICKUP' },
    });

    clearCheckout();
    const next = loadCheckout();
    expect(next.attemptKey).not.toBe(first.attemptKey);
    expect(next.draft).toEqual(EMPTY_DRAFT);
  });

  it('buzilgan qiymat — yangi urinish', () => {
    window.sessionStorage.setItem('nafis:checkout:v1', JSON.stringify({ attemptKey: 'x', draft: {} }));
    expect(loadCheckout().attemptKey).not.toBe('x');
    clearCheckout();
    window.sessionStorage.setItem(
      'nafis:checkout:v1',
      JSON.stringify({ attemptKey: 'valid-key-1', draft: { method: 'DRONE', zone: 'MARS', name: 5 } }),
    );
    expect(loadCheckout()).toEqual({ attemptKey: 'valid-key-1', draft: EMPTY_DRAFT });
  });

  it('Idempotency-Key buyurtma mazmuniga bog‘liq: o‘sha mazmun — o‘sha kalit, o‘zgargani — yangisi', () => {
    const body: CreateOrderBody = {
      source: 'CART',
      lang: 'uz',
      customerName: 'Ali',
      phone: '+998901234567',
      deliveryMethod: 'COURIER',
      deliveryZone: 'TASHKENT_CITY',
      address: 'Chilonzor',
      items: [
        { productId: 2, quantity: 1, price: 279_000 },
        { productId: 1, quantity: 1, price: 189_000 },
      ],
      meta: { pageUrl: 'https://nafis.uz/uz/cart' },
      onPriceChange: 'ask',
    };
    const { attemptKey } = loadCheckout();
    const first = idempotencyKeyFor(orderFingerprint(body));
    expect(first).toMatch(/^[A-Za-z0-9_-]{8,100}$/);
    // InitiateCheckout kaliti emas: u tab nusxasiga ham ko'chadi
    expect(first).not.toBe(attemptKey);
    // Narx, tartib, Meta va `confirmDuplicate` — o'sha urinish
    const same = orderFingerprint({
      ...body,
      items: [
        { productId: 1, quantity: 1, price: 199_000 },
        { productId: 2, quantity: 1 },
      ],
      meta: {},
      confirmDuplicate: true,
    });
    expect(idempotencyKeyFor(same)).toBe(first);
    // Forma saqlansa ham kalit yo'qolmaydi
    saveCheckoutDraft({ ...EMPTY_DRAFT, name: 'Ali' });
    expect(idempotencyKeyFor(same)).toBe(first);

    const changed = idempotencyKeyFor(
      orderFingerprint({ ...body, items: [{ productId: 1, quantity: 2, price: 189_000 }] }),
    );
    expect(changed).toMatch(/^[A-Za-z0-9_-]{8,100}$/);
    expect(changed).not.toBe(first);
    expect(idempotencyKeyFor(orderFingerprint({ ...body, deliveryMethod: 'PICKUP' }))).not.toBe(changed);
    // Urinish kaliti (InitiateCheckout) o'zgarmaydi
    expect(loadCheckout().attemptKey).toBe(attemptKey);
  });

  it('nusxalangan tab (sessionStorage ko‘chadi) birinchi tabning kalitini qayta ishlatmaydi', () => {
    const order = (customerName: string, productId: number): CreateOrderBody => ({
      source: 'CART',
      lang: 'uz',
      customerName,
      phone: '+998901234567',
      deliveryMethod: 'PICKUP',
      items: [{ productId, quantity: 1 }],
      meta: {},
      onPriceChange: 'ask',
    });
    loadCheckout();
    // «Duplicate tab»: birinchi yuborishdan oldin tab nusxalandi
    const copy = window.sessionStorage.getItem('nafis:checkout:v1');
    // A tab buyurtma berdi va tozaladi
    const keyA = idempotencyKeyFor(orderFingerprint(order('Ali', 4)));
    clearCheckout();
    // B tab (nusxa) — boshqa buyurtma ham, xuddi o'sha buyurtma ham yangi kalit oladi (bir xili — API ning
    // 60 s ichidagi takror tekshiruvi so'raydi)
    window.sessionStorage.setItem('nafis:checkout:v1', copy!);
    const keyB = idempotencyKeyFor(orderFingerprint(order('Vali', 12)));
    expect(keyB).not.toBe(keyA);
    clearCheckout();
    window.sessionStorage.setItem('nafis:checkout:v1', copy!);
    expect(idempotencyKeyFor(orderFingerprint(order('Ali', 4)))).not.toBe(keyA);
  });
  it('nusxalangan tab: boshqa tabda buyurtma qabul qilingach — yangi urinish, forma qoladi', () => {
    saveCheckoutDraft({ ...EMPTY_DRAFT, name: 'Vali', phone: '901234567' });
    const first = loadCheckout();
    const sentKey = idempotencyKeyFor('fp-a');
    // «Duplicate tab»: A tabning sessiyasi (yuborilgan kalit bilan) nusxalandi
    const copy = window.sessionStorage.getItem('nafis:checkout:v1')!;
    // Nusxa A hali buyurtma bermaguncha — o'sha urinish
    expect(loadCheckout().attemptKey).toBe(first.attemptKey);

    // A tabda buyurtma qabul qilindi
    clearCheckout();
    // B tab (nusxa): urinish yakunlangan — yangi kalit (InitiateCheckout yana ketadi), forma joyida, `sent` yo'q
    window.sessionStorage.setItem('nafis:checkout:v1', copy);
    const next = loadCheckout();
    expect(next.attemptKey).not.toBe(first.attemptKey);
    expect(next.draft).toEqual({ ...EMPTY_DRAFT, name: 'Vali', phone: '901234567' });
    expect(next.sent).toBeUndefined();
    expect(idempotencyKeyFor('fp-a')).not.toBe(sentKey);
    // Yangi urinish barqaror
    expect(loadCheckout().attemptKey).toBe(next.attemptKey);
  });
});

describe('savatdagi kichik rasm', () => {
  it('WebP ning eng kichigi, bo‘lmasa birinchi format, variant yo‘q — asl fayl', () => {
    expect(
      cartThumbnail({
        url: '/o.jpg',
        sources: [
          { type: 'image/avif', srcset: '/a400.avif 400w' },
          { type: 'image/webp', srcset: '/w800.webp 800w, /w400.webp 400w' },
        ],
      }),
    ).toBe('/w400.webp');
    expect(
      cartThumbnail({ url: '/o.jpg', sources: [{ type: 'image/avif', srcset: '/a800.avif 800w, /a400.avif 400w' }] }),
    ).toBe('/a400.avif');
    expect(cartThumbnail({ url: '/o.jpg', sources: [] })).toBe('/o.jpg');
    expect(cartThumbnail(null)).toBeUndefined();
  });
});
