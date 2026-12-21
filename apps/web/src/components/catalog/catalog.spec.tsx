import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import {
  cloneElement,
  createElement,
  Fragment,
  isValidElement,
  Suspense,
  use,
  useEffect,
  useState,
  type AnchorHTMLAttributes,
  type ReactElement,
  type ReactNode,
} from 'react';
import { renderToString } from 'react-dom/server';
import CategoryCatalogPage from '@/app/[locale]/(site)/catalog/[slug]/page';
import CatalogPage from '@/app/[locale]/(site)/catalog/page';
import { getMessages } from '@/i18n';
import type { Locale } from '@/i18n/config';
import { I18nProvider } from '@/i18n/provider';
import type { CategoryPage, CatalogQuery, ProductCardData } from '@/lib/api/types';
import { loadCatalogSlice } from '@/lib/catalog/load';
import { announceLeaving } from '@/lib/navigation/leaving';
import { pendingRetries, retryAll } from '@/lib/network/retry';
import { catalogApiQuery, parseCatalogParams, type CatalogFilters } from '@/lib/catalog/params';
import { ActiveFilterChips } from './ActiveFilterChips';
import { CatalogProvider } from './CatalogContext';
import { CatalogEmpty } from './CatalogResults';
import { FilterAside } from './FilterAside';
import { FilterSheet, SHEET_HISTORY_KEY } from './FilterSheet';
import { PriceRange, type PriceValue } from './PriceRange';
import { ProductGrid, SCROLL_HISTORY_KEY } from './ProductGrid';
import { SortSelect } from './SortSelect';
import type { CatalogTypes } from './types';

// Hujjat so'rovi (birinchi ochilish): sahifa mazmuni muddat ichida tayyor bo'lsa HTML ning o'zida (`inlineWhenReady`)
vi.mock('next/headers', () => ({ headers: async () => new Headers() }));

vi.mock('next/image', () => ({
  default: ({ src, alt }: { src: string; alt: string }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} />
  ),
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const navigation = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => navigation,
  usePathname: () => '/uz/catalog',
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
  permanentRedirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT 308 ${url}`);
  },
}));

/* ---------- Soxta API (sxemasi qat'iy) ---------- */

const API_KEYS = new Set([
  'lang',
  'category',
  'priceFrom',
  'priceTo',
  'inStock',
  'onSale',
  'promotion',
  'isNew',
  'isHit',
  'sort',
  'page',
  'pageSize',
  'exclude',
]);

/** 28 ta kiyim: 1–5 futbolka, 6–9 ko'ylak, qolgani shim; 2, 5, 13 — tugagan; 1–4 — aksiyada */
const SOLD_OUT = [2, 5, 13];
const typeOf = (id: number) => (id <= 5 ? 'futbolkalar' : id <= 9 ? 'koylaklar' : 'shimlar');
const OUT_OF_STOCK: ProductCardData['availability'] = {
  code: 'OUT_OF_STOCK',
  label: 'Tugagan',
  canOrder: false,
  maxQuantity: 0,
};
const product = (id: number): ProductCardData => ({
  id,
  slug: `mahsulot-${id}`,
  name: `Mahsulot ${id}`,
  price: 100_000 + id * 10_000,
  salePrice: id <= 4 ? 90_000 + id * 10_000 : null,
  discountPercent: id <= 4 ? 10 : null,
  saleEndsAt: null,
  availability: SOLD_OUT.includes(id)
    ? OUT_OF_STOCK
    : { code: 'IN_STOCK', label: 'Bor', canOrder: true, maxQuantity: 5 },
  isNew: false,
  isHit: false,
  image: null,
  category: { slug: typeOf(id), name: typeOf(id) },
});
const CATALOG = Array.from({ length: 28 }, (_, index) => product(index + 1));
/** Ommabop tartib (id'lar): sahifa ochiq turganda buyurtmalar bilan o'zgaradi; null — `CATALOG` tartibi */
let popularOrder: number[] | null = null;
/** Sahifa ochiq turganda tugaganlar (boshqa mijoz oxirgisini buyurtma qildi) */
let soldLater = new Set<number>();
/** Katta katalog (500 dan ko'p kartochka ko'rsatilgan «Yana yuklash» uchun); null — `CATALOG` */
let bigCatalog: ProductCardData[] | null = null;

const TYPES = [
  { slug: 'futbolkalar', name: 'Futbolkalar' },
  { slug: 'koylaklar', name: 'Koʻylaklar' },
  { slug: 'shimlar', name: 'Shimlar' },
];

/** Nashr etilgan mahsuloti yo'q bola kategoriya (a3-04): menyuda yo'q, kategoriya javobida va turlar sonida 0 */
const EMPTY_TYPE = { slug: 'bosh-kiyim', name: 'Bosh kiyimlar' };

const KIYIM: CategoryPage = {
  slug: 'kiyim',
  name: 'Kiyim',
  parent: null,
  breadcrumbs: [{ slug: 'kiyim', name: 'Kiyim' }],
  count: 28,
  children: [...TYPES.map((type) => ({ ...type, count: 1 })), { ...EMPTY_TYPE, count: 0 }],
  // SEO matni faqat head'da — sahifa sarlavhasi (h1) va joylashuv kategoriya nomi bilan (TC1)
  seo: { title: 'Erkaklar va ayollar kiyimi', description: 'Kiyimlar arzon narxda.' },
};

/** Bola kategoriya sahifasi (`/catalog/categories/<slug>`) */
const childPage = (type: { slug: string; name: string }, count: number): CategoryPage => ({
  slug: type.slug,
  name: type.name,
  parent: { slug: 'kiyim', name: 'Kiyim' },
  breadcrumbs: [{ slug: 'kiyim', name: 'Kiyim' }, type],
  count,
  children: [],
  // API: SEO sarlavhasi kiritilmagan — nom
  seo: { title: type.name, description: null },
});

/** Menyu (`GET /catalog/categories`): bo'sh kategoriya API'da chiqmaydi */
const MENU = [
  {
    slug: 'kiyim',
    name: 'Kiyim',
    icon: null,
    showOnHome: true,
    count: 28,
    children: TYPES.map((type) => ({
      ...type,
      icon: null,
      count: CATALOG.filter((item) => typeOf(item.id) === type.slug).length,
    })),
  },
];

function listProducts(params: URLSearchParams) {
  for (const key of params.keys()) if (!API_KEYS.has(key)) return 400;
  const page = Number(params.get('page') ?? 1);
  const pageSize = Number(params.get('pageSize') ?? 24);
  const from = params.has('priceFrom') ? Number(params.get('priceFrom')) : undefined;
  const to = params.has('priceTo') ? Number(params.get('priceTo')) : undefined;
  if (pageSize > 60 || (from !== undefined && to !== undefined && from > to)) return 400;
  const category = params.get('category');
  const catalog = (bigCatalog ?? CATALOG).map((item) =>
    soldLater.has(item.id) ? { ...item, availability: OUT_OF_STOCK } : item,
  );
  const priced = catalog.filter(
    (item) =>
      (!category || category === 'kiyim' || typeOf(item.id) === category) &&
      (params.get('inStock') !== 'true' || item.availability.canOrder) &&
      (params.get('onSale') !== 'true' || item.salePrice !== null),
  );
  // «Yana yuklash»: ko'rsatilganlar chiqariladi (ro'yxat va jami son; turlar soni — yo'q)
  const excluded = new Set((params.get('exclude') ?? '').split(',').filter(Boolean).map(Number));
  let items = priced.filter(
    (item) =>
      (from === undefined || item.price >= from) && (to === undefined || item.price <= to) && !excluded.has(item.id),
  );
  if (params.get('sort') === 'expensive') items = [...items].sort((a, b) => b.price - a.price);
  const order = popularOrder;
  if ((params.get('sort') ?? 'popular') === 'popular' && order)
    items = [...items].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  return {
    items: items.slice((page - 1) * pageSize, page * pageSize),
    total: items.length,
    page,
    pageSize,
    facets: {
      price: { min: 110_000, max: 380_000 },
      categories: [...TYPES, EMPTY_TYPE].map((type) => ({
        ...type,
        count: priced.filter((item) => typeOf(item.id) === type.slug).length,
      })),
    },
  };
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const reply = (value: unknown) =>
  typeof value === 'number'
    ? json(value, { statusCode: value, code: value === 404 ? 'NOT_FOUND' : 'BAD_REQUEST', message: 'xato' })
    : json(200, value);

/** Tarmoq uzilishi (C): `true` bo'lsa mahsulotlar so'rovi `TypeError` bilan tushadi */
let networkDown = false;
/** Sekin tarmoq: berilgan bo'lsa mahsulotlar javobi shu va'da bajarilguncha kutadi */
let productGate: Promise<void> | null = null;
const fetchMock = vi.fn<typeof fetch>(async (input) => {
  const url = new URL(String(input));
  if (url.pathname === '/catalog/products') {
    if (productGate) await productGate;
    if (networkDown) throw new TypeError('Failed to fetch');
    return reply(listProducts(url.searchParams));
  }
  if (url.pathname === '/catalog/categories') return reply({ items: MENU });
  if (url.pathname === '/catalog/categories/kiyim' || url.pathname === '/catalog/categories/KIYIM') return reply(KIYIM);
  if (url.pathname === '/catalog/categories/futbolkalar') return reply(childPage(TYPES[0]!, 5));
  if (url.pathname === `/catalog/categories/${EMPTY_TYPE.slug}`) return reply(childPage(EMPTY_TYPE, 0));
  return reply(404);
});
const productRequests = () =>
  fetchMock.mock.calls
    .map(([input]) => new URL(String(input)))
    .filter((url) => url.pathname === '/catalog/products')
    .map((url) => url.searchParams);

/** Server birinchi sahifalarni qanday chizsa — xuddi shunday (tugaganlar oxirida) */
async function serverSlice(query: CatalogQuery, offset: number, limit: number) {
  const direct = async (q: CatalogQuery) => {
    const params = new URLSearchParams(Object.entries(q).map(([key, value]) => [key, String(value)]));
    const list = listProducts(params);
    if (typeof list === 'number') throw new Error(String(list));
    return list;
  };
  return loadCatalogSlice(direct, query, offset, limit);
}

/* ---------- Chizish ---------- */

const PATH = '/uz/catalog/kiyim';

function renderWith(ui: ReactNode, filters: CatalogFilters = { sort: 'popular' }, locale: Locale = 'uz') {
  return render(
    <I18nProvider locale={locale} messages={getMessages(locale)}>
      <CatalogProvider path={locale === 'uz' ? PATH : '/ru/catalog/kiyim'} filters={filters}>
        {ui}
      </CatalogProvider>
    </I18nProvider>,
  );
}

async function renderGrid({
  filters = { sort: 'popular' },
  pages = 1,
  locale = 'uz',
}: { filters?: CatalogFilters; pages?: number; locale?: Locale } = {}) {
  const query = catalogApiQuery(filters, 'kiyim');
  const slice = await serverSlice(query, 0, pages * 12);
  return renderWith(
    <ProductGrid
      query={query}
      path={locale === 'uz' ? PATH : '/ru/catalog/kiyim'}
      filters={filters}
      initialItems={slice.items}
      total={slice.total}
      initialPages={pages}
      renderedAt={Date.now()}
    />,
    filters,
    locale,
  );
}

/**
 * Next router kabi: `router.push`/`replace` o'tish (transition) ichida yangi URL'ni qo'yadi va server javobi
 * kelguncha (`finishNavigation()`) eski sahifa ko'rinib turadi — optimistik filtrlar shu paytda sinaladi.
 */
let finishNavigation: () => void = () => {};

function RoutedCatalog({ initial, children }: { initial: CatalogFilters; children: ReactNode }) {
  const [route, setRoute] = useState<{ filters: CatalogFilters; ready: Promise<void> | null }>({
    filters: initial,
    ready: null,
  });
  if (route.ready) use(route.ready);
  useEffect(() => {
    const go = (href: string) => {
      const ready = new Promise<void>((resolve) => {
        finishNavigation = resolve;
      });
      setRoute({ filters: parseCatalogParams(new URL(href, 'http://site.test').searchParams).filters, ready });
    };
    navigation.push.mockImplementation(go);
    navigation.replace.mockImplementation(go);
  }, []);
  return (
    <CatalogProvider path={PATH} filters={route.filters}>
      {children}
    </CatalogProvider>
  );
}

/** Navigatsiyani boshlaydigan hodisa: soxta router to'xtab turadi (suspense) — `act` kutiladi */
const routed = (fire: () => void) => act(async () => fire());

function renderRouted(ui: ReactNode, initial: CatalogFilters = { sort: 'popular' }) {
  return render(
    <I18nProvider locale="uz" messages={getMessages('uz')}>
      <Suspense fallback={null}>
        <RoutedCatalog initial={initial}>{ui}</RoutedCatalog>
      </Suspense>
    </I18nProvider>,
  );
}

/** Mahsulot kartochkalari (non ushoqlari va turlar ro'yxatlari emas) */
const cards = () =>
  screen
    .getAllByRole('listitem')
    .filter((item) => item.querySelector('a[href^="/uz/product/"], a[href^="/ru/product/"]'));
/** `index`-kartochka (yo'q bo'lsa — test yiqiladi) */
function card(index: number): HTMLElement {
  const item = cards()[index];
  if (!item) throw new Error(`${index}-kartochka yo'q`);
  return item;
}
const cardNames = () => cards().map((card) => within(card).getByText(/^Mahsulot \d+$/).textContent ?? '');
const plain = (value: string | null | undefined) => (value ?? '').replace(/ /g, ' ');

/** Async server komponentlari (sahifa, CatalogView) oldindan hisoblanadi — jsdom'da RSC yo'q */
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

async function renderPage(page: Promise<ReactNode>, locale: Locale = 'uz') {
  const tree = await resolveTree(await page);
  return render(
    <I18nProvider locale={locale} messages={getMessages(locale)}>
      {tree}
    </I18nProvider>,
  );
}

/* ---------- Brauzer ---------- */

const scrollTo = vi.fn();

beforeAll(() => {
  // jsdom'da `<dialog>` modal usuli yo'q
  const proto = HTMLDialogElement.prototype as HTMLDialogElement & { __polyfilled?: boolean };
  if (!proto.showModal) {
    proto.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    proto.close = function close(this: HTMLDialogElement) {
      if (!this.hasAttribute('open')) return;
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    };
  }
});

beforeEach(() => {
  networkDown = false;
  productGate = null;
  popularOrder = null;
  soldLater = new Set();
  bigCatalog = null;
  fetchMock.mockClear();
  navigation.push.mockReset();
  navigation.replace.mockReset();
  scrollTo.mockReset();
  window.history.replaceState(null, '', PATH);
  vi.stubEnv('NEXT_PUBLIC_API_URL', 'http://api.test');
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('scrollTo', scrollTo);
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    callback(0);
    return 0;
  });
  vi.stubGlobal('cancelAnimationFrame', () => {});
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});

afterEach(() => {
  // Avval komponentlar olib tashlanadi (oyna yopilganda `scrollTo` chaqiriladi), keyin brauzer stublari
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
});

/* ---------- Sahifalar ---------- */

describe('katalog sahifalari', () => {
  const page = (slug: string, search: Record<string, string> = {}) =>
    CategoryCatalogPage({ params: Promise.resolve({ locale: 'uz', slug }), searchParams: Promise.resolve(search) });

  it('TC1: `/uz/catalog/kiyim` — sarlavha, son, turlar va 12 ta kartochka; tugaganlar oxirida', async () => {
    await renderPage(page('kiyim'));
    expect(screen.getByRole('heading', { level: 1, name: 'Kiyim' })).toBeInTheDocument();
    // Son — jonli hudud: filtr o'zgarganda yangi son ekran o'quvchiga aytiladi
    expect(screen.getAllByRole('status').map((item) => item.textContent)).toContain('28 ta mahsulot');
    expect(screen.getByRole('navigation', { name: 'Joylashuv' })).toHaveTextContent('Bosh sahifa');
    expect(cards()).toHaveLength(12);
    expect(plain(screen.getByText(/tadan/).textContent)).toBe('28 tadan 12 tasi koʻrsatildi');
    // Turlar: son joriy filtrlar bo'yicha (API facets)
    expect(screen.getAllByRole('link', { name: /Futbolkalar/ })[0]).toHaveAttribute('href', '/uz/catalog/futbolkalar');
    // API ga faqat sxemadagi kalitlar (soxta API begona kalitga 400 beradi)
    expect(productRequests().every((params) => params.get('category') === 'kiyim')).toBe(true);
    // Mavjudlar birinchi
    expect(cardNames()).not.toContain('Mahsulot 2');
  });

  it('TC7: filtrli havola — xuddi shu natija (narx, mavjud, saralash)', async () => {
    await renderPage(page('kiyim', { priceFrom: '150000', priceTo: '300000', inStock: '1', sort: 'expensive' }));
    // 150–300 ming: 5–20 (16 ta), ulardan 5 va 13 tugagan
    expect(screen.getByText('14 ta mahsulot')).toBeInTheDocument();
    expect(cardNames()[0]).toBe('Mahsulot 20');
    const [request = new URLSearchParams()] = productRequests();
    expect(request.get('priceFrom')).toBe('150000');
    expect(request.get('priceTo')).toBe('300000');
    expect(request.get('inStock')).toBe('true');
    expect(request.get('sort')).toBe('expensive');
    expect(screen.getAllByRole('button', { name: /150–300 ming soʻm/ }).length).toBeGreaterThan(0);
  });

  it("«Turi» soni narx tanlanganda ko'rsatilmaydi (API facets narxsiz hisoblaydi — BE-05)", async () => {
    const typeTexts = () =>
      [
        ...screen.getAllByRole('link', { name: /^Koʻylaklar/ }),
        ...screen.queryAllByRole('button', { name: /^Koʻylaklar/, hidden: true }),
      ].map((item) => item.textContent);
    const view = await renderPage(page('kiyim'));
    expect(typeTexts()).toContain('Koʻylaklar4');
    view.unmount();

    // 200 000 dan: ko'ylaklar (160–190 ming) yo'q, API esa baribir «4» beradi — bo'sh sahifaga olib borardi
    await renderPage(page('kiyim', { priceFrom: '200000' }));
    expect(typeTexts().length).toBeGreaterThan(1);
    expect(typeTexts().every((text) => text === 'Koʻylaklar')).toBe(true);
  });

  it('bo‘sh bola kategoriya — menyudagidek «Turi» da va chiplarda yo‘q; to‘g‘ridan-to‘g‘ri ochilsa — tanlangan (a3-04)', async () => {
    // Desktop ro'yxati, mobil chiplar qatori va filtr oynasi chiplari
    const typeTexts = (name: RegExp) => [
      ...screen.queryAllByRole('link', { name }).map((link) => link.textContent),
      ...screen.queryAllByRole('button', { name, hidden: true }).map((button) => button.textContent),
    ];
    const view = await renderPage(page('kiyim'));
    expect(typeTexts(/^Bosh kiyimlar/)).toEqual([]);
    expect(typeTexts(/^Futbolkalar/).length).toBeGreaterThan(1);
    view.unmount();

    // Boshqa filtr bilan son 0 bo'lgan (lekin mahsuloti bor) tur — chiqadi, son jonli
    const sale = await renderPage(page('kiyim', { onSale: '1' }));
    expect(typeTexts(/^Koʻylaklar/)).toContain('Koʻylaklar0');
    expect(typeTexts(/^Bosh kiyimlar/)).toEqual([]);
    sale.unmount();

    // Qardosh bola kategoriya sahifasida ham yo'q
    const sibling = await renderPage(page('futbolkalar'));
    expect(typeTexts(/^Bosh kiyimlar/)).toEqual([]);
    expect(typeTexts(/^Koʻylaklar/).length).toBeGreaterThan(1);
    sibling.unmount();

    // Bo'sh kategoriyaning o'zi ochilsa (eski havola) — u tanlangan holda ko'rinadi
    await renderPage(page(EMPTY_TYPE.slug));
    const current = screen.getAllByRole('link', { name: /^Bosh kiyimlar/ });
    expect(current.length).toBeGreaterThan(0);
    expect(current.every((link) => link.getAttribute('aria-current') === 'page')).toBe(true);
    expect(screen.getByText('0 ta mahsulot')).toBeInTheDocument();
  });

  it("C: URL'da «dan» > «gacha» — sahifa ochiladi, API ga to'g'ri tartibda boradi", async () => {
    await renderPage(page('kiyim', { priceFrom: '300000', priceTo: '150000' }));
    expect(productRequests().every((params) => params.get('priceFrom') === '150000')).toBe(true);
    expect(screen.getByText('16 ta mahsulot')).toBeInTheDocument();
  });

  it("yo'q kategoriya — 404; eski (boshqa yozilgan) slug — filtrlar bilan 308", async () => {
    await expect(page('yoq')).rejects.toThrow('NEXT_NOT_FOUND');
    await expect(page('KIYIM', { inStock: '1', utm_source: 'tg' })).rejects.toThrow(
      'NEXT_REDIRECT 308 /uz/catalog/kiyim?inStock=1&utm_source=tg',
    );
  });

  it("TC2: `/uz/catalog?sort=new` va `?sort=popular` — butun katalog o'sha saralashda", async () => {
    const view = await renderPage(
      CatalogPage({ params: Promise.resolve({ locale: 'uz' }), searchParams: Promise.resolve({ sort: 'new' }) }),
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Katalog' })).toBeInTheDocument();
    expect(productRequests().every((params) => params.get('sort') === 'new' && !params.has('category'))).toBe(true);
    expect(screen.getAllByRole('combobox')[0]).toHaveValue('new');
    view.unmount();
    fetchMock.mockClear();

    await renderPage(
      CatalogPage({ params: Promise.resolve({ locale: 'ru' }), searchParams: Promise.resolve({ sort: 'popular' }) }),
      'ru',
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Каталог' })).toBeInTheDocument();
    expect(productRequests().every((params) => params.get('sort') === 'popular' && params.get('lang') === 'ru')).toBe(
      true,
    );
  });
});

/* ---------- Cheksiz ro'yxat ---------- */

/**
 * Brauzerdagi IntersectionObserver o'rnida: `scroll(true)` — foydalanuvchi pastga surdi, ro'yxat oxiri ekranga
 * yaqin. Haqiqiy kuzatuvchidek ulanganda joriy holatni o'zi aytadi (keyingi mikrovazifada).
 */
function stubObserver() {
  const state = { visible: false };
  const live = new Set<() => void>();
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      private readonly notify: () => void;
      constructor(callback: (entries: Partial<IntersectionObserverEntry>[]) => void) {
        this.notify = () => callback([{ isIntersecting: state.visible }]);
      }
      observe() {
        live.add(this.notify);
        queueMicrotask(() => {
          if (live.has(this.notify)) this.notify();
        });
      }
      disconnect() {
        live.delete(this.notify);
      }
    },
  );
  return {
    scroll(visible: boolean) {
      state.visible = visible;
      act(() => live.forEach((notify) => notify()));
    },
  };
}

describe("ProductGrid — cheksiz ro'yxat (tugmasiz)", () => {
  it("pastga surilganda keyingi 12 tasi o'zi keladi; oxiri ko'rinib tursa — keyingisi ham; tugagach so'rov yo'q", async () => {
    const page = stubObserver();
    const replaceState = vi.spyOn(window.history, 'replaceState');
    await renderGrid();
    fetchMock.mockClear();
    expect(cards()).toHaveLength(12);
    expect(screen.queryByRole('button', { name: 'Yana yuklash' })).not.toBeInTheDocument();
    // Ro'yxat oxiri hali uzoqda — hech narsa so'ralmaydi
    await act(async () => {});
    expect(productRequests()).toHaveLength(0);

    page.scroll(true);
    // Birinchi javobdan keyin ham oxiri ko'rinib turibdi (katta ekran) — keyingisi ham o'zi
    await waitFor(() => expect(cards()).toHaveLength(28));
    expect(plain(screen.getByText(/tadan/).textContent)).toBe('28 tadan 28 tasi koʻrsatildi');
    expect(replaceState).toHaveBeenLastCalledWith({}, '', `${PATH}?page=3`);
    expect(new Set(cardNames()).size).toBe(28);
    expect(within(card(27)).getByText('Tugagan')).toBeInTheDocument();

    // Ro'yxat tugadi — yana surilsa ham so'rov ketmaydi, tugma ham yo'q
    const sent = productRequests().length;
    page.scroll(false);
    page.scroll(true);
    await act(async () => {});
    expect(productRequests()).toHaveLength(sent);
    expect(screen.queryByRole('button', { name: 'Yana yuklash' })).not.toBeInTheDocument();
    replaceState.mockRestore();
  });

  it("javob kelguncha — «Yuklanmoqda…», qayta surilsa ham takroriy so'rov yo'q", async () => {
    const page = stubObserver();
    await renderGrid();
    let release: () => void = () => {};
    productGate = new Promise((resolve) => {
      release = resolve;
    });
    fetchMock.mockClear();
    page.scroll(true);
    expect(await screen.findByText('Yuklanmoqda…')).toBeInTheDocument();
    const sent = productRequests().length;
    expect(sent).toBeGreaterThan(0);
    page.scroll(false);
    page.scroll(true);
    await act(async () => {});
    expect(productRequests()).toHaveLength(sent);

    page.scroll(false);
    await act(async () => release());
    await waitFor(() => expect(cards()).toHaveLength(24));
    expect(screen.queryByText('Yuklanmoqda…')).not.toBeInTheDocument();
  });

  it("IntersectionObserver yo'q eski brauzer: server HTML (tugmasiz) gidratsiyada yiqilmaydi — «Yana yuklash» chiqadi", async () => {
    const query = catalogApiQuery({ sort: 'popular' }, 'kiyim');
    const slice = await serverSlice(query, 0, 12);
    const tree = (
      <I18nProvider locale="uz" messages={getMessages('uz')}>
        <CatalogProvider path={PATH} filters={{ sort: 'popular' }}>
          <ProductGrid
            query={query}
            path={PATH}
            filters={{ sort: 'popular' }}
            initialItems={slice.items}
            total={slice.total}
            initialPages={1}
            renderedAt={Date.now()}
          />
        </CatalogProvider>
      </I18nProvider>
    );
    // Server zamonaviy brauzer deb chizadi — tugma yo'q (birinchi kadrda chaqnamaydi)
    const html = renderToString(tree);
    expect(html).not.toContain('Yana yuklash');
    expect(typeof globalThis.IntersectionObserver).toBe('undefined');
    const container = document.body.appendChild(document.createElement('div'));
    container.innerHTML = html;
    render(tree, { container, hydrate: true });
    expect(await screen.findByRole('button', { name: 'Yana yuklash' })).toBeInTheDocument();
    expect(cards()).toHaveLength(12);
  });

  it("javob kelguncha mahsulot bosilsa — o'tish buzilmaydi: javob tashlanadi, o'zi qayta so'ramaydi, «Yana yuklash» bilan davom etadi", async () => {
    const page = stubObserver();
    const replaceState = vi.spyOn(window.history, 'replaceState');
    const pageParam = () => replaceState.mock.calls.filter(([, , url]) => String(url).includes('page='));
    await renderGrid();
    let release = () => {};
    productGate = new Promise((resolve) => {
      release = resolve;
    });
    fetchMock.mockClear();
    page.scroll(true);
    expect(await screen.findByText('Yuklanmoqda…')).toBeInTheDocument();
    const sent = productRequests().length;

    // Next o'tishi server javobini kutyapti (sekin internet): kech kelgan javob URL'ni almashtirsa
    // (`replaceState`) — o'tish bekor bo'lardi; kuzatuvchi yana so'rasa — xuddi shu
    const stop = (event: Event) => event.preventDefault();
    document.addEventListener('click', stop);
    fireEvent.click(within(card(0)).getByRole('link'));
    document.removeEventListener('click', stop);
    await act(async () => release());
    expect(await screen.findByRole('button', { name: 'Yana yuklash' })).toBeInTheDocument();
    page.scroll(false);
    page.scroll(true);
    await act(async () => {});
    expect(productRequests()).toHaveLength(sent);
    expect(pageParam()).toHaveLength(0);
    expect(cards()).toHaveLength(12);
    expect(screen.queryByText('Yuklanmoqda…')).not.toBeInTheDocument();

    // Qo'lda davom ettirilsa — yuklaydi, avtomatik yuklash ham qaytadi (oxiri ko'rinib turibdi — keyingisi o'zi)
    productGate = null;
    fireEvent.click(screen.getByRole('button', { name: 'Yana yuklash' }));
    await waitFor(() => expect(cards()).toHaveLength(28));
    // (bosilgan kartochka uchun yozilgan scroll joyi tarix yozuvida qoladi)
    expect(replaceState.mock.lastCall?.[2]).toBe(`${PATH}?page=3`);
    expect(screen.queryByRole('button', { name: 'Yana yuklash' })).not.toBeInTheDocument();
    replaceState.mockRestore();
  });

  it("telefon, `#`, boshqa sayt va yangi oynadagi havola (Next o'tishi emas) — yuklanayotgan javob ham, avtomatik yuklash ham to'xtamaydi", async () => {
    const page = stubObserver();
    await renderGrid();
    const links = ['tel:+998777516683', '#top', 'https://t.me/tarvuz', '/uz/catalog'].map((href, index) => {
      const link = document.body.appendChild(document.createElement('a'));
      link.href = href;
      if (index === 3) link.target = '_blank';
      return link;
    });
    let release = () => {};
    productGate = new Promise((resolve) => {
      release = resolve;
    });
    page.scroll(true);
    expect(await screen.findByText('Yuklanmoqda…')).toBeInTheDocument();
    const stop = (event: Event) => event.preventDefault();
    document.addEventListener('click', stop);
    links.forEach((link) => fireEvent.click(link));
    document.removeEventListener('click', stop);
    productGate = null;
    await act(async () => release());
    await waitFor(() => expect(cards()).toHaveLength(28));
    expect(screen.queryByRole('button', { name: 'Yana yuklash' })).not.toBeInTheDocument();
    links.forEach((link) => link.remove());
  });

  it("hech narsa yuklanmayotganda mahsulot bosilsa — keyin surilganda ham so'ramaydi (o'tish kutilyapti)", async () => {
    const page = stubObserver();
    await renderGrid();
    fetchMock.mockClear();
    const stop = (event: Event) => event.preventDefault();
    document.addEventListener('click', stop);
    fireEvent.click(within(card(0)).getByRole('link'));
    document.removeEventListener('click', stop);
    page.scroll(true);
    expect(await screen.findByRole('button', { name: 'Yana yuklash' })).toBeInTheDocument();
    await act(async () => {});
    expect(productRequests()).toHaveLength(0);
  });

  it("qidiruv yuborilsa (`announceLeaving`) — yuklanayotgan javob URL'ga yozilmaydi, avtomatik yuklash to'xtaydi", async () => {
    const page = stubObserver();
    const replaceState = vi.spyOn(window.history, 'replaceState');
    await renderGrid();
    let release = () => {};
    productGate = new Promise((resolve) => {
      release = resolve;
    });
    page.scroll(true);
    expect(await screen.findByText('Yuklanmoqda…')).toBeInTheDocument();
    act(() => announceLeaving());
    await act(async () => release());
    expect(await screen.findByRole('button', { name: 'Yana yuklash' })).toBeInTheDocument();
    expect(replaceState.mock.calls.filter(([, , url]) => String(url).includes('page='))).toHaveLength(0);
    expect(cards()).toHaveLength(12);
    replaceState.mockRestore();
  });

  it("saralash o'zgargach (yangi ro'yxat hali kelmagan) yoki qidiruv yuborilgach — o'zi so'ramaydi, «Yana yuklash» chiqadi", async () => {
    const page = stubObserver();
    const query = catalogApiQuery({ sort: 'popular' }, 'kiyim');
    const slice = await serverSlice(query, 0, 12);
    const grid = (
      <ProductGrid
        query={query}
        path={PATH}
        filters={{ sort: 'popular' }}
        initialItems={slice.items}
        total={slice.total}
        initialPages={1}
        renderedAt={Date.now()}
      />
    );
    const { unmount } = renderWith(
      <>
        <SortSelect variant="inline" />
        {grid}
      </>,
    );
    fetchMock.mockClear();
    fireEvent.change(screen.getByLabelText('Saralash'), { target: { value: 'new' } });
    expect(navigation.push).toHaveBeenLastCalledWith(`${PATH}?sort=new`, { scroll: false });
    page.scroll(true);
    expect(await screen.findByRole('button', { name: 'Yana yuklash' })).toBeInTheDocument();
    await act(async () => {});
    expect(productRequests()).toHaveLength(0);
    unmount();

    // Qidiruv yuborildi (SearchBox: `announceLeaving`, Next o'tishi boshlandi)
    const search = stubObserver();
    renderWith(grid);
    act(() => announceLeaving());
    search.scroll(true);
    expect(await screen.findByRole('button', { name: 'Yana yuklash' })).toBeInTheDocument();
    await act(async () => {});
    expect(productRequests()).toHaveLength(0);
  });

  it("saralash javobi kutilayotganda (sekin server) «Yana yuklash» ko'rinmaydi — bosilsa o'tish bekor bo'lardi", async () => {
    const page = stubObserver();
    const query = catalogApiQuery({ sort: 'popular' }, 'kiyim');
    const slice = await serverSlice(query, 0, 12);
    renderRouted(
      <>
        <SortSelect variant="inline" />
        <ProductGrid
          query={query}
          path={PATH}
          filters={{ sort: 'popular' }}
          initialItems={slice.items}
          total={slice.total}
          initialPages={1}
          renderedAt={Date.now()}
        />
      </>,
    );
    fetchMock.mockClear();
    await routed(() => fireEvent.change(screen.getByLabelText('Saralash'), { target: { value: 'new' } }));
    page.scroll(true);
    await act(async () => {});
    expect(cards()).toHaveLength(12);
    expect(screen.queryByRole('button', { name: 'Yana yuklash' })).not.toBeInTheDocument();
    expect(productRequests()).toHaveLength(0);
    await act(async () => finishNavigation());
  });

  it("C: xato bo'lsa o'zi qayta-qayta so'ramaydi — xabar va «Qayta urinish», bosilsa davom etadi", async () => {
    const page = stubObserver();
    await renderGrid();
    networkDown = true;
    fetchMock.mockClear();
    page.scroll(true);
    expect(await screen.findByRole('alert')).toHaveTextContent('Yuklab boʻlmadi');
    const sent = productRequests().length;
    // Kuzatuvchi qayta ulandi va oxiri hali ham ko'rinib turibdi — baribir so'ramaydi
    await act(async () => {});
    page.scroll(true);
    expect(productRequests()).toHaveLength(sent);
    expect(cards()).toHaveLength(12);

    networkDown = false;
    fireEvent.click(screen.getByRole('button', { name: 'Qayta urinish' }));
    await waitFor(() => expect(cards()).toHaveLength(28));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

/* ---------- «Yana yuklash» ---------- */

describe('ProductGrid — «Yana yuklash» (TC5)', () => {
  it("keyingi 12 tasi qo'shiladi, son va URL yangilanadi, takror yo'q, oxirida tugaganlar", async () => {
    const replaceState = vi.spyOn(window.history, 'replaceState');
    await renderGrid();
    expect(cards()).toHaveLength(12);
    expect(plain(screen.getByText(/tadan/).textContent)).toBe('28 tadan 12 tasi koʻrsatildi');

    fireEvent.click(screen.getByRole('button', { name: 'Yana yuklash' }));
    await waitFor(() => expect(cards()).toHaveLength(24));
    expect(plain(screen.getByText(/tadan/).textContent)).toBe('28 tadan 24 tasi koʻrsatildi');
    expect(replaceState).toHaveBeenLastCalledWith({}, '', `${PATH}?page=2`);

    fireEvent.click(screen.getByRole('button', { name: 'Yana yuklash' }));
    await waitFor(() => expect(cards()).toHaveLength(28));
    expect(screen.queryByRole('button', { name: 'Yana yuklash' })).not.toBeInTheDocument();
    const names = cardNames();
    expect(new Set(names).size).toBe(28);
    expect(names.slice(-3)).toEqual(['Mahsulot 2', 'Mahsulot 5', 'Mahsulot 13']);
    // Tugagan — belgi bilan
    expect(within(card(27)).getByText('Tugagan')).toBeInTheDocument();
    replaceState.mockRestore();
  });

  it('ommabop tartib sahifa ochiq turganda o‘zgarsa (yangi buyurtma) — hech bir mahsulot tushib qolmaydi, son jami songa yetadi', async () => {
    await renderGrid();
    expect(cardNames()).not.toContain('Mahsulot 16');
    // Boshqa mijoz 13- va 14-o'rindagi mavjud mahsulotlarni (16, 17) buyurtma qildi — ular 6-7-o'ringa chiqdi
    const ids = CATALOG.map((item) => item.id).filter((id) => id !== 16 && id !== 17);
    ids.splice(7, 0, 16, 17);
    popularOrder = ids;

    fireEvent.click(screen.getByRole('button', { name: 'Yana yuklash' }));
    await waitFor(() => expect(cards()).toHaveLength(24));
    expect(plain(screen.getByText(/tadan/).textContent)).toBe('28 tadan 24 tasi koʻrsatildi');
    expect(cardNames().slice(12, 14)).toEqual(['Mahsulot 16', 'Mahsulot 17']);
    // Ko'rsatilgan 12 tasi API ga `exclude` bilan ketdi
    expect(productRequests().some((params) => params.get('exclude')?.split(',').length === 12)).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Yana yuklash' }));
    await waitFor(() => expect(cards()).toHaveLength(28));
    expect(plain(screen.getByText(/tadan/).textContent)).toBe('28 tadan 28 tasi koʻrsatildi');
    expect(new Set(cardNames()).size).toBe(28);
    expect(screen.queryByRole('button', { name: 'Yana yuklash' })).not.toBeInTheDocument();
  });

  it('«Faqat mavjudlar»: ko‘rsatilgan mahsulot sotilib filtrdan chiqsa ham — qolganlari yuklanadi, son oxirigacha yetadi', async () => {
    await renderGrid({ filters: { inStock: true, sort: 'popular' } });
    const loadMore = () => screen.getByRole('button', { name: 'Yana yuklash' });
    expect(plain(screen.getByText(/tadan/).textContent)).toBe('25 tadan 12 tasi koʻrsatildi');
    // Ko'rsatilgan 1-mahsulotning oxirgisini boshqa mijoz buyurtma qildi: filtrga mos 24 ta, ko'rsatilmagani 13 ta
    soldLater = new Set([1]);

    fireEvent.click(loadMore());
    await waitFor(() => expect(cards()).toHaveLength(24));
    // Bittasi hali ko'rsatilmagan — tugma turadi (avval «24 tadan 24 tasi» bo'lib, 25-mahsulot hech chiqmasdi)
    expect(plain(screen.getByText(/tadan/).textContent)).toBe('25 tadan 24 tasi koʻrsatildi');
    fireEvent.click(loadMore());
    await waitFor(() => expect(cards()).toHaveLength(25));
    expect(plain(screen.getByText(/tadan/).textContent)).toBe('25 tadan 25 tasi koʻrsatildi');
    expect(new Set(cardNames()).size).toBe(25);
    expect(screen.queryByRole('button', { name: 'Yana yuklash' })).not.toBeInTheDocument();
  });

  it('500 tadan ko‘p ko‘rsatilgach (oddiy sahifalash) tartib o‘zgarsa ham — so‘rov har bosishda oldinga siljiydi, tugma oxirida yo‘qoladi', async () => {
    bigCatalog = Array.from({ length: 530 }, (_, index) => product(index + 1));
    await renderGrid({ pages: 42 });
    // Katta ro'yxat: rol bo'yicha qidiruv sekin — to'g'ridan-to'g'ri selektor
    const links = () =>
      Array.from(document.querySelectorAll('a[href^="/uz/product/"]'), (link) => link.getAttribute('href'));
    const loadMore = () =>
      Array.from(document.querySelectorAll('button')).find((b) => b.textContent === 'Yana yuklash');
    expect(links()).toHaveLength(504);
    // Ko'rsatilmagan 520 va 521 buyurtma qilindi — ro'yxat boshiga chiqdi: ko'rsatilganlarning oxirgi ikkitasi
    // keyingi sahifaga suriladi (takror)
    popularOrder = [520, 521, ...bigCatalog.map((item) => item.id).filter((id) => id !== 520 && id !== 521)];
    fetchMock.mockClear();

    // 1-bosish: 2 tasi takror (tashlanadi) + 10 yangi; 2-: 12 yangi (oxirgisi tugagan); 3-: qolgan 2 tasi
    for (const count of [514, 526, 528]) {
      fireEvent.click(loadMore()!);
      await waitFor(() => expect(links()).toHaveLength(count));
    }
    // Avval: takror kelgani tashlanib, keyingi so'rov o'sha joydan — tugma hech narsa qo'shmay abadiy turardi
    expect(loadMore()).toBeUndefined();
    expect(productRequests().some((params) => params.has('exclude'))).toBe(false);
    const availablePages = productRequests()
      .filter((params) => params.get('inStock') === 'true')
      .map((params) => Number(params.get('page')));
    expect(availablePages).toEqual([43, 44, 45]);
    expect(new Set(links()).size).toBe(528);
    // 500 dan ko'pida tartib o'zgarishi bilan yuqoriga chiqqan ikkitasi ko'rinmaydi (oddiy sahifalash cheklovi)
    expect(links()).not.toContain('/uz/product/mahsulot-520');
  }, 30_000);

  it('javob filtr oynasi ochiq turganda kelsa — oynaning tarix belgisi saqlanadi, Next kalitlari olinmaydi', async () => {
    await renderGrid();
    let release: () => void = () => {};
    productGate = new Promise((resolve) => {
      release = resolve;
    });
    fireEvent.click(screen.getByRole('button', { name: 'Yana yuklash' }));
    // Oyna ochildi (shu URL, yangi yozuv belgisi bilan); Next ichki kalitlari ham yozuvda
    window.history.pushState({ __NA: true, __PRIVATE_NEXTJS_INTERNALS_TREE: 'tree', [SHEET_HISTORY_KEY]: 'ochiq' }, '');
    await act(async () => release());
    await waitFor(() => expect(cards()).toHaveLength(24));
    expect(window.location.search).toBe('?page=2');
    expect(window.history.state).toEqual({ [SHEET_HISTORY_KEY]: 'ochiq' });

    // Oyna yopildi (× → history.back): oldingi yozuv `page`siz — URL yuklangan ro'yxatga tenglashtiriladi
    const popped = new Promise((resolve) => window.addEventListener('popstate', resolve, { once: true }));
    await act(async () => {
      window.history.back();
      await popped;
    });
    expect(window.location.search).toBe('?page=2');
    expect(cards()).toHaveLength(24);
  });

  it('C: tarmoq uzilsa — xabar va «Qayta urinish», yuklanganlar joyida qoladi', async () => {
    await renderGrid();
    networkDown = true;
    fireEvent.click(screen.getByRole('button', { name: 'Yana yuklash' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Yuklab boʻlmadi');
    expect(cards()).toHaveLength(12);

    networkDown = false;
    fireEvent.click(screen.getByRole('button', { name: 'Qayta urinish' }));
    await waitFor(() => expect(cards()).toHaveLength(24));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('TC3: internet qaytganda (yoki oflayn xabaridagi «Qayta urinish») — «Yana yuklash» o‘zi qayta yuboriladi', async () => {
    await renderGrid();
    networkDown = true;
    fireEvent.click(screen.getByRole('button', { name: 'Yana yuklash' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Yuklab boʻlmadi');
    // Qayta urinish xato chizilgandan keyingi effektda yoziladi (yuklangan mashinada — keyingi vazifada)
    await waitFor(() => expect(pendingRetries()).toBe(1));
    networkDown = false;
    act(() => {
      retryAll();
    });
    await waitFor(() => expect(cards()).toHaveLength(24));
    expect(pendingRetries()).toBe(0);
  });

  it("klaviatura: tugma yo'qolsa fokus <body> ga tushmaydi (xato — «Qayta urinish», oxiri — yangi kartochka)", async () => {
    await renderGrid();
    const loadMore = () => screen.getByRole('button', { name: 'Yana yuklash' });
    networkDown = true;
    loadMore().focus();
    fireEvent.click(loadMore());
    await screen.findByRole('alert');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Qayta urinish' }));

    networkDown = false;
    fireEvent.click(screen.getByRole('button', { name: 'Qayta urinish' }));
    await waitFor(() => expect(cards()).toHaveLength(24));
    expect(document.activeElement).toBe(loadMore());

    // Oxirgi sahifa: tugma yo'qoladi — fokus birinchi yangi kartochkada (25-chi)
    fireEvent.click(loadMore());
    await waitFor(() => expect(cards()).toHaveLength(28));
    expect(document.activeElement).toBe(within(card(24)).getByRole('link'));
  });

  it("sichqoncha bilan bosilganda (fokus tugmada emas) — fokus ko'chirilmaydi", async () => {
    await renderGrid({ pages: 2 });
    const search = document.createElement('input');
    document.body.append(search);
    search.focus();
    fireEvent.click(screen.getByRole('button', { name: 'Yana yuklash' }));
    await waitFor(() => expect(cards()).toHaveLength(28));
    expect(document.activeElement).toBe(search);
    search.remove();
  });

  it("C: internet yo'q (offline) — «Internet aloqasi yoʻq»", async () => {
    await renderGrid();
    networkDown = true;
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    fireEvent.click(screen.getByRole('button', { name: 'Yana yuklash' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Internet aloqasi yoʻq');
  });

  it("javob kelguncha saralash o'zgarsa yoki havola bosilsa — eski javob URL'ga yozilmaydi", async () => {
    const replaceState = vi.spyOn(window.history, 'replaceState');
    const query = catalogApiQuery({ sort: 'popular' }, 'kiyim');
    const slice = await serverSlice(query, 0, 12);
    renderWith(
      <>
        <SortSelect variant="inline" />
        <ProductGrid
          query={query}
          path={PATH}
          filters={{ sort: 'popular' }}
          initialItems={slice.items}
          total={slice.total}
          initialPages={1}
          renderedAt={Date.now()}
        />
      </>,
    );
    const pageTwo = () => replaceState.mock.calls.filter(([, , url]) => String(url).includes('page=2'));

    let release = () => {};
    productGate = new Promise((resolve) => {
      release = resolve;
    });
    fireEvent.click(screen.getByRole('button', { name: 'Yana yuklash' }));
    fireEvent.change(screen.getByLabelText('Saralash'), { target: { value: 'new' } });
    expect(navigation.push).toHaveBeenLastCalledWith(`${PATH}?sort=new`, { scroll: false });
    await act(async () => release());
    await screen.findByRole('button', { name: 'Yana yuklash' });
    expect(cards()).toHaveLength(12);
    expect(pageTwo()).toHaveLength(0);

    productGate = new Promise((resolve) => {
      release = resolve;
    });
    fireEvent.click(screen.getByRole('button', { name: 'Yana yuklash' }));
    const stop = (event: Event) => event.preventDefault();
    document.addEventListener('click', stop);
    fireEvent.click(within(card(0)).getByRole('link'));
    document.removeEventListener('click', stop);
    await act(async () => release());
    await screen.findByRole('button', { name: 'Yana yuklash' });
    expect(cards()).toHaveLength(12);
    expect(pageTwo()).toHaveLength(0);
    replaceState.mockRestore();
  });

  it('ruscha: «Показано 12 из 28», «Показать ещё»', async () => {
    await renderGrid({ locale: 'ru' });
    expect(plain(screen.getByText(/Показано/).textContent)).toBe('Показано 12 из 28');
    expect(screen.getByRole('button', { name: 'Показать ещё' })).toBeInTheDocument();
  });

  it('S3: mobil — 2 ustun, uzun nom 2 qatorda kesiladi', async () => {
    await renderGrid();
    expect(card(0).parentElement).toHaveClass('grid-cols-2');
    expect(within(card(0)).getByText('Mahsulot 1')).toHaveClass('line-clamp-2');
  });
});

describe('ProductGrid — «Orqaga» qaytilganda (TC6)', () => {
  it("mahsulotga o'tishda scroll joyi tarix yozuviga yoziladi", async () => {
    await renderGrid();
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 1234 });
    const stop = (event: Event) => event.preventDefault();
    document.addEventListener('click', stop);
    // Ctrl/Cmd — yangi tab: bu sahifa joyida qoladi, scroll yozilmaydi
    fireEvent.click(within(card(3)).getByRole('link'), { ctrlKey: true });
    expect((window.history.state as Record<string, unknown> | null)?.[SCROLL_HISTORY_KEY]).toBeUndefined();
    fireEvent.click(within(card(3)).getByRole('link'));
    document.removeEventListener('click', stop);
    expect((window.history.state as Record<string, unknown>)[SCROLL_HISTORY_KEY]).toBe(1234);
  });

  it("URL'da 2 sahifa, keshda 1 — yetishmagani olinadi, keyin scroll tiklanadi", async () => {
    window.history.replaceState({ [SCROLL_HISTORY_KEY]: 1800 }, '', `${PATH}?page=2`);
    await renderGrid({ pages: 1 });
    await waitFor(() => expect(cards()).toHaveLength(24));
    await waitFor(() => expect(scrollTo).toHaveBeenCalledWith(0, 1800));
    expect((window.history.state as Record<string, unknown> | null)?.[SCROLL_HISTORY_KEY]).toBeUndefined();
  });

  it("server hamma sahifalarni chizgan — so'rovsiz, darhol scroll", async () => {
    window.history.replaceState({ [SCROLL_HISTORY_KEY]: 900 }, '', `${PATH}?page=2`);
    await renderGrid({ pages: 2 });
    fetchMock.mockClear();
    await waitFor(() => expect(scrollTo).toHaveBeenCalledWith(0, 900));
    expect(productRequests()).toHaveLength(0);
    expect(cards()).toHaveLength(24);
  });
});

/* ---------- Chiplar, saralash, bo'sh holat ---------- */

describe('filtr chiplari va saralash', () => {
  const filters: CatalogFilters = { priceFrom: 100_000, priceTo: 600_000, inStock: true, sort: 'cheap' };

  it('TC3: chip × — shu filtr olinadi (saralash qoladi), «Tozalash» — hammasi', () => {
    renderWith(<ActiveFilterChips withClear />, filters);
    expect(screen.getAllByRole('listitem').map((item) => plain(item.textContent))).toEqual([
      '100–600 ming soʻm',
      'Mavjud',
      'Tozalash',
    ]);
    fireEvent.click(screen.getByRole('button', { name: '«100–600 ming soʻm» filtrini olib tashlash' }));
    expect(navigation.push).toHaveBeenLastCalledWith(`${PATH}?inStock=1&sort=cheap`, { scroll: false });
    fireEvent.click(screen.getByRole('button', { name: 'Tozalash' }));
    expect(navigation.push).toHaveBeenLastCalledWith(`${PATH}?sort=cheap`, { scroll: false });
  });

  it("filtr yo'q — chiplar qatori chiqmaydi", () => {
    renderWith(<ActiveFilterChips withClear />);
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('TC4: saralash — URL yangilanadi, filtrlar saqlanadi', () => {
    renderWith(<SortSelect variant="inline" />, filters);
    const select = screen.getByLabelText('Saralash');
    expect(
      within(select)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Ommabop', 'Avval arzonlari', 'Avval qimmatlari', 'Yangilari']);
    fireEvent.change(select, { target: { value: 'new' } });
    expect(navigation.push).toHaveBeenLastCalledWith(`${PATH}?priceFrom=100000&priceTo=600000&inStock=1&sort=new`, {
      scroll: false,
    });
  });

  it("`?sort=discount` (aksiyalar havolasi) — ro'yxatda ko'rinadi", () => {
    renderWith(<SortSelect variant="button" />, { sort: 'discount' });
    expect(screen.getByRole('combobox', { name: 'Saralash' })).toHaveValue('discount');
  });

  it("C: filtr bo'yicha natija yo'q — «Filtrni tozalash» (saralash qoladi)", () => {
    renderWith(<CatalogEmpty fallback={{ href: '/uz/catalog', label: 'Katalogga oʻtish' }} />, filters);
    expect(screen.getByRole('heading', { name: 'Hech narsa topilmadi' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Filtrni tozalash' }));
    expect(navigation.push).toHaveBeenLastCalledWith(`${PATH}?sort=cheap`, { scroll: false });
  });

  it("bo'limda umuman mahsulot yo'q — katalogga havola", () => {
    renderWith(<CatalogEmpty fallback={{ href: '/uz/catalog', label: 'Katalogga oʻtish' }} />);
    expect(screen.getByRole('link', { name: 'Katalogga oʻtish' })).toHaveAttribute('href', '/uz/catalog');
  });
});

/* ---------- Narx ---------- */

/** Filtr oynasidagidek: qiymat tashqarida (qoralama), `onCommit` yo'q — narx «Koʻrsatish» da qo'llanadi */
function SheetPrice({ initial, onValue }: { initial: PriceValue; onValue: (value: PriceValue) => void }) {
  const [value, setValue] = useState(initial);
  return (
    <PriceRange
      size="sheet"
      bounds={{ min: 110_000, max: 380_000 }}
      {...value}
      onChange={(next) => {
        setValue(next);
        onValue(next);
      }}
    />
  );
}

describe("narx oralig'i", () => {
  it('C: darhol qo‘llanadigan joyda (desktop) «dan» 500 000, «gacha» 100 000 — maydondan chiqqanda joyi almashadi va xabar chiqadi', () => {
    const onValue = vi.fn();
    const onCommit = vi.fn();
    const view = (priceFrom?: number) => (
      <I18nProvider locale="uz" messages={getMessages('uz')}>
        <PriceRange size="aside" bounds={null} priceFrom={priceFrom} onChange={onValue} onCommit={onCommit} />
      </I18nProvider>
    );
    const { rerender } = render(view());
    const from = screen.getByLabelText('Narx, dan');
    fireEvent.focus(from);
    fireEvent.change(from, { target: { value: '500 000' } });
    fireEvent.blur(from);
    rerender(view(500_000));
    const to = screen.getByLabelText('Narx, gacha');
    fireEvent.focus(to);
    fireEvent.change(to, { target: { value: '100000' } });
    fireEvent.blur(to);
    expect(onValue).toHaveBeenLastCalledWith({ priceFrom: 100_000, priceTo: 500_000 });
    expect(onCommit).toHaveBeenLastCalledWith(
      { priceFrom: 100_000, priceTo: 500_000 },
      { swapped: true, source: 'field' },
    );
    expect(screen.getByRole('status')).toHaveTextContent('«Dan» narxi «gacha»dan katta edi — joyini almashtirdik');
  });

  it.each([
    ['telefon klaviaturasidagi ✓ (Enter)', (input: HTMLElement) => fireEvent.keyDown(input, { key: 'Enter' })],
    ['iOS «Tayyor» (maydondan chiqish, fokus hech qayerda)', (input: HTMLElement) => fireEvent.blur(input)],
  ])('filtr oynasida C: %s — joyi almashtirilmaydi, teskari oraliq haqida xabar (s2-catalog-promos-02)', (_, done) => {
    const onValue = vi.fn();
    render(
      <I18nProvider locale="uz" messages={getMessages('uz')}>
        <SheetPrice initial={{ priceFrom: 100_000, priceTo: 200_000 }} onValue={onValue} />
      </I18nProvider>,
    );
    const from = screen.getByLabelText('Narx, dan') as HTMLInputElement;
    const to = screen.getByLabelText('Narx, gacha') as HTMLInputElement;
    fireEvent.focus(from);
    fireEvent.change(from, { target: { value: '300000' } });
    // Yozilayotganda xabar yo'q
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    done(from);
    expect(onValue).toHaveBeenLastCalledWith({ priceFrom: 300_000, priceTo: 200_000 });
    expect([plain(from.value), plain(to.value)]).toEqual(['300 000', '200 000']);
    expect(screen.getByRole('status')).toHaveTextContent(
      '«Dan» narxi «gacha»dan katta — koʻrsatishda joyini almashtiramiz',
    );
    // Slayder to'g'ri tartibda
    expect(screen.getByRole('slider', { name: 'Eng kam narx' })).toHaveValue('200000');
    expect(screen.getByRole('slider', { name: 'Eng koʻp narx' })).toHaveValue('300000');

    // Mijoz «gacha»ni ham yozdi — oraliq to'g'ri, xabar yo'qoladi
    fireEvent.focus(to);
    fireEvent.change(to, { target: { value: '400000' } });
    fireEvent.blur(to);
    expect(onValue).toHaveBeenLastCalledWith({ priceFrom: 300_000, priceTo: 400_000 });
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('filtr oynasida teskari oraliq: slayder to‘g‘ri tartibda, tutqich bosilsa — oraliq shu tartibda olinadi', () => {
    const onValue = vi.fn();
    render(
      <I18nProvider locale="uz" messages={getMessages('uz')}>
        <SheetPrice initial={{ priceFrom: 300_000, priceTo: 200_000 }} onValue={onValue} />
      </I18nProvider>,
    );
    expect(screen.getByRole('status')).toHaveTextContent('koʻrsatishda joyini almashtiramiz');
    fireEvent.pointerUp(screen.getByRole('slider', { name: 'Eng kam narx' }));
    expect(onValue).toHaveBeenLastCalledWith({ priceFrom: 200_000, priceTo: 300_000 });
    expect(plain((screen.getByLabelText('Narx, dan') as HTMLInputElement).value)).toBe('200 000');
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('slayder chegaralari qadamga moslanadi: «gacha» oxirigacha surilsa — chegara olib tashlanadi', () => {
    const onValue = vi.fn();
    render(
      <I18nProvider locale="uz" messages={getMessages('uz')}>
        <PriceRange size="aside" bounds={{ min: 119_200, max: 499_345 }} priceTo={300_000} onChange={onValue} />
      </I18nProvider>,
    );
    const low = screen.getByRole('slider', { name: 'Eng kam narx' });
    const high = screen.getByRole('slider', { name: 'Eng koʻp narx' });
    expect(low).toHaveAttribute('min', '119000');
    expect(high).toHaveAttribute('max', '500000');
    fireEvent.change(high, { target: { value: '500000' } });
    expect(onValue).toHaveBeenLastCalledWith({ priceFrom: undefined, priceTo: undefined });
    fireEvent.change(low, { target: { value: '150000' } });
    expect(onValue).toHaveBeenLastCalledWith({ priceFrom: 150_000, priceTo: 300_000 });
  });

  it("harf yozib bo'lmaydi, raqam «100 000» ko'rinishida", () => {
    const onValue = vi.fn();
    render(
      <I18nProvider locale="uz" messages={getMessages('uz')}>
        <PriceRange size="aside" bounds={null} priceFrom={250_000} onChange={onValue} />
      </I18nProvider>,
    );
    const from = screen.getByLabelText('Narx, dan');
    expect(plain((from as HTMLInputElement).value)).toBe('250 000');
    fireEvent.focus(from);
    fireEvent.change(from, { target: { value: '12a3' } });
    expect(onValue).toHaveBeenLastCalledWith({ priceFrom: 123, priceTo: undefined });
  });
});

/* ---------- Filtr oynasi (mobil) ---------- */

const TYPES_PROP: CatalogTypes = {
  all: { path: PATH, category: 'kiyim' },
  options: TYPES.map((type) => ({ ...type, count: 5, path: `/uz/catalog/${type.slug}` })),
  selected: null,
};

const dialog = () => document.querySelector('dialog') as HTMLDialogElement;
const sheetButton = () => within(dialog()).getAllByRole('button', { hidden: true }).at(-1) as HTMLElement;

describe('FilterSheet — mobil filtr oynasi', () => {
  it('«Filtr» tugmasida tanlangan filtrlar soni', () => {
    renderWith(<FilterSheet types={TYPES_PROP} priceBounds={null} total={4} />, {
      onSale: true,
      priceFrom: 100_000,
      sort: 'popular',
    });
    const button = screen.getByRole('button', { name: /Filtr/ });
    expect(button).toHaveTextContent('2 ta filtr tanlangan');
    expect(button).toHaveAttribute('aria-haspopup', 'dialog');
  });

  it("S1: tanlov o'zgarsa tugmadagi son yangilanadi; «Koʻrsatish» — URL, oyna yopiladi", async () => {
    renderWith(<FilterSheet types={TYPES_PROP} priceBounds={{ min: 110_000, max: 380_000 }} total={28} />);
    const pushState = vi.spyOn(window.history, 'pushState');
    fireEvent.click(screen.getByRole('button', { name: 'Filtr' }));
    expect(dialog().open).toBe(true);
    expect(pushState).toHaveBeenCalledWith(expect.objectContaining({ [SHEET_HISTORY_KEY]: expect.any(String) }), '');
    expect(sheetButton()).toHaveTextContent('28 ta mahsulotni koʻrsatish');

    fireEvent.click(within(dialog()).getByRole('switch', { name: 'Faqat mavjudlar', hidden: true }));
    expect(sheetButton()).toHaveTextContent(/^Koʻrsatish$/);
    await waitFor(() => expect(sheetButton()).toHaveTextContent('25 ta mahsulotni koʻrsatish'));
    const count = productRequests().at(-1);
    expect(count?.get('pageSize')).toBe('1');
    expect(count?.get('inStock')).toBe('true');
    expect(count?.get('category')).toBe('kiyim');

    // Futbolkalar 1–5, ulardan 2 va 5 tugagan
    fireEvent.click(within(dialog()).getByRole('button', { name: /^Futbolkalar/, hidden: true }));
    await waitFor(() => expect(sheetButton()).toHaveTextContent('3 ta mahsulotni koʻrsatish'));
    expect(productRequests().at(-1)?.get('category')).toBe('futbolkalar');

    fireEvent.click(sheetButton());
    expect(dialog().open).toBe(false);
    // Oyna yozuvi yangi natija bilan almashtiriladi: «Orqaga» — oldingi filtrlarga
    expect(navigation.replace).toHaveBeenCalledWith('/uz/catalog/futbolkalar?inStock=1', { scroll: true });
    pushState.mockRestore();
  });

  it('S1: hech narsa topilmasa — «Mahsulot topilmadi»; «Tozalash» — tanlov tozalanadi', async () => {
    renderWith(<FilterSheet types={TYPES_PROP} priceBounds={null} total={28} />, { inStock: true, sort: 'popular' });
    fireEvent.click(screen.getByRole('button', { name: /Filtr/ }));
    const from = within(dialog()).getByLabelText('Narx, dan');
    fireEvent.focus(from);
    fireEvent.change(from, { target: { value: '999000' } });
    await waitFor(() => expect(sheetButton()).toHaveTextContent('Mahsulot topilmadi'));
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Tozalash', hidden: true }));
    await waitFor(() => expect(sheetButton()).toHaveTextContent('28 ta mahsulotni koʻrsatish'));
    expect(within(dialog()).getByRole('switch', { name: 'Faqat mavjudlar', hidden: true })).toHaveAttribute(
      'aria-checked',
      'false',
    );
  });

  it("C: oynada «dan» > «gacha» — «Koʻrsatish» to'g'ri tartibda yuboradi", async () => {
    renderWith(<FilterSheet types={TYPES_PROP} priceBounds={null} total={28} />);
    fireEvent.click(screen.getByRole('button', { name: 'Filtr' }));
    const from = within(dialog()).getByLabelText('Narx, dan');
    const to = within(dialog()).getByLabelText('Narx, gacha');
    fireEvent.focus(from);
    fireEvent.change(from, { target: { value: '500000' } });
    fireEvent.focus(to);
    fireEvent.change(to, { target: { value: '100000' } });
    // Oynadagi son so'rovi ham to'g'ri tartibda (API 400 bermaydi)
    await waitFor(() => expect(productRequests().at(-1)?.get('priceFrom')).toBe('100000'));
    expect(productRequests().at(-1)?.get('priceTo')).toBe('500000');
    fireEvent.click(sheetButton());
    expect(navigation.replace).toHaveBeenCalledWith(`${PATH}?priceFrom=100000&priceTo=500000`, { scroll: true });
  });

  it.each([
    ['«gacha»ga o‘tish', (from: HTMLElement, to: HTMLElement) => fireEvent.blur(from, { relatedTarget: to })],
    [
      'klaviaturadagi ✓ (Enter), keyin «gacha»',
      (from: HTMLElement, to: HTMLElement) => {
        fireEvent.keyDown(from, { key: 'Enter' });
        fireEvent.blur(from, { relatedTarget: to });
      },
    ],
    ['iOS «Tayyor» (fokus hech qayerda), keyin «gacha»', (from: HTMLElement) => fireEvent.blur(from)],
  ])(
    'oraliqni surish 100–200 → 300–400: «dan» yozilgach %s — joyi almashtirilmaydi (s2-catalog-promos-02)',
    (_, leave) => {
      renderWith(<FilterSheet types={TYPES_PROP} priceBounds={null} total={28} />, {
        priceFrom: 100_000,
        priceTo: 200_000,
        sort: 'popular',
      });
      fireEvent.click(screen.getByRole('button', { name: /Filtr/ }));
      const from = within(dialog()).getByLabelText('Narx, dan') as HTMLInputElement;
      const to = within(dialog()).getByLabelText('Narx, gacha') as HTMLInputElement;
      const status = () => within(dialog()).getByRole('status', { hidden: true });

      fireEvent.focus(from);
      fireEvent.change(from, { target: { value: '300000' } });
      leave(from, to);
      expect([plain(from.value), plain(to.value)]).toEqual(['300 000', '200 000']);
      fireEvent.focus(to);
      expect([plain(from.value), plain(to.value)]).toEqual(['300 000', '200 000']);
      expect(status()).toBeEmptyDOMElement();
      fireEvent.change(to, { target: { value: '400000' } });
      // ✓ / «Tayyor» yoki «Koʻrsatish» ga bosish
      fireEvent.keyDown(to, { key: 'Enter' });
      fireEvent.blur(to, { relatedTarget: sheetButton() });
      expect([plain(from.value), plain(to.value)]).toEqual(['300 000', '400 000']);
      expect(status()).toBeEmptyDOMElement();
      fireEvent.click(sheetButton());
      expect(navigation.replace).toHaveBeenLastCalledWith(`${PATH}?priceFrom=300000&priceTo=400000`, { scroll: true });
    },
  );

  it('C: oynada ikkala maydon yozib bo‘lingach haqiqatan teskari (600 000 – 150 000) — xabar, «Koʻrsatish» joyini almashtiradi', async () => {
    renderWith(<FilterSheet types={TYPES_PROP} priceBounds={null} total={28} />, {
      priceFrom: 100_000,
      priceTo: 500_000,
      sort: 'popular',
    });
    fireEvent.click(screen.getByRole('button', { name: /Filtr/ }));
    const from = within(dialog()).getByLabelText('Narx, dan') as HTMLInputElement;
    const to = within(dialog()).getByLabelText('Narx, gacha') as HTMLInputElement;
    const status = () => within(dialog()).getByRole('status', { hidden: true });

    fireEvent.focus(from);
    fireEvent.change(from, { target: { value: '600000' } });
    fireEvent.keyDown(from, { key: 'Enter' });
    fireEvent.blur(from);
    fireEvent.focus(to);
    fireEvent.change(to, { target: { value: '150000' } });
    fireEvent.keyDown(to, { key: 'Enter' });
    // Mijoz yozgani joyida (avval «dan» ✓ bosilganda 500 000 – 600 000 bo'lib, 150–500 chiqardi)
    expect([plain(from.value), plain(to.value)]).toEqual(['600 000', '150 000']);
    expect(status()).toHaveTextContent('«Dan» narxi «gacha»dan katta — koʻrsatishda joyini almashtiramiz');
    // Tugmadagi son to'g'ri tartibdagi oraliq uchun
    await waitFor(() => expect(productRequests().at(-1)?.get('priceFrom')).toBe('150000'));
    expect(productRequests().at(-1)?.get('priceTo')).toBe('600000');
    fireEvent.click(sheetButton());
    expect(navigation.replace).toHaveBeenLastCalledWith(`${PATH}?priceFrom=150000&priceTo=600000`, { scroll: true });

    // Qayta ochilganda — eski xabar yo'q
    fireEvent.click(screen.getByRole('button', { name: /Filtr/ }));
    expect(status()).toBeEmptyDOMElement();
  });

  it('oynada narx kiritilsa turlar soni yashiriladi (API facets narxsiz — BE-05)', () => {
    renderWith(<FilterSheet types={TYPES_PROP} priceBounds={null} total={28} />);
    fireEvent.click(screen.getByRole('button', { name: 'Filtr' }));
    const chip = () => within(dialog()).getByRole('button', { name: /^Futbolkalar/, hidden: true });
    expect(chip().textContent).toBe('Futbolkalar5');
    const from = within(dialog()).getByLabelText('Narx, dan');
    fireEvent.focus(from);
    fireEvent.change(from, { target: { value: '200000' } });
    expect(chip().textContent).toBe('Futbolkalar');
  });

  it("S2: telefonning «Orqaga» tugmasi — oyna yopiladi, sahifa o'zgarmaydi", async () => {
    renderWith(<FilterSheet types={TYPES_PROP} priceBounds={null} total={28} />);
    fireEvent.click(screen.getByRole('button', { name: 'Filtr' }));
    expect(dialog().open).toBe(true);
    act(() => window.history.back());
    await waitFor(() => expect(dialog().open).toBe(false));
    expect(window.location.pathname).toBe(PATH);
    expect(navigation.push).not.toHaveBeenCalled();
    expect(navigation.replace).not.toHaveBeenCalled();
  });

  it('× va Esc — oyna yopiladi (tarixdagi oyna yozuvi ham olinadi)', async () => {
    renderWith(<FilterSheet types={TYPES_PROP} priceBounds={null} total={28} />);
    fireEvent.click(screen.getByRole('button', { name: 'Filtr' }));
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Yopish', hidden: true }));
    await waitFor(() => expect(dialog().open).toBe(false));
    expect((window.history.state as Record<string, unknown> | null)?.[SHEET_HISTORY_KEY]).toBeUndefined();

    fireEvent.click(screen.getByRole('button', { name: 'Filtr' }));
    fireEvent(dialog(), new Event('cancel', { cancelable: true }));
    await waitFor(() => expect(dialog().open).toBe(false));
  });

  it("tanlov o'zgarmagan — «Koʻrsatish» faqat yopadi", async () => {
    renderWith(<FilterSheet types={TYPES_PROP} priceBounds={null} total={28} />);
    fireEvent.click(screen.getByRole('button', { name: 'Filtr' }));
    fireEvent.click(sheetButton());
    await waitFor(() => expect(dialog().open).toBe(false));
    expect(navigation.replace).not.toHaveBeenCalled();
    expect(navigation.push).not.toHaveBeenCalled();
  });

  it('eski oyna belgisi: sahifa ochilganda olinadi, boshqa yozuvdagisi × ni ikki marta bostirmaydi', async () => {
    window.history.replaceState({ [SHEET_HISTORY_KEY]: 'eski' }, '');
    renderWith(<FilterSheet types={TYPES_PROP} priceBounds={null} total={28} />);
    expect((window.history.state as Record<string, unknown> | null)?.[SHEET_HISTORY_KEY]).toBeUndefined();

    // «Orqaga» → «Oldinga» bilan qaytilgan eski oyna yozuvi
    window.history.replaceState({ [SHEET_HISTORY_KEY]: 'eski' }, '');
    fireEvent.click(screen.getByRole('button', { name: 'Filtr' }));
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Yopish', hidden: true }));
    await waitFor(() => expect(dialog().open).toBe(false));
  });

  it('bola kategoriya, turlar olinmagan — «Koʻrsatish» shu kategoriyada qoladi', async () => {
    const child: CatalogTypes = { all: { path: PATH, category: 'kiyim' }, options: [], selected: 'futbolkalar' };
    render(
      <I18nProvider locale="uz" messages={getMessages('uz')}>
        <CatalogProvider path="/uz/catalog/futbolkalar" filters={{ sort: 'popular' }}>
          <FilterSheet types={child} priceBounds={null} total={5} />
        </CatalogProvider>
      </I18nProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Filtr' }));
    fireEvent.click(within(dialog()).getByRole('switch', { name: 'Faqat mavjudlar', hidden: true }));
    await waitFor(() => expect(sheetButton()).toHaveTextContent('3 ta mahsulotni koʻrsatish'));
    expect(productRequests().at(-1)?.get('category')).toBe('futbolkalar');
    fireEvent.click(sheetButton());
    expect(navigation.replace).toHaveBeenCalledWith('/uz/catalog/futbolkalar?inStock=1', { scroll: true });
  });
});

/* ---------- Desktop paneli ---------- */

describe('FilterAside — desktop', () => {
  it("belgilash darhol qo'llanadi; narx maydondan chiqqach (kechikish bilan)", async () => {
    renderWith(<FilterAside types={TYPES_PROP} priceBounds={{ min: 110_000, max: 380_000 }} />);
    expect(screen.getByRole('button', { name: 'Filtrlarni tozalash' })).toBeDisabled();
    expect(screen.getByRole('link', { name: /Hammasi/ })).toHaveAttribute('aria-current', 'page');

    fireEvent.click(screen.getByRole('checkbox', { name: 'Faqat mavjudlar' }));
    expect(navigation.push).toHaveBeenLastCalledWith(`${PATH}?inStock=1`, { scroll: false });

    const to = screen.getByLabelText('Narx, gacha');
    fireEvent.focus(to);
    fireEvent.change(to, { target: { value: '300000' } });
    fireEvent.blur(to);
    await waitFor(() => expect(navigation.push).toHaveBeenLastCalledWith(`${PATH}?priceTo=300000`, { scroll: false }));
  });

  it("C: «dan» > «gacha» — joyi almashtirilib qo'llanadi, xabar yangi natijada ham turadi", async () => {
    renderRouted(<FilterAside types={TYPES_PROP} priceBounds={null} />, { priceTo: 500_000, sort: 'popular' });
    const from = screen.getByLabelText('Narx, dan');
    fireEvent.focus(from);
    fireEvent.change(from, { target: { value: '600000' } });
    await routed(() => fireEvent.blur(from));
    expect(navigation.push).toHaveBeenLastCalledWith(`${PATH}?priceFrom=500000&priceTo=600000`, { scroll: false });
    await act(async () => finishNavigation());
    expect(screen.getByRole('status')).toHaveTextContent('«Dan» narxi «gacha»dan katta edi — joyini almashtirdik');
    expect(plain((screen.getByLabelText('Narx, dan') as HTMLInputElement).value)).toBe('500 000');
    expect(plain((screen.getByLabelText('Narx, gacha') as HTMLInputElement).value)).toBe('600 000');
  });

  it("tez ketma-ket ikki belgilash — ikkalasi ham qo'llanadi, katakcha server javobini kutmay belgilanadi", async () => {
    renderRouted(<FilterAside types={TYPES_PROP} priceBounds={null} />);
    const inStock = screen.getByRole('checkbox', { name: 'Faqat mavjudlar' });
    await routed(() => fireEvent.click(inStock));
    expect(inStock).toBeChecked();
    await routed(() => fireEvent.click(screen.getByRole('checkbox', { name: 'Faqat aksiyadagilar' })));
    expect(navigation.push).toHaveBeenLastCalledWith(`${PATH}?inStock=1&onSale=1`, { scroll: false });
    await act(async () => finishNavigation());
    expect(inStock).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Faqat aksiyadagilar' })).toBeChecked();
  });

  it("narx qo'llanayotganda keyingi maydonga yozilayotgan raqam va fokus yo'qolmaydi", async () => {
    renderRouted(<FilterAside types={TYPES_PROP} priceBounds={null} />);
    const from = screen.getByLabelText('Narx, dan');
    const to = screen.getByLabelText('Narx, gacha');
    fireEvent.focus(from);
    fireEvent.change(from, { target: { value: '100000' } });
    await routed(() => fireEvent.blur(from, { relatedTarget: to }));
    // Server hali javob bermagan (o'tish kutilmoqda) — foydalanuvchi «gacha» ga yozishda davom etadi
    await routed(() => {
      fireEvent.focus(to);
      fireEvent.change(to, { target: { value: '5' } });
    });
    expect(navigation.push).toHaveBeenLastCalledWith(`${PATH}?priceFrom=100000`, { scroll: false });
    await act(async () => finishNavigation());
    expect(screen.getByLabelText('Narx, gacha')).toBe(to);
    expect((to as HTMLInputElement).value).toBe('5');
    expect(plain((from as HTMLInputElement).value)).toBe('100 000');
  });

  it('oraliqni surish: «dan»dan «gacha»ga o‘tganda teskari oraliq qo‘llanmaydi, «gacha» yozilgach — 300–400 (s2-catalog-promos-02)', async () => {
    renderRouted(<FilterAside types={TYPES_PROP} priceBounds={null} />, {
      priceFrom: 100_000,
      priceTo: 200_000,
      sort: 'popular',
    });
    const from = screen.getByLabelText('Narx, dan') as HTMLInputElement;
    const to = screen.getByLabelText('Narx, gacha') as HTMLInputElement;
    fireEvent.focus(from);
    fireEvent.change(from, { target: { value: '300000' } });
    fireEvent.blur(from, { relatedTarget: to });
    fireEvent.focus(to);
    // Hali qo'llanmadi va almashtirilmadi
    expect(navigation.push).not.toHaveBeenCalled();
    expect([plain(from.value), plain(to.value)]).toEqual(['300 000', '200 000']);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();

    fireEvent.change(to, { target: { value: '400000' } });
    await routed(() => fireEvent.keyDown(to, { key: 'Enter' }));
    expect(navigation.push).toHaveBeenCalledTimes(1);
    expect(navigation.push).toHaveBeenLastCalledWith(`${PATH}?priceFrom=300000&priceTo=400000`, { scroll: false });
    await act(async () => finishNavigation());
    expect([plain(from.value), plain(to.value)]).toEqual(['300 000', '400 000']);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('«Orqaga» fokus narx maydonida turganda — maydon va slayder URL’ga tenglashadi, maydondan chiqish filtrni qayta qo‘llamaydi (s2-catalog-promos-01)', () => {
    const ui = (filters: CatalogFilters) => (
      <I18nProvider locale="uz" messages={getMessages('uz')}>
        <CatalogProvider path={PATH} filters={filters}>
          <FilterAside types={TYPES_PROP} priceBounds={{ min: 110_000, max: 380_000 }} />
        </CatalogProvider>
      </I18nProvider>
    );
    const view = render(ui({ sort: 'popular' }));
    const to = screen.getByLabelText('Narx, gacha') as HTMLInputElement;
    act(() => to.focus());
    fireEvent.change(to, { target: { value: '200000' } });
    fireEvent.keyDown(to, { key: 'Enter' });
    expect(navigation.push).toHaveBeenLastCalledWith(`${PATH}?priceTo=200000`, { scroll: false });
    view.rerender(ui({ priceTo: 200_000, sort: 'popular' }));
    expect(plain(to.value)).toBe('200 000');

    // Brauzer «Orqaga» (Alt+←): fokus hali maydonda
    view.rerender(ui({ sort: 'popular' }));
    expect(screen.getByLabelText('Narx, gacha')).toBe(to);
    expect(document.activeElement).toBe(to);
    expect(to.value).toBe('');
    expect(screen.getByRole('slider', { name: 'Eng koʻp narx' })).toHaveValue('380000');
    // Sahifaning bo'sh joyi bosildi — eski narx qayta qo'llanmaydi
    fireEvent.blur(to);
    expect(navigation.push).toHaveBeenCalledTimes(1);

    // «Oldinga» ham
    act(() => to.focus());
    view.rerender(ui({ priceTo: 200_000, sort: 'popular' }));
    expect(plain(to.value)).toBe('200 000');
    fireEvent.keyDown(to, { key: 'Enter' });
    fireEvent.blur(to);
    expect(navigation.push).toHaveBeenCalledTimes(1);
  });

  it("chip × (narx boshqa joydan o'zgardi) — maydonlar yangilanadi", async () => {
    renderRouted(
      <>
        <ActiveFilterChips />
        <FilterAside types={TYPES_PROP} priceBounds={null} />
      </>,
      { priceFrom: 100_000, priceTo: 600_000, sort: 'popular' },
    );
    expect(plain((screen.getByLabelText('Narx, dan') as HTMLInputElement).value)).toBe('100 000');
    await routed(() =>
      fireEvent.click(screen.getByRole('button', { name: '«100–600 ming soʻm» filtrini olib tashlash' })),
    );
    await act(async () => finishNavigation());
    expect((screen.getByLabelText('Narx, dan') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('Narx, gacha') as HTMLInputElement).value).toBe('');
  });
});
