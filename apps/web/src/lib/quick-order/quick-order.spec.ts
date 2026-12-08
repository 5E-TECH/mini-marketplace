import type { ProductDetail, ProductPhoto } from '@/lib/api/types';
import { seoAlternates } from '@/lib/seo/alternates';
import { shareProduct } from '@/lib/share/product';
import {
  buildQuickOrderBody,
  clearQuickAttempt,
  loadQuickAttempt,
  quickOrderIdempotencyKey,
  quickOrderLimit,
} from './form';
import { quickOrderPrice, quickOrderProduct } from './product';
import { visibleInsets } from './viewport';

const values = { name: '  FE09 Test  ', phone: '900000901' };
const body = (overrides: Partial<Parameters<typeof buildQuickOrderBody>[0]> = {}) =>
  buildQuickOrderBody({ values, productId: 7, quantity: 2, price: 151_000, locale: 'uz', ...overrides });

describe('«Bir klikda» buyurtma tanasi', () => {
  it('manba ONE_CLICK, telefon E.164, bitta mahsulot ko‘rilgan narx bilan, narx o‘zgarsa — so‘raladi', () => {
    expect(body()).toEqual({
      source: 'ONE_CLICK',
      lang: 'uz',
      customerName: 'FE09 Test',
      phone: '+998900000901',
      items: [{ productId: 7, quantity: 2, price: 151_000 }],
      onPriceChange: 'ask',
    });
  });

  it('reklama manbasi, Meta tashrifi va takroriy buyurtma tasdig‘i (bo‘lsa) qo‘shiladi', () => {
    const full = body({
      locale: 'ru',
      attribution: {
        utm: { source: 'instagram' },
        fbclid: 'fb.1',
        landingPath: '/ru/product/x',
        referrer: 'https://l.instagram.com/',
      },
      meta: { fbp: 'fb.1.2.3', pageUrl: 'https://nafis.uz/ru/product/x' },
      confirmDuplicate: true,
    });
    expect(full).toMatchObject({
      lang: 'ru',
      utm: { source: 'instagram' },
      fbclid: 'fb.1',
      landingPath: '/ru/product/x',
      referrer: 'https://l.instagram.com/',
      meta: { fbp: 'fb.1.2.3' },
      confirmDuplicate: true,
    });
    expect(body({ meta: { pageUrl: '' } })).not.toHaveProperty('meta');
    expect(body({ confirmDuplicate: false })).not.toHaveProperty('confirmDuplicate');
  });

  it('miqdor chegarasi: qoldiq, lekin 99 dan ko‘p emas', () => {
    expect(quickOrderLimit(15)).toBe(15);
    expect(quickOrderLimit(500)).toBe(99);
    expect(quickOrderLimit(0)).toBe(0);
    expect(quickOrderLimit(Number.NaN)).toBe(0);
  });
});

describe('Takroriy yuborish kaliti (C: ikki marta bosish — bitta buyurtma)', () => {
  beforeEach(() => {
    sessionStorage.clear();
    clearQuickAttempt(7);
    clearQuickAttempt(8);
  });

  it('mazmun o‘zgarmasa — o‘sha kalit (narx va takror tasdig‘i ham kalitni almashtirmaydi)', () => {
    const key = quickOrderIdempotencyKey(7, body());
    expect(key).toMatch(/^[A-Za-z0-9_-]{8,100}$/);
    expect(quickOrderIdempotencyKey(7, body())).toBe(key);
    expect(quickOrderIdempotencyKey(7, body({ price: 189_000, confirmDuplicate: true }))).toBe(key);
  });

  it('miqdor, ism yoki telefon o‘zgarsa — yangi kalit (server eski buyurtmani qaytarmasin)', () => {
    const key = quickOrderIdempotencyKey(7, body());
    const more = quickOrderIdempotencyKey(7, body({ quantity: 3 }));
    expect(more).not.toBe(key);
    const other = quickOrderIdempotencyKey(7, body({ quantity: 3, values: { ...values, phone: '900000902' } }));
    expect(other).not.toBe(more);
  });

  it('urinish tab ichida saqlanadi va mahsulotga bog‘liq; buyurtmadan keyin yangisi', () => {
    const attempt = loadQuickAttempt(7);
    expect(loadQuickAttempt(7).id).toBe(attempt.id);
    expect(loadQuickAttempt(8).id).not.toBe(attempt.id);
    const key = quickOrderIdempotencyKey(7, body());
    clearQuickAttempt(7);
    expect(loadQuickAttempt(7).id).not.toBe(attempt.id);
    expect(quickOrderIdempotencyKey(7, body())).not.toBe(key);
  });

  it('xotira yopiq (maxfiy rejim) — sahifa ochiq turganda o‘sha kalit', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('quota', 'QuotaExceededError');
    });
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    const key = quickOrderIdempotencyKey(7, body());
    expect(quickOrderIdempotencyKey(7, body())).toBe(key);
    setItem.mockRestore();
    getItem.mockRestore();
  });

  it('buzilgan yozuv — yangi urinish', () => {
    sessionStorage.setItem('nafis:quick-order:v1:7', '{"id":"bad id!"}');
    expect(loadQuickAttempt(7).id).toMatch(/^[A-Za-z0-9_-]{8,100}$/);
  });
});

describe('Klaviatura ochilganda oyna chegaralari (S)', () => {
  const rect = { top: 0, bottom: 800 };

  it('klaviatura yo‘q — chegara yo‘q', () => {
    expect(visibleInsets(rect, { offsetTop: 0, height: 800, scale: 1 })).toEqual({ top: 0, bottom: 0 });
    expect(visibleInsets(rect, null)).toEqual({ top: 0, bottom: 0 });
  });

  it('klaviatura pastdan 320 px — oyna shuncha yuqoriga', () => {
    expect(visibleInsets(rect, { offsetTop: 0, height: 480, scale: 1 })).toEqual({ top: 0, bottom: 320 });
  });

  it('iOS: ko‘rinadigan qism ham surilgan — tepa va past chegaralari', () => {
    expect(visibleInsets(rect, { offsetTop: 60, height: 420, scale: 1 })).toEqual({ top: 60, bottom: 320 });
  });

  it('barmoq bilan kattalashtirilgan — oyna joyida qoladi (chegara yo‘q)', () => {
    expect(visibleInsets(rect, { offsetTop: 100, height: 300, scale: 2 })).toEqual({ top: 0, bottom: 0 });
  });
});

describe('Mahsulot ma’lumoti', () => {
  const photo: ProductPhoto = {
    url: 'http://m/p/original.jpg',
    width: 1200,
    height: 1300,
    alt: '',
    sources: [{ type: 'image/webp', srcset: 'http://m/p/w800.webp 800w, http://m/p/w400.webp 400w' }],
  };
  const product = {
    id: 7,
    slug: 'paxta-futbolka',
    name: 'Paxta futbolka',
    sku: 'NF-1',
    price: 189_000,
    salePrice: 151_000,
    image: null,
    images: [photo],
    shortDescription: 'Yumshoq',
    seo: { title: null, description: null, ogImage: null },
  } as unknown as ProductDetail;

  it('oynadagi kichik rasm — eng kichik variant; narx — API buyurtmada oladigani', () => {
    expect(quickOrderProduct(product)).toEqual({
      id: 7,
      slug: 'paxta-futbolka',
      name: 'Paxta futbolka',
      sku: 'NF-1',
      basePrice: 189_000,
      image: 'http://m/p/w400.webp',
    });
    expect(quickOrderPrice(product)).toBe(151_000);
    expect(quickOrderPrice({ price: 100, salePrice: null })).toBe(100);
  });

  it('ulashish: kanonik havola, narx, tavsif, ko‘rinish rasmi', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://nafis.uz');
    const share = shareProduct(product, 'ru', 151_000, ['uz', 'ru']);
    expect(share.url).toBe('https://nafis.uz/ru/product/paxta-futbolka');
    expect(share.price.replace(/[  ]/g, ' ')).toMatch(/151 000/);
    expect(share.description).toBe('Yumshoq');
    expect(share.image).toBe('http://m/p/w800.webp');
    vi.unstubAllEnvs();
  });

  it('ulashish (FE-14): ruscha matni yo‘q mahsulot /ru/ da — havola, QR va nusxa kanonik /uz/ (sahifa canonical va og:url)', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://nafis.uz');
    const path = '/product/paxta-futbolka';
    for (const [locale, languages, expected] of [
      ['ru', ['uz'], '/uz/product/paxta-futbolka'],
      ['uz', ['uz'], '/uz/product/paxta-futbolka'],
      ['ru', ['uz', 'ru'], '/ru/product/paxta-futbolka'],
      ['uz', ['uz', 'ru'], '/uz/product/paxta-futbolka'],
    ] as const) {
      const share = shareProduct(product, locale, 151_000, languages);
      expect(share.url).toBe(`https://nafis.uz${expected}`);
      // Sahifa metadata'sidagi kanonik (og:url ham shu) bilan bir xil manzil
      expect(share.url).toBe(
        new URL(seoAlternates(locale, path, languages).canonical as string, 'https://nafis.uz').href,
      );
    }
    // Narx — sahifa tilida
    expect(shareProduct(product, 'ru', 151_000, ['uz']).price).toMatch(/сум/);
    vi.unstubAllEnvs();
  });
});
