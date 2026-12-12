import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ProductOgMeta } from '@/components/seo/ProductOgMeta';
import type { AvailabilityCode } from '@/lib/api/types';
import { pageMetadata } from './metadata';
import {
  DEFAULT_OG_IMAGE,
  defaultOgImage,
  metaAvailability,
  metaRetailerItemId,
  productOgTags,
  type ProductOgInput,
} from './open-graph';

const input = (overrides: Partial<ProductOgInput> = {}): ProductOgInput => ({
  id: 7,
  brand: 'Nafis',
  availability: { code: 'IN_STOCK', label: 'Bor', canOrder: true, maxQuantity: 15 },
  ...overrides,
});

/** API dagi `availabilityOf` (sayt) — qoldiq va «Buyurtma asosida» belgisidan kod */
function siteCode(stock: number, isMadeToOrder: boolean): AvailabilityCode {
  if (stock > 5) return 'IN_STOCK';
  if (stock > 0) return 'LOW_STOCK';
  return isMadeToOrder ? 'MADE_TO_ORDER' : 'OUT_OF_STOCK';
}

/** API dagi feed `metaAvailability` (apps/api/src/feeds/meta-feed.ts) — `g:availability` */
function feedAvailability(stock: number, isMadeToOrder: boolean) {
  if (stock > 0) return 'in stock';
  return isMadeToOrder ? 'available for order' : 'out of stock';
}

describe('META-01: mahsulot Open Graph teglari', () => {
  it('TZ 7.1 ro‘yxati: og:type=product, narx, UZS, mavjudlik, katalog id (+ holat va brend)', () => {
    expect(productOgTags(input(), 151_000)).toEqual([
      { property: 'og:type', content: 'product' },
      { property: 'product:retailer_item_id', content: '7' },
      { property: 'product:price:amount', content: '151000' },
      { property: 'product:price:currency', content: 'UZS' },
      { property: 'product:availability', content: 'in stock' },
      { property: 'product:condition', content: 'new' },
      { property: 'product:brand', content: 'Nafis' },
    ]);
  });

  it('brend kiritilmagan yoki bo‘sh — product:brand yo‘q (bo‘sh teg berilmaydi)', () => {
    for (const brand of [null, '', '   ']) {
      expect(productOgTags(input({ brand }), 1).map((tag) => tag.property)).not.toContain('product:brand');
    }
  });

  it('TC5: mavjudlik feed (`g:availability`) bilan har holatda bir xil', () => {
    for (const [stock, isMadeToOrder] of [
      [40, false],
      [6, true],
      [5, false],
      [1, true],
      [0, true],
      [0, false],
    ] as const) {
      expect(metaAvailability(siteCode(stock, isMadeToOrder)), `${stock} ${isMadeToOrder}`).toBe(
        feedAvailability(stock, isMadeToOrder),
      );
    }
    expect(metaAvailability('OUT_OF_STOCK')).toBe('out of stock');
  });

  it('TC7: retailer_item_id — mahsulot ID si (feed `g:id` va Pixel `content_ids` bilan bir xil), slug yoki artikul emas', () => {
    expect(metaRetailerItemId(91)).toBe('91');
    const tags = productOgTags(input({ id: 1013 }), 1);
    expect(tags.find((tag) => tag.property === 'product:retailer_item_id')?.content).toBe('1013');
  });

  it('C: qo‘shtirnoq, & va < — atribut bir marta kodlanadi, o‘qilganda asl qiymat', () => {
    const html = renderToStaticMarkup(
      createElement(ProductOgMeta, { product: input({ brand: 'A & "B" <C> \'D\'' }), price: 189_000 }),
    );
    expect(html).toContain('content="A &amp; &quot;B&quot; &lt;C&gt; &#x27;D&#x27;"');
    const doc = new DOMParser().parseFromString(`<head>${html}</head>`, 'text/html');
    const metas = [...doc.head.querySelectorAll('meta')];
    // Har teg alohida, hammasi `property=` bilan (Meta va Telegram shuni o'qiydi), `name=` emas
    expect(metas).toHaveLength(7);
    expect(metas.every((meta) => meta.hasAttribute('property') && !meta.hasAttribute('name'))).toBe(true);
    expect(doc.head.querySelector('meta[property="product:brand"]')?.getAttribute('content')).toBe('A & "B" <C> \'D\'');
  });
});

describe('META-01: standart ulashish rasmi', () => {
  it('C: fayl bor, PNG, aynan 1200×630 (Meta tavsiyasi) — `public/` dagi manzil bilan', () => {
    const file = readFileSync(join(process.cwd(), 'public', DEFAULT_OG_IMAGE.url));
    expect(file.subarray(1, 4).toString('ascii')).toBe('PNG');
    // IHDR: kenglik va balandlik 16–24 baytlarda
    expect([file.readUInt32BE(16), file.readUInt32BE(20)]).toEqual([1200, 630]);
    expect(DEFAULT_OG_IMAGE).toEqual({ url: '/og-tarvuz-market.png', width: 1200, height: 630 });
  });

  it('rasm berilmagan sahifa — standart rasm (alt — do‘kon nomi); berilgani — o‘zi', () => {
    expect(defaultOgImage('ru')).toEqual({
      url: '/og-tarvuz-market.png',
      width: 1200,
      height: 630,
      alt: 'Tarvuz market',
    });
    const bare = pageMetadata({ locale: 'uz', path: '/catalog', title: 'Katalog', description: 'x' });
    expect(bare.openGraph).toMatchObject({ images: [{ url: '/og-tarvuz-market.png', width: 1200, height: 630 }] });
    const own = pageMetadata({
      locale: 'uz',
      path: '/product/a',
      title: 'A',
      description: 'x',
      og: { type: 'product', image: { url: 'https://m/og.jpg', width: 1200, height: 630, alt: 'A' } },
    });
    expect(own.openGraph).toMatchObject({ images: [{ url: 'https://m/og.jpg', alt: 'A' }] });
    // `product` — og:type sahifada (`ProductOgMeta`), metadata'da yo'q
    expect(own.openGraph).not.toHaveProperty('type');
    expect(bare.openGraph).toMatchObject({ type: 'website' });
  });
});
