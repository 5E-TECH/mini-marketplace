import { canonicalLocale, seoAlternates } from './alternates';
import { isIndexingEnabled, robotsFor } from './indexing';
import { productJsonLd, jsonLdText, type ProductJsonLdInput } from './json-ld';
import { configLanguages, intersectLanguages, normalizeLanguages, productLanguages } from './languages';
import { pageMetadata, privateMetadata } from './metadata';
import {
  escapeXml,
  parseSitemapFile,
  productApiPages,
  productSitemapCount,
  PRODUCTS_PER_SITEMAP,
  SITEMAP_API_PAGE_SIZE,
  SITEMAP_MAX_BYTES,
  SITEMAP_MAX_URLS,
  sitemapEntries,
  sitemapFiles,
  sitemapIndexXml,
  urlsetXml,
} from './sitemap';

afterEach(() => vi.unstubAllEnvs());

describe('hreflang va kanonik (seoAlternates)', () => {
  it('TC3: ikkala tilda — uz ↔ ru bir-biriga ishora qiladi, x-default — o‘zbekcha, kanonik — o‘zi', () => {
    const uz = seoAlternates('uz', '/catalog/kiyim');
    const ru = seoAlternates('ru', '/catalog/kiyim');
    expect(uz.canonical).toBe('/uz/catalog/kiyim');
    expect(ru.canonical).toBe('/ru/catalog/kiyim');
    const set = { uz: '/uz/catalog/kiyim', ru: '/ru/catalog/kiyim', 'x-default': '/uz/catalog/kiyim' };
    expect(uz.languages).toEqual(set);
    // To'plam ikkala nusxada bir xil — o'zaro ishora
    expect(ru.languages).toEqual(set);
  });

  it('bosh sahifa: /uz va /ru (oxirida chiziqsiz)', () => {
    expect(seoAlternates('ru', '/')).toEqual({
      canonical: '/ru',
      languages: { uz: '/uz', ru: '/ru', 'x-default': '/uz' },
    });
  });

  it('C3: tarjimasiz sahifa — hreflang ru yo‘q, /ru nusxasi kanonik bilan /uz ga', () => {
    const uz = seoAlternates('uz', '/page/ommaviy-oferta', ['uz']);
    const ru = seoAlternates('ru', '/page/ommaviy-oferta', ['uz']);
    expect(uz).toEqual({
      canonical: '/uz/page/ommaviy-oferta',
      languages: { uz: '/uz/page/ommaviy-oferta', 'x-default': '/uz/page/ommaviy-oferta' },
    });
    expect(ru).toEqual(uz);
    expect(Object.keys(ru.languages ?? {})).not.toContain('ru');
  });

  it('kanonik til: bo‘sh yoki noma‘lum ro‘yxat — asosiy til', () => {
    expect(canonicalLocale('ru', [])).toBe('uz');
    expect(canonicalLocale('ru', ['uz', 'ru'])).toBe('ru');
    expect(normalizeLanguages(['ru', 'en', 'uz', 'ru'])).toEqual(['uz', 'ru']);
    expect(intersectLanguages(['uz', 'ru'], ['uz'])).toEqual(['uz']);
  });
});

describe('tillar: sozlamalar va tarjima', () => {
  it('admin rus tilini o‘chirsa — faqat uz; sozlamalar kelmasa — ikkala til', () => {
    expect(configLanguages({ languages: { default: 'uz', available: ['uz'] } })).toEqual(['uz']);
    expect(configLanguages({ languages: { default: 'uz', available: ['uz', 'ru'] } })).toEqual(['uz', 'ru']);
    expect(configLanguages(null)).toEqual(['uz', 'ru']);
  });

  const doc = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
  const UZ = { name: 'Qo‘l kremi', shortDescription: 'Yumshoq krem', description: doc('Har kuni surting') };

  it('mahsulot: ruscha matn kiritilmagan (API o‘zbekchasini qaytaradi) — faqat uz; bilinmasa — ikkala til', () => {
    expect(productLanguages({ uz: UZ, ru: { ...UZ } })).toEqual(['uz']);
    expect(
      productLanguages({ uz: UZ, ru: { ...UZ, name: ' Qo‘l kremi ', shortDescription: 'Yumshoq krem ' } }),
    ).toEqual(['uz']);
    expect(productLanguages({ uz: { name: 'Shlyapa' }, ru: { name: 'Shlyapa', shortDescription: null } })).toEqual([
      'uz',
    ]);
    expect(productLanguages({ uz: UZ, ru: { ...UZ, name: 'Крем для рук' } })).toEqual(['uz', 'ru']);
    expect(productLanguages({ uz: UZ, ru: null })).toEqual(['uz', 'ru']);
  });

  it('nomi ikki tilda bir xil (brend, model), lekin tavsifi ruscha — ikkala til', () => {
    const uz = { name: 'Casio MTP-1302D', shortDescription: 'Klassik soat', description: doc('Po‘lat korpus') };
    // Qisqa tavsif ruscha, to'liq tavsif hali o'zbekcha
    expect(productLanguages({ uz, ru: { ...uz, shortDescription: 'Классические часы' } })).toEqual(['uz', 'ru']);
    // Faqat to'liq tavsif ruscha
    expect(productLanguages({ uz, ru: { ...uz, description: doc('Стальной корпус') } })).toEqual(['uz', 'ru']);
    // Ruscha nom ham, tavsif ham kiritilmagan — faqat uz
    expect(productLanguages({ uz, ru: { ...uz } })).toEqual(['uz']);
  });
});

describe('indekslash: staging yopiq, production ochiq', () => {
  it('SITE_INDEXING yo‘q yoki noto‘g‘ri — hamma sahifa noindex, nofollow', () => {
    vi.stubEnv('SITE_INDEXING', '');
    expect(isIndexingEnabled()).toBe(false);
    expect(robotsFor()).toEqual({ index: false, follow: false });
    expect(robotsFor('noindex')).toEqual({ index: false, follow: false });
    vi.stubEnv('SITE_INDEXING', 'false');
    expect(isIndexingEnabled()).toBe(false);
  });

  it('SITE_INDEXING=true — oddiy sahifada robots tegi yo‘q, yordamchi sahifada noindex', () => {
    for (const value of ['true', '1', 'TRUE', ' yes ']) {
      vi.stubEnv('SITE_INDEXING', value);
      expect(isIndexingEnabled()).toBe(true);
    }
    expect(robotsFor()).toBeUndefined();
    expect(robotsFor('noindex')).toEqual({ index: false, follow: true });
    expect(robotsFor('noindex-nofollow')).toEqual({ index: false, follow: false });
  });
});

describe('pageMetadata', () => {
  it('sarlavha, tavsif, kanonik, hreflang va to‘liq Open Graph (sayt nomi, til, url)', () => {
    const meta = pageMetadata({ locale: 'ru', path: '/promotions', title: 'Акции', description: 'Скидки' });
    expect(meta).toEqual({
      title: 'Акции',
      description: 'Скидки',
      alternates: {
        canonical: '/ru/promotions',
        languages: { uz: '/uz/promotions', ru: '/ru/promotions', 'x-default': '/uz/promotions' },
      },
      openGraph: {
        type: 'website',
        siteName: 'Tarvuz market',
        locale: 'ru_RU',
        url: '/ru/promotions',
        title: 'Акции — Tarvuz market',
        description: 'Скидки',
        // Rasm berilmagan — do'kon logotipli standart rasm (META-01)
        images: [{ url: '/og-tarvuz-market.png', width: 1200, height: 630, alt: 'Tarvuz market' }],
      },
    });
  });

  it('kanonik boshqa sahifaga, og:url — o‘zi (buyurtma sahifasi); rasm o‘lchami bilan', () => {
    const meta = pageMetadata({
      locale: 'uz',
      path: '/order/kurtka',
      canonicalPath: '/product/kurtka',
      title: 'Kurtka',
      description: 'Tavsif',
      og: { url: '/uz/order/kurtka', title: 'Kurtka — 551 000 soʻm', image: { url: 'https://m/og.jpg', width: 1200 } },
    });
    expect(meta.alternates?.canonical).toBe('/uz/product/kurtka');
    expect(meta.openGraph).toMatchObject({
      url: '/uz/order/kurtka',
      title: 'Kurtka — 551 000 soʻm',
      images: [{ url: 'https://m/og.jpg', width: 1200, height: undefined }],
    });
  });

  it('staging: pageMetadata va privateMetadata — noindex, nofollow', () => {
    vi.stubEnv('SITE_INDEXING', '');
    expect(pageMetadata({ locale: 'uz', path: '/', title: 'Tarvuz market', description: 'x' }).robots).toEqual({
      index: false,
      follow: false,
    });
    expect(privateMetadata('Rahmat')).toEqual({
      title: 'Rahmat',
      robots: { index: false, follow: false },
      alternates: {},
    });
  });
});

const PRODUCT: ProductJsonLdInput = {
  name: 'Kuzgi kurtka, qora',
  sku: 'NF-1013',
  brand: 'Nafis',
  shortDescription: 'Neylon, ichi flis',
  seo: { title: 'Kuzgi kurtka', description: null, ogImage: null },
  images: [
    { url: 'https://cdn.test/1/original.jpg', alt: '1', width: 1200, height: 1500, sources: [] },
    { url: 'https://cdn.test/2/original.jpg', alt: '2', width: 1200, height: 1500, sources: [] },
  ],
  breadcrumbs: [
    { slug: 'kiyim', name: 'Kiyim' },
    { slug: 'ustki-kiyim', name: 'Ustki kiyim' },
  ],
  availability: { code: 'IN_STOCK', label: 'Bor', canOrder: true, maxQuantity: 5 },
  price: 689_000,
  saleEndsAt: '2026-12-18T18:59:00.000Z',
};

describe('schema.org Product', () => {
  const url = 'https://nafis.uz/uz/product/kuzgi-kurtka-qora';

  it('TC2: Product — nom, rasm, tavsif, artikul, brend, kategoriya; Offer — narx, UZS, mavjudlik, holat, url', () => {
    expect(productJsonLd(PRODUCT, { price: 689_000, onSale: false, url })).toEqual({
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: 'Kuzgi kurtka, qora',
      url,
      sku: 'NF-1013',
      brand: { '@type': 'Brand', name: 'Nafis' },
      description: 'Neylon, ichi flis',
      image: ['https://cdn.test/1/original.jpg', 'https://cdn.test/2/original.jpg'],
      category: 'Kiyim > Ustki kiyim',
      offers: {
        '@type': 'Offer',
        url,
        priceCurrency: 'UZS',
        price: 689_000,
        availability: 'https://schema.org/InStock',
        itemCondition: 'https://schema.org/NewCondition',
      },
    });
  });

  it('chegirma amalda — chegirmali narx, asl narx StrikethroughPrice, muddati priceValidUntil', () => {
    const data = productJsonLd(PRODUCT, { price: 551_000, onSale: true, url });
    expect(data.offers).toMatchObject({
      price: 551_000,
      priceValidUntil: '2026-12-18',
      priceSpecification: {
        '@type': 'UnitPriceSpecification',
        priceType: 'https://schema.org/StrikethroughPrice',
        price: 689_000,
        priceCurrency: 'UZS',
      },
    });
  });

  it('C1: chegirma tugagan — oddiy narx, chizilgan narx va muddat yo‘q', () => {
    const data = productJsonLd(PRODUCT, { price: 689_000, onSale: false, url });
    expect(data.offers.price).toBe(689_000);
    expect(data.offers).not.toHaveProperty('priceSpecification');
    expect(data.offers).not.toHaveProperty('priceValidUntil');
  });

  it('mavjudlik: kam qoldi, buyurtma asosida (Google qo‘llaydigan InStock), tugagan; tavsif/brend/rasm bo‘lmasa — maydon yo‘q', () => {
    const codes = { LOW_STOCK: 'LimitedAvailability', MADE_TO_ORDER: 'InStock', OUT_OF_STOCK: 'OutOfStock' };
    for (const [code, value] of Object.entries(codes)) {
      const data = productJsonLd(
        { ...PRODUCT, availability: { ...PRODUCT.availability, code: code as 'LOW_STOCK' } },
        { price: 1, onSale: false, url },
      );
      expect(data.offers.availability).toBe(`https://schema.org/${value}`);
    }
    const bare = productJsonLd(
      { ...PRODUCT, brand: null, shortDescription: null, images: [], breadcrumbs: [] },
      { price: 1, onSale: false, url },
    );
    expect(bare).not.toHaveProperty('brand');
    expect(bare).not.toHaveProperty('description');
    expect(bare).not.toHaveProperty('image');
    expect(bare).not.toHaveProperty('category');
  });

  it('JSON-LD matni: «</script>» skriptni yopmaydi, JSON sifatida o‘qiladi', () => {
    const text = jsonLdText({ name: 'A </script><script>alert(1)</script>' });
    expect(text).not.toContain('</script>');
    expect(JSON.parse(text)).toEqual({ name: 'A </script><script>alert(1)</script>' });
  });
});

describe('sitemap', () => {
  const BASE = 'https://nafis.uz';

  it('ikkala tilli sahifa — har til uchun bitta <url>, hreflang to‘plami bilan', () => {
    const xml = urlsetXml(BASE, sitemapEntries('/catalog', ['uz', 'ru']));
    expect(xml).toContain('<loc>https://nafis.uz/uz/catalog</loc>');
    expect(xml).toContain('<loc>https://nafis.uz/ru/catalog</loc>');
    expect(xml.match(/<url>/g)).toHaveLength(2);
    expect(xml).toContain('<xhtml:link rel="alternate" hreflang="ru" href="https://nafis.uz/ru/catalog"/>');
    expect(xml).toContain('<xhtml:link rel="alternate" hreflang="x-default" href="https://nafis.uz/uz/catalog"/>');
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).toContain('xmlns:xhtml="http://www.w3.org/1999/xhtml"');
  });

  it('C3: tarjimasiz sahifa — faqat /uz manzili, hreflang yo‘q', () => {
    const xml = urlsetXml(BASE, sitemapEntries('/page/ommaviy-oferta', ['uz'], '2026-12-07T15:04:14.900Z'));
    expect(xml.match(/<url>/g)).toHaveLength(1);
    expect(xml).not.toContain('/ru/');
    expect(xml).not.toContain('xhtml:link');
    expect(xml).toContain('<lastmod>2026-12-07T15:04:14.900Z</lastmod>');
  });

  it('XML maxsus belgilari kodlanadi', () => {
    expect(escapeXml(`a&b<c>"d'`)).toBe('a&amp;b&lt;c&gt;&quot;d&apos;');
    expect(urlsetXml('https://x.test', [{ path: '/uz/a&b' }])).toContain('<loc>https://x.test/uz/a&amp;b</loc>');
  });

  it('indeks: sahifalar + mahsulotlar fayllari (1000 tadan)', () => {
    expect(sitemapFiles(0)).toEqual(['/sitemap/pages.xml', '/sitemap/products-1.xml']);
    expect(sitemapFiles(1000)).toHaveLength(2);
    expect(sitemapFiles(1001)).toHaveLength(3);
    const xml = sitemapIndexXml(BASE, sitemapFiles(46));
    expect(xml).toContain('<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(xml).toContain('<sitemap><loc>https://nafis.uz/sitemap/products-1.xml</loc></sitemap>');
  });

  it('fayl nomlari: pages.xml, products-N.xml; boshqasi — null', () => {
    expect(parseSitemapFile('pages.xml')).toEqual({ kind: 'pages' });
    expect(parseSitemapFile('products-3.xml')).toEqual({ kind: 'products', part: 3 });
    for (const bad of ['products-0.xml', 'products-01.xml', 'products-1.json', '../x.xml', 'products-.xml', 'x']) {
      expect(parseSitemapFile(bad), bad).toBeNull();
    }
    expect(productApiPages(1)).toEqual(Array.from({ length: 20 }, (_, index) => index + 1));
    expect(productApiPages(2)[0]).toBe(21);
  });

  it('C2: 5 000 mahsulot — 5 faylga bo‘linadi, har biri 50 000 manzil va 50 MB dan ancha kichik', () => {
    expect(PRODUCTS_PER_SITEMAP % SITEMAP_API_PAGE_SIZE).toBe(0);
    const total = 5000;
    expect(productSitemapCount(total)).toBe(5);
    // Eng og'ir holat: hamma slug 200 belgi (API chegarasi), ikkala tilda
    const slug = (n: number) => `${'m'.repeat(194)}-${String(n).padStart(5, '0')}`;
    for (let part = 1; part <= productSitemapCount(total); part += 1) {
      const entries = [];
      const from = (part - 1) * PRODUCTS_PER_SITEMAP;
      for (let n = from; n < Math.min(total, from + PRODUCTS_PER_SITEMAP); n += 1) {
        entries.push(...sitemapEntries(`/product/${slug(n)}`, ['uz', 'ru']));
      }
      const xml = urlsetXml('https://nafis-marketplace.example.uz', entries);
      const urls = xml.match(/<url>/g)?.length ?? 0;
      expect(urls).toBe(2000);
      expect(urls).toBeLessThanOrEqual(SITEMAP_MAX_URLS);
      expect(new TextEncoder().encode(xml).length).toBeLessThan(SITEMAP_MAX_BYTES / 10);
    }
  });
});
