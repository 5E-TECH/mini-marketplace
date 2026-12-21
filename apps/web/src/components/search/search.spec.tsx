import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import {
  cloneElement,
  createElement,
  Fragment,
  isValidElement,
  type AnchorHTMLAttributes,
  type ReactElement,
  type ReactNode,
} from 'react';
import { hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import SearchPage from '@/app/[locale]/(site)/search/page';
import { SimpleHeader } from '@/components/layout/SimpleHeader';
import { getMessages } from '@/i18n';
import type { Locale } from '@/i18n/config';
import { I18nProvider } from '@/i18n/provider';
import type { MenuCategory, ProductCardData, PromotionsList, SiteConfig } from '@/lib/api/types';
import { LEAVING_EVENT } from '@/lib/navigation/leaving';
import type { SearchResults, SearchSuggestions, SuggestProduct } from '@/lib/search/api';
import { isShortQuery, searchKey, searchTokens } from '@/lib/search/key';
import { SearchBox } from './SearchBox';
import { SearchPageBar } from './SearchPageBar';
import { SearchSkeleton } from './SearchSkeleton';
import { SUGGEST_DEBOUNCE_MS } from './useSuggestions';

// Hujjat so'rovi (birinchi ochilish): sahifa mazmuni muddat ichida tayyor bo'lsa HTML ning o'zida (`inlineWhenReady`)
vi.mock('next/headers', () => ({ headers: async () => new Headers() }));

vi.mock('next/image', () => ({
  default: ({ src, alt }: { src: string; alt: string }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} />
  ),
}));

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    prefetch: _prefetch,
    ...rest
  }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; prefetch?: boolean }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

/** Soxta router va joriy URL (`usePathname`, `useSearchParams`) */
const nav = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  back: vi.fn(),
  prefetch: vi.fn(),
  pathname: '/uz',
  search: '',
}));
vi.mock('next/navigation', () => ({
  useRouter: () => nav,
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(nav.search),
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

/* ---------- Soxta API (sxemalari qat'iy, docs/search.md) ---------- */

const CATEGORY_NAMES: Record<string, { name: string; parent: string | null }> = {
  futbolkalar: { name: 'Futbolkalar', parent: 'Kiyim' },
  bolalar: { name: 'Bolalar kiyimi', parent: null },
  koylaklar: { name: 'Koʻylaklar', parent: 'Kiyim' },
  paypoqlar: { name: 'Paypoqlar', parent: 'Kiyim' },
};

const item = (
  id: number,
  name: string,
  sku: string,
  category: string,
  price: number,
  salePrice: number | null = null,
): SuggestProduct => ({
  id,
  slug: searchKey(name).replaceAll(' ', '-'),
  name,
  sku,
  thumbnailUrl: id === 1 ? 'https://cdn.test/1-w400.webp' : null,
  price,
  salePrice,
  discountPercent: salePrice ? Math.round((1 - salePrice / price) * 100) : null,
  saleEndsAt: null,
  availability: { code: 'IN_STOCK', label: 'Bor', canOrder: true, maxQuantity: 5 },
  isNew: false,
  isHit: false,
  image: null,
  category: { slug: category, name: CATEGORY_NAMES[category]!.name },
});

const PRODUCTS: SuggestProduct[] = [
  item(1, 'Oversize futbolka oq', 'NF-1001', 'futbolkalar', 120_000),
  item(2, 'Futbolka qora paxta', 'NF-1002', 'futbolkalar', 99_000),
  item(3, 'Polo futbolka', 'NF-1003', 'futbolkalar', 150_000, 129_000),
  item(4, 'Bolalar futbolkasi', 'NF-1004', 'bolalar', 80_000),
  item(5, 'Sport futbolka', 'NF-1005', 'futbolkalar', 110_000),
  item(6, 'Koʻylak klassik', 'NF-1042', 'koylaklar', 210_000),
  ...Array.from({ length: 15 }, (_, index) =>
    item(7 + index, `Paypoq ${index + 1}`, `NF-${2001 + index}`, 'paypoqlar', 20_000 + index * 1_000),
  ),
];

const SUGGEST_QUERIES = ['futbolka', 'futbolka oq', 'futbolka qora', 'koʻylak'];
const POPULAR = ['futbolka', 'koʻylak'];

/** Har so'z (kirill ham) nom yoki artikulda bo'lsin — API dagidek */
const matches = (text: string, query: string) => {
  const key = searchKey(text);
  const compact = key.replaceAll(' ', '');
  return searchTokens(query).every((token) => key.includes(token) || compact.includes(token));
};
const found = (query: string) => PRODUCTS.filter((product) => matches(`${product.name} ${product.sku}`, query));

const slugOf = (product: ProductCardData) => product.category?.slug ?? '';

const SEARCH_KEYS = new Set(['q', 'lang', 'category', 'onSale', 'sort', 'page', 'pageSize']);

function searchApi(params: URLSearchParams): SearchResults | number {
  for (const key of params.keys()) if (!SEARCH_KEYS.has(key)) return 400;
  const q = (params.get('q') ?? '').trim();
  const pageSize = Number(params.get('pageSize') ?? 24);
  const page = Number(params.get('page') ?? 1);
  if (!q || pageSize > 60) return 400;
  const category = params.get('category');
  if (category && !CATEGORY_NAMES[category]) return 404;
  const all = found(q);
  let items = all.filter(
    (product) =>
      (!category || slugOf(product) === category) && (params.get('onSale') !== 'true' || product.salePrice !== null),
  );
  const price = (product: ProductCardData) => product.salePrice ?? product.price;
  if (params.get('sort') === 'cheap') items = [...items].sort((a, b) => price(a) - price(b));
  if (params.get('sort') === 'expensive') items = [...items].sort((a, b) => price(b) - price(a));
  const counts = new Map<string, number>();
  for (const product of all) counts.set(slugOf(product), (counts.get(slugOf(product)) ?? 0) + 1);
  return {
    query: q,
    total: items.length,
    page,
    pageSize,
    fuzzy: false,
    items: items.slice((page - 1) * pageSize, page * pageSize),
    facets: {
      categories: [...counts]
        .sort((a, b) => b[1] - a[1])
        .map(([slug, count]) => ({ slug, name: CATEGORY_NAMES[slug]!.name, count })),
      onSale: all.filter((product) => product.salePrice !== null).length,
    },
    popularQueries: items.length || all.length ? null : POPULAR,
  };
}

function suggestApi(params: URLSearchParams): SearchSuggestions | number {
  for (const key of params.keys()) if (key !== 'q' && key !== 'lang') return 400;
  const query = (params.get('q') ?? '').trim().slice(0, 200);
  if (!query) return 400;
  // 1 harf — mahsulotlarsiz, faqat so'rov va kategoriya (API: product-search.service `short`)
  const products = isShortQuery(query) ? [] : found(query);
  return {
    query,
    queries: SUGGEST_QUERIES.filter((text) => matches(text, query)),
    categories: Object.entries(CATEGORY_NAMES)
      .filter(([, category]) => matches(category.name, query))
      .map(([slug, category]) => ({
        slug,
        ...category,
        productCount: PRODUCTS.filter((product) => slugOf(product) === slug).length,
      })),
    products: products.slice(0, 6),
    total: products.length,
    fuzzy: false,
  };
}

const menu = (slug: string, name: string, count: number): MenuCategory => ({
  slug,
  name,
  icon: null,
  showOnHome: true,
  count,
  children: [],
});
const MENU: MenuCategory[] = [
  menu('sport', 'Sport', 3),
  menu('kiyim', 'Kiyim', 30),
  menu('aksessuarlar', 'Aksessuarlar', 0),
  menu('poyabzal', 'Poyabzal', 12),
  menu('sumkalar', 'Sumkalar', 9),
  menu('bolalar', 'Bolalar', 7),
  menu('uy', 'Uy uchun', 5),
];
const PROMOTIONS = {
  active: [{ id: 1 }],
  upcoming: [],
  totals: { active: 1, products: 4 },
} as unknown as PromotionsList;
const CONFIG: SiteConfig = {
  shop: {
    name: 'Tarvuz market',
    phone: '+998901234567',
    telegram: 'nafis_uz',
    instagram: null,
    facebook: null,
    youtube: null,
    tiktok: null,
    address: null,
    workingHours: null,
  },
  announcement: null,
  footerPages: [],
  languages: { default: 'uz', available: ['uz', 'ru'] },
  delivery: { tashkentCity: null, tashkentRegion: null, otherRegions: null, freeFrom: null, pickupAddress: null },
  meta: { pixelId: null, domainVerification: null },
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const reply = (value: unknown) =>
  typeof value === 'number'
    ? json(value, { statusCode: value, code: value === 404 ? 'NOT_FOUND' : 'BAD_REQUEST', message: 'xato' })
    : json(200, value);

/** Sekin javob: shu so'rov uchun takliflar va'da bajarilguncha kutadi (eski javob kechikib kelishi) */
const suggestGates = new Map<string, Promise<void>>();

const fetchMock = vi.fn<typeof fetch>(async (input) => {
  const url = new URL(String(input));
  switch (url.pathname) {
    case '/catalog/search':
      return reply(searchApi(url.searchParams));
    case '/catalog/search/suggest': {
      const gate = suggestGates.get(url.searchParams.get('q') ?? '');
      if (gate) await gate;
      return reply(suggestApi(url.searchParams));
    }
    case '/catalog/search/popular':
      return reply({ items: POPULAR });
    case '/catalog/categories':
      return reply({ items: MENU });
    case '/catalog/promotions':
      return reply(PROMOTIONS);
    case '/site/config':
      return reply(CONFIG);
    case '/track/search':
      return new Response(null, { status: 204 });
    default:
      return reply(404);
  }
});

const requests = (pathname: string) =>
  fetchMock.mock.calls
    .map(([input]) => new URL(String(input)))
    .filter((url) => url.pathname === pathname)
    .map((url) => url.searchParams);
const suggestRequests = () => requests('/catalog/search/suggest').map((params) => params.get('q'));

/* ---------- Chizish ---------- */

const boxUi = (locale: Locale = 'uz') => (
  <I18nProvider locale={locale} messages={getMessages(locale)}>
    <SearchBox label="Mahsulot yoki artikul qidirish" />
  </I18nProvider>
);
const renderBox = (locale: Locale = 'uz') => render(boxUi(locale));

/** Async server komponentlari oldindan hisoblanadi — jsdom'da RSC yo'q (catalog.spec dagidek) */
async function resolveTree(node: ReactNode): Promise<ReactNode> {
  if (Array.isArray(node)) {
    const items = await Promise.all(node.map(resolveTree));
    return items.map((child, index) => createElement(Fragment, { key: index }, child));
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

/** `/uz/search?q=…` sahifasi (server qismi oldindan, so'ng brauzerdagidek) */
async function renderSearch(href: string) {
  const url = new URL(href, 'http://site.test');
  const locale = url.pathname.split('/')[1] as Locale;
  nav.pathname = url.pathname;
  nav.search = url.search;
  window.history.replaceState(null, '', href);
  const searchParams: Record<string, string> = Object.fromEntries(url.searchParams);
  const tree = await resolveTree(
    await SearchPage({ params: Promise.resolve({ locale }), searchParams: Promise.resolve(searchParams) }),
  );
  const result = render(
    <I18nProvider locale={locale} messages={getMessages(locale)}>
      {tree}
    </I18nProvider>,
  );
  // `ProductGrid` birinchi kadrda URL'dagi `page` ni o'qiydi (brauzerda bu bosishdan oldin bo'ladi)
  await act(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
  return result;
}

const input = () => screen.getByRole<HTMLInputElement>('combobox');
const type = (value: string) => fireEvent.change(input(), { target: { value } });
const key = (name: string) => fireEvent.keyDown(input(), { key: name });
const listbox = () => screen.queryByRole('listbox');
/** Sahifani xiralashtiruvchi fon (`body` da) */
const backdrop = () => document.querySelector<HTMLElement>('[data-search-backdrop]');
/** Haqiqiy makrovazifa: `Response.json()` va React yangilanishi tugasin */
const flush = () =>
  act(async () => {
    for (let index = 0; index < 5; index++) await new Promise((resolve) => setImmediate(resolve));
  });
/** Soxta soat bilan kutish (debounce) va javobni olish */
async function wait(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
  await flush();
}

const plain = (value: string | null | undefined) => (value ?? '').replace(/[  ]/g, ' ');
const productCards = () => screen.getAllByRole('listitem').filter((node) => node.querySelector('a[href*="/product/"]'));
/** Kartochkadagi mahsulot nomi (narx va belgilarsiz) */
const cardNames = () =>
  productCards().map((node) => PRODUCTS.find((product) => node.textContent?.includes(product.name))?.name);

beforeAll(() => {
  // jsdom'da yo'q: tanlangan variant ko'rinib tursin
  Element.prototype.scrollIntoView = vi.fn();
});

beforeEach(() => {
  fetchMock.mockClear();
  suggestGates.clear();
  for (const fn of [nav.push, nav.replace, nav.refresh, nav.back, nav.prefetch]) fn.mockReset();
  nav.pathname = '/uz';
  nav.search = '';
  window.history.replaceState(null, '', '/uz');
  vi.stubEnv('NEXT_PUBLIC_API_URL', 'http://api.test');
  vi.stubEnv('API_URL', 'http://api.test');
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

/* ---------- Yozish paytidagi takliflar ---------- */

describe('qidiruv maydoni — takliflar', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });

  it("TC1: «fut» — yozish to'xtagach bitta so'rov, 300 ms ichida; mos qism qalin", async () => {
    expect(SUGGEST_DEBOUNCE_MS).toBeLessThan(300);
    renderBox();
    input().focus();
    type('f');
    await wait(50);
    type('fu');
    await wait(50);
    type('fut');
    await wait(SUGGEST_DEBOUNCE_MS - 1);
    expect(suggestRequests()).toEqual([]);
    await wait(1);
    expect(suggestRequests()).toEqual(['fut']);
    expect(requests('/catalog/search/suggest')[0]!.get('lang')).toBe('uz');

    const list = listbox()!;
    expect(list).toBeInTheDocument();
    expect(input()).toHaveAttribute('aria-expanded', 'true');
    expect(input()).toHaveAttribute('aria-controls', list.id);
    const marks = [...list.querySelectorAll('mark')].map((mark) => mark.textContent);
    expect(marks.length).toBeGreaterThanOrEqual(8);
    expect(marks.every((text) => text?.toLowerCase() === 'fut')).toBe(true);

    expect(within(list).getByRole('group', { name: 'Soʻrovlar' })).toBeInTheDocument();
    expect(within(list).getByRole('group', { name: 'Kategoriyalar' })).toHaveTextContent('Kiyim › Futbolkalar');
    const products = within(list).getByRole('group', { name: 'Mahsulotlar' });
    expect(within(products).getAllByRole('option')).toHaveLength(5);
    expect(products).toHaveTextContent('Artikul: NF-1001');
    expect(products.querySelector('img')).toHaveAttribute('src', 'https://cdn.test/1-w400.webp');
    // 3 so'rov + 1 kategoriya + 5 mahsulot + «Barcha natijalar»
    expect(within(list).getAllByRole('option')).toHaveLength(10);
    expect(within(list).getByRole('option', { name: /Barcha natijalar \(5\)/ })).toHaveAttribute(
      'href',
      '/uz/search?q=fut',
    );
    expect(screen.getByRole('status')).toHaveTextContent('10 ta taklif');
  });

  it("TC2: mahsulot — sahifasiga, kategoriya — katalogga, so'rov — natijalarga", async () => {
    renderBox();
    input().focus();
    type('fut');
    await wait(SUGGEST_DEBOUNCE_MS);
    const list = listbox()!;
    expect(within(list).getByRole('option', { name: /Oversize futbolka oq/ })).toHaveAttribute(
      'href',
      '/uz/product/oversize-futbolka-oq',
    );
    expect(within(list).getByRole('option', { name: /Futbolkalar/ })).toHaveAttribute(
      'href',
      '/uz/catalog/futbolkalar',
    );
    expect(within(list).getByRole('option', { name: 'futbolka oq' })).toHaveAttribute(
      'href',
      '/uz/search?q=futbolka+oq',
    );

    // Klaviatura: 3 so'rovdan keyin — kategoriya, Enter — katalogga
    for (let step = 0; step < 4; step++) key('ArrowDown');
    const category = within(list).getByRole('option', { name: /Futbolkalar/ });
    expect(input()).toHaveAttribute('aria-activedescendant', category.id);
    expect(category).toHaveAttribute('aria-selected', 'true');
    key('Enter');
    expect(nav.push).toHaveBeenCalledWith('/uz/catalog/futbolkalar');
    expect(listbox()).not.toBeInTheDocument();
    expect(document.activeElement).not.toBe(input());

    // Sichqoncha: mahsulot bosilsa oyna yopiladi (o'tish — havolaning o'zi)
    input().focus();
    type('futb');
    await wait(SUGGEST_DEBOUNCE_MS);
    fireEvent.click(within(listbox()!).getByRole('option', { name: /Sport futbolka/ }));
    expect(listbox()).not.toBeInTheDocument();
  });

  it('C: ↑ ↓ Enter Esc — variantlar aylanadi, Esc yopadi, ikkinchi Esc tozalaydi', async () => {
    renderBox();
    input().focus();
    type('fut');
    await wait(SUGGEST_DEBOUNCE_MS);
    const options = within(listbox()!).getAllByRole('option');

    key('ArrowDown');
    expect(input()).toHaveAttribute('aria-activedescendant', options[0]!.id);
    key('ArrowUp');
    expect(input()).not.toHaveAttribute('aria-activedescendant');
    key('ArrowUp');
    expect(input()).toHaveAttribute('aria-activedescendant', options.at(-1)!.id);
    key('ArrowDown');
    expect(input()).not.toHaveAttribute('aria-activedescendant');

    key('Escape');
    expect(listbox()).not.toBeInTheDocument();
    expect(input()).toHaveAttribute('aria-expanded', 'false');
    expect(input()).toHaveValue('fut');

    // ↓ yana ochadi (javob keshda — yangi so'rov kutilmaydi)
    key('ArrowDown');
    await wait(SUGGEST_DEBOUNCE_MS);
    expect(listbox()).toBeInTheDocument();
    key('Escape');
    key('Escape');
    expect(input()).toHaveValue('');
    expect(nav.push).not.toHaveBeenCalled();
  });

  it("Enter (variant tanlanmagan) — natijalar sahifasi, bo'sh joylar tozalanadi", async () => {
    renderBox();
    input().focus();
    type('  qora   futbolka ');
    fireEvent.submit(input().form!);
    expect(nav.push).toHaveBeenCalledWith('/uz/search?q=qora+futbolka');
    expect(input()).toHaveValue('qora futbolka');
    expect(listbox()).not.toBeInTheDocument();
  });

  it("C: bo'sh yoki faqat bo'sh joy — hech narsa yuborilmaydi", async () => {
    renderBox();
    input().focus();
    type('   ');
    await wait(1_000);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(listbox()).not.toBeInTheDocument();
    fireEvent.submit(input().form!);
    expect(nav.push).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(input());
  });

  it("qidiruvga o'tishdan oldin sahifaga aytiladi (cheksiz ro'yxat kech javobni URL'ga yozmasin); bo'sh joy — yo'q", async () => {
    const leaving = vi.fn();
    window.addEventListener(LEAVING_EVENT, leaving);
    try {
      renderBox();
      input().focus();
      type('   ');
      fireEvent.submit(input().form!);
      expect(leaving).not.toHaveBeenCalled();

      type('futbolka');
      fireEvent.submit(input().form!);
      expect(leaving).toHaveBeenCalledTimes(1);
      expect(nav.push).toHaveBeenCalledTimes(1);

      // Klaviaturada tanlangan taklif (Enter) — havola bosilmaydi, o'tish `router.push` bilan
      input().focus();
      type('fut');
      await wait(SUGGEST_DEBOUNCE_MS);
      key('ArrowDown');
      key('Enter');
      expect(nav.push).toHaveBeenCalledTimes(2);
      expect(leaving).toHaveBeenCalledTimes(2);
    } finally {
      window.removeEventListener(LEAVING_EVENT, leaving);
    }
  });

  it("C: tez yozib o'chirsa eski takliflar miltillamaydi", async () => {
    renderBox();
    input().focus();
    // «fut» javobi kechikadi, foydalanuvchi esa «velo» yozib bo'ldi
    let release = () => {};
    suggestGates.set(
      'fut',
      new Promise<void>((resolve) => {
        release = resolve;
      }),
    );
    type('fut');
    await wait(SUGGEST_DEBOUNCE_MS);
    expect(suggestRequests()).toEqual(['fut']);
    type('velo');
    await wait(SUGGEST_DEBOUNCE_MS);
    expect(screen.getByText('«velo» boʻyicha hech narsa topilmadi', { selector: 'p' })).toBeInTheDocument();
    release();
    await flush();
    expect(screen.getByText('«velo» boʻyicha hech narsa topilmadi', { selector: 'p' })).toBeInTheDocument();
    expect(screen.queryByText(/futbolka/i)).not.toBeInTheDocument();

    // «fut» → «futb», Backspace bilan «fu», boshqa matn «zz»: yangisi kelguncha eski ro'yxat xira turadi (o'chib-yonmaydi),
    // yangisi kelgach — o'rnini egallaydi
    suggestGates.clear();
    type('fut');
    await wait(SUGGEST_DEBOUNCE_MS);
    const list = listbox()!;
    expect(list).not.toHaveAttribute('aria-busy');
    for (const value of ['futb', 'fu', 'zz']) {
      type(value);
      expect(listbox()).toBe(list);
      expect(list).toHaveAttribute('aria-busy', 'true');
      expect(list).toHaveClass('opacity-55');
    }
    await wait(SUGGEST_DEBOUNCE_MS);
    expect(listbox()).not.toBeInTheDocument();
    expect(screen.getByText('«zz» boʻyicha hech narsa topilmadi', { selector: 'p' })).not.toHaveAttribute('aria-busy');
    expect(screen.queryByText(/futbolka/i)).not.toBeInTheDocument();
  });

  it("C: Backspace — ro'yxat va xira fon o'chib-yonmaydi, yangi javob kelguncha eskisi turadi", async () => {
    renderBox();
    input().focus();
    type('futbolka');
    await wait(SUGGEST_DEBOUNCE_MS);
    const before = listbox();
    expect(before).toBeInTheDocument();
    expect(backdrop()).toBeInTheDocument();
    for (const value of ['futbolk', 'futbol', 'futbo']) {
      type(value);
      expect(listbox()).toBe(before);
      expect(backdrop()).toBeInTheDocument();
      await wait(50);
      expect(listbox()).toBe(before);
    }
    await wait(SUGGEST_DEBOUNCE_MS);
    expect(suggestRequests()).toEqual(['futbolka', 'futbo']);
    expect(listbox()).toBe(before);
    expect(before).not.toHaveAttribute('aria-busy');
    expect(backdrop()).toBeInTheDocument();
  });

  it('C: xato tuzatish (Backspace + boshqa harf) — oyna va fon turadi, eski qatorlar xira, son aytilmaydi', async () => {
    renderBox();
    input().focus();
    type('futb');
    await wait(SUGGEST_DEBOUNCE_MS);
    const list = listbox()!;
    const panel = list.parentElement!;
    expect(screen.getByRole('status')).toHaveTextContent('10 ta taklif');
    // «futb» → Backspace → «futx» (javob hali kelmagan): oldingi qadam (prefiks) ham, xato tuzatish ham
    type('fut');
    await wait(50);
    let release = () => {};
    suggestGates.set(
      'futx',
      new Promise<void>((resolve) => {
        release = resolve;
      }),
    );
    type('futx');
    await wait(SUGGEST_DEBOUNCE_MS);
    expect(suggestRequests()).toEqual(['futb', 'futx']);
    expect(listbox()).toBe(list);
    expect(list).toHaveAttribute('aria-busy', 'true');
    expect(backdrop()).toBeInTheDocument();
    // Eski javobning «Barcha natijalar (5)» soni yangi matnga tegishli emas — sonsiz, havola yangi matnga
    const all = within(list).getByRole('option', { name: /Barcha natijalar/ });
    expect(all).toHaveTextContent(/^Barcha natijalar$/);
    expect(all).toHaveAttribute('href', '/uz/search?q=futx');
    expect(screen.getByRole('status')).toBeEmptyDOMElement();

    release();
    await flush();
    // Yangi javob: o'sha oyna, endi «topilmadi» — xira emas, aytiladi
    expect(screen.getByText('«futx» boʻyicha hech narsa topilmadi', { selector: 'p' }).parentElement).toBe(panel);
    expect(listbox()).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('«futx» boʻyicha hech narsa topilmadi');
  });

  it("C: maydon tozalansa eski takliflar unutiladi — yangi so'rovning birinchi harfida eski ro'yxat chiqmaydi", async () => {
    renderBox();
    input().focus();
    for (const clearField of [
      () => fireEvent.click(screen.getByRole('button', { name: 'Qidiruvni tozalash' })),
      () => {
        key('Escape');
        key('Escape');
      },
      () => type(''),
    ]) {
      suggestGates.clear();
      type('futbolka');
      await wait(SUGGEST_DEBOUNCE_MS);
      expect(within(listbox()!).getByRole('option', { name: /Barcha natijalar \(5\)/ })).toBeInTheDocument();
      clearField();
      expect(input()).toHaveValue('');
      // «f» javobi kechikadi: shu orada «futbolka» ro'yxati (mahsulotlar, «Barcha natijalar (5)») ko'rinmasligi kerak
      let release = () => {};
      suggestGates.set(
        'f',
        new Promise<void>((resolve) => {
          release = resolve;
        }),
      );
      input().focus();
      type('f');
      await wait(SUGGEST_DEBOUNCE_MS);
      expect(listbox()).not.toBeInTheDocument();
      expect(screen.queryByText(/Barcha natijalar/)).not.toBeInTheDocument();
      expect(backdrop()).not.toBeInTheDocument();
      release();
      await flush();
      // «f» (1 harf) — faqat so'rov va kategoriyalar, mahsulotsiz
      expect(within(listbox()!).queryByRole('group', { name: 'Mahsulotlar' })).not.toBeInTheDocument();
      expect(listbox()).not.toHaveAttribute('aria-busy');
      type('');
    }
  });

  it('oyna boshqa matn bilan yopilsa (variant tanlandi) — eski javob qaytib ochilmaydi', async () => {
    renderBox();
    input().focus();
    type('fut');
    await wait(SUGGEST_DEBOUNCE_MS);
    fireEvent.click(within(listbox()!).getByRole('option', { name: 'futbolka oq' }));
    expect(input()).toHaveValue('futbolka oq');
    let release = () => {};
    suggestGates.set(
      'futbolka oq',
      new Promise<void>((resolve) => {
        release = resolve;
      }),
    );
    input().focus();
    await wait(SUGGEST_DEBOUNCE_MS);
    // «fut» ro'yxati «futbolka oq» uchun ko'rsatilmaydi
    expect(listbox()).not.toBeInTheDocument();
    release();
    await flush();
    expect(within(listbox()!).getByRole('option', { name: /Barcha natijalar \(1\)/ })).toBeInTheDocument();
  });

  it("1 harf (API mahsulot qidirmaydi): mos so'rov/kategoriya bo'lmasa oyna ochilmaydi, «topilmadi» aytilmaydi", async () => {
    renderBox();
    input().focus();
    type('x');
    await wait(SUGGEST_DEBOUNCE_MS);
    expect(suggestRequests()).toEqual(['x']);
    expect(listbox()).not.toBeInTheDocument();
    expect(screen.queryByText(/hech narsa topilmadi/)).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    expect(backdrop()).not.toBeInTheDocument();
    expect(input()).toHaveAttribute('aria-expanded', 'false');

    // 1 harfda ham so'rovlar va kategoriyalar bo'lsa — ko'rinadi (mahsulotsiz)
    type('k');
    await wait(SUGGEST_DEBOUNCE_MS);
    expect(within(listbox()!).getByRole('option', { name: 'koʻylak' })).toBeInTheDocument();
    expect(within(listbox()!).queryByRole('group', { name: 'Mahsulotlar' })).not.toBeInTheDocument();

    // 2 harfdan — haqiqatan qidirildi: «topilmadi» ko'rinadi va aytiladi
    type('xy');
    await wait(SUGGEST_DEBOUNCE_MS);
    expect(screen.getByText('«xy» boʻyicha hech narsa topilmadi', { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('«xy» boʻyicha hech narsa topilmadi');
  });

  it("uzun bo'shliqsiz so'rov — «topilmadi» qatori o'raladi, oyna yonga surilmaydi; 404 da ham chapdan", async () => {
    renderBox();
    input().focus();
    type('z'.repeat(93));
    await wait(SUGGEST_DEBOUNCE_MS);
    const message = screen.getByText(/boʻyicha hech narsa topilmadi/, { selector: 'p' });
    expect(message).toHaveClass('break-words');
    const panel = message.parentElement!;
    expect(panel).toHaveClass('overflow-x-hidden', 'text-left');
  });

  it("tanlov ro'yxatga bog'liq: yangi takliflar kelsa tanlangan qator tushadi", async () => {
    renderBox();
    input().focus();
    type('fut');
    await wait(SUGGEST_DEBOUNCE_MS);
    // «futb» yozildi, eski («fut») ro'yxat hali ko'rinib turibdi — undagi birinchi qator tanlandi
    type('futb');
    key('ArrowDown');
    expect(input()).toHaveAttribute('aria-activedescendant');
    await wait(SUGGEST_DEBOUNCE_MS);
    expect(suggestRequests()).toEqual(['fut', 'futb']);
    // Yangi ro'yxatda boshqa narsani tanlab qo'ymaydi; Enter — oddiy qidiruv
    expect(input()).not.toHaveAttribute('aria-activedescendant');
    key('Enter');
    expect(nav.push).not.toHaveBeenCalled();
    key('ArrowDown');
    expect(input()).toHaveAttribute('aria-activedescendant', within(listbox()!).getAllByRole('option')[0]!.id);
  });

  it('S: × matnni tozalaydi, fokus maydonda qoladi', async () => {
    renderBox();
    input().focus();
    type('fut');
    await wait(SUGGEST_DEBOUNCE_MS);
    fireEvent.click(screen.getByRole('button', { name: 'Qidiruvni tozalash' }));
    expect(input()).toHaveValue('');
    expect(document.activeElement).toBe(input());
    expect(listbox()).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Qidiruvni tozalash' })).not.toBeInTheDocument();
  });

  it('S: × tugmasi 32 px, bosish maydoni 44 px (har tomonga 6 px)', () => {
    renderBox();
    type('fut');
    const clear = screen.getByRole('button', { name: 'Qidiruvni tozalash' });
    expect(clear).toHaveClass('size-8', 'relative', 'after:absolute', 'after:-inset-1.5');
    expect(clear).not.toHaveClass('hit-area');
  });

  it('xira fon `body` da (sarlavhadan pastda): sarlavhadagi havolalar ustini yopmaydi, bosilsa oyna yopiladi', async () => {
    const { container } = renderBox();
    input().focus();
    type('fut');
    await wait(SUGGEST_DEBOUNCE_MS);
    const dim = backdrop()!;
    expect(dim.parentElement).toBe(document.body);
    expect(container.contains(dim)).toBe(false);
    // Sarlavha z-30, suzuvchi aloqa tugmasi z-20; butun forma (ro'yxat ham) z-25 — fon ustida
    expect(dim).toHaveClass('fixed', 'inset-0', 'z-[21]');
    expect(input().form).toHaveClass('relative', 'z-[25]');
    expect(input().form!.contains(listbox())).toBe(true);
    fireEvent.blur(input(), { relatedTarget: null });
    expect(backdrop()).not.toBeInTheDocument();
    expect(listbox()).not.toBeInTheDocument();
    expect(input().form).not.toHaveClass('z-[25]');
  });

  it('404: forma tugmasi («Qidirish») va SimpleHeader (logo, til) xira fon ustida — birinchi bosishda ishlaydi', async () => {
    render(
      <I18nProvider locale="uz" messages={getMessages('uz')}>
        <SimpleHeader locale="uz" />
        <SearchBox label="Mahsulot yoki artikul qidirish" submitLabel="Qidirish" />
      </I18nProvider>,
    );
    input().focus();
    type('fut');
    await wait(SUGGEST_DEBOUNCE_MS);
    const submit = screen.getByRole('button', { name: 'Qidirish' });
    // «Qidirish» forma ichida — forma z-25 (fon z-21 dan yuqori)
    expect(submit.closest('form')).toHaveClass('relative', 'z-[25]');
    // SimpleHeader — SiteHeader dagidek z-30 (fondan yuqori)
    expect(screen.getByRole('banner')).toHaveClass('sticky', 'z-30');
    expect(backdrop()).toHaveClass('z-[21]');
  });

  it('C: `<script>` — oddiy matn, bajarilmaydi', async () => {
    const { container } = renderBox();
    input().focus();
    type('<script>alert(1)</script>');
    await wait(SUGGEST_DEBOUNCE_MS);
    expect(suggestRequests()).toEqual(['<script>alert(1)</script>']);
    expect(
      screen.getByText('«<script>alert(1)</script>» boʻyicha hech narsa topilmadi', { selector: 'p' }),
    ).toBeInTheDocument();
    expect(container.querySelector('script')).toBeNull();
  });

  it('TC6: kirillcha «футб» (ru) — lotin nomdagi «Futb» qalin', async () => {
    renderBox('ru');
    input().focus();
    type('футб');
    await wait(SUGGEST_DEBOUNCE_MS);
    const [params] = requests('/catalog/search/suggest');
    expect(params!.get('q')).toBe('футб');
    expect(params!.get('lang')).toBe('ru');
    const marks = [...listbox()!.querySelectorAll('mark')].map((mark) => mark.textContent?.toLowerCase());
    expect(marks).toContain('futb');
    expect(within(listbox()!).getByRole('option', { name: /Все результаты \(5\)/ })).toHaveAttribute(
      'href',
      `/ru/search?q=${encodeURIComponent('футб')}`,
    );
  });

  it("S: telefonda ro'yxat ekran enida va klaviatura ustidagi joyga sig'adi (oxirigacha suriladi)", async () => {
    const viewport = { offsetTop: 0, height: 420, addEventListener: vi.fn(), removeEventListener: vi.fn() };
    vi.stubGlobal('visualViewport', viewport);
    const width = vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(390);
    const rect = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockReturnValue({ left: 52, right: 378, top: 10, bottom: 54, width: 326, height: 44 } as DOMRect);
    try {
      renderBox();
      input().focus();
      type('fut');
      await wait(SUGGEST_DEBOUNCE_MS);
      const panel = listbox()!.parentElement!;
      expect(panel).toHaveClass('overflow-y-auto');
      // 390 − 2×16; chap cheti ekrandan 16 px («Orqaga» tugmasi ostidan ham)
      expect(panel.style.width).toBe('358px');
      expect(panel.style.left).toBe('-36px');
      // Klaviatura ustigacha: 420 − 54 − 16
      expect(panel.style.maxHeight).toBe('350px');
      expect(viewport.addEventListener).toHaveBeenCalledWith('resize', expect.any(Function));
    } finally {
      width.mockRestore();
      rect.mockRestore();
    }
  });
});

describe('qidiruv maydoni — URL va «Orqaga»', () => {
  it("qidiruv sahifasida maydonda joriy so'rov (birinchi chizilishdayoq), boshqa sahifada — bo'sh", () => {
    nav.pathname = '/uz/search';
    nav.search = '?q=futbolka&sort=cheap';
    renderBox();
    expect(input()).toHaveValue('futbolka');
    cleanup();
    nav.pathname = '/uz/catalog';
    nav.search = '?q=futbolka';
    renderBox();
    expect(input()).toHaveValue('');
  });

  it("URL'dagi uzun so'rov (100+ belgi) maydonga sig'adi — tahrirdan keyin ham forma yuboriladi", () => {
    const long = 'futbolka oq '.repeat(12).trim();
    nav.pathname = '/uz/search';
    nav.search = `?q=${encodeURIComponent(long)}`;
    renderBox();
    expect(input()).toHaveValue(long);
    expect(input().maxLength).toBe(200);
    expect(long.length).toBeLessThanOrEqual(input().maxLength);
    // URL'dagi eng uzun so'rov (200) ham
    cleanup();
    nav.search = `?q=${'a'.repeat(500)}`;
    renderBox();
    expect(input().value.length).toBeLessThanOrEqual(input().maxLength);
    type(`${input().value.slice(0, -3)}x`);
    fireEvent.submit(input().form!);
    expect(nav.push).toHaveBeenCalledWith(`/uz/search?q=${'a'.repeat(197)}x`);
  });

  it("bo'sh qidiruv sahifasi: serverdagi HTML gidratatsiya qilinganda ham fokus maydonda (autofocus yo'qolmaydi)", async () => {
    nav.pathname = '/uz/search';
    nav.search = '';
    const ui = (
      <I18nProvider locale="uz" messages={getMessages('uz')}>
        <SearchPageBar query="" label="Mahsulot yoki artikul qidirish" />
      </I18nProvider>
    );
    const host = document.createElement('div');
    host.innerHTML = renderToString(ui);
    document.body.append(host);
    // Brauzerning `autofocus`i Suspense nusxasi almashganda yo'qoladi — fokus `body` da qolgan holat
    (document.activeElement as HTMLElement | null)?.blur();
    expect(document.activeElement).toBe(document.body);
    let root: Root | undefined;
    await act(async () => {
      root = hydrateRoot(host, ui);
    });
    expect(document.activeElement).toBe(host.querySelector('input[name="q"]'));
    act(() => root!.unmount());
    host.remove();
  });

  it("S: «Orqaga»/«Oldinga» — maydon URL'ga ergashadi (fokusda bo'lsa ham)", () => {
    nav.pathname = '/uz/search';
    nav.search = '?q=futbolka';
    const { rerender } = renderBox();
    input().focus();
    type('sviter');
    // Tab/saralash — `q` o'zgarmaydi, yozilgan matn qoladi
    nav.search = '?q=futbolka&sort=cheap';
    rerender(boxUi());
    expect(input()).toHaveValue('sviter');
    // «Orqaga» — oldingi so'rov
    nav.search = '?q=koylak';
    rerender(boxUi());
    expect(input()).toHaveValue('koylak');
    expect(listbox()).not.toBeInTheDocument();
    // Qidiruv sahifasidan chiqdi
    nav.pathname = '/uz/product/polo-futbolka';
    nav.search = '';
    rerender(boxUi());
    expect(input()).toHaveValue('');
  });

  it("S: «Orqaga» — tarixdagi oldingi sahifa; tarix yo'q bo'lsa — bosh sahifa havolasi", () => {
    nav.pathname = '/uz/search';
    nav.search = '?q=futbolka';
    render(
      <I18nProvider locale="uz" messages={getMessages('uz')}>
        <SearchPageBar query="futbolka" label="Mahsulot yoki artikul qidirish" />
      </I18nProvider>,
    );
    const back = screen.getByRole('link', { name: 'Orqaga' });
    expect(back).toHaveAttribute('href', '/uz');
    expect(input()).toHaveValue('futbolka');
    expect(input()).not.toHaveFocus();

    vi.spyOn(window.history, 'length', 'get').mockReturnValue(1);
    expect(fireEvent.click(back)).toBe(true);
    expect(nav.back).not.toHaveBeenCalled();

    vi.spyOn(window.history, 'length', 'get').mockReturnValue(3);
    expect(fireEvent.click(back)).toBe(false);
    expect(nav.back).toHaveBeenCalledTimes(1);
    vi.restoreAllMocks();
  });
});

/* ---------- Natijalar sahifasi ---------- */

describe('natijalar sahifasi', () => {
  it("TC3: «futbolka bo'yicha N ta natija» — N ro'yxatdagi kartochkalar soniga teng", async () => {
    await renderSearch('/uz/search?q=futbolka');
    const heading = screen.getByRole('heading', { level: 1 });
    expect(plain(heading.textContent)).toContain('«futbolka» boʻyicha 5 ta natija');
    expect(productCards()).toHaveLength(5);

    const [params] = requests('/catalog/search');
    expect(Object.fromEntries(params!)).toEqual({
      q: 'futbolka',
      sort: 'relevance',
      page: '1',
      pageSize: '12',
      lang: 'uz',
    });

    const tabs = within(screen.getByRole('navigation', { name: 'Natijalarni ajratish' })).getAllByRole('link');
    expect(tabs.map((tab) => [plain(tab.textContent), tab.getAttribute('href')])).toEqual([
      ['Hammasi5', '/uz/search?q=futbolka'],
      ['Futbolkalar4', '/uz/search?q=futbolka&category=futbolkalar'],
      ['Bolalar kiyimi1', '/uz/search?q=futbolka&category=bolalar'],
      ['Aksiyadagilar1', '/uz/search?q=futbolka&onSale=1'],
    ]);
    expect(tabs[0]).toHaveAttribute('aria-current', 'page');
    // Oxirida «Kerakli narsani topmadingizmi?» — Telegram
    expect(screen.getByRole('heading', { name: 'Kerakli narsani topmadingizmi?' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Telegram/ })).toHaveAttribute('href', 'https://t.me/nafis_uz');
  });

  it('tablar va chiplar — bosish maydoni 44 px (README: ≥ 44 px)', async () => {
    await renderSearch('/uz/search?q=futbolka');
    const tabs = within(screen.getByRole('navigation', { name: 'Natijalarni ajratish' })).getAllByRole('link');
    for (const tab of tabs) {
      // 34 px, 1 px chegara: padding qutisi 32 + 2×6 = 44
      expect(tab).toHaveClass('h-[34px]', 'border', 'relative', 'after:absolute', 'after:-inset-y-1.5');
    }
    // Qator (overflow-x-auto) bosish maydonini qirqmasin: ichki chet 6 px ≥ 6 − 1 px
    expect(tabs[0]!.closest('ul')).toHaveClass('py-1.5', '-my-1.5', 'relative');

    cleanup();
    await renderSearch('/uz/search?q=velosiped');
    const chips = screen.getByRole('heading', { name: 'Ommabop kategoriyalar' }).nextElementSibling!;
    for (const chip of within(chips as HTMLElement).getAllByRole('link')) {
      // 36 px chegarali chip + `hit-area`: chegara `--hit-border` da — 44 px
      expect(chip).toHaveClass('h-9', 'border', 'hit-area', '[--hit-border:1px]');
    }
  });

  it("natijalar soni telefonda ham ekran o'quvchida: tab/saralashdan keyin yangi son aytiladi", async () => {
    await renderSearch('/uz/search?q=futbolka');
    const count = screen.getAllByRole('status').find((node) => plain(node.textContent) === '5 ta mahsulot')!;
    expect(count).toHaveClass('sr-only', 'md:not-sr-only');
    expect(count).not.toHaveClass('hidden');
  });

  it("skeleton haqiqiy sahifa qatorlari bilan bir xil balandlikda (natija kelganda ro'yxat sakramaydi)", async () => {
    const skeleton = render(<SearchSkeleton />).container.firstElementChild!;
    const [title, tabs, grid] = [...skeleton.children] as HTMLElement[];
    // Mobil: 2 qatorli sarlavha (54 px) va saralash (44 px); desktop: md:mt-1.5 va 42 px
    expect(title).toHaveClass('md:mt-1.5');
    expect(title!.querySelector('.h-\\[54px\\]')).not.toBeNull();
    expect(title!.querySelector('.h-11')).not.toBeNull();
    expect(title!.querySelector('.md\\:block')).toHaveClass('h-[42px]');
    expect(tabs).toHaveClass('mt-3', 'md:mt-6', 'md:h-10');
    expect(grid).toHaveClass('mt-4', 'md:mt-6');
    cleanup();

    // Haqiqiy sahifa: o'sha oraliqlar
    await renderSearch('/uz/search?q=futbolka');
    const heading = screen.getByRole('heading', { level: 1 });
    // Mobilda kamida 54 px: 1 qatorli sarlavha (32 px + 44 px saralash) ham skeleton balandligida
    expect(heading.parentElement).toHaveClass('md:mt-1.5', 'items-start', 'min-h-[54px]', 'md:min-h-0');
    expect(heading).toHaveClass('pt-2.5', 'leading-[22px]', 'md:leading-[42px]');
    const tabsRow = screen.getByRole('navigation', { name: 'Natijalarni ajratish' }).parentElement!;
    expect(tabsRow).toHaveClass('mt-3', 'md:mt-6');
  });

  it("tab va saralash URL'ni o'zgartiradi", async () => {
    await renderSearch('/uz/search?q=futbolka');
    fireEvent.click(screen.getByRole('link', { name: /Futbolkalar/ }));
    expect(nav.push).toHaveBeenLastCalledWith('/uz/search?q=futbolka&category=futbolkalar', expect.anything());
    // Mobil (ixcham) va desktop ro'yxati — ikkalasi ham bir xil ishlaydi
    fireEvent.change(screen.getAllByLabelText('Saralash')[1]!, { target: { value: 'cheap' } });
    expect(nav.push).toHaveBeenLastCalledWith('/uz/search?q=futbolka&sort=cheap', expect.anything());
  });

  it("TC7: havola yangilansa — o'sha so'rov, tab va saralash", async () => {
    await renderSearch('/uz/search?q=futbolka&category=futbolkalar&sort=cheap');
    const [params] = requests('/catalog/search');
    expect(params!.get('category')).toBe('futbolkalar');
    expect(params!.get('sort')).toBe('cheap');
    expect(cardNames()).toEqual(['Futbolka qora paxta', 'Sport futbolka', 'Oversize futbolka oq', 'Polo futbolka']);
    expect(screen.getByRole('link', { name: /Futbolkalar/ })).toHaveAttribute('aria-current', 'page');
    for (const select of screen
      .getAllByRole<HTMLSelectElement>('combobox')
      .filter((node) => node.tagName === 'SELECT')) {
      expect(select.value).toBe('cheap');
    }
    expect(screen.getAllByRole<HTMLInputElement>('combobox').find((node) => node.tagName === 'INPUT')).toHaveValue(
      'futbolka',
    );
  });

  it("TC4: artikul NF-1042 — aynan o'sha mahsulot", async () => {
    await renderSearch('/uz/search?q=NF-1042');
    expect(cardNames()).toEqual(['Koʻylak klassik']);
    expect(plain(screen.getByRole('heading', { level: 1 }).textContent)).toContain('«NF-1042» boʻyicha 1 ta natija');
  });

  it('TC5: «velosiped» — «Hech narsa topilmadi», ommabop kategoriyalar, Telegram', async () => {
    await renderSearch('/uz/search?q=velosiped');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('«velosiped» boʻyicha hech narsa topilmadi');
    expect(screen.queryAllByRole('listitem').filter((node) => node.querySelector('a[href*="/product/"]'))).toEqual([]);

    const categories = screen.getByRole('heading', { name: 'Ommabop kategoriyalar' }).nextElementSibling!;
    expect(
      within(categories as HTMLElement)
        .getAllByRole('link')
        .map((link) => [link.textContent, link.getAttribute('href')]),
    ).toEqual([
      ['Kiyim', '/uz/catalog/kiyim'],
      ['Poyabzal', '/uz/catalog/poyabzal'],
      ['Sumkalar', '/uz/catalog/sumkalar'],
      ['Bolalar', '/uz/catalog/bolalar'],
      ['Uy uchun', '/uz/catalog/uy'],
      ['Aksiyalar', '/uz/promotions'],
    ]);
    const popular = screen.getByRole('heading', { name: 'Koʻp qidiriladi' }).nextElementSibling!;
    expect(within(popular as HTMLElement).getByRole('link', { name: 'futbolka' })).toHaveAttribute(
      'href',
      '/uz/search?q=futbolka',
    );
    expect(screen.getByRole('link', { name: /Telegram/ })).toHaveAttribute('href', 'https://t.me/nafis_uz');
  });

  it('TC6: kirillcha «футболка» (ru) topiladi', async () => {
    await renderSearch(`/ru/search?q=${encodeURIComponent('футболка')}`);
    const [params] = requests('/catalog/search');
    expect(params!.get('q')).toBe('футболка');
    expect(params!.get('lang')).toBe('ru');
    expect(plain(screen.getByRole('heading', { level: 1 }).textContent)).toContain(
      'По запросу «футболка» 5 результатов',
    );
    expect(productCards()).toHaveLength(5);
  });

  it("C: `q` bo'sh yoki faqat bo'sh joy — qidiruv yuborilmaydi, «Nima qidiryapsiz?»", async () => {
    await renderSearch('/uz/search?q=%20%20%20');
    expect(requests('/catalog/search')).toEqual([]);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Nima qidiryapsiz?');
    const popular = screen.getByRole('heading', { name: 'Koʻp qidiriladi' }).nextElementSibling!;
    expect(
      within(popular as HTMLElement)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(POPULAR);
  });

  it("C: `<script>` so'rovi — sarlavhada oddiy matn", async () => {
    const { container } = await renderSearch(`/uz/search?q=${encodeURIComponent('<script>alert(1)</script>')}`);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      '«<script>alert(1)</script>» boʻyicha hech narsa topilmadi',
    );
    expect(container.querySelector('script')).toBeNull();
  });

  it("yo'q kategoriya (eski havola) — sahifa ochiladi, «Hammasi» tanlangan", async () => {
    await renderSearch('/uz/search?q=futbolka&category=yoq-kategoriya');
    expect(requests('/catalog/search').map((params) => params.get('category'))).toEqual(['yoq-kategoriya', null]);
    expect(productCards()).toHaveLength(5);
    expect(screen.getByRole('link', { name: /Hammasi/ })).toHaveAttribute('aria-current', 'page');
  });

  it("yo'q kategoriya — «Yana yuklash» va saralash URL'ga kategoriyani qaytarmaydi", async () => {
    await renderSearch('/uz/search?q=paypoq&category=yoq-kategoriya');
    expect(productCards()).toHaveLength(12);
    fireEvent.change(screen.getAllByLabelText('Saralash')[1]!, { target: { value: 'new' } });
    expect(nav.push).toHaveBeenLastCalledWith('/uz/search?q=paypoq&sort=new', expect.anything());
    fetchMock.mockClear();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Yana yuklash' }));
    });
    await flush();
    expect(productCards()).toHaveLength(15);
    expect(requests('/catalog/search').map((params) => params.get('category'))).toEqual([null]);
    expect(window.location.pathname + window.location.search).toBe('/uz/search?q=paypoq&page=2');
  });

  it("tanlangan bo'limda natija yo'q — «Barcha natijalarni koʻrish»", async () => {
    await renderSearch('/uz/search?q=futbolka&category=koylaklar');
    expect(screen.getByText('Bu boʻlimda mos mahsulot yoʻq')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Barcha natijalarni koʻrish' })).toHaveAttribute(
      'href',
      '/uz/search?q=futbolka',
    );
  });

  it("«Yana yuklash» — keyingi 12 ta, URL'da `page`", async () => {
    await renderSearch('/uz/search?q=paypoq');
    expect(productCards()).toHaveLength(12);
    fetchMock.mockClear();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Yana yuklash' }));
    });
    await flush();
    expect(productCards()).toHaveLength(15);
    expect(requests('/catalog/search')).toHaveLength(1);
    const [params] = requests('/catalog/search');
    expect(Object.fromEntries(params!)).toEqual({
      q: 'paypoq',
      sort: 'relevance',
      page: '2',
      pageSize: '12',
      lang: 'uz',
    });
    expect(window.location.pathname + window.location.search).toBe('/uz/search?q=paypoq&page=2');
  });

  it("brauzerda ochilganda so'rov bir marta sanaladi (`POST /track/search`)", async () => {
    await renderSearch('/uz/search?q=polo');
    await flush();
    const tracked = () => fetchMock.mock.calls.filter(([input]) => String(input) === 'http://api.test/track/search');
    expect(tracked()).toHaveLength(1);
    const [, init] = tracked()[0]!;
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({
      sessionId: expect.stringMatching(/^[A-Za-z0-9_-]{8,64}$/),
      query: 'polo',
      lang: 'uz',
    });
    cleanup();
    await renderSearch('/uz/search?q=polo&sort=cheap');
    await flush();
    expect(tracked()).toHaveLength(1);
  });
});
