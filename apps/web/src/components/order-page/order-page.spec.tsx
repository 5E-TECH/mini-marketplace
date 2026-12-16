import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { cloneElement, createElement, Fragment, isValidElement, type ReactElement, type ReactNode } from 'react';
import { hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import OrderPage, { generateMetadata } from '@/app/[locale]/order/[slug]/page';
import OrderSuccessPage, { generateMetadata as successMetadata } from '@/app/[locale]/order/[slug]/success/page';
import { generateMetadata as notFoundMetadata } from '@/app/[locale]/not-found';
import { resetRefreshOnExpiry } from '@/components/home/RefreshOnExpiry';
import { AttributionCapture } from '@/components/layout/AttributionCapture';
import { getMessages } from '@/i18n';
import type { Locale } from '@/i18n/config';
import { I18nProvider } from '@/i18n/provider';
import { resetAttributionMemory } from '@/lib/analytics/attribution';
import type { ThankYou } from '@/lib/api/orders';
import type { OrderPageData, ProductCardData, ProductDetail, ProductPhoto } from '@/lib/api/types';
import { resetMetaSentMemory } from '@/lib/meta/checkout';
import { clearOrderPageHandoffs, handOffOrderPage, ORDER_PAGE_HEADER } from '@/lib/order-page/handoff';
import * as orderFormModule from './OrderForm';

const navigation = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => navigation,
  usePathname: () => '/uz/order/paxta-futbolka',
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
  permanentRedirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT 308 ${url}`);
  },
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT 307 ${url}`);
  },
}));

/** Sayt serveriga kelgan so'rov sarlavhalari (proksi qo'ygan mijoz IP'si) */
const incoming = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock('next/headers', () => ({
  headers: async () => incoming.headers,
  cookies: async () => ({ get: () => undefined }),
}));

/* ---------- API ma'lumotlari ---------- */

const NOW = Date.parse('2026-12-07T10:00:00.000Z');
const HOUR = 3_600_000;
const iso = (offsetMs: number) => new Date(NOW + offsetMs).toISOString();
const plain = (value: string | null | undefined) => (value ?? '').replace(/[\u00a0\u202f]/g, ' ');

const NAME = 'Paxta futbolka oversize, oq';
const SLUG = 'paxta-futbolka';
const TOKEN = '6f1c2d3e-4b5a-4c6d-8e9f-0a1b2c3d4e5f';

const photo = (n: number): ProductPhoto => ({
  url: `http://media.test/p${n}/original.jpg`,
  width: 1200,
  height: 1300,
  sources: [{ type: 'image/avif', srcset: `http://media.test/p${n}/w400.avif 400w` }],
  alt: `Futbolka, ${n}-rasm`,
});

function product(overrides: Partial<ProductDetail> = {}): ProductDetail {
  return {
    id: 7,
    slug: SLUG,
    name: NAME,
    price: 189_000,
    salePrice: null,
    discountPercent: null,
    saleEndsAt: null,
    availability: { code: 'IN_STOCK', label: 'Mavjud', canOrder: true, maxQuantity: 15 },
    isNew: false,
    isHit: false,
    category: { slug: 'futbolkalar', name: 'Futbolkalar' },
    image: photo(1),
    sku: 'NF-1001',
    brand: null,
    videoUrl: null,
    shortDescription: 'Yumshoq paxtali futbolka.',
    description: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Qulay.' }] }] },
    deliveryTerms: { source: 'default', content: null },
    images: [photo(1), photo(2)],
    attributes: [],
    breadcrumbs: [],
    promotion: null,
    seo: { title: `${NAME} — Tarvuz market`, description: null, ogImage: null },
    publishedAt: '2026-11-01T10:00:00.000Z',
    ...overrides,
  } as ProductDetail;
}

const card = (id: number): ProductCardData => ({
  id,
  slug: `mahsulot-${id}`,
  name: `Mahsulot ${id}`,
  price: 239_000,
  salePrice: null,
  discountPercent: null,
  saleEndsAt: null,
  availability: { code: 'IN_STOCK', label: 'Mavjud', canOrder: true, maxQuantity: 10 },
  isNew: false,
  isHit: false,
  image: null,
  category: null,
});

function orderPage(item: ProductDetail = product(), overrides: Partial<OrderPageData> = {}): OrderPageData {
  return {
    status: 'AVAILABLE',
    statusLabel: null,
    product: item,
    suggestions: [],
    benefits: [
      { title: 'Koʻrib toʻlaysiz', text: 'Yoqmasa — olmaysiz' },
      { title: 'Tez yetkazish', text: 'Toshkentda 1 kunda' },
    ],
    faq: [{ question: 'Qachon yetkaziladi?', answer: 'Toshkentda 1–2 kunda.' }],
    contacts: {
      phone: '+998901234567',
      telegram: 'nafis_uz',
      instagram: null,
      address: 'Toshkent, Chilonzor',
      workingHours: 'Har kuni 9:00–21:00',
    },
    legalPages: { offer: 'ommaviy-oferta', privacy: 'maxfiylik-siyosati', delivery: null },
    seo: {
      title: `${NAME} — Tarvuz market`,
      description: 'Yumshoq paxtali futbolka.',
      path: `/uz/order/${item.slug}`,
      canonicalPath: `/uz/product/${item.slug}`,
    },
    ...overrides,
  } as OrderPageData;
}

const thanks = (overrides: Partial<ThankYou> = {}): ThankYou => ({
  number: 1042,
  status: 'NEW',
  source: 'ORDER_PAGE',
  createdAt: iso(0),
  items: [{ productId: 7, name: NAME, quantity: 2, unitPrice: 189_000, lineTotal: 378_000 }],
  subtotal: 378_000,
  deliveryFee: null,
  total: 378_000,
  purchase: {
    eventId: 'purchase-event-1042',
    value: 378_000,
    currency: 'UZS',
    contentIds: ['7'],
    numItems: 2,
    alreadySent: false,
  },
  ...overrides,
});

/* ---------- API soxtasi ---------- */

type OrderReply = (body: Record<string, unknown>, key: string) => Response | Promise<Response>;

const api: {
  pages: Record<string, OrderPageData | number>;
  thanks: Record<string, ThankYou | number>;
  order: OrderReply;
  /** Idempotency-Key → yaratilgan buyurtma tokeni (server kabi: shu kalit qayta kelsa — o'sha buyurtma) */
  created: Map<string, string>;
} = { pages: {}, thanks: {}, order: () => json(500, {}), created: new Map() };

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const apiError = (statusCode: number, code: string, extra: Record<string, unknown> = {}) =>
  json(statusCode, { statusCode, code, message: 'Xato', ...extra });
const reply = (value: unknown) => (typeof value === 'number' ? apiError(value, 'NOT_FOUND') : json(200, value));

/** Server kabi: yangi kalit — yangi buyurtma, takror kalit — o'sha buyurtma (200) */
const createOk: OrderReply = (_body, key) => {
  const existing = api.created.get(key);
  if (existing) return json(200, { number: 1042, publicToken: existing });
  api.created.set(key, TOKEN);
  return json(201, { number: 1042, publicToken: TOKEN, tracking: { eventId: 'e' } });
};

const fetchMock = vi.fn<typeof fetch>();
const calls = (pathname: string, method = 'GET') =>
  fetchMock.mock.calls
    .map(([input, init]) => ({ url: new URL(String(input)), init }))
    .filter(({ url, init }) => url.pathname === pathname && (init?.method ?? 'GET') === method);
const header = (init: RequestInit | undefined, name: string) =>
  (init?.headers as Record<string, string> | undefined)?.[name];
const orderPosts = () =>
  calls('/orders', 'POST').map(({ init }) => ({
    body: JSON.parse(String(init?.body)) as Record<string, unknown>,
    key: header(init, 'Idempotency-Key') ?? '',
  }));
const tracked = () =>
  calls('/track/meta', 'POST').map(({ init }) => JSON.parse(String(init?.body)) as Record<string, unknown>);

/* ---------- Server sahifasini testda chizish (product.spec bilan bir xil usul) ---------- */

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

const pageProps = (slug: string, locale: Locale = 'uz', search: Record<string, string | string[]> = {}) => ({
  params: Promise.resolve({ locale, slug }),
  searchParams: Promise.resolve(search),
});

const withI18n = (tree: ReactNode, locale: Locale) => (
  <I18nProvider locale={locale} messages={getMessages(locale)}>
    {tree}
  </I18nProvider>
);

/** SSR HTML'dagi `<meta property="og:type|product:*">` teglari (META-01); bitta teg ikki marta bo'lsa — xato */
function ogTags(html: string): Record<string, string> {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const tags: Record<string, string> = {};
  for (const meta of doc.querySelectorAll('meta[property]')) {
    const key = meta.getAttribute('property') ?? '';
    if (key in tags) throw new Error(`takroriy teg: ${key}`);
    tags[key] = meta.getAttribute('content') ?? '';
  }
  return tags;
}

/** `[locale]` layoutidagidek: reklama manbasi (`AttributionCapture`) sahifa bilan birga */
async function pageTree(slug = SLUG, locale: Locale = 'uz') {
  const page = await resolveTree(await OrderPage(pageProps(slug, locale)));
  return withI18n(
    <>
      <AttributionCapture />
      {page}
    </>,
    locale,
  );
}

async function renderOrder(data: OrderPageData = orderPage(), locale: Locale = 'uz') {
  api.pages[data.product.slug] = data;
  return render(await pageTree(data.product.slug, locale));
}

async function successTree(token: string | undefined = TOKEN, locale: Locale = 'uz') {
  const page = await OrderSuccessPage(pageProps(SLUG, locale, token === undefined ? {} : { t: token }));
  return withI18n(await resolveTree(page), locale);
}

/* ---------- Forma bilan ishlash ---------- */

const form = () => screen.getByRole('region', { name: 'Buyurtma formasi' });
const nameInput = () => within(form()).getByLabelText('Ismingiz') as HTMLInputElement;
const phoneInput = () => within(form()).getByLabelText('Telefon raqam') as HTMLInputElement;
const submitButton = () => within(form()).getByRole('button', { name: 'Buyurtma berish' });
/** Asosiy «Buyurtma berish» (yuborilayotganda yozuvi «Yuborilmoqda…») */
const mainButton = () => form().querySelector<HTMLButtonElement>('button[type="submit"]');
const addressInput = () => within(form()).getByLabelText(/Manzil/) as HTMLInputElement;
const totalText = () => plain(within(form()).getByText('Jami').parentElement?.textContent);

function fill(name = 'FE08 Test', phone = '900000801') {
  fireEvent.change(nameInput(), { target: { value: name } });
  fireEvent.change(phoneInput(), { target: { value: phone } });
}

async function submit() {
  await act(async () => {
    fireEvent.click(submitButton());
  });
}

const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;

/** Telefon maydoniga tugmama-tugma yozish (kursor oxirida, brauzerdagidek `input` hodisasi) */
async function typeKeys(input: HTMLInputElement, text: string) {
  for (const key of text) {
    const raw = `${input.value}${key}`;
    await act(async () => {
      valueSetter?.call(input, raw);
      input.setSelectionRange(raw.length, raw.length);
      input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: key }));
    });
  }
}

/** Brauzer kabi Enter: tugma — bosiladi; forma maydoni — forma yuboriladi (implicit submission); boshqasi — hech narsa */
async function pressEnter() {
  const active = document.activeElement;
  await act(async () => {
    if (active instanceof HTMLButtonElement) active.click();
    else if (active instanceof HTMLInputElement && active.form) fireEvent.submit(active.form);
  });
}

/** Brauzer kabi bo'shliq: tugma — bosiladi; maydon — bo'shliq yoziladi; boshqasi — hech narsa */
async function pressSpace() {
  const active = document.activeElement;
  await act(async () => {
    if (active instanceof HTMLButtonElement) active.click();
    else if (active instanceof HTMLInputElement) fireEvent.change(active, { target: { value: `${active.value} ` } });
  });
}

/* ---------- Brauzer API'lari ---------- */

type ObserverCallback = (entries: { isIntersecting: boolean; target: Element }[]) => void;
const observers: { callback: ObserverCallback; targets: Element[]; options?: IntersectionObserverInit }[] = [];
class FakeIntersectionObserver {
  private readonly entry: (typeof observers)[number];
  constructor(callback: ObserverCallback, options?: IntersectionObserverInit) {
    this.entry = { callback, targets: [], options };
    observers.push(this.entry);
  }
  observe(target: Element) {
    this.entry.targets.push(target);
  }
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}
/** Forma ekranda ko'rindi / ko'rinmay qoldi (doimiy tugma kuzatuvchisi) */
const formVisible = (visible: boolean) =>
  act(() => {
    for (const observer of observers.filter((item) => item.targets.some((target) => target.id === 'buyurtma')))
      observer.callback([{ isIntersecting: visible, target: observer.targets[0]! }]);
  });

/**
 * Telefon (sensorli ekran, 360×640) va klaviatura: ko'rinadigan qism (`visualViewport`), sahifa surilishi va
 * elementlar joylashuvi (sahifadagi tepa va balandlik, id bo'yicha; `submit` — «Buyurtma berish»).
 */
async function touchPhone(layout: Record<string, [number, number]>) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(pointer: coarse)',
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  vi.stubGlobal('innerHeight', 640);
  const viewport = Object.assign(new EventTarget(), { offsetTop: 0, width: 360, scale: 1, height: 640 });
  vi.stubGlobal('visualViewport', viewport);
  const observed: { callback: () => void; target: Element }[] = [];
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private readonly callback: () => void) {}
      observe(target: Element) {
        observed.push({ callback: this.callback, target });
      }
      unobserve() {}
      disconnect() {}
    },
  );
  let scrolled = 0;
  const scrollBy = vi.fn(({ top = 0 }: ScrollToOptions) => {
    scrolled += top;
  });
  vi.stubGlobal('scrollBy', scrollBy);
  await renderOrder();
  const submit = submitButton();
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const box = this === submit ? layout.submit : layout[this.id];
    const [top, height] = box ?? [0, 0];
    return { top: top - scrolled, bottom: top + height - scrolled } as DOMRect;
  });
  vi.useFakeTimers({
    now: NOW,
    toFake: ['Date', 'setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'],
  });
  const pinnedButton = within(form())
    .getAllByRole('button', { name: 'Buyurtma berish', hidden: true })
    .find((button) => button !== submit)!;
  const pinned = pinnedButton.parentElement!;
  Object.defineProperty(pinned, 'offsetHeight', { configurable: true, get: () => 64 });
  const settle = () => act(() => vi.advanceTimersByTime(200));
  return {
    pinned,
    pinnedButton,
    scrollBy,
    settle,
    /** Klaviatura ochildi/yopildi: ko'rinadigan qism balandligi; burilishda — kenglik va layout balandligi ham */
    keyboard: async (height: number, rotated?: { width: number; innerHeight: number }) => {
      viewport.height = height;
      if (rotated) {
        viewport.width = rotated.width;
        vi.stubGlobal('innerHeight', rotated.innerHeight);
      }
      act(() => viewport.dispatchEvent(new Event('resize')));
      await settle();
    },
    /** Forma balandligi o'zgardi (ResizeObserver) */
    formResized: () =>
      act(() => observed.filter(({ target }) => target.tagName === 'FORM').forEach(({ callback }) => callback())),
  };
}

const fbq = vi.fn();
const scrollIntoView = vi.fn();

beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, writable: true, value: vi.fn() });
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
    configurable: true,
    writable: true,
    value: scrollIntoView,
  });
});
afterAll(() => {
  delete (HTMLElement.prototype as Partial<HTMLElement>).scrollTo;
  delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView;
});

beforeEach(() => {
  api.pages = {};
  api.thanks = {};
  api.order = createOk;
  api.created = new Map();
  observers.length = 0;
  incoming.headers = new Headers();
  clearOrderPageHandoffs();
  navigation.refresh.mockClear();
  navigation.replace.mockClear();
  scrollIntoView.mockClear();
  fbq.mockClear();
  resetRefreshOnExpiry();
  sessionStorage.clear();
  localStorage.clear();
  resetAttributionMemory();
  resetMetaSentMemory();
  window.history.replaceState(null, '', `/uz/order/${SLUG}`);
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    const page = /^\/catalog\/order-page\/([^/]+)$/.exec(url.pathname);
    if (page) return reply(api.pages[decodeURIComponent(page[1] ?? '')] ?? 404);
    const thank = /^\/orders\/thank-you\/([^/]+)$/.exec(url.pathname);
    if (thank) return reply(api.thanks[decodeURIComponent(thank[1] ?? '')] ?? 404);
    if (url.pathname === '/orders' && init?.method === 'POST') {
      const key = (init.headers as Record<string, string>)['Idempotency-Key'] ?? '';
      return api.order(JSON.parse(String(init.body)) as Record<string, unknown>, key);
    }
    if (url.pathname.startsWith('/track/')) return new Response(null, { status: 202 });
    return reply(404);
  });
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  vi.stubEnv('NEXT_PUBLIC_API_URL', 'http://api.test');
  vi.stubEnv('API_URL', 'http://api.test');
  vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://nafis.uz');
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver);
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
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
  delete window.fbq;
});

/* ---------- Testlar ---------- */

describe('Buyurtma sahifasi: SSR, SEO va manzil', () => {
  it('Q: manbada nom, narx, forma, aloqa, oferta va maxfiylik; menyu, qidiruv va savat yo‘q', async () => {
    api.pages[SLUG] = orderPage();
    const html = plain(renderToString(await pageTree()));
    expect(html).toContain('<h1');
    expect(html).toContain(NAME);
    expect(html).toContain('189 000 soʻm');
    expect(html).toContain('Ismingiz');
    expect(html).toContain('Telefon raqam');
    expect(html).toContain('href="tel:+998901234567"');
    expect(html).toContain('href="/uz/page/ommaviy-oferta"');
    expect(html).toContain('href="/uz/page/maxfiylik-siyosati"');
    expect(html).toContain('Toshkent, Chilonzor');
    // Do'kon sarlavhasi elementlari yo'q
    expect(html).not.toContain('href="/uz/cart"');
    expect(html).not.toContain('href="/uz/catalog"');
    expect(html).not.toContain('type="search"');
    expect(html).not.toMatch(/Qidir|Savat/);
    // So'rov bitta, kesh yo'q
    expect(calls(`/catalog/order-page/${SLUG}`)).toHaveLength(1);
    expect(calls(`/catalog/order-page/${SLUG}`)[0]?.url.searchParams.get('lang')).toBe('uz');
  });

  it('mijoz IP si API ga uzatiladi (cheklov hamma mijozga bitta bo‘lib qolmasin), oxirgi proksi qiymati', async () => {
    incoming.headers = new Headers({ 'x-forwarded-for': '1.2.3.4, 203.0.113.9' });
    api.pages[SLUG] = orderPage();
    await pageTree();
    expect(header(calls(`/catalog/order-page/${SLUG}`)[0]?.init, 'X-Forwarded-For')).toBe('203.0.113.9');
    // Yaroqsiz qiymat yuborilmaydi
    incoming.headers = new Headers({ 'x-forwarded-for': 'unknown;drop' });
    fetchMock.mockClear();
    await pageTree();
    expect(header(calls(`/catalog/order-page/${SLUG}`)[0]?.init, 'X-Forwarded-For')).toBeUndefined();
  });

  it('TC8: ulashish — rasm, nom va narx; og:url — buyurtma sahifasi, kanonik — mahsulot sahifasi', async () => {
    api.pages[SLUG] = orderPage(
      product({
        salePrice: 151_000,
        discountPercent: 20,
        saleEndsAt: iso(5 * HOUR),
        seo: {
          title: 'Futbolka — Tarvuz market',
          description: null,
          ogImage: { url: 'http://media.test/og.jpg', width: 1200, height: 630 },
        },
      }),
    );
    const meta = await generateMetadata({ params: Promise.resolve({ locale: 'uz', slug: SLUG }) });
    expect(meta.title).toBe(`${NAME} — Tarvuz market`);
    expect(plain(meta.description as string)).toBe('151 000 soʻm (189 000 soʻm oʻrniga) · Yumshoq paxtali futbolka.');
    expect(meta.alternates).toMatchObject({
      canonical: '/uz/product/paxta-futbolka',
      languages: { ru: '/ru/product/paxta-futbolka', 'x-default': '/uz/product/paxta-futbolka' },
    });
    expect(meta.openGraph).toMatchObject({
      url: '/uz/order/paxta-futbolka',
      images: [{ url: 'http://media.test/og.jpg', width: 1200, height: 630, alt: NAME }],
    });
    expect(plain(String((meta.openGraph as { title?: string }).title))).toBe(`${NAME} — 151 000 soʻm`);
    expect(meta.twitter).toMatchObject({ card: 'summary_large_image' });
    // META-01: og:type va product:* — sahifada `property=` bilan (Next `other` `name=` berardi), metadata'da og:type yo'q
    expect(meta).not.toHaveProperty('other');
    expect(meta.openGraph).not.toHaveProperty('type');
    expect(ogTags(renderToString(await pageTree()))).toEqual({
      'og:type': 'product',
      'product:retailer_item_id': '7',
      'product:price:amount': '151000',
      'product:price:currency': 'UZS',
      'product:availability': 'in stock',
      'product:condition': 'new',
    });
    expect(meta.robots).toBeUndefined();
    // og rasm hali tayyor emas — birinchi rasm
    api.pages['rasmli'] = orderPage(product({ slug: 'rasmli' }));
    const bare = await generateMetadata({ params: Promise.resolve({ locale: 'ru', slug: 'rasmli' }) });
    expect(bare.openGraph).toMatchObject({
      url: '/ru/order/rasmli',
      locale: 'ru_RU',
      images: [{ url: 'http://media.test/p1/original.jpg' }],
    });
    // yo'q slug — metadata ham 404 (sarlavhasi — `[locale]/not-found` dan, quyidagi test)
    await expect(generateMetadata({ params: Promise.resolve({ locale: 'uz', slug: 'yoq' }) })).rejects.toThrow(
      'NEXT_NOT_FOUND',
    );
  });

  it('TC9: eski slug + utm — yangi manzilga 308, utm va fbclid saqlanadi', async () => {
    api.pages['eski-futbolka'] = orderPage();
    await expect(
      OrderPage(pageProps('eski-futbolka', 'uz', { utm_source: 'ig', utm_campaign: 'kuz', fbclid: 'abc' })),
    ).rejects.toThrow('NEXT_REDIRECT 308 /uz/order/paxta-futbolka?utm_source=ig&utm_campaign=kuz&fbclid=abc');
  });

  it('hech qachon bo‘lmagan slug — 404; API xatosi — 404 emas, xato sahifasi', async () => {
    await expect(OrderPage(pageProps('yoq'))).rejects.toThrow('NEXT_NOT_FOUND');
    await expect(OrderPage(pageProps(SLUG, 'en' as Locale))).rejects.toThrow('NEXT_NOT_FOUND');
    api.pages[SLUG] = 500;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const html = renderToString(await pageTree());
    expect(html).toContain('Sahifani ochib boʻlmadi');
    expect(html).not.toContain('Bu sahifa topilmadi');
  });

  /** Xato ko'rinishi: oddiy sarlavha (logotip, til), «Sahifani ochib boʻlmadi», tugma, bosh sahifa havolasi, xato kodi */
  const expectErrorView = (html: string, locale: Locale) => {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const text = getMessages(locale);
    expect(doc.querySelector('header a[href="/' + locale + '"]'), 'logotip').not.toBeNull();
    expect(doc.querySelector('main h1')?.textContent).toBe(text.error.title);
    expect(doc.querySelector('main')?.textContent).toContain(text.error.text);
    expect(doc.querySelector('main button')?.textContent).toBe(text.common.retry);
    expect(doc.querySelector(`main a[href="/${locale}"]`)?.textContent).toBe(text.error.toHome);
    expect(doc.querySelector('main')?.textContent).toMatch(locale === 'uz' ? /Xato kodi: \d+/ : /Код ошибки: \d+/);
    expect(doc.querySelector('title')?.textContent).toBe(`${text.error.title} — Tarvuz market`);
    // Buyurtma formasi va mahsulot yo'q
    expect(html).not.toContain(NAME);
    expect(doc.querySelector('form')).toBeNull();
  };

  it('werr-new-02: API ishlamasa (5xx, 429, tarmoq) — xato ko‘rinishi HTML ning o‘zida (JavaScript‘siz ham), uz va ru', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const apiReply = fetchMock.getMockImplementation();
    for (const locale of ['uz', 'ru'] as const) {
      for (const failure of [500, 502, 429, 'network'] as const) {
        fetchMock.mockClear();
        api.pages[SLUG] = failure === 'network' ? orderPage() : failure;
        // API ga ulanib bo'lmadi
        fetchMock.mockImplementation(async (input, init) => {
          if (failure === 'network' && String(input).includes('/catalog/order-page/'))
            throw new TypeError('fetch failed');
          return apiReply!(input, init);
        });
        // Sahifa xatoni tashlamaydi (aks holda Next HTML ni bo'sh `__next_error__` qobig'i bilan berardi)
        const html = renderToString(await pageTree(SLUG, locale));
        expectErrorView(html, locale);
        expect(calls(`/catalog/order-page/${SLUG}`), String(failure)).toHaveLength(1);
      }
    }
    // Server logida — sahifadagi xato kodi bilan
    const [message] = logged.mock.calls.at(-1) ?? [];
    expect(String(message)).toMatch(
      /^\[buyurtma sahifasi\] \/ru\/order\/paxta-futbolka: API dan olinmadi \(xato kodi \d+\)$/,
    );
  });

  it('«Qayta urinish» — sahifani serverdan qayta oladi (`router.refresh`); API tiklansa — buyurtma sahifasi', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const apiReply = fetchMock.getMockImplementation();
    fetchMock.mockImplementation(async (input, init) =>
      String(input) === '/healthz' ? new Response('ok') : apiReply!(input, init),
    );
    api.pages[SLUG] = 503;
    const { unmount } = render(await pageTree());
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Sahifani ochib boʻlmadi');
    expect(screen.getByRole('link', { name: 'Bosh sahifaga' })).toHaveAttribute('href', '/uz');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Qayta urinish' }));
    });
    expect(navigation.refresh).toHaveBeenCalledTimes(1);
    unmount();
    api.pages[SLUG] = orderPage();
    render(await pageTree());
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(NAME);
  });

  it('hujjat so‘rovi: proxy olgan javob ishlatiladi — API ga qayta so‘ralmaydi (IP cheklovi ikki barobar yeyilmaydi)', async () => {
    incoming.headers = new Headers({
      [ORDER_PAGE_HEADER]: handOffOrderPage('uz', SLUG, { kind: 'found', data: orderPage() }),
    });
    const html = plain(renderToString(await pageTree()));
    expect(html).toContain(NAME);
    expect(html).toContain('189 000 soʻm');
    expect(calls(`/catalog/order-page/${SLUG}`)).toHaveLength(0);
  });

  it('hujjat so‘rovi: proxy «API ishlamadi» degan (HTTP 503) — sahifa ham xato ko‘rinishi, API ga qayta so‘ramaydi', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    api.pages[SLUG] = orderPage();
    for (const locale of ['uz', 'ru'] as const) {
      // Proxy qoldirgan javob bilan ham, u topilmasa ham (masalan, boshqa jarayon)
      for (const header of [
        handOffOrderPage(locale, SLUG, { kind: 'failed', error: new Error('API 429') }),
        'failed:00000000-0000-4000-8000-000000000000',
      ]) {
        incoming.headers = new Headers({ [ORDER_PAGE_HEADER]: header });
        expectErrorView(renderToString(await pageTree(SLUG, locale)), locale);
      }
    }
    expect(calls(`/catalog/order-page/${SLUG}`)).toHaveLength(0);
  });

  it('404 sarlavhasi: metadata ham `notFound()` (gidratsiyadan keyin ham) — `[locale]/not-found`: «Bu sahifa topilmadi», noindex, kanoniksiz; API xatosi — 404 emas', async () => {
    // yo'q slug: `{}` emas — Next RSC payload'ga ham not-found metadata'sini qo'yishi uchun
    await expect(generateMetadata(pageProps('yoq'))).rejects.toThrow('NEXT_NOT_FOUND');
    await expect(generateMetadata(pageProps('yoq', 'ru'))).rejects.toThrow('NEXT_NOT_FOUND');
    // API xatosi — 404 emas: sahifa xato ko'rsatadi, sarlavha ham shuniki (brand-01), head tushib qolmaydi
    api.pages[SLUG] = 500;
    expect(await generateMetadata(pageProps(SLUG))).toEqual({
      title: 'Sahifani ochib boʻlmadi',
      alternates: {},
      robots: { index: false, follow: true },
    });

    incoming.headers = new Headers({ 'x-nafis-locale': 'uz' });
    const meta = await notFoundMetadata();
    // ildiz shabloni « — Tarvuz market» ni qo'shadi; umumiy do'kon sarlavhasi emas
    expect(meta.title).toBe('Bu sahifa topilmadi');
    expect(meta.robots).toEqual({ index: false });
    expect(meta.alternates).toEqual({});
    incoming.headers = new Headers({ 'x-nafis-locale': 'ru' });
    expect((await notFoundMetadata()).title).toBe('Страница не найдена');
    // til sarlavhasi ham, eslab qolingan til ham yo'q — o'zbekcha
    incoming.headers = new Headers();
    expect((await notFoundMetadata()).title).toBe('Bu sahifa topilmadi');
  });

  it('chegirma: narx, eski narx, foiz va taymer; aksiya tugaganda sahifa yangilanadi', async () => {
    await renderOrder(orderPage(product({ salePrice: 151_000, discountPercent: 20, saleEndsAt: iso(5 * HOUR) })));
    const main = screen.getByRole('main');
    expect(plain(main.textContent)).toContain('151 000 soʻm');
    expect(within(main).getAllByText('189 000 soʻm')[0]?.closest('s')).not.toBeNull();
    expect(within(main).getByText('−20%')).toBeInTheDocument();
    expect(within(main).getByRole('timer')).toBeInTheDocument();
    expect(totalText()).toContain('151 000 soʻm');
  });

  it('META-02: ViewContent — mahsulot ID si (katalog bilan bir xil) va chegirmali narx, bir marta', async () => {
    await renderOrder(orderPage(product({ salePrice: 151_000, discountPercent: 20, saleEndsAt: iso(5 * HOUR) })));
    expect(tracked().filter((event) => event.event === 'ViewContent')).toEqual([
      expect.objectContaining({ contentIds: ['7'], value: 151_000 }),
    ]);
  });

  it('ruscha havola — hammasi ruscha', async () => {
    await renderOrder(orderPage(), 'ru');
    const region = screen.getByRole('region', { name: 'Форма заказа' });
    expect(within(region).getByRole('heading', { level: 2 })).toHaveTextContent('Оформить заказ');
    expect(within(region).getByLabelText('Ваше имя')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Публичная оферта' })).toHaveAttribute('href', '/ru/page/ommaviy-oferta');
    expect(plain(screen.getByRole('main').textContent)).toContain('189 000 сум');
    expect(calls(`/catalog/order-page/${SLUG}`)[0]?.url.searchParams.get('lang')).toBe('ru');
  });
});

describe('Buyurtma sahifasi: tugagan va sotuvdan olingan', () => {
  it('TC10: qoldiq 0 — 404 emas: «Tugagan», Telegramda so‘rash va boshqa mahsulotlar, forma yo‘q', async () => {
    await renderOrder(
      orderPage(
        product({ availability: { code: 'OUT_OF_STOCK', label: 'Tugagan', canOrder: false, maxQuantity: 0 } }),
        {
          status: 'SOLD_OUT',
          statusLabel: 'Tugagan',
          suggestions: [card(11), card(12)],
        },
      ),
    );
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(`${NAME} hozircha tugadi`);
    expect(screen.getByText('Tugagan')).toBeInTheDocument();
    const ask = screen.getByRole('link', { name: 'Telegramda soʻrash' });
    expect(new URL(ask.getAttribute('href')!).searchParams.get('text')).toBe(
      `Assalomu alaykum! Bu mahsulot qachon sotuvga chiqadi? ${NAME}\nhttps://nafis.uz/uz/order/paxta-futbolka`,
    );
    expect(screen.getByRole('link', { name: /Mahsulot 11/ })).toHaveAttribute('href', '/uz/product/mahsulot-11');
    expect(screen.getByRole('link', { name: 'Barcha aksiyalar' })).toHaveAttribute('href', '/uz/promotions');
    expect(screen.queryByRole('region', { name: 'Buyurtma formasi' })).toBeNull();
    // Indekslanadi (vaqtincha tugagan)
    expect((await generateMetadata({ params: Promise.resolve({ locale: 'uz', slug: SLUG }) })).robots).toBeUndefined();
    // META-01 TC5: havola ko'rinishida — «out of stock», narx bilan
    expect(ogTags(renderToString(await pageTree()))).toMatchObject({
      'og:type': 'product',
      'product:availability': 'out of stock',
      'product:price:amount': '189000',
    });
  });

  it('sotuvdan olingan — faqat nom, «sotuvda yo‘q», noindex', async () => {
    const data = {
      ...orderPage(),
      status: 'UNAVAILABLE',
      statusLabel: 'Sotuvda yoʻq',
      product: { slug: SLUG, name: NAME },
    } as OrderPageData;
    api.pages[SLUG] = data;
    render(await pageTree());
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(`${NAME} hozircha sotuvda yoʻq`);
    // Belgi — «Tugagan» emas (mahsulot sotuvdan olingan)
    expect(screen.getByText('Hozircha sotuvda yoʻq')).toBeInTheDocument();
    expect(screen.queryByText('Tugagan')).toBeNull();
    expect(screen.getByRole('link', { name: 'Telegramda soʻrash' })).toBeInTheDocument();
    const meta = await generateMetadata({ params: Promise.resolve({ locale: 'uz', slug: SLUG }) });
    expect(meta.robots).toEqual({ index: false, follow: true });
    // Ildiz layout'dagi kanonik (bosh sahifa) meros qolmaydi
    expect(meta.alternates).toEqual({});
    // Ulashilsa ham bo'sh karta emas: nom va logotipli standart rasm; narx/mavjudlik teglari yo'q (mahsulot ma'lumoti yo'q)
    expect(meta.openGraph).toMatchObject({
      type: 'website',
      title: NAME,
      url: '/uz/order/paxta-futbolka',
      images: [{ url: '/og-tarvuz-market.png', width: 1200, height: 630 }],
    });
    expect(ogTags(renderToString(await pageTree()))).toEqual({});
  });
});

describe('Buyurtma formasi', () => {
  it('client fayl faqat komponent eksport qiladi (server sahifasi undan qiymat ololmaydi — RSC chegarasi)', () => {
    expect(Object.keys(orderFormModule)).toEqual(['OrderForm']);
  });

  it('TC3: bo‘sh yuborish — ism va telefon ostida xato, fokus birinchi xatoda, so‘rov ketmaydi', async () => {
    await renderOrder();
    await submit();
    expect(nameInput()).toHaveAttribute('aria-invalid', 'true');
    expect(nameInput()).toHaveAccessibleDescription('Ismingizni kiriting');
    expect(phoneInput()).toHaveAccessibleDescription('Telefon raqamni kiriting');
    expect(document.activeElement).toBe(nameInput());
    expect(orderPosts()).toHaveLength(0);
    // Ism yozildi — xatosi yo'qoladi, keyingi urinishda fokus telefonga
    fireEvent.change(nameInput(), { target: { value: 'FE08 Test' } });
    expect(nameInput()).not.toHaveAttribute('aria-invalid');
    await submit();
    expect(document.activeElement).toBe(phoneInput());
  });

  it('TC4: «90 123 45 6» — «To‘liq kiriting»; «901234567» qabul qilinadi', async () => {
    await renderOrder();
    fill('FE08 Test', '90 123 45 6');
    await submit();
    expect(phoneInput()).toHaveAccessibleDescription('Telefon raqamni toʻliq kiriting');
    expect(orderPosts()).toHaveLength(0);
    fireEvent.change(phoneInput(), { target: { value: '901234567' } });
    expect(phoneInput().value).toBe('90 123 45 67');
    await submit();
    expect(orderPosts()[0]?.body.phone).toBe('+998901234567');
  });

  it('QA s4-01: telefon 998 / +998 bilan tugmama-tugma — «90 123 45 67», buyurtma +998901234567 ga', async () => {
    await renderOrder();
    fill('QA Test Repro', '');
    await typeKeys(phoneInput(), '998901234567');
    expect(phoneInput().value).toBe('90 123 45 67');
    fireEvent.change(phoneInput(), { target: { value: '' } });
    await typeKeys(phoneInput(), '+998 90 123 45 67');
    expect(phoneInput().value).toBe('90 123 45 67');
    expect(phoneInput()).not.toHaveAttribute('aria-invalid');
    await submit();
    expect(orderPosts()[0]?.body.phone).toBe('+998901234567');
  });

  it("bunday raqam bo'lmaydi (oldiga 0 qo'shilgan) — «noto'g'ri», so'rov ketmaydi", async () => {
    await renderOrder();
    fill('QA Test Repro', '');
    await typeKeys(phoneInput(), '0901234567');
    await submit();
    expect(phoneInput()).toHaveAccessibleDescription('Telefon raqam notoʻgʻri. Masalan: 90 123 45 67');
    expect(orderPosts()).toHaveLength(0);
  });

  it('TC5: miqdor 3 — jami 567 000; qoldiqdan ko‘p tanlab bo‘lmaydi', async () => {
    await renderOrder(
      orderPage(product({ availability: { code: 'LOW_STOCK', label: 'Kam', canOrder: true, maxQuantity: 3 } })),
    );
    const plus = within(form()).getByRole('button', { name: 'Koʻpaytirish' });
    fireEvent.click(plus);
    fireEvent.click(plus);
    expect(totalText()).toContain('567 000 soʻm');
    expect(plus).toBeDisabled();
  });

  it('TC2: yuborish — manba ORDER_PAGE, utm, fbclid; rahmat sahifasiga (replace) token bilan', async () => {
    window.history.replaceState(null, '', `/uz/order/${SLUG}?utm_source=instagram&utm_campaign=kuz&fbclid=fb.1`);
    await renderOrder();
    fill('  FE08 Test ', '900000801');
    fireEvent.change(within(form()).getByLabelText(/Manzil/), { target: { value: 'Chilonzor 5' } });
    fireEvent.click(within(form()).getByRole('button', { name: 'Koʻpaytirish' }));
    await submit();
    const [post] = orderPosts();
    expect(post?.body).toEqual({
      source: 'ORDER_PAGE',
      lang: 'uz',
      customerName: 'FE08 Test',
      phone: '+998900000801',
      address: 'Chilonzor 5',
      items: [{ productId: 7, quantity: 2, price: 189_000 }],
      utm: { source: 'instagram', campaign: 'kuz' },
      fbclid: 'fb.1',
      landingPath: '/uz/order/paxta-futbolka',
      meta: { pageUrl: expect.stringContaining('/uz/order/paxta-futbolka') },
      onPriceChange: 'ask',
    });
    expect(post?.key).toMatch(/^[A-Za-z0-9_-]{8,100}$/);
    expect(navigation.replace).toHaveBeenCalledWith(`/uz/order/paxta-futbolka/success?t=${TOKEN}`);
    // Qoralama tozalandi
    expect(Object.keys(sessionStorage).filter((key) => key.startsWith('nafis:order-draft'))).toEqual([]);
  });

  it('C / META-05 TC6: utm til almashtirilganda yoki oferta sahifasidan qaytganda yo‘qolmaydi', async () => {
    window.history.replaceState(null, '', `/uz/order/${SLUG}?utm_source=ig&fbclid=fb.2`);
    const first = await renderOrder();
    first.unmount();
    window.history.replaceState(null, '', `/ru/order/${SLUG}`);
    await renderOrder(orderPage(), 'ru');
    const region = screen.getByRole('region', { name: 'Форма заказа' });
    fireEvent.change(within(region).getByLabelText('Ваше имя'), { target: { value: 'FE08 Test' } });
    fireEvent.change(within(region).getByLabelText('Номер телефона'), { target: { value: '900000802' } });
    await act(async () => {
      fireEvent.click(within(region).getByRole('button', { name: 'Оформить заказ' }));
    });
    expect(orderPosts()[0]?.body).toMatchObject({
      lang: 'ru',
      utm: { source: 'ig' },
      fbclid: 'fb.2',
      landingPath: '/uz/order/paxta-futbolka',
    });
  });

  it('META-05 TC2: ertasi kuni UTMsiz qaytib buyurtma sahifasidan — reklama manbasi saqlangan (7 kun)', async () => {
    window.history.replaceState(
      null,
      '',
      `/uz/order/${SLUG}?utm_source=instagram&utm_medium=paid_social&utm_campaign=kuz&utm_content=Reels%203&fbclid=fb.3`,
    );
    const first = await renderOrder();
    first.unmount();
    // Tab yopildi: yangi sessiya, ertasi kuni to'g'ridan-to'g'ri havola bilan
    sessionStorage.clear();
    resetAttributionMemory();
    vi.setSystemTime(NOW + 24 * 60 * 60 * 1000);
    // Bugungi sessiyaning kirish sahifasi boshqa — buyurtmada reklama tushgan sahifa
    window.history.replaceState(null, '', `/uz/order/${SLUG}?from=bookmark`);
    await renderOrder();
    fill();
    await submit();
    expect(orderPosts()[0]?.body).toMatchObject({
      source: 'ORDER_PAGE',
      utm: { source: 'instagram', medium: 'paid_social', campaign: 'kuz', content: 'Reels 3' },
      fbclid: 'fb.3',
      landingPath: '/uz/order/paxta-futbolka',
    });
  });

  it('META-05 TC3: savatdan oldingi reklama, keyin buyurtma sahifasiga ikkinchi reklama — oxirgi manba', async () => {
    window.history.replaceState(null, '', '/uz/product/boshqa?utm_source=facebook&utm_campaign=eski');
    const site = render(<AttributionCapture />);
    site.unmount();
    // Ikkinchi reklama havolasi sahifani to'liq ochadi (yangi hujjat)
    resetAttributionMemory();
    vi.setSystemTime(NOW + 60_000);
    window.history.replaceState(null, '', `/uz/order/${SLUG}?utm_source=instagram&utm_campaign=yangi`);
    await renderOrder();
    fill();
    await submit();
    const [post] = orderPosts();
    expect(post?.body).toMatchObject({
      utm: { source: 'instagram', campaign: 'yangi' },
      landingPath: '/uz/order/paxta-futbolka',
    });
    expect(post?.body).not.toHaveProperty('fbclid');
  });

  it('META-05 C: UTMsiz kirish — buyurtmada utm yo‘q («To‘g‘ridan-to‘g‘ri»), faqat tushgan sahifa', async () => {
    await renderOrder();
    fill();
    await submit();
    const [post] = orderPosts();
    expect(post?.body).not.toHaveProperty('utm');
    expect(post?.body).not.toHaveProperty('fbclid');
    expect(post?.body.landingPath).toBe('/uz/order/paxta-futbolka');
  });

  it('C: 3 marta tez bosish — bitta buyurtma', async () => {
    let release: () => void = () => {};
    api.order = (body, key) =>
      new Promise((resolve) => {
        release = () => resolve(createOk(body, key) as Response);
      });
    await renderOrder();
    fill();
    const button = submitButton();
    for (let i = 0; i < 3; i++) {
      await act(async () => {
        fireEvent.click(button);
      });
    }
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveTextContent('Yuborilmoqda…');
    await act(async () => release());
    expect(orderPosts()).toHaveLength(1);
    expect(navigation.replace).toHaveBeenCalledTimes(1);
  });

  it('C: internet uzildi — xabar, ma’lumot qoladi; qayta urinish o‘sha kalit bilan — bitta buyurtma', async () => {
    await renderOrder();
    fill('FE08 Test', '900000803');
    api.order = () => {
      throw new TypeError('Failed to fetch');
    };
    await submit();
    expect(screen.getByText(/server javob bermadi/)).toBeInTheDocument();
    expect(nameInput().value).toBe('FE08 Test');
    expect(phoneInput().value).toBe('90 000 08 03');
    // Aloqa tiklandi, lekin birinchi so'rov aslida serverga yetgan edi — server o'sha buyurtmani qaytaradi
    const [lost] = orderPosts();
    api.created.set(lost?.key ?? '', TOKEN);
    api.order = createOk;
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Qayta urinish' }));
    });
    const posts = orderPosts();
    expect(posts).toHaveLength(2);
    expect(posts[1]?.key).toBe(posts[0]?.key);
    expect(api.created.size).toBe(1);
    expect(navigation.replace).toHaveBeenCalledWith(`/uz/order/paxta-futbolka/success?t=${TOKEN}`);
  });

  it('C: javob yo‘qolib sahifa qayta yuklandi — o‘sha ma’lumot o‘sha kalit bilan, ikkinchi buyurtma yo‘q', async () => {
    const first = await renderOrder();
    fill('FE08 Test', '900000811');
    api.order = () => {
      throw new TypeError('Failed to fetch');
    };
    await submit();
    // Server buyurtmani yaratgan edi, javob yo'qoldi; ichki brauzer sahifani qayta yukladi
    const [lost] = orderPosts();
    api.created.set(lost?.key ?? '', TOKEN);
    first.unmount();
    api.order = createOk;
    await renderOrder();
    expect(nameInput().value).toBe('FE08 Test');
    await submit();
    const posts = orderPosts();
    expect(posts).toHaveLength(2);
    expect(posts[1]?.key).toBe(posts[0]?.key);
    expect(api.created.size).toBe(1);
    expect(navigation.replace).toHaveBeenCalledWith(`/uz/order/paxta-futbolka/success?t=${TOKEN}`);
    // Qabul qilingach qoralama ham, urinish ham o'chadi — keyingi buyurtma yangi kalit bilan
    expect(sessionStorage.getItem('nafis:order-draft:v1:7')).toBeNull();
    expect(sessionStorage.getItem('nafis:order-attempt:v1:7')).toBeNull();
  });

  it('C: javob yo‘qoldi, keyin aksiya tugadi — yangi narxga rozi bo‘lib qayta yuborish o‘sha kalit bilan, bitta buyurtma', async () => {
    const view = await renderOrder(
      orderPage(product({ salePrice: 151_000, discountPercent: 20, saleEndsAt: iso(5 * HOUR) })),
    );
    fill('FE08 Test', '900000812');
    api.order = () => {
      throw new TypeError('Failed to fetch');
    };
    await submit();
    // Server buyurtmani 151 000 da yaratgan edi, javob yo'qoldi
    const [lost] = orderPosts();
    api.created.set(lost?.key ?? '', TOKEN);
    api.order = createOk;
    // Aksiya tugadi — sahifa yangi narx bilan qayta chizildi (RefreshOnExpiry), forma holati saqlanadi
    api.pages[SLUG] = orderPage(product());
    view.rerender(await pageTree());
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Qayta urinish' }));
    });
    expect(orderPosts()).toHaveLength(1);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Yangi narx bilan buyurtma berish' }));
    });
    const posts = orderPosts();
    expect(posts.map((post) => (post.body.items as { price: number }[])[0]?.price)).toEqual([151_000, 189_000]);
    // Narx kalitga kirmaydi — server o'sha (yo'qolgan javobdagi) buyurtmani qaytaradi, ikkinchisi yaratilmaydi
    expect(posts[1]?.key).toBe(posts[0]?.key);
    expect(api.created.size).toBe(1);
    expect(navigation.replace).toHaveBeenCalledWith(`/uz/order/paxta-futbolka/success?t=${TOKEN}`);
  });

  it('C: brauzer oflayn — «Internet aloqasi yo‘q»', async () => {
    await renderOrder();
    fill();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    api.order = () => {
      throw new TypeError('Failed to fetch');
    };
    await submit();
    expect(screen.getByText(/Internet aloqasi yoʻq/)).toBeInTheDocument();
  });

  it('C: ma’lumot o‘zgarsa — yangi kalit (boshqa buyurtma)', async () => {
    await renderOrder();
    fill('FE08 Test', '900000804');
    api.order = () => apiError(500, 'INTERNAL');
    await submit();
    fireEvent.change(nameInput(), { target: { value: 'FE08 Test 2' } });
    await submit();
    const [a, b] = orderPosts();
    expect(a?.key).not.toBe(b?.key);
    // Server xatosi — Telegram orqali yozish taklifi
    expect(within(form()).getByRole('link', { name: 'Telegramda yozish' })).toBeInTheDocument();
  });

  it('C: sahifa ochiqligida aksiya tugadi (server PRICE_CHANGED) — yangi narx va tasdiq, keyin yangi narx bilan', async () => {
    await renderOrder(orderPage(product({ salePrice: 151_000, discountPercent: 20, saleEndsAt: iso(5 * HOUR) })));
    fill('FE08 Test', '900000805');
    api.order = (body) =>
      (body.items as { price: number }[])[0]?.price === 189_000
        ? createOk(body, 'k-new-price')
        : apiError(409, 'PRICE_CHANGED', {
            details: {
              priceChanges: [{ productId: 7, name: NAME, was: 151_000, now: 189_000 }],
              subtotal: 189_000,
              deliveryFee: null,
              total: 189_000,
            },
          });
    await submit();
    const dialog = screen.getByRole('alertdialog', { name: 'Narx oʻzgardi' });
    expect(plain(dialog.textContent)).toContain('Endi 189 000 soʻm (151 000 soʻm edi).');
    expect(plain(dialog.textContent)).toContain('Yangi jami: 189 000 soʻm');
    // Ekran o'quvchi yangi narxni ham eshitadi (fokus savolning o'zida — «Ha» tugmasida emas: tasodifiy Enter
    // yangi narxni tasdiqlamasin)
    const description = document.getElementById(dialog.getAttribute('aria-describedby') ?? '');
    expect(plain(description?.textContent)).toContain('Endi 189 000 soʻm (151 000 soʻm edi).');
    expect(navigation.refresh).toHaveBeenCalled();
    expect(navigation.replace).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(dialog);
    const confirm = within(dialog).getByRole('button', { name: 'Yangi narx bilan buyurtma berish' });
    await act(async () => {
      fireEvent.click(confirm);
    });
    // Bosilgan tugma savol bilan yo'qoldi — fokus asosiy tugmada, `<body>` da emas
    expect(document.activeElement).toBe(mainButton());
    const posts = orderPosts();
    expect(posts.map((post) => (post.body.items as { price: number }[])[0]?.price)).toEqual([151_000, 189_000]);
    expect(navigation.replace).toHaveBeenCalledTimes(1);
  });

  it('C: aksiya tugab sahifa yangilangan — yuborishda avval yangi narx so‘raladi (so‘rov ketmaydi)', async () => {
    const view = await renderOrder(
      orderPage(product({ salePrice: 151_000, discountPercent: 20, saleEndsAt: iso(5 * HOUR) })),
    );
    fill('FE08 Test', '900000806');
    // RefreshOnExpiry → server sahifani yangi narx bilan qayta chizdi (forma holati saqlanadi)
    api.pages[SLUG] = orderPage(product());
    view.rerender(await pageTree());
    expect(nameInput().value).toBe('FE08 Test');
    expect(totalText()).toContain('189 000 soʻm');
    await submit();
    expect(orderPosts()).toHaveLength(0);
    const dialog = screen.getByRole('alertdialog', { name: 'Narx oʻzgardi' });
    expect(plain(dialog.textContent)).toContain('Endi 189 000 soʻm (151 000 soʻm edi).');
    // Bekor qilish — hech narsa yuborilmaydi; fokus asosiy tugmada (`<body>` da emas)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Bekor qilish' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(document.activeElement).toBe(mainButton());
    await submit();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Yangi narx bilan buyurtma berish' }));
    });
    expect(orderPosts().map((post) => (post.body.items as { price: number }[])[0]?.price)).toEqual([189_000]);
  });

  it('C: aksiya muddati o‘tgan, server chegirmani hali o‘chirmagan (≤30 s) — forma server narxida, savolsiz', async () => {
    await renderOrder(orderPage(product({ salePrice: 151_000, discountPercent: 20, saleEndsAt: iso(-5_000) })));
    // Sahifadagi narx asosiyga qaytdi, forma jami — API oladigan narx
    expect(screen.queryByRole('timer')).toBeNull();
    expect(totalText()).toContain('151 000 soʻm');
    fill('FE08 Test', '900000812');
    api.order = (body, key) =>
      (body.items as { price: number }[])[0]?.price === 151_000
        ? createOk(body, key)
        : apiError(409, 'PRICE_CHANGED', {
            details: { priceChanges: [{ productId: 7, name: NAME, was: 189_000, now: 151_000 }], total: 151_000 },
          });
    await submit();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(orderPosts().map((post) => (post.body.items as { price: number }[])[0]?.price)).toEqual([151_000]);
    expect(navigation.replace).toHaveBeenCalledTimes(1);
  });

  it('shu raqamdan hozirgina buyurtma — «Yana bitta buyurtma berasizmi?», tasdiqlansa confirmDuplicate', async () => {
    await renderOrder();
    fill('FE08 Test', '900000807');
    api.order = (body, key) => (body.confirmDuplicate ? createOk(body, key) : apiError(409, 'DUPLICATE_ORDER'));
    await submit();
    // «Yoʻq» — hech narsa yuborilmaydi; fokus asosiy tugmada (`<body>` da emas)
    fireEvent.click(
      within(screen.getByRole('alertdialog', { name: 'Bu raqamdan hozirgina buyurtma berilgan' })).getByRole('button', {
        name: 'Yoʻq',
      }),
    );
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(document.activeElement).toBe(mainButton());
    await submit();
    const dialog = screen.getByRole('alertdialog', { name: 'Bu raqamdan hozirgina buyurtma berilgan' });
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Ha, yana buyurtma berish' }));
    });
    const posts = orderPosts();
    expect(posts.map((post) => post.body.confirmDuplicate)).toEqual([undefined, undefined, true]);
    expect(navigation.replace).toHaveBeenCalledTimes(1);
  });

  it('savol (409) kelganda mijoz boshqa maydonda yozayotgan bo‘lsa — fokus o‘sha maydonda, bo‘shliq savolni tasdiqlamaydi', async () => {
    const priceChanged = apiError(409, 'PRICE_CHANGED', {
      details: {
        priceChanges: [{ productId: 7, name: NAME, was: 151_000, now: 189_000 }],
        subtotal: 189_000,
        deliveryFee: null,
        total: 189_000,
      },
    });
    await renderOrder(orderPage(product({ salePrice: 151_000, discountPercent: 20, saleEndsAt: iso(5 * HOUR) })));
    fill('FE08 Test', '900000819');
    for (const [reply, title] of [
      [apiError(409, 'DUPLICATE_ORDER'), 'Bu raqamdan hozirgina buyurtma berilgan'],
      [priceChanged, 'Narx oʻzgardi'],
    ] as const) {
      let answer: () => void = () => {};
      api.order = () =>
        new Promise<Response>((resolve) => {
          answer = () => resolve(reply.clone());
        });
      const before = orderPosts().length;
      // Telefonda Enter → so'rov ketdi; mijoz manzilga o'tib yozmoqda
      act(() => phoneInput().focus());
      await pressEnter();
      act(() => addressInput().focus());
      fireEvent.change(addressInput(), { target: { value: 'Chilonzor 5' } });
      await act(async () => answer());
      expect(screen.getByRole('alertdialog', { name: title })).toBeInTheDocument();
      expect(document.activeElement).toBe(addressInput());
      // Keyingi bo'shliq manzilga yoziladi — savol tasdiqlanmaydi, ikkinchi so'rov yo'q (ma'lumot o'zgardi — savol
      // yopiladi, avvalgidek)
      await pressSpace();
      expect(addressInput().value).toBe('Chilonzor 5 ');
      expect(document.activeElement).toBe(addressInput());
      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(orderPosts()).toHaveLength(before + 1);
    }
    expect(orderPosts().map((post) => post.body.confirmDuplicate)).toEqual([undefined, undefined]);
  });

  it('Enter-Enter (takroriy bosish) takroriy buyurtmani tasdiqlamaydi: fokus savolning o‘zida, «Ha» da emas', async () => {
    await renderOrder();
    fill('FE08 Test', '900000820');
    let answer: () => void = () => {};
    api.order = (body, key) =>
      body.confirmDuplicate
        ? createOk(body, key)
        : new Promise<Response>((resolve) => {
            answer = () => resolve(apiError(409, 'DUPLICATE_ORDER'));
          });
    act(() => phoneInput().focus());
    await pressEnter();
    // Ikkinchi Enter so'rov ketayotganda — e'tiborsiz
    await pressEnter();
    expect(orderPosts()).toHaveLength(1);
    await act(async () => answer());
    const dialog = screen.getByRole('alertdialog', { name: 'Bu raqamdan hozirgina buyurtma berilgan' });
    // Hech narsa o'zgarmagan — fokus savolga (ekran o'quvchi o'qiydi), lekin «Ha» tugmasiga emas
    expect(document.activeElement).toBe(dialog);
    await pressEnter();
    await pressSpace();
    expect(orderPosts()).toHaveLength(1);
    expect(screen.getByRole('alertdialog')).toBe(dialog);
    // «Ha» ni ataylab bosish — tasdiqlanadi; bosilgan tugma yo'qolganda fokus asosiy tugmada («Yuborilmoqda…»)
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Ha, yana buyurtma berish' }));
    });
    expect(orderPosts().map((post) => post.body.confirmDuplicate)).toEqual([undefined, true]);
    expect(document.activeElement).toBe(mainButton());
  });

  it('FE-13: 409 kelgan payt Enter bosib turilsa — ikkinchi POST yo‘q, fokus savolda (body ga tushmaydi)', async () => {
    const priceChanged = apiError(409, 'PRICE_CHANGED', {
      details: { priceChanges: [{ productId: 7, name: NAME, was: 189_000, now: 199_000 }], total: 199_000 },
    });
    const cartProblems = apiError(409, 'CART_PROBLEMS', {
      details: { problems: [{ productId: 7, name: NAME, code: 'INSUFFICIENT_STOCK', requested: 1, available: 0 }] },
    });
    await renderOrder();
    fill('FE08 Test', '900000830');
    for (const [reply, title] of [
      [apiError(409, 'DUPLICATE_ORDER'), 'Bu raqamdan hozirgina buyurtma berilgan'],
      [priceChanged, 'Narx oʻzgardi'],
      [cartProblems, null],
    ] as const) {
      let answer: () => void = () => {};
      api.order = () =>
        new Promise<Response>((resolve) => {
          answer = () => resolve(reply.clone());
        });
      const before = orderPosts().length;
      act(() => phoneInput().focus());
      await pressEnter();
      expect(orderPosts()).toHaveLength(before + 1);
      const formElement = phoneInput().form!;
      await act(async () => {
        answer();
        // Javob qayta ishlandi, React hali chizmagan — shu oraliqda Enter bosib turilibdi (avtotakror)
        await new Promise((resolve) => setTimeout(resolve, 0));
        fireEvent.submit(formElement);
        fireEvent.submit(formElement);
      });
      expect(orderPosts()).toHaveLength(before + 1);
      if (title) {
        const dialog = screen.getByRole('alertdialog', { name: title });
        expect(document.activeElement).toBe(dialog);
        // Savol ochiq turganda maydonga qaytib Enter — qayta yubormaydi, fokus savolga qaytadi
        act(() => phoneInput().focus());
        await pressEnter();
        expect(orderPosts()).toHaveLength(before + 1);
        expect(document.activeElement).toBe(dialog);
        fireEvent.click(within(dialog).getByRole('button', { name: /^(Yoʻq|Bekor qilish)$/ }));
        expect(document.activeElement).toBe(mainButton());
      } else {
        // Xato (tugadi) — fokus xabardagi havolaga, body emas
        expect(document.activeElement).not.toBe(document.body);
        expect(screen.getByRole('alert')).toHaveTextContent('tugadi');
      }
    }
  });

  it('FE-13: 400 (maydon xatosi), 503, 429 dan keyin Enter bosib turilsa — POST qayta-qayta ketmaydi; qo‘yib yuborib bosilsa — ketadi', async () => {
    await renderOrder();
    fill('FE08 Test', '900000831');
    /** Fokusdagi elementda Enter: `repeat` — klaviaturaning avtomatik takrori (bosib turilibdi) */
    const enter = async (repeat = false) => {
      fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Enter', repeat });
      await pressEnter();
    };
    for (const [reply, focused] of [
      [
        () => apiError(400, 'VALIDATION_ERROR', { fields: [{ field: 'phone', message: 'Telefon notoʻgʻri' }] }),
        'phone',
      ],
      [() => apiError(503, 'SERVICE_UNAVAILABLE'), 'retry'],
      [() => apiError(429, 'TOO_MANY_REQUESTS', { details: { retryAfterSeconds: 42 } }), 'retry'],
    ] as const) {
      api.order = reply;
      const before = orderPosts().length;
      act(() => phoneInput().focus());
      await enter();
      expect(orderPosts()).toHaveLength(before + 1);
      // Xatodan keyin fokus maydonda yoki «Qayta urinish»da — bosib turilgan Enter uni bosmaydi
      expect(document.activeElement).toBe(
        focused === 'phone' ? phoneInput() : within(form()).getByRole('button', { name: 'Qayta urinish' }),
      );
      for (let i = 0; i < 5; i++) await enter(true);
      expect(orderPosts()).toHaveLength(before + 1);
      if (focused === 'phone') expect(phoneInput()).toHaveAccessibleDescription(/notoʻgʻri/);
      fireEvent.keyUp(document.activeElement ?? document.body, { key: 'Enter' });
    }
    // Qo'yib yuborildi va qayta bosildi — ataylab qayta urinish ishlaydi («Qayta urinish»da)
    const before = orderPosts().length;
    await enter();
    expect(orderPosts()).toHaveLength(before + 1);
  });

  it('qoldiq kamaydi (CART_PROBLEMS) — miqdor kamaytiriladi, xabar; tugagan — sahifa yangilanadi', async () => {
    await renderOrder();
    fill('FE08 Test', '900000808');
    const plus = within(form()).getByRole('button', { name: 'Koʻpaytirish' });
    fireEvent.click(plus);
    fireEvent.click(plus);
    api.order = () =>
      apiError(409, 'CART_PROBLEMS', {
        details: { problems: [{ productId: 7, code: 'INSUFFICIENT_STOCK', message: 'Kam', available: 2 }] },
      });
    await submit();
    expect(screen.getByText('Hozir faqat 2 dona bor — miqdorni kamaytirdik. Qayta yuboring.')).toBeInTheDocument();
    expect(totalText()).toContain('378 000 soʻm');
    expect(navigation.refresh).toHaveBeenCalledTimes(1);
    api.order = () =>
      apiError(409, 'CART_PROBLEMS', {
        details: { problems: [{ productId: 7, code: 'UNAVAILABLE', message: 'Yoʻq', available: 0 }] },
      });
    await submit();
    expect(screen.getByText('Afsuski, mahsulot hozirgina tugadi.')).toBeInTheDocument();
  });

  it('juda ko‘p urinish (429) — necha soniyadan keyin', async () => {
    await renderOrder();
    fill();
    api.order = () => apiError(429, 'TOO_MANY_REQUESTS', { details: { retryAfterSeconds: 42 } });
    await submit();
    expect(screen.getByText('Urinishlar juda koʻp. 42 soniyadan keyin qayta urinib koʻring.')).toBeInTheDocument();
  });

  it('server maydon xatosi (400) — tegishli maydon ostida', async () => {
    await renderOrder();
    fill();
    api.order = () => apiError(400, 'VALIDATION_ERROR', { fields: [{ field: 'phone', message: 'Telefon notoʻgʻri' }] });
    await submit();
    expect(phoneInput()).toHaveAccessibleDescription('Telefon raqam notoʻgʻri. Masalan: 90 123 45 67');
    expect(document.activeElement).toBe(phoneInput());
  });

  it('C: reklama bloklovchi (Pixel va /track yo‘q) — buyurtma baribir ketadi', async () => {
    const realFetch = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input, init) => {
      if (new URL(String(input)).pathname.startsWith('/track/')) throw new TypeError('blocked');
      return realFetch(input, init);
    });
    await renderOrder();
    fill();
    await submit();
    expect(orderPosts()).toHaveLength(1);
    expect(navigation.replace).toHaveBeenCalledTimes(1);
  });

  it('Meta InitiateCheckout — forma to‘ldirila boshlaganda bir marta (qayta yuklansa, oferta sahifasidan qaytilsa ham)', async () => {
    window.fbq = fbq;
    const first = await renderOrder();
    fill();
    fireEvent.change(nameInput(), { target: { value: 'FE08' } });
    const initiated = () => tracked().filter((event) => event.event === 'InitiateCheckout');
    expect(initiated()).toEqual([expect.objectContaining({ contentIds: ['7'], value: 189_000, numItems: 1 })]);
    expect(fbq).toHaveBeenCalledWith(
      'track',
      'InitiateCheckout',
      expect.objectContaining({ content_ids: ['7'] }),
      expect.anything(),
    );
    // Sahifa qayta yuklandi (forma qayta mount, xotiradagi belgilar yo'q) — o'sha urinish, hodisa takrorlanmaydi
    first.unmount();
    resetMetaSentMemory();
    await renderOrder();
    fireEvent.change(nameInput(), { target: { value: 'FE08 Test' } });
    expect(initiated()).toHaveLength(1);
  });

  it('S: ism maydonida «Keyingi» (Enter) — telefonga o‘tadi, forma yuborilmaydi, xato chiqmaydi', async () => {
    await renderOrder();
    fireEvent.change(nameInput(), { target: { value: 'FE08 Test' } });
    nameInput().focus();
    expect(fireEvent.keyDown(nameInput(), { key: 'Enter' })).toBe(false);
    expect(document.activeElement).toBe(phoneInput());
    expect(phoneInput()).not.toHaveAttribute('aria-invalid');
    expect(orderPosts()).toHaveLength(0);
  });

  it('S: kichik telefon (klaviatura bilan 340 px) — ism va tugma sig‘maydi: pastda ixcham «Buyurtma berish», maydon ochiq', async () => {
    const phone = await touchPhone({ 'order-name': [230, 50], 'order-phone': [316, 50], submit: [498, 56] });
    fill('FE08 Test', '900000813');
    // Ekran o'quvchi va Tab uchun bitta «Buyurtma berish»; ixcham nusxa — yashirin
    expect(within(form()).getAllByRole('button', { name: 'Buyurtma berish' })).toEqual([submitButton()]);

    // Ism maydoni tepasidan tugma pastigacha 324 px > 340 − 2×12
    act(() => nameInput().focus());
    await phone.keyboard(340);
    expect(phone.pinned).toHaveAttribute('data-pinned');
    // Ko'rinadigan qism pastida (klaviatura ustida)
    expect(phone.pinned.style.transform).toBe('translateY(276px)');
    // Ixcham tugma maydonni yopmasin: maydon 16 px yuqoriga
    expect(phone.scrollBy).toHaveBeenCalledTimes(1);
    expect(phone.scrollBy).toHaveBeenCalledWith({ top: 16 });

    // Maydondan chiqildi — yashirinadi
    act(() => nameInput().blur());
    await phone.settle();
    expect(phone.pinned).not.toHaveAttribute('data-pinned');

    // Sig'adigan holat (telefon maydoni, 420 px) — sahifa suriladi, ixcham tugma kerak emas
    act(() => phoneInput().focus());
    await phone.keyboard(420);
    expect(phone.scrollBy).toHaveBeenLastCalledWith({ top: 130 });
    expect(submitButton().getBoundingClientRect().bottom).toBeLessThanOrEqual(420);
    expect(phone.pinned).not.toHaveAttribute('data-pinned');

    // Yana 340 px, ism — ixcham tugma bosilsa forma yuboriladi, fokus maydonda qoladi (klaviatura yopilmaydi)
    act(() => nameInput().focus());
    await phone.keyboard(340);
    expect(phone.pinned).toHaveAttribute('data-pinned');
    expect(fireEvent.mouseDown(phone.pinnedButton)).toBe(false);
    vi.useRealTimers();
    await act(async () => {
      fireEvent.click(phone.pinnedButton);
    });
    expect(document.activeElement).toBe(nameInput());
    expect(orderPosts()).toHaveLength(1);
  });

  it('S: ixcham tugma bo‘sh ism bilan bosildi — xato matni ixcham tugma ostida qolmaydi', async () => {
    const phone = await touchPhone({ 'order-name': [208, 50], 'order-name-message': [264, 18], submit: [498, 56] });
    act(() => nameInput().focus());
    await phone.keyboard(340);
    expect(phone.pinned).toHaveAttribute('data-pinned');
    expect(phone.scrollBy).not.toHaveBeenCalled();
    fireEvent.mouseDown(phone.pinnedButton);
    await act(async () => {
      fireEvent.click(phone.pinnedButton);
    });
    expect(nameInput()).toHaveAttribute('aria-invalid', 'true');
    expect(document.activeElement).toBe(nameInput());
    // Fokus o'sha maydonda qoldi (`focusin` yo'q) — xato matni chiqib forma balandligi o'zgardi
    phone.formResized();
    await phone.settle();
    expect(phone.scrollBy).toHaveBeenCalledWith({ top: 18 });
    const message = document.getElementById('order-name-message')!;
    expect(message).toHaveTextContent('Ismingizni kiriting');
    expect(message.getBoundingClientRect().bottom).toBeLessThanOrEqual(340 - 12 - 64);
    expect(orderPosts()).toHaveLength(0);
  });

  it('S: klaviatura yopilib maydon fokusda qoldi (Android «Orqaga») — ixcham tugma yo‘q, pastki panel bilan ustma-ust emas', async () => {
    const phone = await touchPhone({ 'order-name': [208, 50], submit: [900, 56] });
    act(() => nameInput().focus());
    await phone.keyboard(340);
    expect(phone.pinned).toHaveAttribute('data-pinned');
    await phone.keyboard(640);
    expect(document.activeElement).toBe(nameInput());
    expect(phone.pinned).not.toHaveAttribute('data-pinned');
    // Ixcham tugma ko'rinsa pastki doimiy panel yashirinadi — bir vaqtda bittasi
    const bar = screen.getByRole('link', { name: 'Buyurtma berish', hidden: true }).parentElement!;
    expect(bar.className).toContain('[:root:has([data-pinned])_&]:invisible');
  });

  it('S: klaviatura ochiq holda telefon burildi va qaytdi — ixcham «Buyurtma berish» yo‘qolmaydi', async () => {
    const phone = await touchPhone({ 'order-name': [208, 50], submit: [498, 56] });
    act(() => nameInput().focus());
    await phone.keyboard(340);
    expect(phone.pinned).toHaveAttribute('data-pinned');
    // Landshaft, klaviatura ochiq: layout balandligi (360) klaviatura bilan kichraymaydi — klaviatura sezildi
    await phone.keyboard(150, { width: 640, innerHeight: 360 });
    expect(phone.pinned).toHaveAttribute('data-pinned');
    // Portretga qaytdi, klaviatura hali ochiq. Eng yomon holat: layout balandligi ham kichraygan (emulyator) —
    // shu kenglikning to'liq balandligi (640) eslab qolingan
    await phone.keyboard(340, { width: 360, innerHeight: 340 });
    expect(phone.pinned).toHaveAttribute('data-pinned');
    // Klaviatura yopildi — yo'q
    await phone.keyboard(640, { width: 360, innerHeight: 640 });
    expect(phone.pinned).not.toHaveAttribute('data-pinned');
  });

  it('S: ixcham tugma bosildi, internet uzildi — xabar klaviatura ostida qolmaydi: fokus «Qayta urinish»ga', async () => {
    const phone = await touchPhone({ 'order-name': [208, 50], submit: [498, 56] });
    fill('FE08 Test', '900000814');
    act(() => nameInput().focus());
    await phone.keyboard(340);
    expect(phone.pinned).toHaveAttribute('data-pinned');
    api.order = () => {
      throw new TypeError('Failed to fetch');
    };
    fireEvent.mouseDown(phone.pinnedButton);
    vi.useRealTimers();
    await act(async () => {
      fireEvent.click(phone.pinnedButton);
    });
    expect(orderPosts()).toHaveLength(1);
    const retry = within(form()).getByRole('button', { name: 'Qayta urinish' });
    expect(retry.closest('[role="alert"]')).toHaveTextContent(/server javob bermadi/);
    // Fokus maydondan xabarga — telefonda klaviatura yopiladi, brauzer xabarni ko'rsatadi; ixcham tugma kerak emas
    expect(document.activeElement).toBe(retry);
    await act(async () => {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    });
    expect(phone.pinned).not.toHaveAttribute('data-pinned');
  });

  it('S: ixcham tugma bosildi, mijoz boshqa maydonda yozmoqda — xato kelsa fokus o‘sha maydonda, ixcham tugmada «Qayta urinish»', async () => {
    const phone = await touchPhone({ 'order-name': [208, 50], submit: [498, 56] });
    fill('FE08 Test', '900000821');
    act(() => nameInput().focus());
    await phone.keyboard(340);
    expect(phone.pinned).toHaveAttribute('data-pinned');
    let fail: () => void = () => {};
    api.order = () =>
      new Promise<Response>((_resolve, reject) => {
        fail = () => reject(new TypeError('Failed to fetch'));
      });
    fireEvent.mouseDown(phone.pinnedButton);
    vi.useRealTimers();
    await act(async () => {
      fireEvent.click(phone.pinnedButton);
    });
    expect(phone.pinnedButton).toHaveTextContent('Yuborilmoqda…');
    act(() => phoneInput().focus());
    fireEvent.change(phoneInput(), { target: { value: '900000822' } });
    await act(async () => fail());
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 250));
    });
    // Fokus yozilayotgan maydonda; xabar klaviatura ostida bo'lishi mumkin — buyurtma ketmagani panelda ko'rinadi
    expect(document.activeElement).toBe(phoneInput());
    expect(phone.pinned).toHaveAttribute('data-pinned');
    expect(phone.pinnedButton).toHaveTextContent('Qayta urinish');
    expect(orderPosts()).toHaveLength(1);
  });

  it('S: ixcham tugma bosildi, mijoz boshqa maydonda yozmoqda — savol (409) kelsa ixcham tugma «Savolni koʻrish»: qayta yubormaydi, fokus savolga', async () => {
    const phone = await touchPhone({ 'order-name': [208, 50], submit: [498, 56] });
    fill('FE08 Test', '900000823');
    const priceChanged = apiError(409, 'PRICE_CHANGED', {
      details: { priceChanges: [{ productId: 7, name: NAME, was: 189_000, now: 199_000 }], total: 199_000 },
    });
    for (const [reply, title, cancel] of [
      [apiError(409, 'DUPLICATE_ORDER'), 'Bu raqamdan hozirgina buyurtma berilgan', 'Yoʻq'],
      [priceChanged, 'Narx oʻzgardi', 'Bekor qilish'],
    ] as const) {
      act(() => nameInput().focus());
      await phone.keyboard(340);
      await phone.settle();
      expect(phone.pinned).toHaveAttribute('data-pinned');
      let answer: () => void = () => {};
      api.order = () =>
        new Promise<Response>((resolve) => {
          answer = () => resolve(reply);
        });
      const before = orderPosts().length;
      fireEvent.mouseDown(phone.pinnedButton);
      await act(async () => {
        fireEvent.click(phone.pinnedButton);
      });
      // Mijoz telefon maydoniga o'tib yozmoqda — savol kelganda fokus olinmaydi, savol klaviatura ostida
      act(() => phoneInput().focus());
      fireEvent.change(phoneInput(), { target: { value: '900000824' } });
      await act(async () => answer());
      await phone.settle();
      const dialog = screen.getByRole('alertdialog', { name: title });
      expect(document.activeElement).toBe(phoneInput());
      expect(phone.pinned).toHaveAttribute('data-pinned');
      expect(phone.pinnedButton).toHaveTextContent('Savolni koʻrish');
      // Bosilsa — qayta yubormaydi (tasdiqsiz ortiqcha so'rov), fokus savolga: klaviatura yopiladi, savol ko'rinadi
      fireEvent.mouseDown(phone.pinnedButton);
      await act(async () => {
        fireEvent.click(phone.pinnedButton);
      });
      expect(orderPosts()).toHaveLength(before + 1);
      expect(document.activeElement).toBe(dialog);
      await phone.settle();
      expect(phone.pinned).not.toHaveAttribute('data-pinned');
      fireEvent.click(within(dialog).getByRole('button', { name: cancel }));
      expect(document.activeElement).toBe(mainButton());
      await phone.keyboard(640);
    }
  });

  it('yuborish xatosi tugma bosib yuborilganda — fokus o‘sha tugmada qoladi (xabar uning ustida ko‘rinadi)', async () => {
    await renderOrder();
    fill('FE08 Test', '900000815');
    api.order = () => {
      throw new TypeError('Failed to fetch');
    };
    submitButton().focus();
    await submit();
    expect(screen.getByText(/server javob bermadi/)).toBeInTheDocument();
    expect(document.activeElement).toBe(submitButton());
  });

  it('«Qayta urinish» → yana xato: fokus `<body>` ga tushmaydi — yuborilayotganda asosiy tugmada, keyin yangi «Qayta urinish»da', async () => {
    await renderOrder();
    fill('FE08 Test', '900000816');
    let fail: () => void = () => {};
    api.order = () =>
      new Promise<Response>((_resolve, reject) => {
        fail = () => reject(new TypeError('Failed to fetch'));
      });
    // Maydonda Enter → xato → fokus «Qayta urinish»da
    act(() => nameInput().focus());
    await submit();
    await act(async () => fail());
    const first = within(form()).getByRole('button', { name: 'Qayta urinish' });
    expect(document.activeElement).toBe(first);
    // Qayta urinish: xabar (tugma bilan) yo'qoladi, fokus asosiy tugmada — «Yuborilmoqda…»
    await act(async () => {
      fireEvent.click(first);
    });
    expect(first.isConnected).toBe(false);
    expect(document.activeElement).toBe(mainButton());
    expect(mainButton()).toHaveTextContent('Yuborilmoqda…');
    expect(mainButton()).toHaveAttribute('aria-disabled', 'true');
    // Ikkinchi xato — fokus yangi «Qayta urinish»da (klaviatura va ekran o'quvchi joyini yo'qotmaydi)
    await act(async () => fail());
    const second = within(form()).getByRole('button', { name: 'Qayta urinish' });
    expect(second).not.toBe(first);
    expect(document.activeElement).toBe(second);
    expect(orderPosts()).toHaveLength(2);
  });

  it('so‘rov ketayotganda mijoz yozishda davom etsa — xato kelganda fokus maydondan tortib olinmaydi', async () => {
    await renderOrder();
    fill('FE08 Test', '900000817');
    let fail: () => void = () => {};
    api.order = () =>
      new Promise<Response>((_resolve, reject) => {
        fail = () => reject(new TypeError('Failed to fetch'));
      });
    // 1) Boshqa maydonga o'tib yozmoqda: fokus va belgilar o'sha maydonda qoladi
    act(() => nameInput().focus());
    await submit();
    act(() => phoneInput().focus());
    fireEvent.change(phoneInput(), { target: { value: '900000818' } });
    await act(async () => fail());
    expect(screen.getByText(/server javob bermadi/)).toBeInTheDocument();
    expect(document.activeElement).toBe(phoneInput());
    // 2) O'sha maydonda davom etmoqda (Enter/«Yuborish» yozish o'rtasida bosilgan): fokus maydonda qoladi
    act(() => nameInput().focus());
    await submit();
    fireEvent.change(nameInput(), { target: { value: 'FE08 Test Abdullayevich' } });
    await act(async () => fail());
    expect(screen.getByText(/server javob bermadi/)).toBeInTheDocument();
    expect(document.activeElement).toBe(nameInput());
    expect(nameInput().value).toBe('FE08 Test Abdullayevich');
    // Nazorat: hech narsa o'zgarmasa — fokus «Qayta urinish»ga (xabar klaviatura ostida qolmaydi)
    act(() => nameInput().focus());
    await submit();
    await act(async () => fail());
    expect(document.activeElement).toBe(within(form()).getByRole('button', { name: 'Qayta urinish' }));
    expect(orderPosts()).toHaveLength(3);
  });

  it('S: telefon — raqamli klaviatura, ism — avtoto‘ldirish', async () => {
    await renderOrder();
    expect(phoneInput()).toHaveAttribute('inputmode', 'numeric');
    expect(phoneInput()).toHaveAttribute('autocomplete', 'tel-national');
    expect(nameInput()).toHaveAttribute('autocomplete', 'name');
    expect(within(form()).getByLabelText(/Manzil/)).toHaveAttribute('autocomplete', 'street-address');
  });

  it('sahifa yangilansa (shu tabda) kiritilgan ma’lumot qaytadi', async () => {
    const first = await renderOrder();
    fill('FE08 Test', '900000809');
    first.unmount();
    await renderOrder();
    expect(nameInput().value).toBe('FE08 Test');
    expect(phoneInput().value).toBe('90 000 08 09');
  });

  it('server HTML da forma bo‘sh (qoralama gidratsiyadan keyin) — HTML farqi yo‘q', async () => {
    sessionStorage.setItem('nafis:order-draft:v1:7', JSON.stringify({ name: 'Qoralama Ism', phone: '901112233' }));
    api.pages[SLUG] = orderPage();
    const html = renderToString(await pageTree());
    expect(html).not.toContain('Qoralama Ism');
    expect(html).not.toContain('90 111 22 33');
    // JS o'chiq bo'lsa pastdagi panel oddiy havola bo'lib ishlaydi (`inert` faqat JS bilan qo'yiladi)
    expect(html).not.toContain('inert');
  });
  it('gidratsiyadan keyin qoralama o‘sha maydonlarga — forma qayta yaratilmaydi (yangi tugunlar LCP ni surardi)', async () => {
    const tree = withI18n(
      <orderFormModule.OrderForm
        productId={7}
        slug={SLUG}
        unitPrice={189_000}
        maxQuantity={15}
        telegramHref={null}
        offerHref={null}
        privacyHref={null}
      />,
      'uz',
    );
    const container = document.createElement('div');
    container.innerHTML = renderToString(tree);
    document.body.append(container);
    const form = container.querySelector('form');
    const subtitle = container.querySelector('form p');
    const name = container.querySelector<HTMLInputElement>('#order-name');
    expect(name?.value).toBe('');
    // Gidratsiyagacha «Buyurtma berish» formani yubormaydi (brauzerning GET yuborishi utm/fbclid ni o'chirardi)
    const send = [...container.querySelectorAll('button')].find((button) => button.textContent === 'Buyurtma berish');
    expect(send).toHaveAttribute('type', 'button');
    sessionStorage.setItem('nafis:order-draft:v1:7', JSON.stringify({ name: 'Qoralama Ism', phone: '901112233' }));
    const errors = vi.spyOn(console, 'error');
    let root: Root | undefined;
    await act(async () => {
      root = hydrateRoot(container, tree);
    });
    expect(container.querySelector('form')).toBe(form);
    expect(container.querySelector('form p')).toBe(subtitle);
    expect(container.querySelector('#order-name')).toBe(name);
    expect(name?.value).toBe('Qoralama Ism');
    expect(send).toHaveAttribute('type', 'submit');
    expect(container.querySelector<HTMLInputElement>('#order-phone')?.value).toBe('90 111 22 33');
    expect(errors).not.toHaveBeenCalled();
    // Qoralama o'zgartirilmaguncha qayta yozilmaydi (o'chirib ham yuborilmaydi)
    expect(sessionStorage.getItem('nafis:order-draft:v1:7')).toContain('Qoralama Ism');
    act(() => root?.unmount());
    container.remove();
  });

  it('JS yuklanguncha yozilgan (yoki avtoto‘ldirilgan) ism va telefon gidratsiyada o‘chmaydi va yuboriladi', async () => {
    const tree = withI18n(
      <orderFormModule.OrderForm
        productId={7}
        slug={SLUG}
        unitPrice={189_000}
        maxQuantity={15}
        telegramHref={null}
        offerHref={null}
        privacyHref={null}
      />,
      'uz',
    );
    const container = document.createElement('div');
    container.innerHTML = renderToString(tree);
    document.body.append(container);
    const name = container.querySelector<HTMLInputElement>('#order-name')!;
    const phone = container.querySelector<HTMLInputElement>('#order-phone')!;
    const address = container.querySelector<HTMLInputElement>('#order-address')!;
    // Sekin internet: server HTML idagi forma ko'rinib turibdi, JS hali yuklanmagan — mijoz yozdi (avtoto'ldirish ham)
    name.value = 'Ali Valiyev';
    phone.value = '901234567';
    // Shu tabdagi avvalgi qoralama: manzil va miqdor qoladi, yozilgan maydonlar ustun
    sessionStorage.setItem(
      'nafis:order-draft:v1:7',
      JSON.stringify({ name: 'Eski Ism', address: 'Chilonzor 5', quantity: 2 }),
    );
    const errors = vi.spyOn(console, 'error');
    let root: Root | undefined;
    await act(async () => {
      root = hydrateRoot(container, tree);
    });
    expect(container.querySelector('#order-name')).toBe(name);
    expect(name.value).toBe('Ali Valiyev');
    expect(phone.value).toBe('90 123 45 67');
    expect(address.value).toBe('Chilonzor 5');
    expect(errors).not.toHaveBeenCalled();
    expect(JSON.parse(sessionStorage.getItem('nafis:order-draft:v1:7') ?? '{}')).toMatchObject({
      name: 'Ali Valiyev',
      phone: '901234567',
      address: 'Chilonzor 5',
      quantity: 2,
    });
    // Tahrirsiz darhol yuborildi — xato yo'q, yozilgani ketadi; InitiateCheckout ham (urinish uchun bir marta)
    const send = [...container.querySelectorAll('button')].find((button) => button.textContent === 'Buyurtma berish');
    await act(async () => {
      fireEvent.click(send!);
    });
    expect(container.querySelector('[aria-invalid="true"]')).toBeNull();
    expect(tracked().filter((event) => event.event === 'InitiateCheckout')).toEqual([
      expect.objectContaining({ contentIds: ['7'], value: 378_000, numItems: 2 }),
    ]);
    const [post] = orderPosts();
    expect(post?.body).toMatchObject({
      customerName: 'Ali Valiyev',
      phone: '+998901234567',
      address: 'Chilonzor 5',
      items: [{ productId: 7, quantity: 2, price: 189_000 }],
    });
    act(() => root?.unmount());
    container.remove();
  });
});

describe('Pastdagi doimiy tugma (telefon)', () => {
  it('TC7: forma ko‘rinmasa — chiqadi; bosilsa formaga va ism maydoniga; forma ekranda — yashirin', async () => {
    await renderOrder();
    const link = screen.getByRole('link', { name: 'Buyurtma berish', hidden: true });
    const bar = link.parentElement!;
    // Kuzatuvchi javob berguncha — faqat CSS bilan yashirin (`invisible`); `inert` yo'q (JS siz ham havola ishlaydi)
    expect(bar).toHaveClass('invisible');
    expect(bar).not.toHaveAttribute('inert');
    // Forma ekranda — yashirin va bosilmaydi
    formVisible(true);
    expect(bar).toHaveAttribute('inert');
    formVisible(false);
    expect(bar).not.toHaveAttribute('inert');
    expect(bar).not.toHaveClass('invisible');
    expect(plain(bar.textContent)).toContain('189 000 soʻm');
    fireEvent.click(link);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start' });
    expect(document.activeElement).toBe(nameInput());
    formVisible(true);
    expect(bar).toHaveAttribute('inert');
    // Panel balandligicha pastdan chegara: forma panel ostida qolsa ham «ko'rinmaydi» deb hisoblanadi
    expect(observers.at(-1)?.options?.rootMargin).toMatch(/^0px 0px -\d+px 0px$/);
  });

  it('WCAG 2.4.11: panel klaviatura fokusidagi elementni yopmaydi — sahifada panel balandligicha scroll-padding', async () => {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('sticky') ? 81 : 0;
    });
    const view = await renderOrder();
    // Panel hali yashirin bo'lsa ham (Tab bilan formadan pastga o'tilganda panel fokusdan keyin chiqadi)
    expect(document.documentElement.style.scrollPaddingBottom).toBe('81px');
    view.unmount();
    expect(document.documentElement.style.scrollPaddingBottom).toBe('');
  });

  it('desktopda panel yo‘q — scroll-padding qo‘yilmaydi', async () => {
    await renderOrder();
    expect(document.documentElement.style.scrollPaddingBottom).toBe('');
  });
});

describe('Rahmat sahifasi', () => {
  it('TC2: o‘z manzili, buyurtma raqami, mahsulot, keyingi qadamlar; noindex', async () => {
    api.pages[SLUG] = orderPage();
    api.thanks[TOKEN] = thanks();
    render(await successTree());
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Buyurtmangiz qabul qilindi');
    expect(screen.getByText('Buyurtma raqami: #1042')).toBeInTheDocument();
    expect(screen.getByText(`${NAME} × 2`)).toBeInTheDocument();
    expect(plain(screen.getByRole('main').textContent)).toContain('378 000 soʻm');
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(
      expect.arrayContaining([expect.stringContaining('Har kuni 9:00–21:00')]),
    );
    const telegram = within(screen.getByRole('main')).getByRole('link', { name: 'Telegramda yozish' });
    expect(new URL(telegram.getAttribute('href')!).searchParams.get('text')).toBe(
      'Assalomu alaykum! Buyurtma #1042 boʻyicha savolim bor.',
    );
    expect(screen.getByRole('link', { name: 'Doʻkonni koʻrish' })).toHaveAttribute('href', '/uz');
    const meta = await successMetadata({ params: Promise.resolve({ locale: 'uz', slug: SLUG }) });
    expect(meta).toMatchObject({ title: 'Buyurtma qabul qilindi', robots: { index: false, follow: false } });
    expect(meta.alternates).toEqual({});
  });

  it('TC6: 3 marta yangilash — Purchase bitta (eventID bilan), yangi buyurtma yo‘q', async () => {
    window.fbq = fbq;
    api.pages[SLUG] = orderPage();
    let views = 0;
    fetchMock.mockImplementation(async (input) => {
      const url = new URL(String(input));
      if (url.pathname === `/orders/thank-you/${TOKEN}`) {
        views += 1;
        return json(200, thanks({ purchase: { ...thanks().purchase, alreadySent: views > 1 } }));
      }
      if (url.pathname === `/catalog/order-page/${SLUG}`) return json(200, orderPage());
      return new Response(null, { status: 202 });
    });
    for (let i = 0; i < 3; i++) {
      const view = render(await successTree());
      view.unmount();
    }
    expect(views).toBe(3);
    expect(fbq.mock.calls.filter(([, event]) => event === 'Purchase')).toEqual([
      [
        'track',
        'Purchase',
        {
          value: 378_000,
          currency: 'UZS',
          content_ids: ['7'],
          content_type: 'product',
          num_items: 2,
          order_id: '1042',
        },
        { eventID: 'purchase-event-1042' },
      ],
    ]);
    expect(calls('/orders', 'POST')).toHaveLength(0);
    // Server nusxasi (/track/meta) — API o'zi yuborgan, saytdan Purchase ketmaydi
    expect(tracked().filter((event) => event.event === 'Purchase')).toEqual([]);
  });

  it('Orqaga/Oldinga (brauzer keshi alreadySent:false ko‘rsatsa ham) — Purchase takrorlanmaydi', async () => {
    window.fbq = fbq;
    api.pages[SLUG] = orderPage();
    api.thanks[TOKEN] = thanks();
    render(await successTree()).unmount();
    render(await successTree()).unmount();
    expect(fbq.mock.calls.filter(([, event]) => event === 'Purchase')).toHaveLength(1);
  });

  it('Pixel keyinroq yuklansa — kutadi; bloklangan bo‘lsa — sahifa baribir chiqadi', async () => {
    vi.useFakeTimers({ now: NOW });
    api.pages[SLUG] = orderPage();
    api.thanks[TOKEN] = thanks();
    render(await successTree());
    expect(screen.getByText('Buyurtma raqami: #1042')).toBeInTheDocument();
    window.fbq = fbq;
    act(() => vi.advanceTimersByTime(600));
    expect(fbq).toHaveBeenCalledWith('track', 'Purchase', expect.anything(), { eventID: 'purchase-event-1042' });
  });

  it('token yo‘q, noto‘g‘ri yoki eskirgan — buyurtma sahifasiga; sahifa ma’lumoti olinmasa ham ochiladi', async () => {
    await expect(successTree(undefined)).rejects.toThrow('NEXT_REDIRECT 307 /uz/order/paxta-futbolka');
    await expect(successTree('../../admin')).rejects.toThrow('NEXT_REDIRECT 307 /uz/order/paxta-futbolka');
    expect(calls('/orders/thank-you/..%2F..%2Fadmin')).toHaveLength(0);
    await expect(successTree('0f1c2d3e-4b5a-4c6d-8e9f-0a1b2c3d4e5f')).rejects.toThrow(
      'NEXT_REDIRECT 307 /uz/order/paxta-futbolka',
    );
    api.thanks[TOKEN] = thanks();
    api.pages[SLUG] = 500;
    render(await successTree());
    expect(screen.getByText('Buyurtma raqami: #1042')).toBeInTheDocument();
  });

  it('ruscha', async () => {
    api.pages[SLUG] = orderPage();
    api.thanks[TOKEN] = thanks();
    render(await successTree(TOKEN, 'ru'));
    expect(screen.getByRole('heading', { level: 1 })).not.toHaveTextContent('Buyurtmangiz');
    expect(screen.getByText('Номер заказа: #1042')).toBeInTheDocument();
    expect(calls(`/catalog/order-page/${SLUG}`)[0]?.url.searchParams.get('lang')).toBe('ru');
  });
});

describe('META-06: buyurtma sahifasi bilan reklama — hodisalar oxirigacha', () => {
  /** ADM-12 «Buyurtma sahifasi» havolasi, Meta `{{ad.name}}` o'rniga e'lon nomini va `fbclid` ni qo'ygan */
  const AD_LANDING = `/uz/order/${SLUG}?utm_source=instagram&utm_medium=paid_social&utm_campaign=kuzgi_aksiya&utm_content=Kuzgi%20video%201&fbclid=IwAR0meta06`;
  const events = (name: string) => tracked().filter((event) => event.event === name);
  const pixel = (name: string) => fbq.mock.calls.filter(([, event]) => event === name);
  const soldOut = () =>
    orderPage(product({ availability: { code: 'OUT_OF_STOCK', label: 'Tugagan', canOrder: false, maxQuantity: 0 } }), {
      status: 'SOLD_OUT',
      statusLabel: 'Tugagan',
    });

  it('TC1: sahifa ochildi — ViewContent bitta, Pixel va server nusxasi bitta eventID bilan (dedup)', async () => {
    window.fbq = fbq;
    window.history.replaceState(null, '', AD_LANDING);
    await renderOrder(orderPage(product({ salePrice: 151_000, discountPercent: 20, saleEndsAt: iso(5 * HOUR) })));
    const [server, ...more] = events('ViewContent');
    expect(more).toEqual([]);
    expect(server).toMatchObject({
      contentIds: ['7'],
      value: 151_000,
      fbclid: 'IwAR0meta06',
      sourceUrl: expect.stringContaining(`/uz/order/${SLUG}?utm_source=instagram`),
    });
    expect(pixel('ViewContent')).toEqual([
      [
        'track',
        'ViewContent',
        { content_ids: ['7'], content_type: 'product', value: 151_000, currency: 'UZS' },
        { eventID: server?.eventId },
      ],
    ]);
  });

  it('C: mahsulot tugagan — ViewContent bor; forma yo‘q, InitiateCheckout va Purchase imkonsiz', async () => {
    window.fbq = fbq;
    const view = await renderOrder(soldOut());
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(`${NAME} hozircha tugadi`);
    const [server, ...more] = events('ViewContent');
    expect(more).toEqual([]);
    expect(server).toMatchObject({ contentIds: ['7'], value: 189_000 });
    expect(pixel('ViewContent')).toEqual([
      ['track', 'ViewContent', expect.objectContaining({ content_ids: ['7'] }), { eventID: server?.eventId }],
    ]);
    // Statistikada ham ko'rish sanaladi (mahsulot sahifasidagidek)
    expect(calls('/track/product-view', 'POST')).toHaveLength(1);
    expect(screen.queryByRole('region', { name: 'Buyurtma formasi' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Buyurtma berish' })).toBeNull();
    expect(events('InitiateCheckout')).toEqual([]);
    expect(pixel('Purchase')).toEqual([]);
    view.unmount();

    // Sotuvdan olingan — mahsulot ID si yo'q (katalogda ham yo'q): ViewContent yuborilmaydi
    api.pages[SLUG] = {
      ...orderPage(),
      status: 'UNAVAILABLE',
      statusLabel: 'Sotuvda yoʻq',
      product: { slug: SLUG, name: NAME },
    } as OrderPageData;
    render(await pageTree());
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(`${NAME} hozircha sotuvda yoʻq`);
    expect(events('ViewContent')).toHaveLength(1);
  });

  it('C: forma ochiq turganda mahsulot tugadi (router.refresh → «Tugadi») — ViewContent qayta ketmaydi, buyurtma yo‘q', async () => {
    window.fbq = fbq;
    const view = await renderOrder();
    expect(events('ViewContent')).toHaveLength(1);
    fill('META06 Test', '900000806');
    api.order = () =>
      apiError(409, 'CART_PROBLEMS', {
        details: { problems: [{ productId: 7, code: 'UNAVAILABLE', message: 'Yoʻq', available: 0 }] },
      });
    await submit();
    expect(screen.getByText('Afsuski, mahsulot hozirgina tugadi.')).toBeInTheDocument();
    expect(navigation.refresh).toHaveBeenCalledTimes(1);
    // router.refresh: server sahifasi qayta chiziladi, client holati saqlanadi — endi «Tugadi»
    api.pages[SLUG] = soldOut();
    view.rerender(await pageTree());
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(`${NAME} hozircha tugadi`);
    expect(events('ViewContent')).toHaveLength(1);
    expect(pixel('ViewContent')).toHaveLength(1);
    expect(navigation.replace).not.toHaveBeenCalled();
    expect(pixel('Purchase')).toEqual([]);
  });

  it('TC2: formaga birinchi harf — InitiateCheckout 1 marta (Pixel + server, bitta eventID); keyingi maydonlarda takrorlanmaydi', async () => {
    window.fbq = fbq;
    await renderOrder();
    // Faqat fokus — hali to'ldirish emas
    fireEvent.focus(nameInput());
    expect(events('InitiateCheckout')).toEqual([]);
    fireEvent.change(nameInput(), { target: { value: 'M' } });
    const [server, ...more] = events('InitiateCheckout');
    expect(more).toEqual([]);
    expect(server).toMatchObject({ contentIds: ['7'], value: 189_000, numItems: 1 });
    expect(pixel('InitiateCheckout')).toEqual([
      [
        'track',
        'InitiateCheckout',
        { content_ids: ['7'], content_type: 'product', value: 189_000, currency: 'UZS', num_items: 1 },
        { eventID: server?.eventId },
      ],
    ]);
    fireEvent.change(nameInput(), { target: { value: 'META06 Test' } });
    fireEvent.change(phoneInput(), { target: { value: '900000806' } });
    fireEvent.change(addressInput(), { target: { value: 'Chilonzor 5' } });
    fireEvent.click(within(form()).getByRole('button', { name: 'Koʻpaytirish' }));
    await submit();
    expect(orderPosts()).toHaveLength(1);
    expect(events('InitiateCheckout')).toHaveLength(1);
    expect(pixel('InitiateCheckout')).toHaveLength(1);
  });

  it('TC3 + TC7: buyurtma → manzilda /success; Purchase 1 — value = narx × miqdor, UZS, order_id, buyurtmaning eventID si', async () => {
    window.fbq = fbq;
    window.history.replaceState(null, '', AD_LANDING);
    document.cookie = '_fbp=fb.1.1700000000000.123456789';
    onTestFinished(() => {
      document.cookie = '_fbp=; max-age=0';
    });
    // API kabi: buyurtma jami = narx × miqdor (buyurtma sahifasida yetkazish narxi kelishiladi — jamiga qo'shilmaydi)
    api.order = (body) => {
      const [item] = body.items as { productId: number; quantity: number; price: number }[];
      const quantity = item?.quantity ?? 0;
      const total = (item?.price ?? 0) * quantity;
      api.thanks[TOKEN] = thanks({
        items: [{ productId: 7, name: NAME, quantity, unitPrice: item?.price ?? 0, lineTotal: total }],
        subtotal: total,
        total,
        purchase: {
          eventId: 'purchase-1042',
          value: total,
          currency: 'UZS',
          contentIds: ['7'],
          numItems: quantity,
          alreadySent: false,
        },
      });
      return json(201, { number: 1042, publicToken: TOKEN, tracking: { eventId: 'purchase-1042', value: total } });
    };
    await renderOrder();
    fill('META06 Test', '900000806');
    const plus = within(form()).getByRole('button', { name: 'Koʻpaytirish' });
    fireEvent.click(plus);
    fireEvent.click(plus);
    await submit();
    const [post] = orderPosts();
    // Server Purchase uchun (META-03): manba va fbclid (`fbc`) buyurtma bilan API ga; server nusxasining manzili —
    // rahmat sahifasi (tokensiz), Pixel Purchase bilan bir yo'l: «URL ichida /success» ikkalasiga ham mos (TC7)
    expect(post?.body).toMatchObject({
      source: 'ORDER_PAGE',
      items: [{ productId: 7, quantity: 3, price: 189_000 }],
      utm: { source: 'instagram', medium: 'paid_social', campaign: 'kuzgi_aksiya', content: 'Kuzgi video 1' },
      fbclid: 'IwAR0meta06',
      meta: { fbp: 'fb.1.1700000000000.123456789', pageUrl: `${window.location.origin}/uz/order/${SLUG}/success` },
    });
    // TC7: rahmat sahifasi alohida manzilda, ichida `/success` (custom conversion qoidasi)
    const target = new URL(String(navigation.replace.mock.calls[0]?.[0]), 'https://nafis.uz');
    expect(target.pathname).toBe(`/uz/order/${SLUG}/success`);
    expect(target.pathname).toContain('/success');
    const token = target.searchParams.get('t') ?? undefined;
    expect(token).toBe(TOKEN);
    // Sayt Purchase ni /track/meta ga yubormaydi — server nusxasini API buyurtma yaratilganda o'zi yuboradi
    expect(events('Purchase')).toEqual([]);

    window.history.replaceState(null, '', `${target.pathname}${target.search}`);
    render(await successTree(token));
    expect(screen.getByText('Buyurtma raqami: #1042')).toBeInTheDocument();
    expect(pixel('Purchase')).toEqual([
      [
        'track',
        'Purchase',
        {
          value: 567_000,
          currency: 'UZS',
          content_ids: ['7'],
          content_type: 'product',
          num_items: 3,
          order_id: '1042',
        },
        { eventID: 'purchase-1042' },
      ],
    ]);
    expect(events('Purchase')).toEqual([]);
  });

  it('C: rahmat sahifasiga to‘g‘ridan-to‘g‘ri kirish — Purchase ketmaydi', async () => {
    window.fbq = fbq;
    // Tokensiz yoki begona token — buyurtma sahifasiga (rahmat sahifasi va /success manzili ochilmaydi)
    await expect(OrderSuccessPage(pageProps(SLUG, 'uz', {}))).rejects.toThrow(
      'NEXT_REDIRECT 307 /uz/order/paxta-futbolka',
    );
    expect(calls(`/orders/thank-you/${TOKEN}`)).toEqual([]);
    await expect(successTree('0f1c2d3e-4b5a-4c6d-8e9f-0a1b2c3d4e5f')).rejects.toThrow(
      'NEXT_REDIRECT 307 /uz/order/paxta-futbolka',
    );
    // Havola boshqa brauzerda / keyinroq ochildi (bu brauzerda belgi yo'q) — API `alreadySent: true`: Purchase yo'q
    api.pages[SLUG] = orderPage();
    api.thanks[TOKEN] = thanks({ purchase: { ...thanks().purchase, alreadySent: true } });
    vi.useFakeTimers({ now: NOW });
    render(await successTree());
    expect(screen.getByText('Buyurtma raqami: #1042')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(6_000));
    expect(pixel('Purchase')).toEqual([]);
    expect(events('Purchase')).toEqual([]);
  });

  it('C: reklama bloklovchi (fbq o‘qilmaydi, /track bloklangan) — buyurtma API ga fbclid va sahifa manzili bilan ketadi (server Purchase shundan)', async () => {
    window.history.replaceState(null, '', AD_LANDING);
    Object.defineProperty(window, 'fbq', {
      configurable: true,
      get() {
        throw new Error('blocked');
      },
    });
    const realFetch = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input, init) => {
      if (new URL(String(input)).pathname.startsWith('/track/')) throw new TypeError('blocked');
      return realFetch(input, init);
    });
    await renderOrder();
    fill('META06 Test', '900000806');
    await submit();
    const [post, ...more] = orderPosts();
    expect(more).toEqual([]);
    // Bloklovchi Pixel Purchase'ni to'xtatsa ham server nusxasi `/success` manzili bilan — custom conversion sanaydi (TC7)
    expect(post?.body).toMatchObject({
      fbclid: 'IwAR0meta06',
      utm: { source: 'instagram', campaign: 'kuzgi_aksiya', content: 'Kuzgi video 1' },
      meta: { pageUrl: `${window.location.origin}/uz/order/${SLUG}/success` },
    });
    expect(navigation.replace).toHaveBeenCalledWith(`/uz/order/${SLUG}/success?t=${TOKEN}`);
  });
});
