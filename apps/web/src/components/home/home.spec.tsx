import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import {
  Children,
  cloneElement,
  createElement,
  Fragment,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from 'react';
import { renderToString } from 'react-dom/server';
import HomePage from '@/app/[locale]/(site)/page';
import { NavSuspense } from '@/components/ui/NavSuspense';
import { getMessages } from '@/i18n';
import type { Locale } from '@/i18n/config';
import { I18nProvider } from '@/i18n/provider';
import type {
  HomeBanner,
  MenuCategory,
  ProductCardData,
  PromotionCard,
  PromotionsList,
  SiteConfig,
  SiteHome,
  SiteImage,
} from '@/lib/api/types';
import { HomeSkeleton } from './HomeSkeleton';
import { PromoTimer } from './PromoTimer';
import { RefreshOnExpiry, resetRefreshOnExpiry } from './RefreshOnExpiry';

// Hujjat so'rovi (birinchi ochilish): sahifa mazmuni muddat ichida tayyor bo'lsa HTML ning o'zida (`inlineWhenReady`)
vi.mock('next/headers', () => ({ headers: async () => new Headers() }));

vi.mock('next/image', () => ({
  // Next kabi: `priority` bo'lmasa rasm lazy; `fetchPriority` o'zgarmasdan o'tadi
  default: ({
    src,
    alt,
    priority,
    fetchPriority,
  }: {
    src: string;
    alt: string;
    priority?: boolean;
    fetchPriority?: 'high';
  }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} loading={priority ? undefined : 'lazy'} fetchPriority={fetchPriority} />
  ),
}));

const navigation = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => navigation,
  usePathname: () => '/uz',
  useSearchParams: () => new URLSearchParams(),
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

/* ---------- API ma'lumotlari ---------- */

const NOW = Date.parse('2026-12-07T10:00:00.000Z');
const MINUTE = 60_000;
const iso = (offsetMs: number) => new Date(NOW + offsetMs).toISOString();
const plain = (value: string | null | undefined) => (value ?? '').replace(/\u00a0/g, ' ');

const image = (name: string): SiteImage & { alt: string } => ({
  url: `http://media.test/${name}.jpg`,
  width: 1440,
  height: 560,
  sources: [{ type: 'image/avif', srcset: `http://media.test/${name}-800.avif 800w` }],
  alt: '',
});

const banner = (id: number, overrides: Partial<HomeBanner> = {}): HomeBanner => ({
  id,
  title: `Banner ${id}`,
  buttonText: 'Aksiyani koʻrish',
  backgroundColor: '#1F3A2E',
  path: '/promotions?promotion=1',
  image: { desktop: image(`banner-${id}`), mobile: null },
  endsAt: null,
  ...overrides,
});

const promotion = (overrides: Partial<PromotionCard> = {}): PromotionCard => ({
  id: 1,
  name: 'Kuzgi aksiya',
  description: null,
  badge: '−20%',
  type: 'PERCENT',
  value: 20,
  startsAt: '2026-11-26T19:00:00.000Z',
  endsAt: '2026-12-27T18:59:00.000Z',
  showTimer: true,
  showOnHome: true,
  productCount: 16,
  ...overrides,
});

const product = (id: number, overrides: Partial<ProductCardData> = {}): ProductCardData => ({
  id,
  slug: `mahsulot-${id}`,
  name: `Mahsulot ${id}`,
  price: 239_000,
  salePrice: null,
  discountPercent: null,
  saleEndsAt: null,
  availability: { code: 'IN_STOCK', label: 'Bor', canOrder: true, maxQuantity: 10 },
  isNew: false,
  isHit: false,
  image: null,
  category: null,
  ...overrides,
});

const onSale = (id: number, overrides: Partial<ProductCardData> = {}) =>
  product(id, {
    salePrice: 189_000,
    discountPercent: 20,
    saleEndsAt: '2026-12-27T18:59:00.000Z',
    ...overrides,
  });

const category = (slug: string, name: string, showOnHome = true): MenuCategory => ({
  slug,
  name,
  icon: null,
  showOnHome,
  count: 5,
  children: [],
});

const DEFAULT_BLOCKS: SiteHome['blocks'] = [
  { type: 'BANNERS', title: null },
  { type: 'PROMOTIONS', title: 'Aksiyalar' },
  { type: 'CATEGORIES', title: 'Kategoriyalar' },
  { type: 'NEW_PRODUCTS', title: 'Yangi' },
  { type: 'HIT_PRODUCTS', title: 'Xit' },
];

/** Har bir test API javoblarini o'zgartiradi; raqam — xato status */
const api: {
  home: SiteHome | number;
  promotions: PromotionsList | number;
  categories: MenuCategory[] | number;
  products: (params: URLSearchParams) => ProductCardData[] | number;
  /** `/site/config` — sahifaga faqat `seo` kerak (header/footer — layout'da) */
  config: Pick<SiteConfig, 'seo'> | number;
} = { home: 0, promotions: 0, categories: 0, products: () => 0, config: 0 };

function resetApi() {
  api.config = { seo: { title: null, description: null } };
  api.home = { blocks: DEFAULT_BLOCKS, banners: [banner(1)] };
  api.promotions = { active: [promotion()], upcoming: [], totals: { active: 1, products: 16 } };
  api.categories = [category('kiyim', 'Kiyim'), category('poyabzal', 'Poyabzal'), category('uy', 'Uy uchun', false)];
  api.products = (params) => {
    if (params.has('promotion')) return [onSale(1), onSale(2, { discountPercent: 25, salePrice: 179_000 })];
    if (params.get('isNew') === 'true') return [product(3, { isNew: true }), product(4, { isNew: true })];
    if (params.get('isHit') === 'true') return [product(5, { isHit: true })];
    return [];
  };
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const reply = (value: unknown) =>
  typeof value === 'number'
    ? json(value, { statusCode: value, code: value >= 500 ? 'INTERNAL' : 'NOT_FOUND', message: 'xato' })
    : json(200, value);

const fetchMock = vi.fn<typeof fetch>();
const requested = (pathname: string) =>
  fetchMock.mock.calls.map(([input]) => new URL(String(input))).filter((url) => url.pathname === pathname);

/* ---------- Server sahifasini testda chizish ---------- */

/**
 * Async server komponentlarini (sahifa, bloklar) oldindan hisoblab, oddiy element daraxtiga aylantiradi —
 * jsdom'da RSC yo'q. Mijoz komponentlari (slayder, taymer) odatdagidek chiziladi.
 */
async function resolveTree(node: ReactNode): Promise<ReactNode> {
  if (Array.isArray(node)) {
    const items = await Promise.all(node.map(resolveTree));
    return items.map((item, index) => createElement(Fragment, { key: index }, item));
  }
  if (!isValidElement(node)) return node;
  const element = node as ReactElement<{ children?: ReactNode }>;
  const { type } = element;
  if (typeof type === 'function' && type.constructor.name === 'AsyncFunction') {
    return resolveTree(await (type as (props: unknown) => Promise<ReactNode>)(element.props));
  }
  if (element.props.children === undefined) return element;
  return cloneElement(element, undefined, await resolveTree(element.props.children));
}

const pageElement = (locale: Locale, search?: Record<string, string>) =>
  HomePage({ params: Promise.resolve({ locale }), searchParams: search && Promise.resolve(search) });

async function renderHome(locale: Locale = 'uz', search?: Record<string, string>) {
  const tree = await resolveTree(await pageElement(locale, search));
  return render(
    <I18nProvider locale={locale} messages={getMessages(locale)}>
      {tree}
    </I18nProvider>,
  );
}

const headings = () => screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);

/* ---------- Brauzer API'lari ---------- */

const scrollTo = vi.fn();
let reducedMotion = false;

beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, writable: true, value: scrollTo });
});
afterAll(() => {
  delete (HTMLElement.prototype as Partial<HTMLElement>).scrollTo;
});

beforeEach(() => {
  resetApi();
  reducedMotion = false;
  scrollTo.mockClear();
  navigation.refresh.mockClear();
  resetRefreshOnExpiry();
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (input) => {
    const url = new URL(String(input));
    switch (url.pathname) {
      case '/site/config':
        return reply(api.config);
      case '/site/home':
        return reply(api.home);
      case '/catalog/promotions':
        return reply(api.promotions);
      case '/catalog/categories':
        return reply(typeof api.categories === 'number' ? api.categories : { items: api.categories });
      case '/catalog/products': {
        const list = api.products(url.searchParams);
        if (typeof list === 'number') return reply(list);
        // API dek: «Faqat mavjudlar» va sahifalash
        const items =
          url.searchParams.get('inStock') === 'true' ? list.filter((item) => item.availability.canOrder) : list;
        const page = Number(url.searchParams.get('page') ?? 1);
        const pageSize = Number(url.searchParams.get('pageSize') ?? 24);
        return reply({
          items: items.slice((page - 1) * pageSize, page * pageSize),
          total: items.length,
          page,
          pageSize,
        });
      }
      default:
        return reply(404);
    }
  });
  // Fixture sanalari (aksiya 27-dekabrgacha) haqiqiy kunga bog'liq bo'lmasin
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  vi.stubEnv('NEXT_PUBLIC_API_URL', 'http://api.test');
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('reduced-motion') && reducedMotion,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

/* ---------- Testlar ---------- */

describe('Bosh sahifa: bloklar tartibi', () => {
  it('TC1: bloklar admin tartibida (banner, aksiyalar, kategoriyalar, yangi, xit), oxirida afzalliklar', async () => {
    await renderHome();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Tarvuz market — onlayn doʻkon');
    expect(headings()).toEqual(['Banner 1', 'Aksiyalar', 'Kategoriyalar', 'Yangi', 'Xit', 'Afzalliklar']);
    // Mobil qidiruv qatori saqlangan
    expect(screen.getByRole('search')).toHaveAttribute('action', '/uz/search');
  });

  it('TC5: admin tartibni o‘zgartirsa va blokni yashirsa — saytda ham shunday', async () => {
    api.home = {
      blocks: [
        { type: 'CATEGORIES', title: 'Kategoriyalar' },
        { type: 'HIT_PRODUCTS', title: 'Ommabop' },
        { type: 'BANNERS', title: null },
        { type: 'NEW_PRODUCTS', title: null },
      ],
      banners: [banner(1)],
    };
    await renderHome();
    expect(headings()).toEqual(['Kategoriyalar', 'Ommabop', 'Banner 1', 'Yangi mahsulotlar', 'Afzalliklar']);
    // Yashirilgan «Aksiyalar» bloki uchun so'rov ham ketmaydi
    expect(requested('/catalog/promotions')).toHaveLength(0);
  });

  it('noma’lum blok turi o‘tkazib yuboriladi', async () => {
    api.home = {
      blocks: [{ type: 'REVIEWS' as never, title: 'Sharhlar' }, ...DEFAULT_BLOCKS.slice(2)],
      banners: [],
    };
    await renderHome();
    expect(headings()).toEqual(['Kategoriyalar', 'Yangi', 'Xit', 'Afzalliklar']);
  });

  it('API ga faqat ruxsat etilgan parametrlar ketadi (yangi, xit, aksiya mahsulotlari)', async () => {
    await renderHome();
    const queries = requested('/catalog/products').map((url) => Object.fromEntries(url.searchParams));
    expect(queries).toEqual(
      expect.arrayContaining([
        { lang: 'uz', promotion: '1', sort: 'discount', pageSize: '4' },
        // Avval mavjudlar; ular 8 tadan kam — qolgan joyga tugaganlar uchun butun ro'yxat boshi
        { lang: 'uz', isNew: 'true', inStock: 'true', sort: 'new', page: '1', pageSize: '8' },
        { lang: 'uz', isNew: 'true', sort: 'new', page: '1', pageSize: '8' },
        { lang: 'uz', isHit: 'true', inStock: 'true', sort: 'popular', page: '1', pageSize: '8' },
        { lang: 'uz', isHit: 'true', sort: 'popular', page: '1', pageSize: '8' },
        // «Barcha mahsulotlar»: katalogdagidek — mavjudlarning birinchi 12 tasi va jami son
        { lang: 'uz', inStock: 'true', sort: 'popular', page: '1', pageSize: '12' },
        { lang: 'uz', sort: 'popular', page: '1', pageSize: '1' },
      ]),
    );
    expect(queries).toHaveLength(7);
  });

  it('C: API sekin — sahifa tanasi o‘z chegarasida, o‘rnida skeleton (birinchi ochilishda muddatdan keyin, sayt ichida darhol)', async () => {
    const page = (await pageElement('uz')) as ReactElement<{ children: ReactNode }>;
    const main = Children.toArray(page.props.children).find(
      (child): child is ReactElement<{ children: ReactNode }> => isValidElement(child) && child.type === 'main',
    );
    const boundary = Children.toArray(main?.props.children).find(
      (child): child is ReactElement<{ fallback: ReactElement }> => isValidElement(child) && child.type === NavSuspense,
    );
    expect(boundary?.props.fallback.type).toBe(HomeSkeleton);

    const { container } = render(<HomeSkeleton />);
    expect(container.querySelectorAll('.animate-shimmer').length).toBeGreaterThan(10);
    expect(container.textContent).toBe('');
    expect([...container.children].every((child) => child.getAttribute('aria-hidden') === 'true')).toBe(true);
  });
});

describe('Sahifa sarlavhasi (ko‘rinmas h1) — Google sarlavhasi bilan bir xil', () => {
  const h1 = () => screen.getByRole('heading', { level: 1 });

  it('admin «Sozlamalar» da yozgan sarlavha; /site/config sahifa tilida, bitta so‘rov', async () => {
    api.config = { seo: { title: 'Tarvuz market — atirlar va kosmetika', description: 'Atirlar Toshkentda.' } };
    await renderHome();
    expect(h1()).toHaveTextContent('Tarvuz market — atirlar va kosmetika');
    expect(h1()).toHaveClass('sr-only');
    // Sahifada React `cache`: layout va metadata bilan bitta so'rov — sahifaning o'zi ham bittadan ortiq so'ramaydi
    expect(requested('/site/config').map((url) => url.searchParams.get('lang'))).toEqual(['uz']);
  });

  it('ruscha sarlavha', async () => {
    api.config = { seo: { title: 'Tarvuz market — парфюмерия и косметика', description: null } };
    await renderHome('ru');
    expect(h1()).toHaveTextContent('Tarvuz market — парфюмерия и косметика');
    expect(requested('/site/config').map((url) => url.searchParams.get('lang'))).toEqual(['ru']);
  });

  it('kiritilmagan (null) yoki eski API (`seo` yo‘q) — lug‘atdagi sarlavha', async () => {
    const { unmount } = await renderHome('ru');
    expect(h1()).toHaveTextContent('Tarvuz market — интернет-магазин');
    unmount();

    api.config = {};
    await renderHome();
    expect(h1()).toHaveTextContent('Tarvuz market — onlayn doʻkon');
  });

  it('C: /site/config xato bersa — lug‘atdagi sarlavha, bloklar odatdagidek (sahifa yiqilmaydi)', async () => {
    api.config = 503;
    await renderHome();
    expect(h1()).toHaveTextContent('Tarvuz market — onlayn doʻkon');
    expect(headings()).toEqual(['Banner 1', 'Aksiyalar', 'Kategoriyalar', 'Yangi', 'Xit', 'Afzalliklar']);
  });
});

describe('Banner slayderi', () => {
  it('TC2: banner — havola: sayt yo‘li til bilan, https — yangi oynada, yo‘li yo‘q — bosilmaydi', async () => {
    api.home = {
      blocks: [{ type: 'BANNERS', title: null }],
      banners: [
        banner(1),
        banner(2, { path: 'https://t.me/nafis', buttonText: null }),
        banner(3, { path: null }),
        banner(4, { path: 'javascript:alert(1)' }),
      ],
    };
    await renderHome();
    const first = screen.getByRole('link', { name: /Banner 1/ });
    expect(first).toHaveAttribute('href', '/uz/promotions?promotion=1');
    expect(first).toHaveTextContent('Aksiyani koʻrish');
    // Tugmadagi strelka faqat mobil maketda (desktop tugmasi — faqat matn)
    expect(first.querySelector('svg')).toHaveClass('md:hidden');

    const external = screen.getByRole('link', { name: /Banner 2/ });
    expect(external).toHaveAttribute('href', 'https://t.me/nafis');
    expect(external).toHaveAttribute('target', '_blank');
    expect(external).toHaveAttribute('rel', 'noopener noreferrer');

    expect(screen.getByRole('heading', { name: 'Banner 3' }).closest('a')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Banner 4' }).closest('a')).toBeNull();
    // Havolasiz bannerda bosilmaydigan «tugma» ham yo'q
    expect(within(screen.getByRole('group', { name: '3 / 4' })).queryByText('Aksiyani koʻrish')).toBeNull();
  });

  it('karusel, slaydlar «1 / 3», rasm: mobil yo‘q bo‘lsa desktop rasmi, birinchisi darhol yuklanadi', async () => {
    api.home = {
      blocks: [{ type: 'BANNERS', title: null }],
      banners: [
        banner(1),
        banner(2, { image: { desktop: image('d2'), mobile: { ...image('m2'), width: 750 } } }),
        banner(3, { image: { desktop: { ...image('d3'), width: null, height: null }, mobile: null } }),
      ],
    };
    const { container } = await renderHome();
    const carousel = screen.getByRole('region', { name: 'Bannerlar' });
    expect(carousel).toHaveAttribute('aria-roledescription', 'carousel');
    expect(carousel).toHaveClass('-mt-2');
    const slides = within(carousel).getAllByRole('group');
    expect(slides.map((slide) => slide.getAttribute('aria-label'))).toEqual(['1 / 3', '2 / 3', '3 / 3']);
    expect(slides[0]).toHaveAttribute('aria-roledescription', 'slide');

    const images = container.querySelectorAll('picture img');
    expect(images[0]).toHaveAttribute('src', 'http://media.test/banner-1.jpg');
    expect(images[0]).toHaveAttribute('fetchpriority', 'high');
    expect(images[0]).toHaveAttribute('alt', '');
    expect(images[1]).toHaveAttribute('src', 'http://media.test/m2.jpg');
    expect(images[1]).toHaveAttribute('loading', 'lazy');
    const sources = (slide: HTMLElement) =>
      [...slide.querySelectorAll('source')].map((s) => [s.getAttribute('media'), s.srcset, s.getAttribute('sizes')]);
    // sizes — object-cover bilan chiziladigan en: 750×560 rasm 184 px bo'yda 247 px, 1440×560 — 420 px bo'yda
    // 1080 px (kartochka eni 116 / 596 px emas). Asl rasm — eng katta nomzod.
    expect(sources(slides[1]!)).toEqual([
      ['(min-width: 900px)', 'http://media.test/d2-800.avif 800w, http://media.test/d2.jpg 1440w', '1080px'],
      ['(min-width: 900px)', 'http://media.test/d2.jpg', null],
      [null, 'http://media.test/m2-800.avif 800w, http://media.test/m2.jpg 750w', '247px'],
    ]);
    // Mobil rasm yo'q — desktop rasmi mobil kartochkada 184 px bo'yda 474 px chiziladi
    expect(sources(slides[0]!)[2]).toEqual([
      null,
      'http://media.test/banner-1-800.avif 800w, http://media.test/banner-1.jpg 1440w',
      '474px',
    ]);
    // O'lchami noma'lum — kartochka eni, asl rasm nomzodsiz
    expect(sources(slides[2]!)).toEqual([
      ['(min-width: 900px)', 'http://media.test/d3-800.avif 800w', '596px'],
      ['(min-width: 900px)', 'http://media.test/d3.jpg', null],
      [null, 'http://media.test/d3-800.avif 800w', '116px'],
    ]);
  });

  it('TC2: tugmalar va nuqtalar bannerni suradi, faol nuqta almashadi, oxiridan boshiga qaytadi', async () => {
    api.home = { blocks: [{ type: 'BANNERS', title: null }], banners: [banner(1), banner(2), banner(3)] };
    await renderHome();
    screen.getAllByRole('group').forEach((slide, index) => {
      Object.defineProperty(slide, 'offsetLeft', { configurable: true, value: 4 + index * 420 });
    });
    const dot = (n: number) => screen.getByRole('button', { name: `${n}-bannerga oʻtish` });
    expect(dot(1)).toHaveAttribute('aria-current', 'true');
    // Mobilda yagona tugmalar: bosish maydoni 44 px baland, kamida 24 px eni (6 px nuqta + 9 px×2), nuqta — ichidagi span
    for (const n of [1, 2, 3]) {
      expect(dot(n)).not.toHaveClass('hit-area');
      expect(dot(n)).toHaveClass('pt-2.5', 'pb-7', 'px-[9px]', 'md:py-[19px]');
    }

    fireEvent.click(screen.getByRole('button', { name: 'Keyingi banner' }));
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 420, behavior: 'smooth' });
    expect(dot(2)).toHaveAttribute('aria-current', 'true');
    expect(dot(1)).not.toHaveAttribute('aria-current');

    fireEvent.click(screen.getByRole('button', { name: 'Oldingi banner' }));
    fireEvent.click(screen.getByRole('button', { name: 'Oldingi banner' }));
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 840, behavior: 'smooth' });
    expect(dot(3)).toHaveAttribute('aria-current', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Keyingi banner' }));
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 0, behavior: 'smooth' });
    expect(dot(1)).toHaveAttribute('aria-current', 'true');

    // Harakat kamaytirilgan — sakrab o'tadi
    reducedMotion = true;
    fireEvent.click(dot(2));
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 420, behavior: 'auto' });
    expect(dot(2)).toHaveAttribute('aria-current', 'true');
  });

  it('TC2: barmoq bilan surilganda faol nuqta banner joyiga qarab yangilanadi', async () => {
    api.home = { blocks: [{ type: 'BANNERS', title: null }], banners: [banner(1), banner(2), banner(3)] };
    await renderHome();
    const slides = screen.getAllByRole('group');
    slides.forEach((slide, index) => {
      Object.defineProperty(slide, 'offsetLeft', { configurable: true, value: 4 + index * 420 });
    });
    const track = slides[0]!.parentElement!;
    Object.defineProperty(track, 'scrollLeft', { configurable: true, value: 830 });
    await act(async () => {
      fireEvent.scroll(track);
      await new Promise((resolve) => requestAnimationFrame(resolve));
    });
    expect(screen.getByRole('button', { name: '3-bannerga oʻtish' })).toHaveAttribute('aria-current', 'true');
  });

  it('bitta banner — tugma va nuqtalar yo‘q; ruscha nomlar', async () => {
    api.home = { blocks: [{ type: 'BANNERS', title: null }], banners: [banner(1)] };
    await renderHome('ru');
    expect(screen.getByRole('region', { name: 'Баннеры' })).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('ruscha tugma nomlari', async () => {
    api.home = { blocks: [{ type: 'BANNERS', title: null }], banners: [banner(1), banner(2)] };
    await renderHome('ru');
    expect(screen.getByRole('button', { name: 'Предыдущий баннер' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Следующий баннер' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Перейти к баннеру 2' })).toBeInTheDocument();
  });

  it('fon: admin rangi CSS o‘zgaruvchisida; och fonda matn to‘q, to‘q fonda oq', async () => {
    api.home = {
      blocks: [{ type: 'BANNERS', title: null }],
      banners: [banner(1, { backgroundColor: '#EDE7DF' }), banner(2, { backgroundColor: null })],
    };
    await renderHome();
    const light = screen.getByRole('link', { name: /Banner 1/ });
    expect(light.style.getPropertyValue('--banner-bg')).toBe('#EDE7DF');
    expect(light.className).toContain('text-ink');
    const dark = screen.getByRole('link', { name: /Banner 2/ });
    expect(dark.style.getPropertyValue('--banner-bg')).toBe('var(--color-brand)');
    expect(dark.className).toContain('text-white');
  });

  it('a3-02: uzun nom (150 belgigacha) slayd bo‘yini oshirmaydi — bo‘yi qat’iy, nom qatorlari kesiladi', async () => {
    const long =
      'Qishki kolleksiya: issiq kurtkalar, sviterlar va sharflarga katta chegirmalar, faqat shu haftada! '.repeat(2);
    api.home = {
      blocks: [{ type: 'BANNERS', title: null }],
      banners: [banner(1, { title: long.slice(0, 150) }), banner(2, { title: 'Qisqa' })],
    };
    await renderHome();
    for (const slide of screen.getAllByRole('link', { name: /Qishki|Qisqa/ })) {
      // Telefon: 224 px (rasm 116×184), desktop: 420 px — admindagi qirqish ramkasi shu o'lchamlar bilan
      expect(slide).toHaveClass('h-56', 'md:h-[420px]');
      expect(slide.className).not.toMatch(/min-h-/);
      const [text, picture] = [...slide.children] as HTMLElement[];
      expect(text).toHaveClass('overflow-hidden');
      expect(text!.className).not.toMatch(/min-h-\[420px\]/);
      expect(picture!.className).not.toMatch(/min-h-/);
      // Nom: telefon 4 qator, 900–1199 px 5 qator (44 px), kattaroq ekranda 4 qator (54 px)
      expect(within(slide).getByRole('heading', { level: 2 })).toHaveClass(
        'line-clamp-4',
        'md:line-clamp-5',
        'lg:line-clamp-4',
      );
    }
    // Ekran o'quvchi va qidiruv uchun nom to'liq (kesish faqat ko'rinishda)
    expect(screen.getByRole('heading', { name: long.slice(0, 150) })).toBeInTheDocument();
  });

  it("C: banner yo'q — joyi yopiladi (karusel umuman chiqmaydi)", async () => {
    api.home = { blocks: DEFAULT_BLOCKS, banners: [] };
    await renderHome();
    expect(screen.queryByRole('region', { name: 'Bannerlar' })).toBeNull();
    expect(headings()[0]).toBe('Aksiyalar');
    // Birinchi bo'lim qidiruv qatoriga yopishmaydi: main mobilda 12 px yuqori chet beradi (banner esa −8 px)
    expect(screen.getByRole('main')).toHaveClass('pt-3');
  });
});

describe('Aksiyalar bloki', () => {
  it('TC3: kartochkada foiz, yangi va eski narx, detail havolasi; katta chegirma birinchi', async () => {
    await renderHome();
    const section = screen.getByRole('region', { name: 'Aksiyalar' });
    const cards = within(section).getAllByRole('link', { name: /Mahsulot/ });
    expect(cards.map((card) => card.getAttribute('href'))).toEqual([
      '/uz/product/mahsulot-2',
      '/uz/product/mahsulot-1',
    ]);
    const card = cards[1]!;
    expect(within(card).getByText('−20%')).toBeInTheDocument();
    expect(plain(card.querySelector('.text-sale')?.textContent)).toBe('Chegirmali narx: 189 000 soʻm');
    expect(plain(card.querySelector('s')?.textContent)).toBe('Eski narx: 239 000');
  });

  it('bir nechta aksiya: eng tez tugaydigan 3 tasi, takrorlanmaydi, ko‘pi bilan 4 ta kartochka', async () => {
    api.promotions = {
      active: [
        promotion({ id: 1, endsAt: iso(5 * 24 * 60 * MINUTE) }),
        promotion({ id: 2, endsAt: iso(3 * 24 * 60 * MINUTE), showTimer: false }),
        promotion({ id: 3, endsAt: iso(9 * 24 * 60 * MINUTE) }),
        promotion({ id: 4, endsAt: iso(20 * 24 * 60 * MINUTE) }),
      ],
      upcoming: [],
      totals: { active: 4, products: 10 },
    };
    api.products = (params) => {
      const id = Number(params.get('promotion'));
      if (!id) return [];
      return [onSale(id * 10, { discountPercent: id * 5 }), onSale(1, { discountPercent: 1 }), onSale(id * 10 + 1)];
    };
    await renderHome();
    const ids = requested('/catalog/products')
      .map((url) => url.searchParams.get('promotion'))
      .filter(Boolean);
    expect(ids.sort()).toEqual(['1', '2', '3']);
    const cards = within(screen.getByRole('region', { name: 'Aksiyalar' })).getAllByRole('link', { name: /Mahsulot/ });
    expect(cards).toHaveLength(4);
    expect(new Set(cards.map((card) => card.getAttribute('href'))).size).toBe(4);
    // Taymer — eng tez tugaydigan, taymeri yoqilgan aksiyaniki: id 2 birinchi tugaydi, lekin taymeri o'chiq — id 1 (5 kun)
    expect(screen.getAllByRole('timer')).toHaveLength(1);
    expect(screen.getByRole('timer')).toHaveTextContent('Tugashiga 5 kun 00:00 qoldi');
  });

  it('TC4: taymer har daqiqa yangilanadi, tugaganda yo‘qoladi va blok serverdan yangilanadi', async () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    const endsAt = iso(2 * MINUTE + 30_000);
    api.promotions = { active: [promotion({ endsAt })], upcoming: [], totals: { active: 1, products: 1 } };
    api.products = (params) => (params.has('promotion') ? [onSale(1, { saleEndsAt: endsAt })] : []);
    await renderHome();

    const timer = screen.getByRole('timer');
    expect(timer).toHaveTextContent('Tugashiga 00:03 qoldi');
    expect(timer).toHaveAttribute('aria-label', 'Aksiya tugashiga 3 daqiqa qoldi');

    act(() => vi.advanceTimersByTime(30_000));
    expect(screen.getByRole('timer')).toHaveTextContent('Tugashiga 00:02 qoldi');
    act(() => vi.advanceTimersByTime(60_000));
    expect(screen.getByRole('timer')).toHaveTextContent('Tugashiga 00:01 qoldi');

    act(() => vi.advanceTimersByTime(59_999));
    expect(screen.getByRole('timer')).toHaveTextContent('Tugashiga 00:01 qoldi');
    act(() => vi.advanceTimersByTime(1));
    expect(screen.queryByRole('timer')).toBeNull();
    expect(navigation.refresh).not.toHaveBeenCalled();

    // +1 s — server tugagan aksiyani endi ko'rsatmaydi; +35 s — API ning 30 soniyalik tekshiruvidan keyin
    act(() => vi.advanceTimersByTime(1_000));
    expect(navigation.refresh).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(34_000));
    expect(navigation.refresh).toHaveBeenCalledTimes(2);
  });

  it('TC4: muddati o‘tgan aksiya (API hali «faol» deb qaytaradi) — blok chiqmaydi', async () => {
    api.promotions = {
      active: [promotion({ endsAt: iso(-5_000) })],
      upcoming: [],
      totals: { active: 1, products: 1 },
    };
    await renderHome();
    expect(screen.queryByRole('region', { name: 'Aksiyalar' })).toBeNull();
    expect(requested('/catalog/products').filter((url) => url.searchParams.has('promotion'))).toHaveLength(0);
  });

  it('ruscha taymer: «До конца акции: 2 дня 14:32»', async () => {
    api.promotions = {
      active: [promotion({ endsAt: iso((2 * 24 * 60 + 14 * 60 + 32) * MINUTE) })],
      upcoming: [],
      totals: { active: 1, products: 1 },
    };
    await renderHome('ru');
    const timer = screen.getByRole('timer');
    expect(timer).toHaveTextContent('До конца акции: 2 дня 14:32');
    expect(timer).toHaveAttribute('aria-label', 'До конца акции: 2 дня 14 часов 32 минуты');
  });

  it('taymeri o‘chirilgan aksiya — taymer chiqmaydi, blok chiqadi', async () => {
    api.promotions = {
      active: [promotion({ showTimer: false })],
      upcoming: [],
      totals: { active: 1, products: 2 },
    };
    await renderHome();
    expect(screen.getByRole('region', { name: 'Aksiyalar' })).toBeInTheDocument();
    expect(screen.queryByRole('timer')).toBeNull();
  });

  it("C: aksiya yo'q yoki bosh sahifada ko'rsatilmaydi — blok chiqmaydi", async () => {
    api.promotions = {
      active: [promotion({ showOnHome: false })],
      upcoming: [],
      totals: { active: 1, products: 16 },
    };
    const first = await renderHome();
    expect(screen.queryByRole('region', { name: 'Aksiyalar' })).toBeNull();
    first.unmount();

    api.promotions = { active: [], upcoming: [], totals: { active: 0, products: 0 } };
    await renderHome();
    expect(screen.queryByRole('region', { name: 'Aksiyalar' })).toBeNull();
    expect(screen.getByRole('region', { name: 'Kategoriyalar' })).toBeInTheDocument();
  });

  it('taymer server render qilgan paytdagi vaqtni ko‘rsatadi — gidratsiyada matn farqi yo‘q', () => {
    // Server sahifani bir soat oldin chizgan (masalan, kesh) — brauzer soatidan qat'i nazar server matni
    const html = renderToString(
      <I18nProvider locale="uz" messages={getMessages('uz')}>
        <PromoTimer endsAt={iso(26 * 60 * MINUTE)} serverNow={NOW - 60 * MINUTE} />
      </I18nProvider>,
    );
    expect(html).toContain('Tugashiga 1 kun 03:00 qoldi');
  });
});

describe('Kategoriyalar, yangi va xit bloklari', () => {
  it('kategoriyalar: faqat bosh sahifadagilari, katalogga havola, ikonka yo‘q — umumiy belgi', async () => {
    api.categories = [
      { ...category('kiyim', 'Kiyim'), icon: { url: 'http://media.test/kiyim.svg' } },
      category('poyabzal', 'Poyabzal'),
      category('uy', 'Uy uchun', false),
    ];
    await renderHome();
    const section = screen.getByRole('region', { name: 'Kategoriyalar' });
    const tiles = within(section).getAllByRole('listitem');
    expect(tiles.map((tile) => tile.textContent)).toEqual(['Kiyim', 'Poyabzal']);
    expect(within(tiles[0]!).getByRole('link')).toHaveAttribute('href', '/uz/catalog/kiyim');
    expect(tiles[0]!.querySelector('img')).toHaveAttribute('src', 'http://media.test/kiyim.svg');
    expect(tiles[1]!.querySelector('img')).toBeNull();
    expect(tiles[1]!.querySelector('svg')).toBeInTheDocument();
  });

  it('kategoriya yo‘q — blok chiqmaydi', async () => {
    api.categories = [category('uy', 'Uy uchun', false)];
    await renderHome();
    expect(screen.queryByRole('region', { name: 'Kategoriyalar' })).toBeNull();
  });

  it('yangi mahsulotlar: 8 tagacha kartochka, «Yangi» belgisi', async () => {
    api.products = (params) =>
      params.get('isNew') === 'true' ? Array.from({ length: 8 }, (_, i) => product(i + 1, { isNew: true })) : [];
    await renderHome();
    const section = screen.getByRole('region', { name: 'Yangi' });
    expect(within(section).getAllByRole('listitem')).toHaveLength(8);
    expect(within(section).getAllByText('Yangi', { selector: 'span' })).toHaveLength(8);
    expect(screen.queryByRole('region', { name: 'Xit' })).toBeNull();
  });

  it('yangi va xit: katalogdagidek tugagan oxirida — mavjudlar 8 tadan ko‘p bo‘lsa chiqmaydi, joyini mavjud oladi', async () => {
    const soldOut = { code: 'OUT_OF_STOCK', label: 'Tugagan', canOrder: false, maxQuantity: 0 } as const;
    // API tartibi (yangi): 5-chi tugagan; 9-chi (mavjud) 8 talik blokdan tushib qolardi
    api.products = (params) =>
      params.get('isNew') === 'true'
        ? Array.from({ length: 10 }, (_, i) =>
            product(i + 1, { isNew: true, ...(i + 1 === 5 ? { availability: soldOut } : {}) }),
          )
        : [];
    const view = await renderHome();
    const names = (region: string) =>
      within(screen.getByRole('region', { name: region }))
        .getAllByRole('link', { name: /Mahsulot/ })
        .map((link) => link.getAttribute('href'));
    expect(names('Yangi')).toEqual([1, 2, 3, 4, 6, 7, 8, 9].map((id) => `/uz/product/mahsulot-${id}`));
    expect(within(screen.getByRole('region', { name: 'Yangi' })).queryByText('Tugagan')).toBeNull();
    // Bitta so'rov: mavjudlar yetarli
    expect(requested('/catalog/products').filter((url) => url.searchParams.get('isNew') === 'true')).toHaveLength(1);
    view.unmount();

    // Mavjudlar kam (3 ta) — ular birinchi, keyin tugaganlar o'sha tartibda («Barchasi» boshidagidek)
    api.products = (params) =>
      params.get('isHit') === 'true'
        ? [1, 2, 3, 4, 5].map((id) =>
            product(id, { isHit: true, ...(id === 1 || id === 3 ? { availability: soldOut } : {}) }),
          )
        : [];
    await renderHome();
    expect(names('Xit')).toEqual([2, 4, 5, 1, 3].map((id) => `/uz/product/mahsulot-${id}`));
  });

  it('TC4: chegirma muddati o‘tgan mahsulot — oddiy narx, foiz belgisi yo‘q; tekshiruvdan keyin yangilanadi', async () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    api.promotions = { active: [], upcoming: [], totals: { active: 0, products: 0 } };
    api.products = (params) =>
      params.get('isNew') === 'true' ? [onSale(7, { isNew: true, saleEndsAt: iso(-5_000) })] : [];
    await renderHome();
    const card = within(screen.getByRole('region', { name: 'Yangi' })).getByRole('link', { name: /Mahsulot 7/ });
    expect(within(card).queryByText('−20%')).toBeNull();
    expect(within(card).getByText('Yangi')).toBeInTheDocument();
    expect(card.querySelector('s')).toBeNull();
    expect(plain(card.querySelector('.text-ink.font-display')?.textContent)).toBe('239 000 soʻm');
    // API 30 soniyada narxni qayta hisoblaydi — tugaganidan 35 s keyin blok yangilanadi
    act(() => vi.advanceTimersByTime(30_000));
    expect(navigation.refresh).toHaveBeenCalledTimes(1);
  });

  it('C: rasmsiz mahsulot — o‘rnini bosuvchi fon', async () => {
    await renderHome();
    expect(screen.getByRole('img', { name: 'Rasm: Mahsulot 5' })).toBeInTheDocument();
  });

  it('TC6: «Barchasi» havolalari (uz)', async () => {
    await renderHome();
    const link = (title: string) => screen.getByRole('link', { name: new RegExp(`\\(${title}\\)$`) });
    expect(link('Kategoriyalar')).toHaveAttribute('href', '/uz/catalog');
    expect(link('Aksiyalar')).toHaveAttribute('href', '/uz/promotions');
    expect(link('Yangi')).toHaveAttribute('href', '/uz/catalog?isNew=1&sort=new');
    expect(link('Xit')).toHaveAttribute('href', '/uz/catalog?isHit=1');
    // Mobil — qisqa, desktop — to'liq matn; ekran o'quvchiga bo'lim nomi bilan
    expect(link('Kategoriyalar')).toHaveTextContent('BarchasiBarcha kategoriyalar (Kategoriyalar)');
    expect(link('Aksiyalar')).toHaveTextContent('BarchasiBarcha aksiyalar (Aksiyalar)');
    expect(link('Yangi')).toHaveTextContent('BarchasiHammasini koʻrish (Yangi)');
    // Matn qatori 20–24 px — bosish maydoni ::after bilan 44 px
    for (const title of ['Kategoriyalar', 'Aksiyalar', 'Yangi', 'Xit']) {
      expect(link(title)).toHaveClass('relative', 'after:absolute', 'after:-inset-y-3');
    }
  });

  it('TC6: «Все» havolalari (ru) va lug‘atdagi sarlavhalar', async () => {
    api.home = {
      blocks: DEFAULT_BLOCKS.map((block) => ({ ...block, title: null })),
      banners: [],
    };
    await renderHome('ru');
    expect(headings()).toEqual(['Акции', 'Категории', 'Новинки', 'Хиты продаж', 'Преимущества']);
    const link = (title: string) => screen.getByRole('link', { name: new RegExp(`\\(${title}\\)$`) });
    expect(link('Категории')).toHaveAttribute('href', '/ru/catalog');
    expect(link('Категории')).toHaveTextContent('ВсеВсе категории (Категории)');
    expect(link('Акции')).toHaveAttribute('href', '/ru/promotions');
    expect(link('Акции')).toHaveTextContent('Все акцииВсе акции (Акции)');
    expect(link('Новинки')).toHaveAttribute('href', '/ru/catalog?isNew=1&sort=new');
    expect(link('Хиты продаж')).toHaveAttribute('href', '/ru/catalog?isHit=1');
    expect(link('Хиты продаж')).toHaveTextContent('ВсеСмотреть все (Хиты продаж)');
  });
});

describe('«Barcha mahsulotlar» — butun katalog, pastga surilganda davomi o‘zi keladi', () => {
  const photo = (id: number) => ({ url: `http://media.test/p${id}.jpg`, alt: null, width: 800, height: 1000 });

  /** Katalogda `count` ta mahsulot (bloklar so'rovlari — odatdagidek); API dek ko'rsatilganlar (`exclude`) chiqariladi */
  function withCatalog(count: number) {
    const base = api.products;
    api.products = (params) => {
      if (params.has('promotion') || params.has('isNew') || params.has('isHit')) return base(params);
      const excluded = new Set((params.get('exclude') ?? '').split(',').filter(Boolean).map(Number));
      return Array.from({ length: count }, (_, index) => product(101 + index, { image: photo(101 + index) })).filter(
        (item) => !excluded.has(item.id),
      );
    };
  }
  const region = () => screen.getByRole('region', { name: 'Barcha mahsulotlar' });
  const cards = () => within(region()).getAllByRole('listitem');

  afterEach(() => {
    // Avval komponentlar olib tashlanadi (kutilayotgan effektlar IntersectionObserver stubi bor paytda ishlaydi),
    // keyin fayl oxiridagi `unstubAllGlobals`
    cleanup();
    window.history.replaceState(null, '', '/');
  });

  it('bloklardan keyin, afzalliklardan oldin: birinchi 12 tasi, son, «Hammasini koʻrish» — katalogga', async () => {
    withCatalog(15);
    await renderHome();
    expect(headings()).toEqual([
      'Banner 1',
      'Aksiyalar',
      'Kategoriyalar',
      'Yangi',
      'Xit',
      'Barcha mahsulotlar',
      'Afzalliklar',
    ]);
    expect(cards()).toHaveLength(12);
    expect(within(cards()[0]!).getByRole('link')).toHaveAttribute('href', '/uz/product/mahsulot-101');
    expect(plain(within(region()).getByText(/tadan/).textContent)).toBe('15 tadan 12 tasi koʻrsatildi');
    const link = screen.getByRole('link', { name: /\(Barcha mahsulotlar\)$/ });
    expect(link).toHaveAttribute('href', '/uz/catalog');
    expect(link).toHaveTextContent('BarchasiHammasini koʻrish (Barcha mahsulotlar)');
  });

  it("pastga surilganda — tugmasiz keyingilari, URL'da `page` (orqaga qaytganda o'sha joy)", async () => {
    const live = new Set<() => void>();
    let visible = false;
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        private readonly notify: () => void;
        constructor(callback: (entries: Partial<IntersectionObserverEntry>[]) => void) {
          this.notify = () => callback([{ isIntersecting: visible }]);
        }
        observe() {
          live.add(this.notify);
        }
        disconnect() {
          live.delete(this.notify);
        }
      },
    );
    window.history.replaceState(null, '', '/uz');
    withCatalog(15);
    await renderHome();
    expect(cards()).toHaveLength(12);
    expect(within(region()).queryByRole('button', { name: 'Yana yuklash' })).toBeNull();

    visible = true;
    act(() => live.forEach((notify) => notify()));
    await waitFor(() => expect(cards()).toHaveLength(15));
    expect(plain(within(region()).getByText(/tadan/).textContent)).toBe('15 tadan 15 tasi koʻrsatildi');
    expect(`${window.location.pathname}${window.location.search}`).toBe('/uz?page=2');
  });

  it("`?page=2` (sahifa yangilandi, havola ulashildi, aksiya tugab server qayta chizdi) — ro'yxat qisqarmaydi", async () => {
    withCatalog(30);
    await renderHome('uz', { page: '2' });
    expect(cards()).toHaveLength(24);
    expect(plain(within(region()).getByText(/tadan/).textContent)).toBe('30 tadan 24 tasi koʻrsatildi');
    cleanup();

    // Katalog qisqargan (yoki URL'dagi son katta) — bori, son to'g'ri
    withCatalog(15);
    await renderHome('uz', { page: '9' });
    expect(cards()).toHaveLength(15);
    expect(plain(within(region()).getByText(/tadan/).textContent)).toBe('15 tadan 15 tasi koʻrsatildi');
  });

  it('ruscha: «Все товары», «Смотреть все»', async () => {
    withCatalog(3);
    await renderHome('ru');
    const link = screen.getByRole('link', { name: /\(Все товары\)$/ });
    expect(link).toHaveAttribute('href', '/ru/catalog');
    expect(link).toHaveTextContent('ВсеСмотреть все (Все товары)');
  });

  it('LCP: yuqorida mahsulotlar bloki bo‘lmasa — birinchi 2 rasm darhol; bo‘lsa — hammasi lazy', async () => {
    const loading = () =>
      [...region().querySelectorAll('img')].slice(0, 3).map((img) => img.getAttribute('fetchpriority'));
    withCatalog(4);
    api.home = { blocks: [{ type: 'CATEGORIES', title: null }], banners: [] };
    const view = await renderHome();
    expect(loading()).toEqual(['high', 'high', null]);
    view.unmount();

    api.home = { blocks: DEFAULT_BLOCKS, banners: [] };
    const blocks = await renderHome();
    expect(loading()).toEqual([null, null, null]);
    blocks.unmount();

    // Bloklar bor, lekin bo'sh chiqdi (aksiya bosh sahifada emas, yangi/xit belgilanmagan) — yuqorida kartochka yo'q
    api.promotions = { active: [promotion({ showOnHome: false })], upcoming: [], totals: { active: 1, products: 16 } };
    const base = api.products;
    api.products = (params) => (params.has('isNew') || params.has('isHit') ? [] : base(params));
    await renderHome();
    expect(screen.queryByRole('region', { name: 'Aksiyalar' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Yangi' })).toBeNull();
    expect(loading()).toEqual(['high', 'high', null]);
  });
});

describe('Afzalliklar va xatolar', () => {
  it('TC7: afzalliklar matni — «Koʻrib, keyin toʻlaysiz» (uz)', async () => {
    await renderHome();
    const items = within(screen.getByRole('region', { name: 'Afzalliklar' })).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      'Yetkazib berishToshkent va viloyatlarga',
      'Koʻrib, keyin toʻlaysizToʻlov mahsulot qoʻlingizga yetganda',
      'Telegram orqali maslahatSavollaringizga tez javob beramiz',
    ]);
  });

  it('TC7: afzalliklar (ru)', async () => {
    await renderHome('ru');
    const items = within(screen.getByRole('region', { name: 'Преимущества' })).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      'ДоставкаПо Ташкенту и во все регионы',
      'Сначала смотрите, потом платитеОплата при получении товара',
      'Консультация в TelegramБыстро ответим на ваши вопросы',
    ]);
  });

  it('C: /site/home ishlamasa — standart tartib, sarlavhalar lug‘atdan, sahifa ochiladi', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    api.home = 503;
    await renderHome();
    expect(headings()).toEqual(['Aksiyalar', 'Kategoriyalar', 'Yangi mahsulotlar', 'Xit mahsulotlar', 'Afzalliklar']);
    expect(screen.queryByRole('region', { name: 'Bannerlar' })).toBeNull();
    expect(error).toHaveBeenCalledWith(expect.stringContaining('[home]'), expect.anything());
  });

  it('C: bitta blok xato bersa — faqat o‘sha blok chiqmaydi', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    api.products = (params) => {
      if (params.get('isHit') === 'true') return 500;
      if (params.has('promotion')) return [onSale(1)];
      return params.get('isNew') === 'true' ? [product(3, { isNew: true })] : 500;
    };
    api.categories = 503;
    await renderHome();
    expect(headings()).toEqual(['Banner 1', 'Aksiyalar', 'Yangi', 'Afzalliklar']);
    expect(error).toHaveBeenCalledWith('[home] HIT_PRODUCTS:', expect.anything());
    expect(error).toHaveBeenCalledWith('[home] CATEGORIES:', expect.anything());
    expect(error).toHaveBeenCalledWith('[home] ALL_PRODUCTS:', expect.anything());
  });

  it('C: aksiyalar ro‘yxati xato bersa — aksiyalar bloki chiqmaydi', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    api.promotions = 500;
    await renderHome();
    expect(screen.queryByRole('region', { name: 'Aksiyalar' })).toBeNull();
    expect(error).toHaveBeenCalledWith('[home] PROMOTIONS:', expect.anything());
  });
});

describe('Muddat tugaganda yangilanish (RefreshOnExpiry)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  });

  it('TC4: qadam sahifa chizilgandan keyin o‘tib ketgan (Orqaga, kesh) — darhol bitta yangilanish', () => {
    render(<RefreshOnExpiry at={NOW - 60_000} renderedAt={NOW - 120_000} />);
    expect(navigation.refresh).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(60_000));
    expect(navigation.refresh).toHaveBeenCalledTimes(1);
  });

  it('yangi chizilgan sahifa: o‘tgan qadam takrorlanmaydi, qolgani vaqtida — aylanib qolmaydi', () => {
    // +1 s qadam chizishdan oldin o'tgan (sahifada hisobga olingan), +35 s qadam 25 s dan keyin
    render(<RefreshOnExpiry at={NOW - 10_000} renderedAt={NOW - 5_000} />);
    expect(navigation.refresh).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(24_999));
    expect(navigation.refresh).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(navigation.refresh).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(60_000));
    expect(navigation.refresh).toHaveBeenCalledTimes(1);
  });

  it('TC4: telefon uxlab taymer kechiksa — sahifa yana ko‘ringanda yangilanadi', () => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    render(<RefreshOnExpiry at={NOW + 60_000} renderedAt={NOW} />);
    // Soat oldinga ketdi, taymerlar hali ishlamadi (qurilma uxlagan)
    vi.setSystemTime(NOW + 61_500);
    act(() => document.dispatchEvent(new Event('visibilitychange')));
    expect(navigation.refresh).not.toHaveBeenCalled();
    visibility.mockReturnValue('visible');
    act(() => document.dispatchEvent(new Event('visibilitychange')));
    expect(navigation.refresh).toHaveBeenCalledTimes(1);
    // Kechikkan taymer ishlasa ham shu qadam uchun ikkinchi marta yangilanmaydi
    act(() => vi.advanceTimersByTime(1_000));
    expect(navigation.refresh).toHaveBeenCalledTimes(1);
  });

  it('brauzer keshidan qaytganda (pageshow) ham tekshiradi', () => {
    render(<RefreshOnExpiry at={NOW + 60_000} renderedAt={NOW} />);
    vi.setSystemTime(NOW + 100_000);
    act(() => window.dispatchEvent(new Event('pageshow')));
    expect(navigation.refresh).toHaveBeenCalledTimes(1);
  });

  it('telefon soati serverdan oldinda — yangilangan sahifa qayta yangilanmaydi (aylanib qolmaydi)', () => {
    // Server soati 60 s orqada: u uchun +1 s qadam hali kelmagan, telefon uchun o'tgan
    const view = render(<RefreshOnExpiry at={NOW - 30_000} renderedAt={NOW - 60_000} />);
    expect(navigation.refresh).toHaveBeenCalledTimes(1);
    view.rerender(<RefreshOnExpiry at={NOW - 30_000} renderedAt={NOW - 59_000} />);
    expect(navigation.refresh).toHaveBeenCalledTimes(1);
    // +35 s qadam — o'z vaqtida
    act(() => vi.advanceTimersByTime(5_000));
    expect(navigation.refresh).toHaveBeenCalledTimes(2);
  });

  it('TC4: aksiya va yangi/xit bloklari bitta muddatni kutsa — sahifa bir marta yangilanadi (+1 s va +35 s)', async () => {
    const endsAt = iso(10 * MINUTE);
    api.promotions = { active: [promotion({ endsAt })], upcoming: [], totals: { active: 1, products: 3 } };
    api.products = (params) => {
      const sale = { saleEndsAt: endsAt };
      if (params.has('promotion')) return [onSale(1, sale)];
      if (params.get('isNew') === 'true') return [onSale(3, { ...sale, isNew: true })];
      if (params.get('isHit') === 'true') return [onSale(5, { ...sale, isHit: true })];
      return [];
    };
    await renderHome();
    act(() => vi.advanceTimersByTime(10 * MINUTE + 1_000));
    expect(navigation.refresh).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(34_000));
    expect(navigation.refresh).toHaveBeenCalledTimes(2);
  });
});

describe('Rasmlar yuklanishi (LCP)', () => {
  const photo = (id: number) => ({ url: `http://media.test/p${id}.jpg`, alt: null, width: 800, height: 1000 });
  const images = (region: string) =>
    [...screen.getByRole('region', { name: region }).querySelectorAll('img')].map((img) => [
      img.getAttribute('loading'),
      img.getAttribute('fetchpriority'),
    ]);
  const EAGER = [null, 'high'];
  const LAZY = ['lazy', null];

  beforeEach(() => {
    api.products = (params) => {
      if (params.has('promotion')) {
        return [30, 20, 10].map((discountPercent, index) =>
          onSale(index + 1, { discountPercent, image: photo(index + 1) }),
        );
      }
      if (params.get('isNew') === 'true') {
        return [3, 4, 5].map((id) => product(id + 10, { isNew: true, image: photo(id + 10) }));
      }
      if (params.get('isHit') === 'true') return [product(20, { isHit: true, image: photo(20) })];
      return [];
    };
  });

  it('birinchi mahsulotlar blokining birinchi qatori (2 ta) darhol, yuqori ustuvorlik bilan; qolganlari lazy', async () => {
    await renderHome();
    expect(images('Aksiyalar')).toEqual([EAGER, EAGER, LAZY]);
    expect(images('Yangi')).toEqual([LAZY, LAZY, LAZY]);
    expect(images('Xit')).toEqual([LAZY]);
  });

  it('birinchi mahsulotlar bloki bo‘sh chiqsa (aksiya yo‘q) — kartochkasi chiqqan keyingisi', async () => {
    api.promotions = { active: [], upcoming: [], totals: { active: 0, products: 0 } };
    await renderHome();
    expect(screen.queryByRole('region', { name: 'Aksiyalar' })).toBeNull();
    expect(images('Yangi')).toEqual([EAGER, EAGER, LAZY]);
    expect(images('Xit')).toEqual([LAZY]);
  });

  it('admin tartibi o‘zgarsa — birinchi turgan mahsulotlar bloki', async () => {
    api.home = {
      blocks: [DEFAULT_BLOCKS[0]!, DEFAULT_BLOCKS[3]!, DEFAULT_BLOCKS[1]!, DEFAULT_BLOCKS[4]!],
      banners: [banner(1)],
    };
    await renderHome();
    expect(images('Yangi')).toEqual([EAGER, EAGER, LAZY]);
    expect(images('Aksiyalar')).toEqual([LAZY, LAZY, LAZY]);
    expect(images('Xit')).toEqual([LAZY]);
  });
});
