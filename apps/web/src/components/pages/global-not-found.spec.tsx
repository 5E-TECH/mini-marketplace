import { render, screen, within } from '@testing-library/react';
import {
  Children,
  cloneElement,
  createElement,
  Fragment,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from 'react';
import LocaleNotFound from '@/app/[locale]/not-found';
import GlobalNotFound, { generateMetadata, viewport } from '@/app/global-not-found';
import { generateMetadata as layoutMetadata, viewport as layoutViewport } from '@/app/[locale]/layout';
import { AttributionCapture } from '@/components/layout/AttributionCapture';
import { SiteShell } from '@/components/layout/SiteShell';
import { MetaPixel } from '@/components/meta/MetaPixel';
import { getMessages, getT } from '@/i18n';
import { I18nProvider } from '@/i18n/provider';
import type { MenuCategory, PromotionsList, SiteConfig } from '@/lib/api/types';
import { resetMetaSentMemory } from '@/lib/meta/checkout';
import { NotFoundContent, NotFoundView } from './NotFoundView';

/*
 * Mos yo'li yo'q manzil (/uz/yoq-sahifa, /ru/…, /uz/en): s1-home-nav-03 — sayt qobig'i (Desktop404: kategoriyalar,
 * qidiruv, savat, footer, suzuvchi tugma), m1-01 — Meta Pixel PageView va uning server nusxasi (META-02 TC1).
 */

vi.mock('@/app/fonts', () => ({ inter: { variable: 'font-inter' }, manrope: { variable: 'font-manrope' } }));
vi.mock('next/image', () => ({
  default: ({ src, alt }: { src: string; alt: string }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} />
  ),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/ru/yoq-sahifa',
  useSearchParams: () => new URLSearchParams(),
}));

/** proxy qo'ygan til sarlavhasi va eslab qolingan til (cookie) */
const request = vi.hoisted(() => ({ header: null as string | null, cookie: undefined as string | undefined }));
vi.mock('next/headers', () => ({
  headers: async () => new Headers(request.header ? { 'x-nafis-locale': request.header } : {}),
  cookies: async () => ({ get: () => (request.cookie ? { value: request.cookie } : undefined) }),
}));

const PIXEL = '1234567890123';

const config: SiteConfig = {
  shop: {
    name: 'Nafis',
    phone: '+998712000000',
    telegram: 'nafis_uz',
    instagram: null,
    facebook: null,
    youtube: null,
    tiktok: null,
    address: 'Toshkent',
    workingHours: null,
  },
  announcement: null,
  footerPages: [{ slug: 'aloqa', title: 'Контакты' }],
  languages: { default: 'uz', available: ['uz', 'ru'] },
  delivery: { tashkentCity: null, tashkentRegion: null, otherRegions: null, freeFrom: null, pickupAddress: null },
  meta: { pixelId: PIXEL, domainVerification: null },
};

const categories: MenuCategory[] = [
  { slug: 'kiyim', name: 'Одежда', icon: null, showOnHome: true, count: 3, children: [] },
  { slug: 'sumkalar', name: 'Сумки', icon: null, showOnHome: true, count: 2, children: [] },
];

const promotions: PromotionsList = { active: [], upcoming: [], totals: { active: 0, products: 0 } };

const api = vi.hoisted(() => ({ configDown: false }));
const fetchMock = vi.fn<typeof fetch>();
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const fbq = vi.fn();

beforeEach(() => {
  request.header = null;
  request.cookie = undefined;
  api.configDown = false;
  resetMetaSentMemory();
  fbq.mockReset();
  window.fbq = fbq as unknown as typeof window.fbq;
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (input) => {
    const { pathname } = new URL(String(input));
    switch (pathname) {
      case '/site/config':
        return api.configDown ? json({ statusCode: 503, code: 'API_UNAVAILABLE', message: 'down' }, 503) : json(config);
      case '/catalog/categories':
        return json({ items: categories });
      case '/catalog/promotions':
        return json(promotions);
      case '/catalog/products':
        return json({ items: [], total: 0, page: 1, pageSize: 12 });
      case '/track/meta':
        return new Response(null, { status: 202 });
      default:
        return new Response(null, { status: 404 });
    }
  });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(window, 'fbq');
  window.nafisMeta = { pixelId: PIXEL };
});

type El = ReactElement<{ children?: ReactNode; locale?: string; lang?: string }>;

/** Server komponentlari (qobiq, Pixel, «Hozir aksiyada») oldindan hisoblanadi — jsdom'da RSC yo'q */
async function resolveTree(node: ReactNode): Promise<ReactNode> {
  if (Array.isArray(node)) {
    const items = await Promise.all(node.map(resolveTree));
    return items.map((item, index) => createElement(Fragment, { key: index }, item));
  }
  if (!isValidElement(node)) return node;
  const element = node as El;
  const { type } = element;
  if (typeof type === 'function' && type.constructor.name === 'AsyncFunction') {
    return resolveTree(await (type as (props: unknown) => Promise<ReactNode>)(element.props));
  }
  if (type === NotFoundContent)
    return resolveTree(NotFoundContent(element.props as Parameters<typeof NotFoundContent>[0]));
  if (type === NotFoundView) return resolveTree(NotFoundView(element.props as Parameters<typeof NotFoundView>[0]));
  if (element.props.children === undefined) return element;
  return cloneElement(element, undefined, await resolveTree(element.props.children));
}

/** `<html>` → `<body>` ning bolalari (jsdom'da `<html>` ni div ichiga chizib bo'lmaydi) */
async function renderPage() {
  const html = (await GlobalNotFound()) as El;
  const body = html.props.children as El;
  const children = Children.toArray(body.props.children) as El[];
  render(<>{await resolveTree(children)}</>);
  return { html, children };
}

const serverEvents = () =>
  fetchMock.mock.calls
    .filter(([input]) => String(input).endsWith('/track/meta'))
    .map(([, init]) => (JSON.parse(String(init?.body)) as { event: string }).event);

describe('global 404 (mos yo‘li yo‘q manzil)', () => {
  it('s1-home-nav-03: /ru/… — sayt sarlavhasi (kategoriyalar, qidiruv, savat), footer va 404 mazmuni ruscha', async () => {
    request.header = 'ru';
    const { html, children } = await renderPage();
    expect(html.type).toBe('html');
    expect(html.props.lang).toBe('ru');
    // Qobiq sayt sahifalaridagi bilan bir xil
    expect(children.map((child) => child.type)).toEqual([MetaPixel, expect.anything(), AttributionCapture]);
    const provider = children[1]!;
    const shell = Children.toArray(provider.props.children)[0] as El;
    expect(shell.type).toBe(SiteShell);
    expect((shell.props.children as El).type).toBe(NotFoundContent);

    const header = screen.getByRole('banner');
    const nav = within(header).getByRole('navigation', { name: 'Категории' });
    expect(within(nav).getByRole('link', { name: 'Одежда' })).toHaveAttribute('href', '/ru/catalog/kiyim');
    expect(within(header).getAllByRole('search')[0]).toHaveAttribute('action', '/ru/search');
    expect(within(header).getAllByRole('link', { name: 'Корзина' })[0]).toHaveAttribute('href', '/ru/cart');

    const footer = screen.getByRole('contentinfo');
    expect(within(footer).getAllByRole('link', { name: /71 200 00 00/ })[0]).toHaveAttribute(
      'href',
      'tel:+998712000000',
    );
    expect(screen.getByRole('main')).toContainElement(
      screen.getByRole('heading', { level: 1, name: 'Страница не найдена' }),
    );
    // 404 sahifasidagi qidiruv ham bor
    expect(screen.getByRole('search', { name: 'Поиск товаров' })).toHaveAttribute('action', '/ru/search');
  });

  it('m1-01: Meta Pixel yuklovchisi va bitta PageView — brauzerda ham, server nusxasi ham', async () => {
    request.header = 'ru';
    const { children } = await renderPage();
    expect((children[0] as El).props.locale).toBe('ru');
    expect(document.getElementById('meta-pixel')).not.toBeNull();
    expect(fbq.mock.calls.filter(([command]) => command === 'track').map(([, event]) => event)).toEqual(['PageView']);
    expect(serverEvents()).toEqual(['PageView']);
  });

  it('bot tekshiruvlari (/wp-login.php, /.env): qobiq, Pixel va «Hozir aksiyada» — 60 s keshdan, `no-store` yo‘q', async () => {
    await renderPage();
    const api = fetchMock.mock.calls.filter(([input]) => !String(input).endsWith('/track/meta'));
    expect(new Set(api.map(([input]) => new URL(String(input)).pathname))).toEqual(
      new Set(['/site/config', '/catalog/categories', '/catalog/promotions', '/catalog/products']),
    );
    for (const [, init] of api) {
      expect(init).toMatchObject({ next: { revalidate: 60 } });
      expect(init?.cache).toBeUndefined();
    }
  });

  it('viewport sayt sahifalaridagi bilan bir xil (safe area — viewportFit cover); sarlavha va noindex', async () => {
    expect(viewport).toEqual(layoutViewport);
    request.header = 'ru';
    expect(await generateMetadata()).toMatchObject({
      title: `Страница не найдена — ${getT('ru')('meta.siteName')}`,
      robots: { index: false, follow: true },
    });
  });

  it('layout metadata’si ham (sayt sahifasidagi 404 bilan bir xil): tavsif, ulashish rasmi, kanoniksiz', async () => {
    request.header = 'ru';
    const meta = await generateMetadata();
    const layout = await layoutMetadata({ params: Promise.resolve({ locale: 'ru' }) });
    expect(meta.description).toBe(getT('ru')('meta.description'));
    expect(meta.openGraph).toEqual(layout.openGraph);
    expect(meta.openGraph).toMatchObject({ siteName: 'Tarvuz market', locale: 'ru_RU' });
    expect(String(meta.metadataBase)).toBe(String(layout.metadataBase));
    expect(meta).not.toHaveProperty('alternates');
  });

  it('til sarlavhasi yo‘q (/foo.png) va eslab qolinmagan — o‘zbekcha', async () => {
    const { html } = await renderPage();
    expect(html.props.lang).toBe('uz');
    expect(screen.getByRole('heading', { level: 1, name: 'Bu sahifa topilmadi' })).toBeInTheDocument();
    expect(within(screen.getByRole('banner')).getAllByRole('link', { name: 'Savat' })[0]).toHaveAttribute(
      'href',
      '/uz/cart',
    );
  });

  it('sozlamalarni olib bo‘lmasa (API ishlamayapti) — 404 baribir chiqadi: logotip va til bilan', async () => {
    api.configDown = true;
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    request.header = 'uz';
    const { children } = await renderPage();
    const provider = children[1]!;
    expect((Children.toArray(provider.props.children)[0] as El).type).toBe(NotFoundView);
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Bu sahifa topilmadi' })).toBeInTheDocument();
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});

describe('yo‘q reklama buyurtma sahifasi (`[locale]/not-found`) — global 404 bilan bir xil', () => {
  /*
   * Hujjat so'rovini proxy global 404 ga yuboradi (sayt qobig'i bilan); sayt ichidagi o'tishda va proxy tekshira
   * olmaganda sahifaning `notFound()` i shu yerda chiziladi — manzil qanday ochilganidan qat'i nazar bitta ko'rinish.
   */
  it('sayt qobig‘i (kategoriyalar, qidiruv, savat, footer) va 404 mazmuni — ruscha', async () => {
    request.header = 'ru';
    const page = (await LocaleNotFound()) as El;
    expect(page.type).toBe(SiteShell);
    expect((page.props.children as El).type).toBe(NotFoundContent);
    render(
      <I18nProvider locale="ru" messages={getMessages('ru')}>
        {await resolveTree(page)}
      </I18nProvider>,
    );
    const header = screen.getByRole('banner');
    expect(within(header).getByRole('navigation', { name: 'Категории' })).toBeInTheDocument();
    expect(within(header).getAllByRole('link', { name: 'Корзина' })[0]).toHaveAttribute('href', '/ru/cart');
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
    expect(screen.getByRole('main')).toContainElement(
      screen.getByRole('heading', { level: 1, name: 'Страница не найдена' }),
    );
  });

  it('sozlamalarni olib bo‘lmasa — global 404 dagidek logotip va til bilan', async () => {
    api.configDown = true;
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    request.header = 'uz';
    expect(((await LocaleNotFound()) as El).type).toBe(NotFoundView);
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});
