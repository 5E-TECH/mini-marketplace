import { CART_MAX_QUANTITY } from '@/lib/cart/store';
import {
  addableQuantity,
  clampQuantity,
  currentPrice,
  MAX_ORDER_QUANTITY,
  parseVideo,
  productPath,
  productUrl,
  stockCount,
  telegramMessageHref,
  toQueryString,
} from './product';

const NOW = Date.parse('2026-12-07T10:00:00.000Z');

describe('mahsulot: miqdor va qoldiq', () => {
  it('bitta mahsulot chegarasi savatdagi bilan bir xil (99)', () => {
    expect(MAX_ORDER_QUANTITY).toBe(CART_MAX_QUANTITY);
  });

  it('C: qoldiq 1 — bittadan ortiq qo‘shib bo‘lmaydi, savatda 1 tasi bo‘lsa — umuman', () => {
    const one = { canOrder: true, maxQuantity: 1 };
    expect(addableQuantity(one, 0)).toBe(1);
    expect(addableQuantity(one, 1)).toBe(0);
    expect(clampQuantity(2, addableQuantity(one, 0))).toBe(1);
  });

  it('savatda turgani hisobga olinadi; tugagan mahsulot — 0', () => {
    expect(addableQuantity({ canOrder: true, maxQuantity: 15 }, 4)).toBe(11);
    expect(addableQuantity({ canOrder: true, maxQuantity: 99 }, 120)).toBe(0);
    expect(addableQuantity({ canOrder: false, maxQuantity: 0 }, 0)).toBe(0);
    // API 99 dan katta bersa ham savat chegarasi
    expect(addableQuantity({ canOrder: true, maxQuantity: 500 }, 0)).toBe(99);
  });

  it('tanlangan miqdor 1..limit oralig‘ida, butun son', () => {
    expect(clampQuantity(0, 5)).toBe(1);
    expect(clampQuantity(7, 5)).toBe(5);
    expect(clampQuantity(2.9, 5)).toBe(2);
    expect(clampQuantity(Number.NaN, 5)).toBe(1);
    expect(clampQuantity(3, 0)).toBe(1);
  });

  it('«Mavjud — N dona» faqat aniq qoldiqda (99 — «ko‘p», buyurtma asosida — son yo‘q)', () => {
    expect(stockCount({ code: 'IN_STOCK', maxQuantity: 15 })).toBe(15);
    expect(stockCount({ code: 'LOW_STOCK', maxQuantity: 1 })).toBe(1);
    expect(stockCount({ code: 'IN_STOCK', maxQuantity: 99 })).toBeNull();
    expect(stockCount({ code: 'MADE_TO_ORDER', maxQuantity: 99 })).toBeNull();
    expect(stockCount({ code: 'OUT_OF_STOCK', maxQuantity: 0 })).toBeNull();
  });
});

describe('mahsulot: narx', () => {
  const base = { price: 189_000, salePrice: 151_000 };

  it('chegirma amalda — chegirmali narx, muddati o‘tgan — asl narx', () => {
    expect(currentPrice({ ...base, saleEndsAt: '2026-12-27T18:59:00.000Z' }, NOW)).toBe(151_000);
    expect(currentPrice({ ...base, saleEndsAt: '2026-12-07T09:59:00.000Z' }, NOW)).toBe(189_000);
    expect(currentPrice({ price: 189_000, salePrice: null, saleEndsAt: null }, NOW)).toBe(189_000);
  });
});

describe('mahsulot: havolalar', () => {
  it('yo‘l va to‘liq havola til bilan', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://nafis.uz');
    expect(productPath('uz', 'paxta-futbolka')).toBe('/uz/product/paxta-futbolka');
    expect(productPath('ru', 'paxta-futbolka')).toBe('/ru/product/paxta-futbolka');
    expect(productUrl('ru', 'paxta-futbolka')).toBe('https://nafis.uz/ru/product/paxta-futbolka');
    vi.unstubAllEnvs();
  });

  it('TC10: Telegram xabari matni havolaga kodlanadi', () => {
    const href = telegramMessageHref('https://t.me/nafis_uz', 'Salom: Futbolka & shim\nhttps://nafis.uz/uz/product/x');
    expect(href).toBe(
      'https://t.me/nafis_uz?text=Salom%3A%20Futbolka%20%26%20shim%0Ahttps%3A%2F%2Fnafis.uz%2Fuz%2Fproduct%2Fx',
    );
    expect(new URL(href).searchParams.get('text')).toBe('Salom: Futbolka & shim\nhttps://nafis.uz/uz/product/x');
  });

  it('TC9: so‘rov parametrlari (utm, fbclid) saqlanadi, takrorlanganlari ham', () => {
    expect(toQueryString({})).toBe('');
    expect(toQueryString({ utm_source: 'ig', utm_campaign: 'kuz 2026', empty: undefined })).toBe(
      '?utm_source=ig&utm_campaign=kuz+2026',
    );
    expect(toQueryString({ tag: ['a', 'b'], fbclid: 'x/y' })).toBe('?tag=a&tag=b&fbclid=x%2Fy');
  });
});

describe('mahsulot: video havolasi', () => {
  it.each([
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 0],
    ['https://youtube.com/watch?v=dQw4w9WgXcQ&t=90', 90],
    ['https://youtu.be/dQw4w9WgXcQ?t=1m30s', 90],
    ['https://www.youtube.com/shorts/dQw4w9WgXcQ', 0],
    ['https://www.youtube.com/embed/dQw4w9WgXcQ?start=15', 15],
    ['https://m.youtube.com/watch?v=dQw4w9WgXcQ', 0],
    ['https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ', 0],
    ['https://www.youtube.com/live/dQw4w9WgXcQ', 0],
  ])('YouTube: %s', (url, start) => {
    expect(parseVideo(url)).toEqual({ kind: 'youtube', id: 'dQw4w9WgXcQ', start });
  });

  it('video fayl (mp4, webm) — o‘z pleyeri bilan', () => {
    expect(parseVideo('https://cdn.nafis.uz/media/video.mp4')).toEqual({
      kind: 'file',
      src: 'https://cdn.nafis.uz/media/video.mp4',
    });
    expect(parseVideo('https://cdn.nafis.uz/v/clip.WEBM?x=1')).toMatchObject({ kind: 'file' });
  });

  it.each([
    null,
    '',
    'not a url',
    'javascript:alert(1)',
    'https://vimeo.com/123456',
    'https://www.youtube.com/watch?v=short',
    'https://www.youtube.com/channel/UC123',
    'https://evil.com/watch?v=dQw4w9WgXcQ',
    'ftp://cdn.nafis.uz/video.mp4',
  ])('tanilmagan havola — galereyada video yo‘q: %s', (url) => {
    expect(parseVideo(url)).toBeNull();
  });
});
