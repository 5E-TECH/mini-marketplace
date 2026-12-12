import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import {
  cloneElement,
  createElement,
  Fragment,
  isValidElement,
  type AnchorHTMLAttributes,
  type ReactElement,
  type ReactNode,
} from 'react';
import PromotionsPage, { generateMetadata } from '@/app/[locale]/(site)/promotions/page';
import { resetRefreshOnExpiry } from '@/components/home/RefreshOnExpiry';
import { ProductTimer } from '@/components/product/ProductTimer';
import { getMessages } from '@/i18n';
import type { Locale } from '@/i18n/config';
import { I18nProvider } from '@/i18n/provider';
import type { ProductCardData, PromotionCard, PromotionsList, SiteConfig } from '@/lib/api/types';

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
    scroll: _scroll,
    ...rest
  }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; scroll?: boolean }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const navigation = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => navigation,
  usePathname: () => '/uz/promotions',
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

/* ---------- Soxta API (sxemasi qat'iy) ---------- */

const NOW = Date.parse('2026-12-08T10:00:00.000Z');
const MINUTE = 60_000;
const iso = (offsetMs: number) => new Date(NOW + offsetMs).toISOString();
const plain = (value: string | null | undefined) => (value ?? '').replace(/ /g, ' ');

const promotion = (overrides: Partial<PromotionCard> = {}): PromotionCard => ({
  id: 1,
  name: 'Kuzgi aksiya',
  description: 'Kuzgi kolleksiyaga chegirma',
  badge: '−20%',
  type: 'PERCENT',
  value: 20,
  startsAt: '2026-11-26T19:00:00.000Z',
  endsAt: '2026-12-27T18:59:00.000Z',
  showTimer: true,
  showOnHome: true,
  productCount: 8,
  ...overrides,
});

/** «Qishki savdo» — tezroq tugaydi (API tartibida birinchi), taymeri o'chirilgan */
const winter = (overrides: Partial<PromotionCard> = {}) =>
  promotion({
    id: 4,
    name: 'Qishki savdo',
    description: null,
    badge: '−30%',
    value: 30,
    startsAt: '2026-12-01T19:00:00.000Z',
    endsAt: '2026-12-15T18:59:00.000Z',
    showTimer: false,
    productCount: 6,
    ...overrides,
  });

const upcoming = (id: number, name: string, badge: string, startsAt: string): PromotionsList['upcoming'][number] => ({
  id,
  name,
  description: null,
  badge,
  type: 'PERCENT',
  value: 15,
  startsAt,
  endsAt: '2027-01-15T18:59:00.000Z',
  showTimer: true,
  showOnHome: false,
});

/**
 * 20 ta mahsulot. API har mahsulotni bitta — eng katta chegirmali — aksiyaga yozadi (`activePromotionId`):
 * 3-mahsulot ikkala aksiyada (−20% va −30%), lekin faqat «Qishki savdo»da sanaladi va −30% bilan chiqadi.
 * 15–20 — aksiyada emas.
 */
const PROMOTION_OF: Record<number, number> = {
  ...Object.fromEntries([1, 2, 4, 5, 6, 7, 8, 9].map((id) => [id, 1])),
  ...Object.fromEntries([3, 10, 11, 12, 13, 14].map((id) => [id, 4])),
};
let promotionEnds: Record<number, string> = {};
const DISCOUNT: Record<number, number> = { 1: 20, 4: 30 };

function product(id: number): ProductCardData {
  const promotionId = PROMOTION_OF[id];
  const price = 100_000 + id * 10_000;
  const discount = promotionId === undefined ? null : (DISCOUNT[promotionId] ?? null);
  return {
    id,
    slug: `mahsulot-${id}`,
    name: `Mahsulot ${id}`,
    price,
    salePrice: discount === null ? null : Math.round((price * (100 - discount)) / 100),
    discountPercent: discount,
    saleEndsAt: promotionId === undefined ? null : (promotionEnds[promotionId] ?? null),
    availability: { code: 'IN_STOCK', label: 'Bor', canOrder: true, maxQuantity: 5 },
    isNew: false,
    isHit: false,
    image: null,
    category: null,
  };
}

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

const effective = (item: ProductCardData) => item.salePrice ?? item.price;

/** BE-08: `promotion` — `activePromotionId`, `discount` — [foiz ↓, narx ↑, id ↓] */
function listProducts(params: URLSearchParams) {
  for (const key of params.keys()) if (!API_KEYS.has(key)) return 400;
  const page = Number(params.get('page') ?? 1);
  const pageSize = Number(params.get('pageSize') ?? 24);
  if (pageSize > 60) return 400;
  const wanted = params.has('promotion') ? Number(params.get('promotion')) : undefined;
  // «Yana yuklash»: ko'rsatilganlar chiqariladi
  const excluded = new Set((params.get('exclude') ?? '').split(',').filter(Boolean).map(Number));
  let items = Array.from({ length: 20 }, (_, index) => product(index + 1)).filter(
    (item) =>
      !excluded.has(item.id) &&
      (params.get('onSale') !== 'true' || item.salePrice !== null) &&
      (wanted === undefined || PROMOTION_OF[item.id] === wanted) &&
      (params.get('inStock') !== 'true' || item.availability.canOrder),
  );
  const sort = params.get('sort');
  if (sort === 'discount') {
    items = [...items].sort(
      (a, b) => (b.discountPercent ?? 0) - (a.discountPercent ?? 0) || effective(a) - effective(b) || b.id - a.id,
    );
  }
  if (sort === 'cheap') items = [...items].sort((a, b) => effective(a) - effective(b));
  if (sort === 'expensive') items = [...items].sort((a, b) => effective(b) - effective(a));
  if (sort === 'new') items = [...items].sort((a, b) => b.id - a.id);
  return {
    items: items.slice((page - 1) * pageSize, page * pageSize),
    total: items.length,
    page,
    pageSize,
    facets: { price: { min: 110_000, max: 300_000 }, categories: [] },
  };
}

const siteConfig = (telegram: string | null): SiteConfig => ({
  shop: {
    name: 'Tarvuz market',
    phone: null,
    telegram,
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
});

/** Har bir test API javoblarini o'zgartiradi; raqam — xato status */
const api: { promotions: PromotionsList | number; config: SiteConfig | number } = { promotions: 0, config: 0 };

function setPromotions(active: PromotionCard[], next: PromotionsList['upcoming'] = []) {
  promotionEnds = Object.fromEntries(active.map((item) => [item.id, item.endsAt]));
  api.promotions = {
    active,
    upcoming: next,
    totals: { active: active.length, products: active.reduce((sum, item) => sum + item.productCount, 0) },
  };
}

const UPCOMING = [
  upcoming(2, 'Krossovka haftaligi', '−50 000 soʻm', '2026-12-09T19:00:00.000Z'),
  upcoming(3, 'Yangi yil', '−15%', '2026-12-19T19:00:00.000Z'),
];

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const reply = (value: unknown) =>
  typeof value === 'number'
    ? json(value, { statusCode: value, code: value >= 500 ? 'INTERNAL' : 'BAD_REQUEST', message: 'xato' })
    : json(200, value);

const fetchMock = vi.fn<typeof fetch>(async (input) => {
  const url = new URL(String(input));
  switch (url.pathname) {
    case '/catalog/promotions':
      return reply(api.promotions);
    case '/site/config':
      return reply(api.config);
    case '/catalog/products':
      return reply(listProducts(url.searchParams));
    default:
      return reply(404);
  }
});
const productRequests = () =>
  fetchMock.mock.calls
    .map(([input]) => new URL(String(input)))
    .filter((url) => url.pathname === '/catalog/products')
    .map((url) => url.searchParams);

/* ---------- Server sahifasini testda chizish ---------- */

/** Async server komponentlari (sahifa, PromotionsView) oldindan hisoblanadi — jsdom'da RSC yo'q */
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

const page = (search: Record<string, string> = {}, locale: Locale = 'uz') =>
  PromotionsPage({ params: Promise.resolve({ locale }), searchParams: Promise.resolve(search) });

async function renderPromotions(search: Record<string, string> = {}, locale: Locale = 'uz') {
  const tree = await resolveTree(await page(search, locale));
  return render(
    <I18nProvider locale={locale} messages={getMessages(locale)}>
      {tree}
    </I18nProvider>,
  );
}

/** Mahsulot kartochkalari (aksiya kartalari va chiplar emas) */
const cards = () =>
  screen
    .getAllByRole('listitem')
    .filter((item) => item.querySelector('a[href^="/uz/product/"], a[href^="/ru/product/"]'));
const cardNames = () => cards().map((card) => within(card).getByText(/^Mahsulot \d+$/).textContent ?? '');
const chips = () =>
  within(screen.getByRole('navigation', { name: /Aksiya boʻyicha filtr|Фильтр/ })).getAllByRole('link');
/** Taymer chiplari (mobil qator / mahsulot sahifasi): «19 kun», «08:59:00» */
const timerChips = (timer: HTMLElement) =>
  [...timer.querySelectorAll('span.rounded-lg')].map((chip) => chip.textContent);
/** Desktop qutilari: [raqam, birlik] */
const timerBoxes = (timer: HTMLElement) =>
  [...timer.querySelectorAll('span.rounded-xl')].map((box) => [...box.children].map((part) => part.textContent));
const promoCard = (name: string) => {
  const card = screen.getByRole('heading', { level: 3, name }).closest('article');
  if (!card) throw new Error(`«${name}» kartasi yo'q`);
  return card;
};

/* ---------- Brauzer ---------- */

beforeEach(() => {
  setPromotions([winter(), promotion()], UPCOMING);
  api.config = siteConfig('@nafis_uz');
  fetchMock.mockClear();
  navigation.push.mockReset();
  navigation.replace.mockReset();
  navigation.refresh.mockReset();
  resetRefreshOnExpiry();
  window.history.replaceState(null, '', '/uz/promotions');
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  vi.stubEnv('NEXT_PUBLIC_API_URL', 'http://api.test');
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('scrollTo', vi.fn());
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
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

/* ---------- Testlar ---------- */

describe('aksiyalar sahifasi', () => {
  it('TC1: mahsulot soni — faol aksiyalar yig‘indisi (sarlavha, «Hammasi», ro‘yxat)', async () => {
    await renderPromotions();
    expect(screen.getByRole('heading', { level: 1, name: 'Aksiyalar' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Joylashuv' })).toHaveTextContent('Bosh sahifa');
    expect(screen.getByText('2 ta faol aksiya · 14 ta mahsulot chegirmada')).toBeInTheDocument();
    expect(chips()[0]).toHaveTextContent('Hammasi14');
    expect(chips()[0]).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('status')).toHaveTextContent('14 ta mahsulot');
    // Ro'yxat jami ham shu son: 12 ta chizilgan, «Yana yuklash» qolgan 2 tasini olib keladi
    expect(cards()).toHaveLength(12);
    expect(plain(screen.getByText(/tadan/).textContent)).toBe('14 tadan 12 tasi koʻrsatildi');
    // API: faqat aksiyadagilar, standart saralash — chegirma bo'yicha
    expect(productRequests().length).toBeGreaterThan(0);
    for (const params of productRequests()) {
      expect(params.get('onSale')).toBe('true');
      expect(params.get('sort')).toBe('discount');
      expect(params.has('promotion')).toBe(false);
    }
    // Eng katta chegirma birinchi
    expect(cardNames().slice(0, 2)).toEqual(['Mahsulot 3', 'Mahsulot 10']);
  });

  it('aksiya kartasi: nomi, foizi, muddati, mahsulot soni, taymer va tugma (admin bilan bir xil)', async () => {
    await renderPromotions();
    const autumn = promoCard('Kuzgi aksiya');
    expect(within(autumn).getByText('Faol · 27-noyabr – 27-dekabr')).toBeInTheDocument();
    expect(within(autumn).getByText('−20%')).toBeInTheDocument();
    expect(within(autumn).getByText('Kuzgi kolleksiyaga chegirma')).toBeInTheDocument();
    expect(within(autumn).getByText('8 ta mahsulot · chegirma narxda hisoblangan')).toBeInTheDocument();
    // Taymer soniyagacha: mobilda «Tugashiga [19 kun] [08:59:00]», desktopda qutilar
    const timer = within(autumn).getByRole('timer');
    expect(timerChips(timer)).toEqual(['19 kun', '08:59:00']);
    expect(timerBoxes(timer)).toEqual([
      ['19', 'kun'],
      ['08', 'soat'],
      ['59', 'daqiqa'],
      ['00', 'soniya'],
    ]);
    expect(timer).toHaveAttribute('aria-label', 'Aksiya tugashiga 19 kun 8 soat 59 daqiqa qoldi');
    expect(within(autumn).getByRole('link', { name: '8 ta mahsulotni koʻrish' })).toHaveAttribute(
      'href',
      '/uz/promotions?promotion=1#promo-products',
    );

    // Taymeri o'chirilgan aksiya — tugash sanasi va vaqti; bir oyda — «2–15-dekabr»
    const second = promoCard('Qishki savdo');
    expect(within(second).getByText('Faol · 2–15-dekabr')).toBeInTheDocument();
    expect(within(second).getByText('−30%')).toBeInTheDocument();
    expect(within(second).queryByRole('timer')).toBeNull();
    expect(within(second).getByText('15-dekabr, 23:59 gacha')).toBeInTheDocument();
    // API tartibi: birinchisi (eng tez tugaydigani) — to'q karta
    expect(second.className).toContain('bg-brand');
    expect(autumn.className).not.toContain('bg-brand');
  });

  it('TC6: kartadagi taymer — mahsulot sahifasidagi `ProductTimer` bilan bir paytda bir xil, soniyagacha', async () => {
    // Soniya chegarasida emas: daqiqa yaxlitlansa ham, soniya ham bir xil bo'lishi kerak
    vi.useFakeTimers({ now: NOW + 12_345, toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    await renderPromotions();
    const product = render(
      <I18nProvider locale="uz" messages={getMessages('uz')}>
        <ProductTimer endsAt={promotion().endsAt} serverNow={Date.now()} name="Kuzgi aksiya" />
      </I18nProvider>,
    );
    const cardTimer = () => within(promoCard('Kuzgi aksiya')).getByRole('timer');
    const productTimer = () => within(product.container).getByRole('timer');

    expect(timerChips(productTimer())).toEqual(['19 kun', '08:58:48']);
    expect(timerChips(cardTimer())).toEqual(timerChips(productTimer()));
    expect(cardTimer().getAttribute('aria-label')).toBe(productTimer().getAttribute('aria-label'));
    expect(timerBoxes(cardTimer()).map(([value]) => value)).toEqual(['19', '08', '58', '48']);

    // Keyingi soniya chegarasida ikkalasi birga o'zgaradi
    act(() => vi.advanceTimersByTime(655));
    expect(timerChips(productTimer())).toEqual(['19 kun', '08:58:47']);
    expect(timerChips(cardTimer())).toEqual(['19 kun', '08:58:47']);
    expect(timerBoxes(cardTimer()).at(-1)).toEqual(['47', 'soniya']);
  });

  it('TC2: «Kuzgi aksiya» filtri — faqat shu aksiya mahsulotlari', async () => {
    await renderPromotions({ promotion: '1' });
    expect(screen.getByRole('status')).toHaveTextContent('8 ta mahsulot');
    expect(cardNames()).toEqual([1, 2, 4, 5, 6, 7, 8, 9].map((id) => `Mahsulot ${id}`));
    expect(productRequests().every((params) => params.get('promotion') === '1')).toBe(true);
    const [all, first, second] = chips();
    expect(all).not.toHaveAttribute('aria-current');
    expect(all).toHaveAttribute('href', '/uz/promotions');
    expect(first).toHaveTextContent('Qishki savdo6');
    expect(first).toHaveAttribute('href', '/uz/promotions?promotion=4');
    expect(second).toHaveTextContent('Kuzgi aksiya8');
    expect(second).toHaveAttribute('aria-current', 'page');
    // Bu yerda «Yana yuklash» yo'q — hammasi bir sahifada
    expect(screen.queryByRole('button', { name: /Yana yuklash/ })).toBeNull();
  });

  it('filtr va saralash birga: chiplar saralashni saqlaydi, saralash ro‘yxatida «Ommabop» yo‘q', async () => {
    await renderPromotions({ promotion: '1', sort: 'cheap' });
    expect(productRequests().every((params) => params.get('sort') === 'cheap')).toBe(true);
    expect(chips()[0]).toHaveAttribute('href', '/uz/promotions?sort=cheap');
    expect(chips()[1]).toHaveAttribute('href', '/uz/promotions?promotion=4&sort=cheap');
    expect(cardNames()[0]).toBe('Mahsulot 1');
    const [select] = screen.getAllByRole('combobox');
    expect(select).toHaveValue('cheap');
    const options = within(select as HTMLElement)
      .getAllByRole('option')
      .map((option) => (option as HTMLOptionElement).value);
    expect(options).toEqual(['discount', 'cheap', 'expensive', 'new']);
  });

  it("katalog saralashi (`?sort=popular`) bu sahifada yo'q — chegirma bo'yicha; narx kabi filtrlar tashlanadi", async () => {
    await renderPromotions({ sort: 'popular', priceFrom: '200000', inStock: '1' });
    for (const params of productRequests()) {
      expect(params.get('sort')).toBe('discount');
      expect(params.has('priceFrom')).toBe(false);
    }
    // `inStock` — faqat «avval mavjudlar» tartibi uchun (katalog yuklovchisi); jami — hamma aksiyadagilar
    expect(screen.getByRole('status')).toHaveTextContent('14 ta mahsulot');
  });

  it('C: mahsulot ikki aksiyada — ro‘yxatda bir marta, katta chegirma bilan', async () => {
    const view = await renderPromotions();
    const names = cardNames();
    expect(names.filter((name) => name === 'Mahsulot 3')).toHaveLength(1);
    expect(new Set(names).size).toBe(names.length);
    const card = cards().find((item) => within(item).queryByText('Mahsulot 3'));
    // TC5: kartochkadagi foiz va narx — API (mahsulot sahifasi ham shu ma'lumotdan): 130 000 → 91 000
    expect(within(card as HTMLElement).getByText('−30%')).toBeInTheDocument();
    expect(plain(card?.textContent)).toContain('91 000 soʻm');
    expect(plain(card?.textContent)).toContain('Eski narx: 130 000');
    view.unmount();

    // Kichik chegirmali aksiyada u yo'q: chiplar yig'indisi = «Hammasi»
    await renderPromotions({ promotion: '1' });
    expect(cardNames()).not.toContain('Mahsulot 3');
  });

  it('«Yana yuklash» — katalogdagi bilan bir xil, aksiya so‘rovi saqlanadi', async () => {
    vi.useRealTimers();
    vi.useFakeTimers({ now: NOW, toFake: ['Date'], shouldAdvanceTime: true });
    await renderPromotions();
    fetchMock.mockClear();
    fireEvent.click(screen.getByRole('button', { name: /Yana yuklash/ }));
    await waitFor(() => expect(cards()).toHaveLength(14));
    const [request] = productRequests();
    expect(request?.get('onSale')).toBe('true');
    expect(request?.get('sort')).toBe('discount');
    expect(screen.queryByRole('button', { name: /Yana yuklash/ })).toBeNull();
  });

  it('TC3: admin aksiyani o‘chirdi — sahifada yo‘q; eski havola — xabar va hamma aksiyalar', async () => {
    setPromotions([promotion()], UPCOMING);
    await renderPromotions({ promotion: '4' });
    expect(screen.queryByRole('heading', { name: 'Qishki savdo' })).toBeNull();
    expect(screen.getByText('Bu aksiya tugagan. Hozirgi barcha aksiyalar koʻrsatilmoqda.')).toBeInTheDocument();
    expect(screen.getByText('1 ta faol aksiya · 8 ta mahsulot chegirmada')).toBeInTheDocument();
    expect(chips().map((chip) => chip.textContent)).toEqual(['Hammasi8', 'Kuzgi aksiya8']);
    expect(chips()[0]).toHaveAttribute('aria-current', 'page');
    expect(productRequests().every((params) => !params.has('promotion'))).toBe(true);
  });

  it('TC3: muddati o‘tgan aksiya (API ~30 s hali «faol» qaytaradi) — ko‘rsatilmaydi; API qayta hisoblagach sahifa yangilanadi', async () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    setPromotions([winter({ endsAt: iso(-5_000) }), promotion()], UPCOMING);
    // «Kuzgi aksiya» filtri: ro'yxatda tugagan aksiya mahsuloti yo'q — yangilanishni faqat sahifaning o'zi qo'yadi
    await renderPromotions({ promotion: '1' });
    expect(screen.queryByRole('heading', { name: 'Qishki savdo' })).toBeNull();
    expect(screen.getByText('1 ta faol aksiya · 8 ta mahsulot chegirmada')).toBeInTheDocument();
    expect(chips()).toHaveLength(2);
    // Bu oraliqda API tugagan aksiya mahsulotlarini hali `onSale` qaytaradi («Hammasi» ro'yxati yig'indidan ko'p):
    // tugashidan 35 s keyin (dvigatel qayta hisoblagach) sahifa yangilanadi — +1 s dagi yangilanishdan keyin ham
    act(() => vi.advanceTimersByTime(29_999));
    expect(navigation.refresh).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(navigation.refresh).toHaveBeenCalledTimes(1);
  });

  it('havoladagi aksiya hali boshlanmagan — «… dan boshlanadi» xabari; faol aksiya yo‘q bo‘lsa — xabarsiz', async () => {
    const view = await renderPromotions({ promotion: '2' });
    expect(
      screen.getByText('«Krossovka haftaligi» 10-dekabrdan boshlanadi. Hozircha barcha faol aksiyalar koʻrsatilmoqda.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/aksiya tugagan/)).toBeNull();
    expect(chips()[0]).toHaveAttribute('aria-current', 'page');
    expect(productRequests().every((params) => !params.has('promotion'))).toBe(true);
    view.unmount();

    setPromotions([], UPCOMING);
    await renderPromotions({ promotion: '9' });
    expect(screen.getByRole('heading', { name: 'Hozir faol aksiya yoʻq' })).toBeInTheDocument();
    expect(screen.queryByText(/aksiya tugagan|Hozircha barcha/)).toBeNull();
  });

  it('och karta: taymersiz muddat oq yorliqda (kontrast), to‘q kartada fokus oq; keng chegirma desktopda kichikroq', async () => {
    setPromotions([promotion(), winter({ badge: '−50 000 soʻm' })], []);
    await renderPromotions();
    const light = promoCard('Qishki savdo');
    expect(light.className).toContain('bg-promo-soft');
    // text-sale bevosita bg-promo-soft da 4.31:1 — oq fonda 5.09:1
    expect(within(light).getByText('15-dekabr, 23:59 gacha').className).toMatch(/\bbg-white\b.*\btext-sale\b/);
    expect(within(light).getByText('−50 000 soʻm').className).toContain('md:text-[40px]');
    const dark = promoCard('Kuzgi aksiya');
    expect(dark.className).toContain('[&_:focus-visible]:outline-white');
    expect(within(dark).getByText('−20%').className).toContain('md:text-[64px]');
  });

  it('TC4: rejalashtirilgan aksiya — «Tez orada» blokida sanasi bilan; Telegram obunasi', async () => {
    await renderPromotions();
    const block = screen.getByRole('region', { name: 'Tez orada' });
    const items = within(block).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    // 9-dekabr 19:00 UTC = 10-dekabr 00:00 Toshkent
    expect(within(items[0] as HTMLElement).getByRole('heading', { level: 3 })).toHaveTextContent('Krossovka haftaligi');
    expect(plain(items[0]?.textContent)).toContain('−50 000 soʻm');
    expect(within(items[0] as HTMLElement).getByText('10-dekabrdan boshlanadi')).toBeInTheDocument();
    expect(within(items[1] as HTMLElement).getByText('20-dekabrdan boshlanadi')).toBeInTheDocument();
    const telegram = within(block).getByRole('link', { name: /Telegram kanal/ });
    expect(telegram).toHaveAttribute('href', 'https://t.me/nafis_uz');
    expect(telegram).toHaveAttribute('target', '_blank');
    expect(telegram).toHaveAttribute('rel', 'noopener noreferrer');
    // Rejalashtirilgani filtrda va sonda yo'q
    expect(chips().map((chip) => chip.textContent)).not.toContain('Krossovka haftaligi');
  });

  it("«Tez orada» bo'sh — blok chiqmaydi; sozlamalar olinmasa — Telegram qatori yo'q", async () => {
    setPromotions([promotion()], []);
    const view = await renderPromotions();
    expect(screen.queryByRole('region', { name: 'Tez orada' })).toBeNull();
    view.unmount();

    setPromotions([promotion()], UPCOMING);
    api.config = 500;
    await renderPromotions();
    expect(screen.getByRole('region', { name: 'Tez orada' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Telegram/ })).toBeNull();
  });

  it("C: faol aksiya yo'q — bo'sh holat va katalogga havola, mahsulot so'ralmaydi", async () => {
    setPromotions([], UPCOMING);
    await renderPromotions({ promotion: '1' });
    expect(screen.getByRole('heading', { name: 'Hozir faol aksiya yoʻq' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Katalogga oʻtish' })).toHaveAttribute('href', '/uz/catalog');
    expect(screen.queryByRole('navigation', { name: 'Aksiya boʻyicha filtr' })).toBeNull();
    expect(screen.queryByText(/faol aksiya ·/)).toBeNull();
    expect(productRequests()).toHaveLength(0);
    // Rejalashtirilganlar baribir ko'rinadi
    expect(screen.getByRole('region', { name: 'Tez orada' })).toBeInTheDocument();
  });

  it('C: sahifa ochiq turganda aksiya tugasa — taymer yo‘qoladi, sahifa serverdan yangilanadi (narx oddiyga)', async () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    setPromotions([winter({ endsAt: iso(2 * MINUTE + 30_000), showTimer: true }), promotion()], []);
    await renderPromotions();
    const card = promoCard('Qishki savdo');
    // Bir kundan kam — kun chipi va qutisi yo'q
    expect(timerChips(within(card).getByRole('timer'))).toEqual(['00:02:30']);
    expect(timerBoxes(within(card).getByRole('timer')).map(([value]) => value)).toEqual(['00', '02', '30']);
    act(() => vi.advanceTimersByTime(1_000));
    expect(timerChips(within(promoCard('Qishki savdo')).getByRole('timer'))).toEqual(['00:02:29']);

    act(() => vi.advanceTimersByTime(2 * MINUTE + 29_000));
    expect(within(promoCard('Qishki savdo')).queryByRole('timer')).toBeNull();
    expect(navigation.refresh).not.toHaveBeenCalled();
    // +1 s — server tugagan aksiyani ko'rsatmaydi; +35 s — API ning 30 soniyalik tekshiruvidan keyin
    act(() => vi.advanceTimersByTime(1_000));
    expect(navigation.refresh).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(34_000));
    expect(navigation.refresh).toHaveBeenCalledTimes(2);
  });

  it('rejalashtirilgan aksiya boshlanganda sahifa yangilanadi — u faollar qatoriga o‘tadi', async () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    setPromotions([promotion()], [upcoming(2, 'Krossovka haftaligi', '−50 000 soʻm', iso(5 * MINUTE))]);
    await renderPromotions();
    act(() => vi.advanceTimersByTime(5 * MINUTE));
    expect(navigation.refresh).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1_000));
    expect(navigation.refresh).toHaveBeenCalledTimes(1);
  });

  it('S: filtr chiplari ≥ 44 px bosish maydoni; mobilda chiplar va kartalar suriladi', async () => {
    await renderPromotions();
    for (const chip of chips()) {
      // `hit-area` ::after padding qutisidan hisoblanadi: 1 px chegara `--hit-border` da — 36 px chip → 44 px
      expect(chip.className).toContain('hit-area');
      expect(chip.className).toContain('[--hit-border:1px]');
      expect(chip.className).toContain('h-9');
    }
    // Uzun nom (120 belgigacha) chipdan chiqmaydi: qisqartiriladi, to'liqi `title` da
    expect(chips()[1]).toHaveAttribute('title', 'Qishki savdo');
    expect(within(chips()[1] as HTMLElement).getByText('Qishki savdo').className).toContain('truncate');
    const chipRow = chips()[0]?.closest('ul');
    expect(chipRow?.className).toContain('overflow-x-auto');
    expect(chipRow?.className).toContain('relative');
    const cardRow = promoCard('Kuzgi aksiya').closest('ul');
    expect(cardRow?.className).toContain('overflow-x-auto');
    expect(cardRow?.className).toContain('snap-x');
    // Mahsulotlar — mobilda 2 ustun (katalog to'ri)
    expect(cards()[0]?.closest('ul')?.className).toContain('grid-cols-2');
  });

  it('bitta aksiya — karta qatori surilmaydi, to‘liq kenglikda', async () => {
    setPromotions([promotion()], []);
    await renderPromotions();
    const row = promoCard('Kuzgi aksiya').closest('ul');
    expect(row?.className).not.toContain('overflow-x-auto');
    expect(promoCard('Kuzgi aksiya').className).toContain('bg-brand');
  });

  it('ru: sarlavha, son, chiplar, «Скоро» va sana rus tilida', async () => {
    await renderPromotions({}, 'ru');
    expect(screen.getByRole('heading', { level: 1, name: 'Акции' })).toBeInTheDocument();
    expect(screen.getByText('2 активные акции · 14 товаров со скидкой')).toBeInTheDocument();
    expect(chips()[0]).toHaveTextContent('Все14');
    expect(chips()[0]).toHaveAttribute('href', '/ru/promotions');
    expect(within(promoCard('Kuzgi aksiya')).getByText('Идёт · 27 ноября – 27 декабря')).toBeInTheDocument();
    expect(within(promoCard('Qishki savdo')).getByText('до 15 декабря, 23:59')).toBeInTheDocument();
    const timer = within(promoCard('Kuzgi aksiya')).getByRole('timer');
    expect(timerChips(timer)).toEqual(['19 дней', '08:59:00']);
    expect(timerBoxes(timer).map(([, unit]) => unit)).toEqual(['дней', 'часов', 'минут', 'секунд']);
    expect(timer).toHaveTextContent('До конца');
    expect(within(promoCard('Kuzgi aksiya')).getByRole('link', { name: 'Смотреть 8 товаров' })).toHaveAttribute(
      'href',
      '/ru/promotions?promotion=1#promo-products',
    );
    const block = screen.getByRole('region', { name: 'Скоро' });
    expect(within(block).getByText('Начнётся 10 декабря')).toBeInTheDocument();
    expect(productRequests().every((params) => params.get('lang') === 'ru')).toBe(true);
  });

  it("aksiyalar olinmasa — xato chegara ichida (skeleton bilan oqim, klientda error.tsx); noto'g'ri til — 404", async () => {
    api.promotions = 500;
    // Sahifa (qobiq) yiqilmaydi — FE-01 TC6: oq yoki bo'sh 500 sahifa emas
    const boundary = (await page()) as ReactElement<{ stream?: boolean; children: ReactNode }>;
    expect(boundary.props.stream).toBe(true);
    await expect(boundary.props.children).rejects.toThrow();
    await expect(page({}, 'en' as Locale)).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('metadata: sarlavha, tavsif va kanonik havola filtrsiz', async () => {
    const meta = await generateMetadata({ params: Promise.resolve({ locale: 'uz' }) });
    expect(meta.title).toBe('Aksiyalar');
    expect(meta.description).toContain('aksiyalari');
    expect(String(meta.alternates?.canonical)).toMatch(/\/uz\/promotions$/);
  });
});
