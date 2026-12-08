import type { Metadata } from 'next';
import { generateMetadata as layoutMetadata } from '@/app/[locale]/layout';
import OrderPage, { generateMetadata as orderMetadata } from '@/app/[locale]/order/[slug]/page';
import { generateMetadata as orderSuccessMetadata } from '@/app/[locale]/order/[slug]/success/page';
import { generateMetadata as cartMetadata } from '@/app/[locale]/(site)/cart/page';
import { generateMetadata as categoryMetadata } from '@/app/[locale]/(site)/catalog/[slug]/page';
import { generateMetadata as catalogMetadata } from '@/app/[locale]/(site)/catalog/page';
import { generateMetadata as siteNotFoundMetadata } from '@/app/[locale]/(site)/not-found';
import { generateMetadata as staticPageMetadata } from '@/app/[locale]/(site)/page/[slug]/page';
import { generateMetadata as homeMetadata } from '@/app/[locale]/(site)/page';
import ProductPage, { generateMetadata as productMetadata } from '@/app/[locale]/(site)/product/[slug]/page';
import { generateMetadata as promotionsMetadata } from '@/app/[locale]/(site)/promotions/page';
import { generateMetadata as searchMetadata } from '@/app/[locale]/(site)/search/page';
import robots from '@/app/robots';
import { ProductShare } from '@/components/share/ProductShare';
import { GET as sitemapIndex } from '@/app/sitemap.xml/route';
import { GET as sitemapFile } from '@/app/sitemap/[file]/route';
import type { Locale } from '@/i18n/config';
import { ApiError } from '@/lib/api/client';
import { clearProbeMisses, PROBE_MISS_TTL_MS, unlessMissing } from '@/lib/seo/probe-misses';
import { isProductSlug } from '@/lib/seo/product';
import { clearSitemapCache } from '@/lib/seo/sitemap-data';
import type { CategoryPage, MenuCategory, ProductCardData, ProductDetail, SitePage } from '@/lib/api/types';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/uz',
  useSearchParams: () => new URLSearchParams(),
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
  permanentRedirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT 308 ${url}`);
  },
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
}));
// next/font faqat Next build'ida ishlaydi — layout metadata'si uchun shriftlar kerak emas
vi.mock('@/app/fonts', () => ({ inter: { variable: '' }, manrope: { variable: '' } }));
vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: () => undefined }),
}));

/* ---------- Soxta API ---------- */

const NOW = Date.parse('2026-12-07T10:00:00.000Z');

function product(slug: string, name: string, overrides: Partial<ProductDetail> = {}): ProductDetail {
  return {
    id: 1,
    slug,
    name,
    price: 689_000,
    salePrice: 551_000,
    discountPercent: 20,
    saleEndsAt: '2026-12-18T18:59:00.000Z',
    availability: { code: 'IN_STOCK', label: 'Bor', canOrder: true, maxQuantity: 5 },
    isNew: false,
    isHit: false,
    category: { slug: 'ustki-kiyim', name: 'Ustki kiyim' },
    image: null,
    sku: 'NF-1013',
    brand: 'Nafis',
    videoUrl: null,
    shortDescription: 'Neylon, ichi flis',
    description: null,
    deliveryTerms: { source: 'default', content: null },
    images: [
      {
        url: 'https://cdn.test/1/original.jpg',
        width: 1200,
        height: 1500,
        alt: name,
        sources: [{ type: 'image/avif', srcset: 'https://cdn.test/1/w400.avif 400w' }],
      },
    ],
    attributes: [],
    breadcrumbs: [{ slug: 'kiyim', name: 'Kiyim' }],
    promotion: null,
    seo: { title: name, description: null, ogImage: { url: 'https://cdn.test/1/og.jpg', width: 1200, height: 630 } },
    publishedAt: '2026-11-01T10:00:00.000Z',
    ...overrides,
  } as ProductDetail;
}

const card = (n: number, name = `Mahsulot ${n}`): ProductCardData => ({
  id: n,
  slug: `mahsulot-${n}`,
  name,
  price: 100_000,
  salePrice: null,
  discountPercent: null,
  saleEndsAt: null,
  availability: { code: 'IN_STOCK', label: 'Bor', canOrder: true, maxQuantity: 5 },
  isNew: false,
  isHit: false,
  image: null,
  category: null,
});

const sitePage = (slug: string, title: string, fallback = false): SitePage => ({
  slug,
  title,
  content: null,
  locale: fallback ? 'uz' : 'ru',
  fallback,
  seo: { title, description: null },
  updatedAt: '2026-12-07T15:04:14.900Z',
});

interface Api {
  available: string[];
  /** slug → [uz, ru] mahsulot */
  products: Record<string, [ProductDetail, ProductDetail]>;
  /** Katalog ro'yxati (nashr etilganlar, «yangi» tartibida): [uz nomi, ru nomi] */
  list: { slug: string; uz: string; ru: string }[];
  pages: Record<string, { uz: SitePage; ru: SitePage }>;
  footerPages: string[];
  down: boolean;
}
const api: Api = { available: ['uz', 'ru'], products: {}, list: [], pages: {}, footerPages: [], down: false };

const categories: MenuCategory[] = [
  {
    slug: 'kiyim',
    name: 'Kiyim',
    icon: null,
    showOnHome: true,
    count: 28,
    children: [{ slug: 'futbolkalar', name: 'Futbolkalar', icon: null, count: 8 }],
  },
  { slug: 'poyabzal', name: 'Poyabzal', icon: null, showOnHome: true, count: 6, children: [] },
];
const categoryPage: CategoryPage = {
  slug: 'kiyim',
  name: 'Kiyim',
  parent: null,
  breadcrumbs: [{ slug: 'kiyim', name: 'Kiyim' }],
  count: 28,
  children: [],
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const missing = () => json({ statusCode: 404, code: 'NOT_FOUND', message: 'Topilmadi' }, 404);
const fetchMock = vi.fn<typeof fetch>();
const calls = (pathname: string) =>
  fetchMock.mock.calls.map(([input]) => new URL(String(input))).filter((url) => url.pathname === pathname);

beforeEach(() => {
  clearSitemapCache();
  clearProbeMisses();
  Object.assign(api, { available: ['uz', 'ru'], products: {}, list: [], pages: {}, footerPages: [], down: false });
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (input) => {
    if (api.down) throw new TypeError('fetch failed');
    const url = new URL(String(input));
    const lang = (url.searchParams.get('lang') ?? 'uz') as Locale;
    const path = url.pathname;
    if (path === '/site/config') {
      return json({
        shop: { name: 'Nafis', phone: null, telegram: null },
        announcement: null,
        footerPages: api.footerPages.map((slug) => ({ slug, title: slug })),
        languages: { default: 'uz', available: api.available },
        delivery: {},
        meta: { pixelId: null, domainVerification: null },
      });
    }
    if (path === '/catalog/categories') return json({ items: categories });
    if (path === '/catalog/categories/kiyim') return json(categoryPage);
    if (path === '/catalog/products') {
      const page = Number(url.searchParams.get('page') ?? 1);
      const size = Number(url.searchParams.get('pageSize') ?? 24);
      const items = api.list
        .slice((page - 1) * size, page * size)
        .map((item, index) => ({ ...card(index), slug: item.slug, name: item[lang] }));
      return json({ items, total: api.list.length, page, pageSize: size });
    }
    const one = /^\/catalog\/products\/([^/]+)$/.exec(path);
    if (one) {
      const pair = api.products[one[1] ?? ''];
      return pair ? json(pair[lang === 'ru' ? 1 : 0]) : missing();
    }
    const order = /^\/catalog\/order-page\/([^/]+)$/.exec(path);
    if (order) {
      const pair = api.products[order[1] ?? ''];
      if (!pair) return missing();
      const item = pair[lang === 'ru' ? 1 : 0];
      return json({
        status: 'AVAILABLE',
        statusLabel: null,
        product: item,
        suggestions: [],
        benefits: [],
        faq: [],
        contacts: { phone: null, telegram: null, instagram: null, address: null, workingHours: null },
        legalPages: { offer: null, privacy: null, delivery: null },
        seo: {
          title: item.name,
          description: null,
          path: `/${lang}/order/${item.slug}`,
          canonicalPath: `/${lang}/product/${item.slug}`,
        },
      });
    }
    const page = /^\/site\/pages\/([^/]+)$/.exec(path);
    if (page) {
      const pair = api.pages[page[1] ?? ''];
      return pair ? json(pair[lang]) : missing();
    }
    return missing();
  });
  vi.stubGlobal('fetch', fetchMock);
  vi.stubEnv('NEXT_PUBLIC_API_URL', 'http://api.test');
  vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://nafis.uz');
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const params = <T extends Record<string, string>>(value: T) => ({ params: Promise.resolve(value) });
const search = (value: Record<string, string> = {}) => ({ searchParams: Promise.resolve(value) });

/** Sahifaning metadata'si: uz va ru */
async function pageMeta(name: string, locale: Locale): Promise<Metadata> {
  switch (name) {
    case 'home':
      return homeMetadata(params({ locale }));
    case 'catalog':
      return catalogMetadata(params({ locale }));
    case 'category':
      return categoryMetadata(params({ locale, slug: 'kiyim' }));
    case 'promotions':
      return promotionsMetadata(params({ locale }));
    case 'product':
      return productMetadata(params({ locale, slug: 'kuzgi-kurtka-qora' }));
    case 'page':
      return staticPageMetadata(params({ locale, slug: 'biz-haqimizda' }));
    default:
      throw new Error(name);
  }
}

function seedContent() {
  api.products['kuzgi-kurtka-qora'] = [
    product('kuzgi-kurtka-qora', 'Kuzgi kurtka, qora'),
    product('kuzgi-kurtka-qora', 'Осенняя куртка, чёрная'),
  ];
  api.products['qol-kremi'] = [product('qol-kremi', 'Qoʻl kremi'), product('qol-kremi', 'Qoʻl kremi')];
  // Brend/model nomi ikki tilda bir xil, lekin qisqa tavsifi ruscha — tarjima qilingan
  api.products['casio-mtp-1302d'] = [
    product('casio-mtp-1302d', 'Casio MTP-1302D', { shortDescription: 'Klassik soat' }),
    product('casio-mtp-1302d', 'Casio MTP-1302D', { shortDescription: 'Классические часы' }),
  ];
  api.pages['biz-haqimizda'] = {
    uz: sitePage('biz-haqimizda', 'Biz haqimizda'),
    ru: sitePage('biz-haqimizda', 'О нас'),
  };
  api.pages['ommaviy-oferta'] = {
    uz: { ...sitePage('ommaviy-oferta', 'Ommaviy oferta'), locale: 'uz' },
    ru: sitePage('ommaviy-oferta', 'Ommaviy oferta', true),
  };
}

/* ---------- Sahifa × teg matritsasi ---------- */

describe('har sahifada title, description, canonical, hreflang, og:url (Q, TC3)', () => {
  const routes: [string, string][] = [
    ['home', '/'],
    ['catalog', '/catalog'],
    ['category', '/catalog/kiyim'],
    ['promotions', '/promotions'],
    ['product', '/product/kuzgi-kurtka-qora'],
    ['page', '/page/biz-haqimizda'],
  ];

  it.each(routes)('%s: uz va ru — o‘z kanonigi, uz ↔ ru hreflang, x-default, og:url = kanonik', async (name, path) => {
    seedContent();
    for (const locale of ['uz', 'ru'] as const) {
      const meta = await pageMeta(name, locale);
      const own = path === '/' ? `/${locale}` : `/${locale}${path}`;
      expect(meta.title, `${name} ${locale}`).toBeTruthy();
      expect(String(meta.description ?? '')).not.toBe('');
      expect(meta.alternates).toEqual({
        canonical: own,
        languages: {
          uz: path === '/' ? '/uz' : `/uz${path}`,
          ru: path === '/' ? '/ru' : `/ru${path}`,
          'x-default': path === '/' ? '/uz' : `/uz${path}`,
        },
      });
      expect(meta.openGraph).toMatchObject({
        url: own,
        siteName: 'Nafis',
        locale: locale === 'ru' ? 'ru_RU' : 'uz_UZ',
      });
      // Production: indekslanadigan sahifada robots tegi yo'q
      expect(meta.robots).toBeUndefined();
    }
  });

  it('bosh sahifa sarlavhasi shablonsiz, boshqalari « — Nafis» shabloni bilan (layout)', async () => {
    expect((await homeMetadata(params({ locale: 'uz' }))).title).toEqual({
      absolute: 'Nafis — kundalik kiyim va aksessuarlar',
    });
    const layout = await layoutMetadata(params({ locale: 'ru' }));
    expect(layout.title).toEqual({ default: 'Nafis — повседневная одежда и аксессуары', template: '%s — Nafis' });
    // Layout kanonik/hreflang bermaydi — bermagan sahifa bosh sahifaniki bilan qolmaydi
    expect(layout).not.toHaveProperty('alternates');
    expect(String(layout.metadataBase)).toBe('https://nafis.uz/');
    expect(layout).not.toHaveProperty('robots');
  });

  it('TC6: filtrli katalog — kanonik asosiy kategoriya (so‘rov parametrlarisiz)', async () => {
    const meta = await categoryMetadata(params({ locale: 'uz', slug: 'kiyim' }));
    expect(meta.alternates?.canonical).toBe('/uz/catalog/kiyim');
    expect(JSON.stringify(meta.alternates)).not.toContain('?');
    expect((await catalogMetadata(params({ locale: 'ru' }))).alternates?.canonical).toBe('/ru/catalog');
    expect((await promotionsMetadata(params({ locale: 'uz' }))).alternates?.canonical).toBe('/uz/promotions');
  });

  it('qidiruv: noindex, follow; kanonik so‘rovsiz /search (bosh sahifa emas)', async () => {
    const meta = await searchMetadata({ ...params({ locale: 'uz' }), ...search({ q: 'futbolka' }) });
    expect(meta.title).toBe('«futbolka» — qidiruv');
    expect(meta.robots).toEqual({ index: false, follow: true });
    expect(meta.alternates?.canonical).toBe('/uz/search');
  });

  it('savat: noindex, follow; buyurtmadan keyingi sahifa — kanoniksiz, noindex, nofollow', async () => {
    const cart = await cartMetadata(params({ locale: 'ru' }));
    expect(cart.robots).toEqual({ index: false, follow: true });
    expect(cart.alternates?.canonical).toBe('/ru/cart');
    const success = await orderSuccessMetadata(params({ locale: 'uz', slug: 'kuzgi-kurtka-qora' }));
    expect(success).toMatchObject({ robots: { index: false, follow: false }, alternates: {} });
  });

  it('yo‘q mahsulot, kategoriya, sahifa — «topilmadi» sarlavhasi, kanonik/hreflang yo‘q', async () => {
    for (const meta of [
      await productMetadata(params({ locale: 'uz', slug: 'yoq' })),
      await categoryMetadata(params({ locale: 'uz', slug: 'yoq' })),
      await staticPageMetadata(params({ locale: 'uz', slug: 'yoq' })),
    ]) {
      expect(meta).toEqual({ title: 'Bu sahifa topilmadi', alternates: {} });
    }
  });

  it('sahifa notFound() chaqirsa — 404 chegarasi ham «topilmadi» sarlavhasi (bosh sahifaniki emas)', async () => {
    // Next 404 javobining head'ini not-found chegarasi metadata'sidan oladi (sahifaning generateMetadata emas)
    expect(await siteNotFoundMetadata()).toEqual({ title: 'Bu sahifa topilmadi' });
  });
});

describe('TC4: buyurtma sahifasi', () => {
  it('kanonik → mahsulot sahifasi, og:url → buyurtma sahifasi, hreflang — mahsulot sahifalari', async () => {
    seedContent();
    for (const locale of ['uz', 'ru'] as const) {
      const meta = await orderMetadata(params({ locale, slug: 'kuzgi-kurtka-qora' }));
      expect(meta.alternates).toEqual({
        canonical: `/${locale}/product/kuzgi-kurtka-qora`,
        languages: {
          uz: '/uz/product/kuzgi-kurtka-qora',
          ru: '/ru/product/kuzgi-kurtka-qora',
          'x-default': '/uz/product/kuzgi-kurtka-qora',
        },
      });
      expect(meta.openGraph).toMatchObject({ url: `/${locale}/order/kuzgi-kurtka-qora` });
    }
  });
});

describe('C3: tarjimasiz sahifada noto‘g‘ri hreflang yo‘q', () => {
  it('mahsulot ruscha nomsiz — /ru va /uz kanonigi /uz, hreflang faqat uz', async () => {
    seedContent();
    const expected = {
      canonical: '/uz/product/qol-kremi',
      languages: { uz: '/uz/product/qol-kremi', 'x-default': '/uz/product/qol-kremi' },
    };
    expect((await productMetadata(params({ locale: 'uz', slug: 'qol-kremi' }))).alternates).toEqual(expected);
    expect((await productMetadata(params({ locale: 'ru', slug: 'qol-kremi' }))).alternates).toEqual(expected);
    // Buyurtma sahifasi ham shu mahsulot sahifasiga
    expect((await orderMetadata(params({ locale: 'ru', slug: 'qol-kremi' }))).alternates).toEqual(expected);
  });

  it('nomi ikki tilda bir xil (brend), tavsifi ruscha — ikkala til, /ru o‘z kanonigi', async () => {
    seedContent();
    for (const locale of ['uz', 'ru'] as const) {
      const { alternates } = await productMetadata(params({ locale, slug: 'casio-mtp-1302d' }));
      expect(alternates).toEqual({
        canonical: `/${locale}/product/casio-mtp-1302d`,
        languages: {
          uz: '/uz/product/casio-mtp-1302d',
          ru: '/ru/product/casio-mtp-1302d',
          'x-default': '/uz/product/casio-mtp-1302d',
        },
      });
    }
  });

  it('buyurtma sahifasining schema.org manzili — kanonik mahsulot sahifasi (tarjimasizda /uz)', async () => {
    seedContent();
    const offerUrl = async (locale: Locale, slug: string) => {
      const page = (await OrderPage({ ...params({ locale, slug }), searchParams: Promise.resolve({}) })) as {
        props: { children: [{ props: { data: { url: string; offers: { url: string } } } }, unknown] };
      };
      const data = page.props.children[0].props.data;
      return [data.url, data.offers.url];
    };
    expect(await offerUrl('ru', 'qol-kremi')).toEqual([
      'https://nafis.uz/uz/product/qol-kremi',
      'https://nafis.uz/uz/product/qol-kremi',
    ]);
    expect(await offerUrl('ru', 'kuzgi-kurtka-qora')).toEqual([
      'https://nafis.uz/ru/product/kuzgi-kurtka-qora',
      'https://nafis.uz/ru/product/kuzgi-kurtka-qora',
    ]);
  });

  it('FE-09: «Ulashish» havolasi (QR va nusxa ham) — sahifa kanonigi va og:url (tarjimasizda /ru da ham /uz)', async () => {
    seedContent();
    /** Sahifa daraxtidan (chizmasdan) `<ProductShare>` ga berilgan mahsulot havolasi */
    const findShareUrl = (node: unknown): string | undefined => {
      if (Array.isArray(node)) {
        for (const child of node) {
          const url = findShareUrl(child);
          if (url) return url;
        }
        return undefined;
      }
      if (!node || typeof node !== 'object' || !('props' in node)) return undefined;
      const element = node as { type: unknown; props: Record<string, unknown> };
      if (element.type === ProductShare) return (element.props.product as { url: string }).url;
      return findShareUrl(Object.values(element.props));
    };
    for (const [locale, slug, expected] of [
      ['ru', 'qol-kremi', '/uz/product/qol-kremi'],
      ['uz', 'qol-kremi', '/uz/product/qol-kremi'],
      ['ru', 'kuzgi-kurtka-qora', '/ru/product/kuzgi-kurtka-qora'],
    ] as const) {
      const page = await ProductPage({ ...params({ locale, slug }), searchParams: Promise.resolve({}) });
      const url = findShareUrl(page);
      expect(url).toBe(`https://nafis.uz${expected}`);
      const meta = await productMetadata(params({ locale, slug }));
      expect(meta.alternates?.canonical).toBe(expected);
      expect(meta.openGraph).toMatchObject({ url: expected });
    }
  });

  /*
   * Til tekshiruvi faqat slug'ga bog'liq — asosiy so'rov (mahsulot, buyurtma sahifasi, statik sahifa) bilan bir
   * vaqtda boshlanadi. Asosiy javob ushlab turiladi: shunda ham tekshiruv so'rovlari ketgan bo'lishi kerak.
   */
  it.each([
    {
      name: 'mahsulot metadata',
      held: (url: URL, init?: RequestInit) =>
        url.pathname === '/catalog/products/qol-kremi' && init?.cache === 'no-store',
      run: () => productMetadata(params({ locale: 'ru', slug: 'qol-kremi' })),
      started: () => calls('/catalog/products/qol-kremi').length >= 3,
    },
    {
      name: 'buyurtma metadata',
      held: (url: URL) => url.pathname === '/catalog/order-page/qol-kremi',
      run: () => orderMetadata(params({ locale: 'ru', slug: 'qol-kremi' })),
      started: () => calls('/catalog/products/qol-kremi').length === 2,
    },
    {
      name: 'buyurtma sahifasi',
      held: (url: URL) => url.pathname === '/catalog/order-page/qol-kremi',
      run: () => OrderPage({ ...params({ locale: 'ru', slug: 'qol-kremi' }), searchParams: Promise.resolve({}) }),
      started: () => calls('/catalog/products/qol-kremi').length === 2,
    },
    {
      name: 'o‘zbekcha statik sahifa',
      held: (url: URL) => url.pathname === '/site/pages/biz-haqimizda' && url.searchParams.get('lang') === 'uz',
      run: () => staticPageMetadata(params({ locale: 'uz', slug: 'biz-haqimizda' })),
      started: () => calls('/site/pages/biz-haqimizda').some((url) => url.searchParams.get('lang') === 'ru'),
    },
  ])('$name: til tekshiruvi asosiy so‘rovni kutmaydi', async ({ held, run, started }) => {
    seedContent();
    const base = fetchMock.getMockImplementation()!;
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    fetchMock.mockImplementation(async (input, init) => {
      if (held(new URL(String(input)), init)) await gate;
      return base(input, init);
    });
    const pending = run();
    await vi.waitFor(() => expect(started()).toBe(true));
    release();
    await pending;
  });

  it('statik sahifa ruscha matnsiz (fallback) — /ru kanonigi /uz, hreflang ru yo‘q', async () => {
    seedContent();
    const expected = {
      canonical: '/uz/page/ommaviy-oferta',
      languages: { uz: '/uz/page/ommaviy-oferta', 'x-default': '/uz/page/ommaviy-oferta' },
    };
    for (const locale of ['uz', 'ru'] as const) {
      expect((await staticPageMetadata(params({ locale, slug: 'ommaviy-oferta' }))).alternates).toEqual(expected);
    }
  });

  it('admin rus tilini o‘chirgan — hamma sahifada faqat uz', async () => {
    seedContent();
    api.available = ['uz'];
    for (const name of ['home', 'catalog', 'category', 'promotions', 'product', 'page']) {
      const meta = await pageMeta(name, 'ru');
      expect(Object.keys(meta.alternates?.languages ?? {}), name).toEqual(['uz', 'x-default']);
      expect(String(meta.alternates?.canonical), name).toMatch(/^\/uz/);
    }
  });

  it('API dan boshqa tildagi nom olinmasa — ikkala til (kanonik o‘zgarmaydi)', async () => {
    seedContent();
    const original = fetchMock.getMockImplementation();
    fetchMock.mockImplementation(async (input, init) => {
      const url = new URL(String(input));
      if (url.pathname === '/catalog/products/kuzgi-kurtka-qora' && url.searchParams.get('lang') === 'ru') {
        return json({ statusCode: 500, code: 'API_UNAVAILABLE', message: 'x' }, 500);
      }
      return original!(input, init);
    });
    const meta = await productMetadata(params({ locale: 'uz', slug: 'kuzgi-kurtka-qora' }));
    expect(meta.alternates?.canonical).toBe('/uz/product/kuzgi-kurtka-qora');
    expect(Object.keys(meta.alternates?.languages ?? {})).toEqual(['uz', 'ru', 'x-default']);
  });
});

/*
 * Til tekshiruvi asosiy so'rov bilan bir vaqtda ketadi, shuning uchun yo'q sahifada ham. Next keshi 404 ni saqlamaydi —
 * yo'q manzil 1 daqiqa eslab qolinadi: bot qayta kelsa API ga faqat asosiy so'rov ketadi.
 */
describe('yo‘q sahifada til tekshiruvi arzon', () => {
  const lang = (urls: URL[], locale: Locale) => urls.filter((url) => url.searchParams.get('lang') === locale).length;

  it('yo‘q mahsulot: 2-tashrifda faqat asosiy so‘rov, 1 daqiqadan keyin tekshiruv qayta', async () => {
    const visit = async () => {
      fetchMock.mockClear();
      expect(await productMetadata(params({ locale: 'uz', slug: 'yoq' }))).toEqual({
        title: 'Bu sahifa topilmadi',
        alternates: {},
      });
      return calls('/catalog/products/yoq').length;
    };
    // Asosiy so'rov + ikki til tekshiruvi
    expect(await visit()).toBe(3);
    expect(await visit()).toBe(1);
    vi.setSystemTime(NOW + PROBE_MISS_TTL_MS + 1);
    expect(await visit()).toBe(3);
  });

  it('sotuvdan olingan mahsulotning buyurtma sahifasi (UNAVAILABLE): 2-tashrifda mahsulot so‘ralmaydi', async () => {
    const base = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input, init) => {
      const url = new URL(String(input));
      if (url.pathname !== '/catalog/order-page/olib-tashlangan') return base(input, init);
      const item = product('olib-tashlangan', 'Olib tashlangan');
      return json({
        status: 'UNAVAILABLE',
        statusLabel: 'Sotuvda yo‘q',
        product: item,
        suggestions: [],
        seo: { title: item.name, description: null },
      });
    });
    const visit = async () => {
      fetchMock.mockClear();
      expect((await orderMetadata(params({ locale: 'uz', slug: 'olib-tashlangan' }))).robots).toMatchObject({
        index: false,
      });
      return calls('/catalog/products/olib-tashlangan').length;
    };
    expect(await visit()).toBe(2);
    expect(await visit()).toBe(0);
  });

  it('yo‘q statik sahifa (uz): ruscha tekshiruv bir marta', async () => {
    const visit = async () => {
      fetchMock.mockClear();
      await staticPageMetadata(params({ locale: 'uz', slug: 'yoq' }));
      const urls = calls('/site/pages/yoq');
      return [lang(urls, 'uz'), lang(urls, 'ru')];
    };
    expect(await visit()).toEqual([1, 1]);
    expect(await visit()).toEqual([1, 0]);
  });

  it('bazadagi slug formatiga mos kelmaydigan slug (katta harf, kirill, 200 dan uzun) — tekshiruv so‘rovi yo‘q, faqat asosiy', async () => {
    expect(isProductSlug('kuzgi-kurtka-qora')).toBe(true);
    expect(isProductSlug('a'.repeat(200))).toBe(true);
    const bad = ['Kuzgi-Kurtka-Qora', 'куртка', 'a'.repeat(201), 'a%2Fb', `x-${'%41'.repeat(5000)}`];
    for (const slug of bad) {
      expect(isProductSlug(slug), slug.slice(0, 20)).toBe(false);
      fetchMock.mockClear();
      await productMetadata(params({ locale: 'uz', slug }));
      await orderMetadata(params({ locale: 'uz', slug })).catch(() => undefined);
      const paths = fetchMock.mock.calls.map(([input]) => new URL(String(input)).pathname);
      // Mahsulot sahifasining o'z so'rovi (`no-store`) va buyurtma sahifasi — boshqa mahsulot so'rovi yo'q
      expect(
        paths.filter((path) => path.startsWith('/catalog/products/')),
        slug.slice(0, 20),
      ).toHaveLength(1);
    }
  });

  it('xotira: faqat 404/400, kalit 256 belgidan uzun bo‘lsa eslab qolinmaydi', async () => {
    const load = vi.fn(async () => {
      throw new ApiError({ statusCode: 404, code: 'NOT_FOUND', message: 'x' });
    });
    for (const key of ['uz:/catalog/products/yoq', `uz:/catalog/products/${'a'.repeat(300)}`]) {
      load.mockClear();
      expect(await unlessMissing(key, load)).toBeNull();
      expect(await unlessMissing(key, load)).toBeNull();
      expect(load, key.slice(0, 30)).toHaveBeenCalledTimes(key.length > 256 ? 2 : 1);
    }
  });

  it('ruscha statik sahifa endi nashr qilindi (1 daqiqa ichida) — head body bilan bir javobdan', async () => {
    // Qoralama: /ru va /uz — 404
    await staticPageMetadata(params({ locale: 'ru', slug: 'yangi-sahifa' }));
    await staticPageMetadata(params({ locale: 'uz', slug: 'yangi-sahifa' }));
    // Nashr qilindi, ruscha matnsiz (fallback)
    api.pages['yangi-sahifa'] = {
      uz: { ...sitePage('yangi-sahifa', 'Yangi sahifa'), locale: 'uz' },
      ru: sitePage('yangi-sahifa', 'Yangi sahifa', true),
    };
    const meta = await staticPageMetadata(params({ locale: 'ru', slug: 'yangi-sahifa' }));
    // Body o'zbekcha matn (fallback) — head ham: kanonik /uz, hreflang ru yo'q (C3)
    expect(meta.alternates).toEqual({
      canonical: '/uz/page/yangi-sahifa',
      languages: { uz: '/uz/page/yangi-sahifa', 'x-default': '/uz/page/yangi-sahifa' },
    });
  });

  it('bor sahifa va API xatosi eslab qolinmaydi — tekshiruv har safar (Next keshi ishlaydi)', async () => {
    seedContent();
    const base = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input, init) => {
      const url = new URL(String(input));
      if (url.pathname === '/catalog/products/qol-kremi' && url.searchParams.get('lang') === 'ru') {
        return json({ statusCode: 500, code: 'API_UNAVAILABLE', message: 'x' }, 500);
      }
      return base(input, init);
    });
    for (let visit = 0; visit < 2; visit++) {
      fetchMock.mockClear();
      await productMetadata(params({ locale: 'uz', slug: 'kuzgi-kurtka-qora' }));
      await productMetadata(params({ locale: 'uz', slug: 'qol-kremi' }));
      expect(calls('/catalog/products/kuzgi-kurtka-qora')).toHaveLength(3);
      expect(lang(calls('/catalog/products/qol-kremi'), 'ru')).toBe(1);
    }
  });
});

describe('Open Graph: mahsulot (maket — «nom — narx»)', () => {
  it('og:title «nom — chegirmali narx», og:image 1200×630, tavsif — qisqa tavsif', async () => {
    seedContent();
    const meta = await productMetadata(params({ locale: 'uz', slug: 'kuzgi-kurtka-qora' }));
    expect(meta.title).toBe('Kuzgi kurtka, qora');
    expect(meta.description).toBe('Neylon, ichi flis');
    expect(String((meta.openGraph as { title?: string }).title).replace(/\s/g, ' ')).toBe(
      'Kuzgi kurtka, qora — 551 000 soʻm',
    );
    expect(meta.openGraph).toMatchObject({
      images: [{ url: 'https://cdn.test/1/og.jpg', width: 1200, height: 630, alt: 'Kuzgi kurtka, qora' }],
    });
  });
});

describe('staging (SITE_INDEXING yo‘q) — hech narsa indekslanmaydi (TC5)', () => {
  it('layout va hamma sahifa: noindex, nofollow', async () => {
    vi.stubEnv('SITE_INDEXING', '');
    seedContent();
    expect((await layoutMetadata(params({ locale: 'uz' }))).robots).toEqual({ index: false, follow: false });
    for (const name of ['home', 'catalog', 'category', 'promotions', 'product', 'page']) {
      expect((await pageMeta(name, 'uz')).robots, name).toEqual({ index: false, follow: false });
    }
    expect((await orderMetadata(params({ locale: 'uz', slug: 'kuzgi-kurtka-qora' }))).robots).toEqual({
      index: false,
      follow: false,
    });
  });

  it('robots.txt: Disallow: / , sitemap yo‘q', () => {
    vi.stubEnv('SITE_INDEXING', '');
    expect(robots()).toEqual({ rules: { userAgent: '*', disallow: '/' } });
  });
});

describe('robots.txt (production)', () => {
  it('hammasi ochiq, savat/qidiruv/UI-kit/buyurtmadan keyingi sahifa yopiq, sitemap — sayt domeni bilan', () => {
    expect(robots()).toEqual({
      rules: {
        userAgent: '*',
        allow: '/',
        disallow: [
          '/uz/cart',
          '/uz/search',
          '/uz/ui-kit',
          '/ru/cart',
          '/ru/search',
          '/ru/ui-kit',
          '/*/order/*/success',
        ],
      },
      sitemap: 'https://nafis.uz/sitemap.xml',
    });
  });
});

/* ---------- Sitemap ---------- */

const file = (name: string) => sitemapFile(new Request(`https://nafis.uz/sitemap/${name}`), params({ file: name }));
const locs = (xml: string) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);

describe('sitemap.xml (TC5, C2)', () => {
  it('indeks: sahifalar va mahsulotlar fayllari — 5 000 mahsulot 5 faylga bo‘linadi', async () => {
    api.list = Array.from({ length: 5000 }, (_, n) => ({ slug: `m-${n}`, uz: `M ${n}`, ru: `М ${n}` }));
    const response = await sitemapIndex();
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/xml; charset=utf-8');
    expect(locs(await response.text())).toEqual([
      'https://nafis.uz/sitemap/pages.xml',
      'https://nafis.uz/sitemap/products-1.xml',
      'https://nafis.uz/sitemap/products-2.xml',
      'https://nafis.uz/sitemap/products-3.xml',
      'https://nafis.uz/sitemap/products-4.xml',
      'https://nafis.uz/sitemap/products-5.xml',
    ]);
    // Indeks uchun bitta yengil so'rov (pageSize=1)
    expect(calls('/catalog/products')[0]?.searchParams.get('pageSize')).toBe('1');
  });

  it('mahsulotlar fayli: faqat API ro‘yxatidagi (nashr etilgan, ko‘rinadigan) mahsulotlar, ikkala til', async () => {
    seedContent();
    api.list = [
      { slug: 'kuzgi-kurtka-qora', uz: 'Kuzgi kurtka', ru: 'Осенняя куртка' },
      { slug: 'qol-kremi', uz: 'Qoʻl kremi', ru: 'Qoʻl kremi' },
      { slug: 'casio-mtp-1302d', uz: 'Casio MTP-1302D', ru: 'Casio MTP-1302D' },
    ];
    const xml = await (await file('products-1.xml')).text();
    expect(locs(xml)).toEqual([
      'https://nafis.uz/uz/product/kuzgi-kurtka-qora',
      'https://nafis.uz/ru/product/kuzgi-kurtka-qora',
      // C3: ruscha nomi kiritilmagan — faqat uz
      'https://nafis.uz/uz/product/qol-kremi',
      // Nomi bir xil (brend) — sitemap'da faqat uz: ro'yxatda tavsif yo'q, mahsulot boshiga to'liq so'rov ketmaydi.
      // Sahifaning o'zi ikkala tilda (`/ru/…` o'z kanonigi va hreflang'i bilan)
      'https://nafis.uz/uz/product/casio-mtp-1302d',
    ]);
    expect(xml).toContain('hreflang="ru" href="https://nafis.uz/ru/product/kuzgi-kurtka-qora"');
    expect(xml).not.toContain('/ru/product/qol-kremi');
    // Faqat ro'yxat so'rovlari — mahsulot boshiga so'rov yo'q (nomi bir xil mahsulotlar uchun ham)
    expect(
      fetchMock.mock.calls
        .map(([input]) => new URL(String(input)).pathname)
        .filter((path) => path !== '/catalog/products'),
    ).toEqual(['/site/config']);
    // Katalog bilan bir xil filtr: `sort=new`, sahifa 50 tadan
    const lists = calls('/catalog/products').filter((url) => url.searchParams.has('page'));
    expect(lists[0]?.searchParams.get('sort')).toBe('new');
    expect(lists[0]?.searchParams.get('pageSize')).toBe('50');
    // 2 ta mahsulot — faqat 1-sahifa (uz va ru), bo'sh sahifalar so'ralmaydi
    expect(lists.map((url) => url.searchParams.get('page'))).toEqual(['1', '1']);
  });

  it('tarjimasiz katalog (5 000 mahsulot, nomlari bir xil) — faqat ro‘yxat so‘rovlari, hammasi /uz', async () => {
    api.list = Array.from({ length: 5000 }, (_, n) => ({ slug: `m-${n}`, uz: `Casio ${n}`, ru: `Casio ${n}` }));
    const urls = locs(await (await file('products-2.xml')).text());
    expect(urls).toHaveLength(1000);
    expect(urls.filter((url) => !url?.startsWith('https://nafis.uz/uz/product/'))).toEqual([]);
    const paths = fetchMock.mock.calls.map(([input]) => new URL(String(input)).pathname);
    expect(paths.filter((path) => path.startsWith('/catalog/products/'))).toEqual([]);
    // Soni (pageSize=1) + fayl uchun 20 sahifa × 2 til
    expect(paths.filter((path) => path === '/catalog/products')).toHaveLength(41);
  });

  it('5 000 mahsulot: products-3.xml — 2001–3000-mahsulotlar, 2 000 manzil; yo‘q fayl — 404', async () => {
    api.list = Array.from({ length: 5000 }, (_, n) => ({ slug: `m-${n}`, uz: `M ${n}`, ru: `М ${n}` }));
    const xml = await (await file('products-3.xml')).text();
    const urls = locs(xml);
    expect(urls).toHaveLength(2000);
    expect(urls[0]).toBe('https://nafis.uz/uz/product/m-2000');
    expect(urls.at(-1)).toBe('https://nafis.uz/ru/product/m-2999');
    fetchMock.mockClear();
    expect((await file('products-6.xml')).status).toBe(404);
    // Indeksda yo'q fayl — faqat mahsulotlar soni so'raladi, ro'yxat sahifalari emas
    expect(calls('/catalog/products').filter((url) => url.searchParams.has('page'))).toEqual([]);
    expect((await file('mahsulotlar.xml')).status).toBe(404);
  });

  it('rus tili o‘chirilgan — faqat /uz manzillari', async () => {
    api.available = ['uz'];
    api.list = [{ slug: 'kuzgi-kurtka-qora', uz: 'Kuzgi kurtka', ru: 'Осенняя куртка' }];
    expect(locs(await (await file('products-1.xml')).text())).toEqual([
      'https://nafis.uz/uz/product/kuzgi-kurtka-qora',
    ]);
  });

  it('sahifalar fayli: bosh sahifa, katalog, aksiyalar, kategoriyalar, footer sahifalari; qidiruv/savat yo‘q', async () => {
    seedContent();
    api.footerPages = ['biz-haqimizda', 'ommaviy-oferta', 'qoralama'];
    const xml = await (await file('pages.xml')).text();
    const urls = locs(xml).map((url) => url?.replace('https://nafis.uz', ''));
    expect(urls).toEqual([
      '/uz',
      '/ru',
      '/uz/catalog',
      '/ru/catalog',
      '/uz/promotions',
      '/ru/promotions',
      '/uz/catalog/kiyim',
      '/ru/catalog/kiyim',
      '/uz/catalog/futbolkalar',
      '/ru/catalog/futbolkalar',
      '/uz/catalog/poyabzal',
      '/ru/catalog/poyabzal',
      '/uz/page/biz-haqimizda',
      '/ru/page/biz-haqimizda',
      // Ruscha matnsiz sahifa — faqat uz; footerda bor, lekin ochilmaydigan (404) sahifa — kirmaydi
      '/uz/page/ommaviy-oferta',
    ]);
    expect(xml).toContain('<lastmod>2026-12-07T15:04:14.900Z</lastmod>');
    expect(xml).not.toMatch(/search|cart|order|ui-kit/);
  });

  it('TC5: API javobi 15 daqiqagacha qayta ishlatiladi, keyin yangisi — eskirgan ro‘yxat berilmaydi', async () => {
    api.list = [{ slug: 'eski', uz: 'Eski', ru: 'Старый' }];
    expect(locs(await (await file('products-1.xml')).text())).toContain('https://nafis.uz/uz/product/eski');
    // Admin mahsulotni yashirdi, yangisini nashr qildi
    api.list = [{ slug: 'yangi', uz: 'Yangi', ru: 'Новый' }];
    fetchMock.mockClear();
    vi.setSystemTime(NOW + 14 * 60_000);
    expect(locs(await (await file('products-1.xml')).text())).toContain('https://nafis.uz/uz/product/eski');
    expect(fetchMock).not.toHaveBeenCalled();
    // 15 daqiqa o'tgach — birinchi so'rovning o'zi yangi ro'yxatni oladi (fonda yangilab, eskisini bermaydi)
    vi.setSystemTime(NOW + 15 * 60_000);
    const xml = await (await file('products-1.xml')).text();
    expect(locs(xml)).toEqual(['https://nafis.uz/uz/product/yangi', 'https://nafis.uz/ru/product/yangi']);
  });

  it('API ishlamasa — 503 va Retry-After (bo‘sh sitemap berilmaydi)', async () => {
    api.down = true;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const response of [await sitemapIndex(), await file('pages.xml'), await file('products-1.xml')]) {
      expect(response.status).toBe(503);
      expect(response.headers.get('retry-after')).toBe('300');
    }
  });
});
