import { render, screen, within } from '@testing-library/react';
import { cloneElement, createElement, Fragment, isValidElement, type ReactElement, type ReactNode } from 'react';
import SiteNotFound from '@/app/[locale]/(site)/not-found';
import { getMessages, getT } from '@/i18n';
import type { Locale } from '@/i18n/config';
import { I18nProvider } from '@/i18n/provider';
import type { ProductCardData } from '@/lib/api/types';
import { NOT_FOUND_PRODUCTS, NotFoundPromotions, pickSaleProducts } from './NotFoundPromotions';
import { NotFoundContent, NotFoundView } from './NotFoundView';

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

/* ---------- API ---------- */

const FUTURE = '2099-01-01T00:00:00.000Z';
const PAST = '2020-01-01T00:00:00.000Z';

const product = (id: number, overrides: Partial<ProductCardData> = {}): ProductCardData => ({
  id,
  slug: `mahsulot-${id}`,
  name: `Mahsulot ${id}`,
  price: 239_000,
  salePrice: 189_000,
  discountPercent: 20,
  saleEndsAt: FUTURE,
  availability: { code: 'IN_STOCK', label: 'Bor', canOrder: true, maxQuantity: 10 },
  isNew: false,
  isHit: false,
  image: null,
  category: null,
  ...overrides,
});

const api = vi.hoisted(() => ({ products: [] as unknown[], down: false }));
const fetchMock = vi.fn<typeof fetch>();
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

beforeEach(() => {
  request.header = null;
  request.cookie = undefined;
  api.down = false;
  api.products = [1, 2, 3, 4, 5].map((id) => product(id));
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (input) => {
    const url = new URL(String(input));
    if (api.down) return json({ statusCode: 503, message: 'down' }, 503);
    if (url.pathname === '/catalog/products') {
      return json({ items: api.products, total: api.products.length, page: 1, pageSize: 12 });
    }
    return new Response(null, { status: 404 });
  });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

/** Server komponentlari: async komponentlarni (aksiyalar) oldindan hal qiladi — home.spec dagidek */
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
  // Ichida async aksiyalar bloki bor (hook'siz, oddiy funksiya) — ochib chiqiladi
  if (type === NotFoundContent)
    return resolveTree(NotFoundContent(element.props as Parameters<typeof NotFoundContent>[0]));
  if (element.props.children === undefined) return element;
  return cloneElement(element, undefined, await resolveTree(element.props.children));
}

async function renderTree(node: ReactNode, locale: Locale) {
  const tree = await resolveTree(node);
  return render(
    <I18nProvider locale={locale} messages={getMessages(locale)}>
      {tree}
    </I18nProvider>,
  );
}

const productRequests = () =>
  fetchMock.mock.calls.map(([input]) => new URL(String(input))).filter((url) => url.pathname === '/catalog/products');

describe('404 — mazmuni', () => {
  it('sabab, qidiruv (/search?q=), katalog va bosh sahifa tugmalari', async () => {
    await renderTree(NotFoundContent({ locale: 'uz', t: getT('uz') }), 'uz');
    expect(screen.getByRole('heading', { level: 1, name: 'Bu sahifa topilmadi' })).toBeInTheDocument();
    expect(screen.getByText('404')).toBeInTheDocument();

    const search = screen.getByRole('search', { name: 'Mahsulot qidirish' });
    expect(search).toHaveAttribute('action', '/uz/search');
    expect(search).toHaveAttribute('method', 'get');
    const input = within(search).getByRole('combobox');
    expect(input).toHaveAttribute('name', 'q');
    expect(input).toBeRequired();
    expect(within(search).getByRole('button', { name: 'Qidirish' })).toHaveAttribute('type', 'submit');

    expect(screen.getByRole('link', { name: 'Katalogni koʻrish' })).toHaveAttribute('href', '/uz/catalog');
    expect(screen.getByRole('link', { name: 'Bosh sahifaga' })).toHaveAttribute('href', '/uz');
  });

  it('«Hozir aksiyada»: 4 ta mahsulot, eng katta chegirma (API sort=discount), «Barcha aksiyalar» havolasi', async () => {
    await renderTree(NotFoundContent({ locale: 'uz', t: getT('uz') }), 'uz');
    const query = productRequests()[0]?.searchParams;
    expect(query?.get('onSale')).toBe('true');
    expect(query?.get('sort')).toBe('discount');
    // Noma'lum manzillar (botlar) API'ni har safar urmasin — 60 s kesh
    const init = fetchMock.mock.calls.find(([input]) => String(input).includes('/catalog/products'))?.[1];
    expect(init).toMatchObject({ next: { revalidate: 60 } });

    const section = screen.getByRole('region', { name: 'Hozir aksiyada' });
    expect(within(section).getAllByRole('listitem')).toHaveLength(NOT_FOUND_PRODUCTS);
    expect(within(section).getByRole('link', { name: /Barcha aksiyalar/ })).toHaveAttribute('href', '/uz/promotions');
    expect(within(section).getByRole('link', { name: /Mahsulot 1/ })).toHaveAttribute(
      'href',
      expect.stringMatching(/^\/uz\//),
    );
  });

  it('aksiya tugagan va sotuvda yo‘q mahsulotlar chiqmaydi', () => {
    const items = [
      product(1, { saleEndsAt: PAST }),
      product(2, { salePrice: null, discountPercent: null }),
      product(3, { availability: { code: 'OUT_OF_STOCK', label: 'Tugagan', canOrder: false, maxQuantity: 0 } }),
      product(4),
      product(5, { saleEndsAt: null }),
    ];
    expect(pickSaleProducts(items).map((item) => item.id)).toEqual([4, 5]);
  });

  it('aksiyada hech narsa yo‘q yoki API ishlamasa — blok chiqmaydi, 404 baribir chiqadi', async () => {
    api.products = [];
    expect(await NotFoundPromotions({ locale: 'uz' })).toBeNull();

    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    api.down = true;
    expect(await NotFoundPromotions({ locale: 'uz' })).toBeNull();
    expect(log).toHaveBeenCalled();

    await renderTree(NotFoundContent({ locale: 'uz', t: getT('uz') }), 'uz');
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Hozir aksiyada' })).toBeNull();
    log.mockRestore();
  });
});

describe('404 — qaysi tilda', () => {
  it('sayt ichidagi notFound() (yashirilgan mahsulot, qoralama sahifa): /ru/… — ruscha', async () => {
    request.header = 'ru';
    await renderTree(await SiteNotFound(), 'ru');
    expect(screen.getByRole('heading', { level: 1, name: 'Страница не найдена' })).toBeInTheDocument();
    expect(screen.getByRole('search')).toHaveAttribute('action', '/ru/search');
    expect(screen.getByRole('region', { name: 'Сейчас по акции' })).toBeInTheDocument();
    expect(productRequests()[0]?.searchParams.get('lang')).toBe('ru');
  });

  it('til sarlavhasi yo‘q — eslab qolingan til, u ham yo‘q — o‘zbekcha', async () => {
    request.cookie = 'ru';
    expect(((await SiteNotFound()) as ReactElement<{ locale: Locale }>).props.locale).toBe('ru');
    request.cookie = 'en';
    expect(((await SiteNotFound()) as ReactElement<{ locale: Locale }>).props.locale).toBe('uz');
  });

  it('sayt qobig‘isiz 404 (global): logotip va til tanlagich bilan', async () => {
    await renderTree(NotFoundView({ locale: 'ru', t: getT('ru') }), 'ru');
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('main')).toContainElement(screen.getByRole('heading', { level: 1 }));
    expect(screen.getByRole('region', { name: 'Сейчас по акции' })).toBeInTheDocument();
  });
});
