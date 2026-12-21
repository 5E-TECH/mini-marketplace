import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { cloneElement, createElement, Fragment, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToString } from 'react-dom/server';
import ProductPage, { generateMetadata } from '@/app/[locale]/(site)/product/[slug]/page';
import { FeedbackLayer } from '@/components/feedback/FeedbackLayer';
import { resetToasts } from '@/components/feedback/toast';
import { resetRefreshOnExpiry } from '@/components/home/RefreshOnExpiry';
import { ProductRichText } from '@/components/product/ProductRichText';
import { hasRichContent } from '@/components/rich-text/RichText';
import { getMessages } from '@/i18n';
import type { Locale } from '@/i18n/config';
import { I18nProvider } from '@/i18n/provider';
import type { EditorDoc, EditorNode, ProductCardData, ProductDetail, ProductPhoto, SiteConfig } from '@/lib/api/types';
import { GALLERY_MAIN_SIZES } from '@/lib/product';
import { addToCart, CART_MAX_ITEMS, clearCart, getCart } from '@/lib/cart/store';
import { getViewed, VIEWED_STORAGE_KEY } from '@/lib/viewed/store';

const navigation = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => navigation,
  usePathname: () => '/uz/product/paxta-futbolka',
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
  permanentRedirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT 308 ${url}`);
  },
}));

/* ---------- API ma'lumotlari ---------- */

const NOW = Date.parse('2026-12-07T10:00:00.000Z');
const MINUTE = 60_000;
const iso = (offsetMs: number) => new Date(NOW + offsetMs).toISOString();
const plain = (value: string | null | undefined) => (value ?? '').replace(/[  ]/g, ' ');

const photo = (n: number): ProductPhoto => ({
  url: `http://media.test/p${n}/original.jpg`,
  width: 1200,
  height: 1300,
  sources: [
    { type: 'image/avif', srcset: `http://media.test/p${n}/w400.avif 400w, http://media.test/p${n}/w800.avif 800w` },
  ],
  alt: `Futbolka, ${n}-rasm`,
});

const text = (value: string, marks?: EditorNode['marks']): EditorNode => ({ type: 'text', text: value, marks });
const paragraph = (...content: EditorNode[]): EditorNode => ({ type: 'paragraph', content });
const doc = (...content: EditorNode[]): EditorDoc => ({ type: 'doc', content });

const NAME = 'Paxta futbolka oversize, oq';

function detail(overrides: Partial<ProductDetail> = {}): ProductDetail {
  return {
    id: 7,
    slug: 'paxta-futbolka',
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
    brand: 'Nafis Basic',
    videoUrl: null,
    shortDescription: 'Yumshoq paxtali futbolka.',
    description: doc(paragraph(text('Kundalik kiyish uchun qulay futbolka.'))),
    deliveryTerms: { source: 'default', content: doc(paragraph(text('Toshkent boʻylab 1–2 kunda yetkazamiz.'))) },
    images: [photo(1), photo(2), photo(3)],
    attributes: [
      { name: 'Material', value: '100% paxta' },
      { name: 'Zichlik', value: '180 g/m²' },
    ],
    breadcrumbs: [
      { slug: 'kiyim', name: 'Kiyim' },
      { slug: 'futbolkalar', name: 'Futbolkalar' },
    ],
    promotion: null,
    seo: { title: `${NAME} — 189 000 soʻm`, description: 'Yumshoq paxtali futbolka.', ogImage: null },
    publishedAt: '2026-11-01T10:00:00.000Z',
    ...overrides,
  } as ProductDetail;
}

const card = (id: number, overrides: Partial<ProductCardData> = {}): ProductCardData => ({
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
  ...overrides,
});

const config: SiteConfig = {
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
  delivery: { tashkentCity: 30_000, tashkentRegion: 40_000, otherRegions: null, freeFrom: null, pickupAddress: null },
  meta: { pixelId: null, domainVerification: null },
};

/** Har test o'zgartiradi: slug → mahsulot (raqam — xato status) */
const api: {
  products: Record<string, ProductDetail | number>;
  similar: ProductCardData[] | number;
  /** `?lang=ru` dagi nom (tarjima bor). Yo'q bo'lsa API o'zbekcha nomni qaytaradi — mahsulot tarjimasiz (FE-14) */
  ruNames: Record<string, string>;
} = {
  products: {},
  similar: [],
  ruNames: {},
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const reply = (value: unknown) =>
  typeof value === 'number' ? json(value, { statusCode: value, code: 'NOT_FOUND', message: 'xato' }) : json(200, value);

const fetchMock = vi.fn<typeof fetch>();
const requests = (pathname: string) =>
  fetchMock.mock.calls
    .map(([input, init]) => ({ url: new URL(String(input)), init }))
    .filter(({ url }) => url.pathname === pathname);
const tracked = (pathname: string) =>
  requests(pathname).map(({ init }) => JSON.parse(String(init?.body)) as Record<string, unknown>);

/* ---------- Server sahifasini testda chizish (home.spec bilan bir xil usul) ---------- */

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

async function pageTree(slug = 'paxta-futbolka', locale: Locale = 'uz') {
  const tree = await resolveTree(await ProductPage(pageProps(slug, locale)));
  return (
    <I18nProvider locale={locale} messages={getMessages(locale)}>
      {tree}
      {/* Ildiz layout'dagi bildirishnomalar qatlami (FE-13) */}
      <FeedbackLayer />
    </I18nProvider>
  );
}

async function renderProduct(product: ProductDetail = detail(), locale: Locale = 'uz') {
  api.products[product.slug] = product;
  return render(await pageTree(product.slug, locale));
}

const main = () => screen.getByRole('main');
const priceText = () =>
  plain(
    within(main())
      .getAllByText(/soʻm|сум/)[0]
      ?.closest('p')?.textContent,
  );
const gallery = () => screen.getByRole('region', { name: 'Mahsulot rasmlari' });
const counter = () =>
  within(gallery())
    .queryAllByText(/^\d+ \/ \d+$/)
    .map((element) => element.textContent);
const addButton = (name = 'Savatga qoʻshish') => screen.getByRole('button', { name });
const toasts = () => screen.getByRole('region', { name: 'Bildirishnomalar' });

/* ---------- Brauzer API'lari ---------- */

const scrollTo = vi.fn();
beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, writable: true, value: scrollTo });
  // jsdom'da <dialog> modal rejimi yo'q
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.setAttribute('open', '');
    },
  });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    },
  });
});
afterAll(() => {
  delete (HTMLElement.prototype as Partial<HTMLElement>).scrollTo;
  delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>).showModal;
  delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>).close;
});

beforeEach(() => {
  api.products = {};
  api.similar = [card(7), card(11), card(12)];
  api.ruNames = {};
  scrollTo.mockClear();
  navigation.refresh.mockClear();
  resetRefreshOnExpiry();
  resetToasts();
  clearCart();
  sessionStorage.clear();
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (input) => {
    const url = new URL(String(input));
    if (url.pathname === '/site/config') return reply(config);
    const similar = /^\/catalog\/products\/([^/]+)\/similar$/.exec(url.pathname);
    if (similar) return reply(typeof api.similar === 'number' ? api.similar : { items: api.similar });
    const one = /^\/catalog\/products\/([^/]+)$/.exec(url.pathname);
    if (one) {
      const slug = decodeURIComponent(one[1] ?? '');
      const found = api.products[slug] ?? 404;
      const ruName = url.searchParams.get('lang') === 'ru' ? api.ruNames[slug] : undefined;
      return reply(typeof found === 'object' && ruName ? { ...found, name: ruName } : found);
    }
    if (url.pathname.startsWith('/track/')) return new Response(null, { status: 202 });
    return reply(404);
  });
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  vi.stubEnv('NEXT_PUBLIC_API_URL', 'http://api.test');
  vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://nafis.uz');
  vi.stubGlobal('fetch', fetchMock);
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
});

/* ---------- Testlar ---------- */

describe('Mahsulot sahifasi: SSR va SEO', () => {
  it('TC1: sahifa manbasida nom, narx, tavsif, telefon va Telegram bor (JS siz ham)', async () => {
    api.products['paxta-futbolka'] = detail();
    const html = plain(renderToString(await pageTree()));
    expect(html).toContain(`<h1`);
    expect(html).toContain(NAME);
    expect(html).toContain('189 000 soʻm');
    expect(html).toContain('Kundalik kiyish uchun qulay futbolka.');
    expect(html).toContain('href="tel:+998901234567"');
    expect(html).toContain('href="https://t.me/nafis_uz?text=');
    // Mahsulot so'rovi bitta, kesh yo'q (narx va qoldiq har doim yangi). Qolgan ikkitasi — ikkala tildagi nom
    // (tarjima bormi — hreflang, FE-14), Next keshi bilan
    const [own, ...probes] = requests('/catalog/products/paxta-futbolka');
    expect(own?.url.searchParams.get('lang')).toBe('uz');
    expect(own?.init?.cache).toBe('no-store');
    expect(probes.map((probe) => probe.url.searchParams.get('lang')).sort()).toEqual(['ru', 'uz']);
    for (const probe of probes) expect(probe.init).toMatchObject({ next: { revalidate: 300 } });
  });

  it('JS siz: keyingi slaydlar va tavsif rasmlari <noscript> ichida (JS bilan LCP dan keyin yuklanadi)', async () => {
    api.products['paxta-futbolka'] = detail({
      description: doc({ type: 'image', attrs: { src: 'http://media.test/m.jpg', alt: 'Mato' } }),
    });
    const html = renderToString(await pageTree());
    const noscripts = [...html.matchAll(/<noscript>([\s\S]*?)<\/noscript>/g)].map((match) => match[1] ?? '');
    // Birinchi rasm oddiy (LCP), 2- va 3-slayd, kichik rasmlar hamda tavsif rasmi — faqat <noscript> da
    const slides = noscripts.filter((block) => block.includes(`sizes="${GALLERY_MAIN_SIZES}"`));
    expect(slides.map((block) => /p(\d)\/w800\.avif/.exec(block)?.[1])).toEqual(['2', '3']);
    expect(html).toContain('p1/w800.avif');
    expect(noscripts.filter((block) => block.includes('sizes="96px"'))).toHaveLength(3);
    expect(noscripts.some((block) => block.includes('src="http://media.test/m.jpg"'))).toBe(true);
    expect(html.replace(/<noscript>[\s\S]*?<\/noscript>/g, '')).not.toContain('http://media.test/m.jpg');
  });

  it('SEO: sarlavha, tavsif, kanonik/hreflang va og:image', async () => {
    api.ruNames['paxta-futbolka'] = 'Хлопковая футболка';
    api.products['paxta-futbolka'] = detail({
      seo: {
        title: 'Futbolka — Tarvuz market',
        description: 'SEO tavsif',
        ogImage: { url: 'http://media.test/og.jpg', width: 1200, height: 630 },
      },
    });
    const meta = await generateMetadata({ params: Promise.resolve({ locale: 'uz', slug: 'paxta-futbolka' }) });
    expect(meta.title).toBe('Futbolka — Tarvuz market');
    expect(meta.description).toBe('SEO tavsif');
    expect(meta.alternates).toMatchObject({
      // To'liq manzil — layout'dagi `metadataBase` bilan
      canonical: '/uz/product/paxta-futbolka',
      languages: { ru: '/ru/product/paxta-futbolka' },
    });
    expect(meta.openGraph).toMatchObject({
      url: '/uz/product/paxta-futbolka',
      images: [{ url: 'http://media.test/og.jpg', width: 1200, height: 630, alt: NAME }],
    });
    // SEO va qisqa tavsif yo'q — nom va sayt tavsifi
    api.products['tavsifsiz'] = detail({
      slug: 'tavsifsiz',
      shortDescription: null,
      seo: { title: NAME, description: null, ogImage: null },
    });
    const bare = await generateMetadata({ params: Promise.resolve({ locale: 'uz', slug: 'tavsifsiz' }) });
    expect(bare.description).toBe(
      `${NAME}. Sifatli mahsulotlar — toʻgʻridan-toʻgʻri sotuvchidan. Toshkent va viloyatlarga yetkazib berish. Koʻrib, keyin toʻlaysiz.`,
    );
    // Rasm og:image sifatida (alohida og rasm hali tayyor bo'lmasa)
    expect(bare.openGraph).toMatchObject({
      images: [{ url: 'http://media.test/p1/original.jpg', width: 1200, height: 1300 }],
    });
    // Yo'q mahsulot — sahifa 404: «topilmadi» sarlavhasi, bosh sahifaning kanonik/hreflang'i meros qolmaydi (FE-14)
    expect(await generateMetadata({ params: Promise.resolve({ locale: 'uz', slug: 'yoq' }) })).toEqual({
      title: 'Bu sahifa topilmadi',
      alternates: {},
    });
  });

  it('schema.org Product: narx, valyuta, mavjudlik', async () => {
    await renderProduct(
      detail({ availability: { code: 'LOW_STOCK', label: 'Kam qoldi', canOrder: true, maxQuantity: 2 } }),
    );
    const script = document.querySelector('script[type="application/ld+json"]');
    const data = JSON.parse(script?.textContent ?? '{}') as Record<string, unknown>;
    expect(data).toMatchObject({
      '@type': 'Product',
      name: NAME,
      sku: 'NF-1001',
      offers: {
        '@type': 'Offer',
        price: 189_000,
        priceCurrency: 'UZS',
        availability: 'https://schema.org/LimitedAvailability',
        url: 'https://nafis.uz/uz/product/paxta-futbolka',
      },
    });
  });

  it('JSON-LD ichida </script> matni sahifani buzmaydi', async () => {
    await renderProduct(detail({ name: 'Futbolka </script><script>alert(1)</script>' }));
    const scripts = document.querySelectorAll('script[type="application/ld+json"]');
    expect(scripts).toHaveLength(1);
    expect(scripts[0]?.innerHTML).not.toContain('</script>');
  });

  it('TC9: eski slug — yangi manzilga 308, utm va fbclid saqlanadi', async () => {
    // API eski slug bo'yicha (301 dan keyin) yangi slugli mahsulotni qaytaradi
    api.products['eski-futbolka'] = detail({ slug: 'paxta-futbolka' });
    await expect(
      ProductPage(pageProps('eski-futbolka', 'uz', { utm_source: 'ig', utm_campaign: 'kuz', fbclid: 'abc' })),
    ).rejects.toThrow('NEXT_REDIRECT 308 /uz/product/paxta-futbolka?utm_source=ig&utm_campaign=kuz&fbclid=abc');
    api.products['staraya'] = detail({ slug: 'paxta-futbolka' });
    await expect(ProductPage(pageProps('staraya', 'ru'))).rejects.toThrow(
      'NEXT_REDIRECT 308 /ru/product/paxta-futbolka',
    );
  });

  it('C: yashirilgan yoki yo‘q mahsulot — 404 sahifasi (notFound)', async () => {
    // API yashirilgan, qoralama va o'chirilgan mahsulotga 404 beradi
    await expect(ProductPage(pageProps('yashirin-mahsulot'))).rejects.toThrow('NEXT_NOT_FOUND');
    await expect(ProductPage(pageProps('x', 'en' as Locale))).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('API xatosi (500) — 404 emas, xato sahifasi', async () => {
    api.products['paxta-futbolka'] = 500;
    await expect(ProductPage(pageProps('paxta-futbolka'))).rejects.toThrow();
    await expect(ProductPage(pageProps('paxta-futbolka'))).rejects.not.toThrow('NEXT_NOT_FOUND');
  });
});

describe('Mahsulot sahifasi: galereya', () => {
  it('TC2: 10 rasm va video — «1 / 11», kichik rasmlar, surilganda hisoblagich o‘zgaradi', async () => {
    const images = Array.from({ length: 10 }, (_, index) => photo(index + 1));
    await renderProduct(detail({ images, videoUrl: 'https://youtu.be/dQw4w9WgXcQ' }));
    expect(counter()).toEqual(['1 / 11']);
    const slides = within(gallery()).getAllByRole('group');
    expect(slides).toHaveLength(11);
    // Birinchi rasm — LCP: darhol yuklanadi, qolganlari lazy
    const pictures = gallery().querySelectorAll<HTMLImageElement>('[aria-roledescription="slide"] img');
    expect(pictures[0]).toHaveAttribute('fetchpriority', 'high');
    expect(pictures[0]).not.toHaveAttribute('loading', 'lazy');
    expect(pictures[1]).toHaveAttribute('loading', 'lazy');
    expect(gallery().querySelector('source[type="image/avif"]')).toHaveAttribute(
      'srcset',
      expect.stringContaining('w800.avif 800w'),
    );

    // Barmoq bilan 3-rasmga surildi
    const track = slides[0]!.parentElement!;
    Object.defineProperty(track, 'clientWidth', { configurable: true, value: 390 });
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callback(0);
      return 1;
    });
    track.scrollLeft = 780;
    fireEvent.scroll(track);
    expect(counter()).toEqual(['3 / 11']);
    expect(screen.getByRole('button', { name: 'Rasm 3' })).toHaveAttribute('aria-current', 'true');

    // Kichik rasm bosilsa — o'sha rasmga o'tadi (galereya ichida, sahifa emas)
    fireEvent.click(screen.getByRole('button', { name: 'Rasm 5' }));
    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ left: 4 * 390 }));
    expect(counter()).toEqual(['5 / 11']);

    // Video — oxirgi slayd: YouTube muqovasi, bosilganda pleyer
    const play = screen.getByRole('link', { name: `Videoni koʻrish: ${NAME}` });
    expect(play).toHaveAttribute('href', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    fireEvent.click(play);
    const player = within(gallery()).getByTitle(NAME);
    expect(player).toHaveAttribute(
      'src',
      expect.stringMatching(/^https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ\?autoplay=1/),
    );
    // Fokus yo'qolmaydi — pleyerga o'tadi
    expect(player).toHaveFocus();
  });

  it('LCP: birinchi rasm <head> da preload (AVIF, galereyadagi srcset/sizes bilan), kichik rasmlar — undan keyin', async () => {
    const complete = vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(false);
    await renderProduct();
    const link = document.head.querySelector<HTMLLinkElement>(
      'link[rel="preload"][as="image"][imagesrcset*="p1/w400.avif"]',
    );
    expect(link).not.toBeNull();
    expect(link).toHaveAttribute('fetchpriority', 'high');
    expect(link).toHaveAttribute('type', 'image/avif');
    expect(link).toHaveAttribute('imagesizes', GALLERY_MAIN_SIZES);
    expect(gallery().querySelector('source[type="image/avif"]')).toHaveAttribute('sizes', GALLERY_MAIN_SIZES);
    expect(document.head.querySelector('link[rel="preconnect"][href="http://media.test"]')).not.toBeNull();

    // Asosiy rasm yuklanguncha kichik rasmlar bo'sh (tarmoqni bo'lishmaydi)
    const thumb = screen.getByRole('button', { name: 'Rasm 2' });
    expect(thumb.querySelector('img')).toBeNull();
    complete.mockRestore();
    fireEvent.load(gallery().querySelector('[aria-roledescription="slide"] img')!);
    expect(thumb.querySelector('img')).not.toBeNull();
  });

  it('C: bitta rasm — hisoblagich ham, kichik rasmlar ham yo‘q', async () => {
    await renderProduct(detail({ images: [photo(1)] }));
    expect(counter()).toEqual([]);
    expect(within(gallery()).queryByRole('button', { name: /^Rasm \d+$/ })).not.toBeInTheDocument();
    expect(within(gallery()).getByRole('button', { name: 'Rasmni kattalashtirish' })).toBeInTheDocument();
    // Desktopda kichik rasmlar ustuni uchun chap joy ham yo'q — rasm non ushoqlari bilan bir chiziqda
    expect(gallery()).not.toHaveClass('md:pl-[94px]');
  });

  it('rasm yo‘q — joy tutuvchi, galereya buzilmaydi', async () => {
    await renderProduct(detail({ images: [], image: null }));
    expect(counter()).toEqual([]);
    expect(within(gallery()).getByRole('img', { name: NAME })).toBeInTheDocument();
  });

  it('TC2: rasm bosilsa — kattalashtirish oynasi; Esc bilan yopiladi, fokus qaytadi', async () => {
    await renderProduct();
    const trigger = screen.getByRole('button', { name: 'Rasmni kattalashtirish: 2 / 3' });
    fireEvent.click(trigger);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('open');
    expect(within(dialog).getByText('2 / 3')).toBeInTheDocument();
    expect(document.documentElement.style.overflow).toBe('hidden');

    const zoom = within(dialog).getByRole('button', { name: 'Kattalashtirish', pressed: false });
    fireEvent.click(zoom);
    expect(within(dialog).getByRole('button', { name: 'Kichiklashtirish', pressed: true })).toBeInTheDocument();

    act(() => (dialog as HTMLDialogElement).close());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.documentElement.style.overflow).toBe('');
    expect(trigger).toHaveFocus();
  });

  it('API o‘lchamsiz rasm: yuklanmasdan bosilsa — yuklangach kattalashadi (bosish yo‘qolmaydi)', async () => {
    const noSize = (n: number): ProductPhoto => ({ ...photo(n), width: null, height: null });
    await renderProduct(detail({ images: [noSize(1), noSize(2)] }));
    fireEvent.click(screen.getByRole('button', { name: 'Rasmni kattalashtirish: 1 / 2' }));
    const dialog = screen.getByRole('dialog');
    const slide = within(dialog).getByRole('group', { name: '1 / 2' });
    Object.defineProperty(slide, 'clientWidth', { configurable: true, value: 390 });
    Object.defineProperty(slide, 'clientHeight', { configurable: true, value: 700 });
    const button = within(slide).getByRole('button', { name: 'Kattalashtirish' });
    const img = slide.querySelector('img')!;

    // Rasm hali yuklanmagan (naturalWidth = 0) — o'lchamini bilmaymiz, kattalashish kutadi
    fireEvent.click(button);
    expect(within(dialog).getByRole('button', { name: 'Kichiklashtirish', pressed: true })).toBeInTheDocument();
    expect(button).not.toHaveClass('cursor-zoom-out');

    // Yuklandi (800×1000): 390×700 ga sig'gani 390×488 → ×2.5
    Object.defineProperty(img, 'naturalWidth', { configurable: true, value: 800 });
    Object.defineProperty(img, 'naturalHeight', { configurable: true, value: 1000 });
    fireEvent.load(img);
    expect(button).toHaveClass('cursor-zoom-out');
    expect(button).toHaveStyle({ width: '975px', height: '1219px' });

    // Kattaroq variant yuklansa ham o'lcham qayta hisoblanmaydi (surib turgan joy saqlanadi)
    Object.defineProperty(img, 'naturalWidth', { configurable: true, value: 1600 });
    Object.defineProperty(img, 'naturalHeight', { configurable: true, value: 2000 });
    fireEvent.load(img);
    expect(button).toHaveStyle({ width: '975px', height: '1219px' });

    // Yana bosilsa — asl holi
    fireEvent.click(button);
    expect(button).not.toHaveClass('cursor-zoom-out');
    expect(within(dialog).getByRole('button', { name: 'Kattalashtirish', pressed: false })).toBeInTheDocument();
  });

  it('yuklanmagan (xato bergan) rasm kattalashtirilmaydi — tugmalar faol emas, fokus joyida', async () => {
    await renderProduct(detail({ images: [{ ...photo(1), width: null, height: null }, photo(2)] }));
    fireEvent.click(screen.getByRole('button', { name: 'Rasmni kattalashtirish: 1 / 2' }));
    const dialog = screen.getByRole('dialog');
    const slide = within(dialog).getByRole('group', { name: '1 / 2' });
    const zoom = within(dialog).getByRole('button', { name: 'Kattalashtirish', pressed: false });
    zoom.focus();
    fireEvent.error(slide.querySelector('img')!);
    expect(zoom).toHaveAttribute('aria-disabled', 'true');
    expect(zoom).toHaveFocus();
    const image = within(slide).getByRole('button', { name: 'Kattalashtirish' });
    expect(image).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(zoom);
    fireEvent.click(image);
    expect(within(dialog).queryByRole('button', { name: 'Kichiklashtirish' })).not.toBeInTheDocument();
    expect(image).not.toHaveClass('cursor-zoom-out');
    // Boshqa rasm — o'z holicha
    const other = within(within(dialog).getByRole('group', { name: '2 / 2' })).getByRole('button');
    expect(other).not.toHaveAttribute('aria-disabled');
  });

  it('S: «Orqaga» kattalashtirish oynasini yopadi, sahifadan chiqmaydi (tarix yozuvi)', async () => {
    await renderProduct();
    const before = window.history.length;
    fireEvent.click(screen.getByRole('button', { name: 'Rasmni kattalashtirish: 2 / 3' }));
    expect(window.history.length).toBe(before + 1);
    const entry = window.history.state?.nafisLightbox;
    expect(entry).toEqual(expect.any(String));
    // Telefonning «Orqaga» tugmasi
    act(() => window.history.back());
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(window.history.state?.nafisLightbox).not.toBe(entry);
    expect(screen.getByRole('button', { name: 'Rasmni kattalashtirish: 2 / 3' })).toHaveFocus();

    // × — tarixdagi yozuv ham olib tashlanadi (history.back)
    fireEvent.click(screen.getByRole('button', { name: 'Rasmni kattalashtirish: 2 / 3' }));
    const second = window.history.state?.nafisLightbox;
    expect(second).toEqual(expect.any(String));
    expect(second).not.toBe(entry);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Yopish' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(window.history.state?.nafisLightbox).not.toBe(second);
  });

  it('galereya slaydlarida fokus chizig‘i ichkarida (scroll-konteyner kesmaydi)', async () => {
    await renderProduct(detail({ videoUrl: 'https://youtu.be/dQw4w9WgXcQ' }));
    expect(screen.getByRole('button', { name: 'Rasmni kattalashtirish: 1 / 4' })).toHaveClass(
      'relative',
      'focus-visible:outline-offset-[-3px]',
    );
    expect(screen.getByRole('link', { name: `Videoni koʻrish: ${NAME}` })).toHaveClass(
      'relative',
      'focus-visible:outline-offset-[-3px]',
    );
  });

  it('kattalashtirish oynasida boshqa rasmga o‘tib yopilsa — galereya va fokus o‘sha rasmda', async () => {
    await renderProduct();
    fireEvent.click(screen.getByRole('button', { name: 'Rasmni kattalashtirish: 1 / 3' }));
    const dialog = screen.getByRole('dialog');
    // Oynada barmoq bilan 3-rasmga surildi
    const track = within(dialog).getAllByRole('img')[0]!.closest('[class*="snap-x"]') as HTMLElement;
    Object.defineProperty(track, 'clientWidth', { configurable: true, value: 390 });
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callback(0);
      return 1;
    });
    track.scrollLeft = 780;
    fireEvent.scroll(track);
    expect(within(dialog).getByText('3 / 3')).toBeInTheDocument();
    act(() => (dialog as HTMLDialogElement).close());
    expect(counter()).toEqual(['3 / 3']);
    expect(screen.getByRole('button', { name: 'Rasmni kattalashtirish: 3 / 3' })).toHaveFocus();
  });
});

describe('Mahsulot sahifasi: narx va mavjudlik', () => {
  it('TC3: chegirma — eski narx chizilgan, foiz, aksiya nomi va taymer (maket: kun va soniyali chiplar)', async () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    await renderProduct(
      detail({
        salePrice: 151_000,
        discountPercent: 20,
        saleEndsAt: iso(2 * 24 * 60 * MINUTE),
        promotion: { id: 1, name: 'Kuzgi aksiya', endsAt: iso(2 * 24 * 60 * MINUTE), showTimer: true },
      }),
    );
    expect(priceText()).toContain('151 000 soʻm');
    expect(plain(main().querySelector('s')?.textContent)).toBe('Eski narx: 189 000 soʻm');
    expect(within(gallery()).getByText('−20%')).toBeInTheDocument();
    expect(screen.getByText('Kuzgi aksiya tugashiga')).toBeInTheDocument();
    const timer = screen.getByRole('timer');
    expect(timer).toHaveAccessibleName('Aksiya tugashiga 2 kun qoldi');
    expect(plain(timer.textContent)).toBe('2 kun00:00:00');
    // Har soniyada yangilanadi
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    expect(plain(timer.textContent)).toBe('1 kun23:59:59');
    // Ekran o'quvchi nomi daqiqagacha yuqoriga yaxlitlanadi (bosh sahifa taymeri bilan bir xil) — har soniya o'zgarmaydi
    expect(timer).toHaveAccessibleName('Aksiya tugashiga 2 kun qoldi');
  });

  it('aksiyasiz chegirma, bir kundan kam — «Aksiya tugashiga» va faqat vaqt chipi', async () => {
    await renderProduct(detail({ salePrice: 151_000, discountPercent: 20, saleEndsAt: iso(90 * MINUTE + 8_000) }));
    expect(screen.getByText('Aksiya tugashiga')).toBeInTheDocument();
    expect(plain(screen.getByRole('timer').textContent)).toBe('01:30:08');
  });

  it('TC3: aksiya tugaganda sahifa o‘zi yangilanadi', async () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    await renderProduct(
      detail({
        salePrice: 151_000,
        discountPercent: 20,
        saleEndsAt: iso(5 * MINUTE),
        promotion: { id: 1, name: 'Tezkor aksiya', endsAt: iso(5 * MINUTE), showTimer: true },
      }),
    );
    expect(navigation.refresh).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5 * MINUTE + 5_000);
    });
    expect(navigation.refresh).toHaveBeenCalled();
  });

  it('muddati o‘tgan chegirma — oddiy narx, taymer va foiz yo‘q', async () => {
    await renderProduct(detail({ salePrice: 151_000, discountPercent: 20, saleEndsAt: iso(-MINUTE) }));
    expect(priceText()).toBe('189 000 soʻm');
    expect(main().querySelector('s')).toBeNull();
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    expect(within(gallery()).queryByText('−20%')).not.toBeInTheDocument();
  });

  it('aksiya taymeri o‘chirilgan — taymer yo‘q, chegirma bor', async () => {
    await renderProduct(
      detail({
        salePrice: 151_000,
        discountPercent: 20,
        saleEndsAt: iso(60 * MINUTE),
        promotion: { id: 1, name: 'Kuzgi aksiya', endsAt: iso(60 * MINUTE), showTimer: false },
      }),
    );
    expect(priceText()).toContain('151 000 soʻm');
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
  });

  it('TC4: mavjud — «Mavjud — 15 dona», miqdor va «Savatga qo‘shish»', async () => {
    await renderProduct();
    expect(within(main()).getAllByText(/Mavjud — 15 dona/).length).toBeGreaterThan(0);
    expect(addButton()).toBeEnabled();
    expect(screen.getByRole('group', { name: 'Miqdor' })).toBeInTheDocument();
  });

  it('TC4: kam qoldi — «Kam qoldi — 2 dona»', async () => {
    await renderProduct(
      detail({ availability: { code: 'LOW_STOCK', label: 'Kam qoldi', canOrder: true, maxQuantity: 2 } }),
    );
    expect(within(main()).getAllByText(/Kam qoldi — 2 dona/).length).toBeGreaterThan(0);
    expect(addButton()).toBeEnabled();
  });

  it('TC4: buyurtma asosida — «Savatga qoʻshish» (boshqalardagidek) va izoh, son yo‘q', async () => {
    await renderProduct(
      detail({ availability: { code: 'MADE_TO_ORDER', label: 'Buyurtma asosida', canOrder: true, maxQuantity: 99 } }),
    );
    expect(within(main()).getAllByText('Buyurtma asosida').length).toBeGreaterThan(0);
    expect(addButton('Savatga qoʻshish')).toBeEnabled();
    // «Buyurtma berish» — bitta: tez buyurtma oynasini ochadigan tugma (savat tugmasi emas)
    const order = screen.getAllByRole('button', { name: 'Buyurtma berish' });
    expect(order).toHaveLength(1);
    expect(order[0]).toHaveAttribute('aria-haspopup', 'dialog');
    expect(screen.getByText(/buyurtmangizdan soʻng keltiriladi/)).toBeInTheDocument();
    expect(within(main()).queryByText(/dona/)).not.toBeInTheDocument();
  });

  it('TC4: tugagan — «Tugagan» belgisi, savat yo‘q, «Telegramda so‘rash»', async () => {
    await renderProduct(
      detail({ availability: { code: 'OUT_OF_STOCK', label: 'Tugagan', canOrder: false, maxQuantity: 0 } }),
    );
    expect(within(gallery()).getByText('Tugagan')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hozircha sotuvda yoʻq' })).toBeDisabled();
    expect(screen.queryByRole('group', { name: 'Miqdor' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Savatga qoʻshish' })).not.toBeInTheDocument();
    const ask = screen.getByRole('link', { name: 'Telegramda soʻrash' });
    expect(new URL(ask.getAttribute('href')!).searchParams.get('text')).toContain(NAME);
  });

  it('tugagan, Telegram yo‘q — qo‘ng‘iroq tugmasi', async () => {
    config.shop.telegram = null;
    try {
      await renderProduct(
        detail({ availability: { code: 'OUT_OF_STOCK', label: 'Tugagan', canOrder: false, maxQuantity: 0 } }),
      );
      expect(screen.getByRole('link', { name: 'Qoʻngʻiroq qilish' })).toHaveAttribute('href', 'tel:+998901234567');
    } finally {
      config.shop.telegram = 'nafis_uz';
    }
  });

  it('C: nomi 120 belgi va narxi 12 500 000 — to‘liq chiqadi', async () => {
    const name = 'Futbolka '.repeat(14).slice(0, 120);
    await renderProduct(detail({ name, price: 12_500_000 }));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(name.trim());
    expect(priceText()).toBe('12 500 000 soʻm');
  });

  it('ruscha sahifa', async () => {
    await renderProduct(detail({ salePrice: 151_000, discountPercent: 20, saleEndsAt: iso(60 * MINUTE) }), 'ru');
    expect(addButton('В корзину')).toBeEnabled();
    expect(screen.getByRole('link', { name: 'Позвонить' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Вам может понравиться' })).toBeInTheDocument();
  });
});

describe('Mahsulot sahifasi: savat va hodisalar', () => {
  it('FE-13: sahifa ochilganda «Siz koʻrgan mahsulotlar» ga yoziladi (nom, slug, kichik rasm, narx, aksiya)', async () => {
    localStorage.removeItem(VIEWED_STORAGE_KEY);
    await renderProduct(detail({ salePrice: 151_000, discountPercent: 20, saleEndsAt: iso(2 * 24 * 60 * MINUTE) }));
    expect(getViewed()[0]).toMatchObject({
      productId: 7,
      slug: 'paxta-futbolka',
      name: NAME,
      // Nom sahifa tilida — boshqa tilda (bo'sh savat /ru) aralash chiqmasin
      names: { uz: NAME },
      price: 189_000,
      salePrice: 151_000,
      saleEndsAt: iso(2 * 24 * 60 * MINUTE),
      image: 'http://media.test/p1/w400.avif',
    });
  });

  it('TC5: miqdor 2 → savatga +2, bildirishnoma, Meta AddToCart', async () => {
    await renderProduct();
    fireEvent.click(screen.getByRole('button', { name: 'Koʻpaytirish' }));
    expect(within(screen.getByRole('group', { name: 'Miqdor' })).getByText('2')).toBeInTheDocument();
    vi.useFakeTimers({ now: NOW, toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    fireEvent.click(addButton());
    expect(getCart()).toEqual([expect.objectContaining({ productId: 7, quantity: 2, price: 189_000 })]);
    // Savat sahifasi uchun (FE-10): nom, slug, rasm va chegirmasiz narx — server javobigacha ko'rinadi
    expect(getCart()[0]).toMatchObject({
      name: 'Paxta futbolka oversize, oq',
      slug: 'paxta-futbolka',
      image: 'http://media.test/p1/w400.avif',
      basePrice: 189_000,
    });
    // FE-13: umumiy navbat — kartochka «Bildirishnomalar» hududida, e'lon bitta `status` hududi orqali
    const toast = toasts();
    expect(toast).toHaveTextContent('Savatga qoʻshildi');
    expect(within(toast).getByRole('link', { name: 'Savatga oʻtish' })).toHaveAttribute('href', '/uz/cart');
    expect(screen.getByRole('status')).toHaveTextContent('Savatga qoʻshildi. Paxta futbolka oversize, oq');
    expect(tracked('/track/meta')).toContainEqual(
      expect.objectContaining({ event: 'AddToCart', contentIds: ['7'], value: 378_000, numItems: 2 }),
    );
    // Miqdor 1 ga qaytadi, bildirishnoma 4 soniyada yopiladi
    expect(within(screen.getByRole('group', { name: 'Miqdor' })).getByText('1')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(4_000));
    expect(screen.queryByRole('region', { name: 'Bildirishnomalar' })).not.toBeInTheDocument();
  });

  it('C: qoldiq 1 — «+» faol emas, qo‘shilgandan keyin tugma ham', async () => {
    await renderProduct(
      detail({ availability: { code: 'LOW_STOCK', label: 'Kam qoldi', canOrder: true, maxQuantity: 1 } }),
    );
    expect(screen.getByRole('button', { name: 'Koʻpaytirish' })).toBeDisabled();
    fireEvent.click(addButton());
    expect(getCart()).toEqual([expect.objectContaining({ productId: 7, quantity: 1, price: 189_000 })]);
    expect(addButton()).toBeDisabled();
    expect(screen.getByRole('link', { name: 'Savatda 1 dona — qoldiqning hammasi' })).toHaveAttribute(
      'href',
      '/uz/cart',
    );
  });

  it('savat to‘la (50 xil mahsulot) — xato bildirishnomasi tugma bosilguncha turadi, AddToCart yuborilmaydi', async () => {
    for (let id = 1; id <= CART_MAX_ITEMS; id++) addToCart(100 + id);
    await renderProduct();
    fireEvent.click(screen.getByRole('button', { name: 'Koʻpaytirish' }));
    vi.useFakeTimers({ now: NOW, toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    fireEvent.click(addButton());
    expect(getCart().some((item) => item.productId === 7)).toBe(false);
    const alert = toasts();
    expect(alert).toHaveTextContent('Savat toʻla — avval savatdagi mahsulotlardan birini oʻchiring');
    expect(screen.getByRole('alert')).toHaveTextContent('Savat toʻla');
    expect(within(alert).getByRole('link', { name: 'Savatga oʻtish' })).toHaveAttribute('href', '/uz/cart');
    expect(screen.queryByText('Savatga qoʻshildi')).not.toBeInTheDocument();
    expect(tracked('/track/meta').map((event) => event.event)).not.toContain('AddToCart');
    // Tanlangan miqdor saqlanadi — joy bo'shatib, qayta urinish mumkin
    expect(within(screen.getByRole('group', { name: 'Miqdor' })).getByText('2')).toBeInTheDocument();
    // SiteStates: xato xabari o'zi yopilmaydi — «Yopish» bosilguncha
    act(() => vi.advanceTimersByTime(10_000));
    expect(toasts()).toHaveTextContent('Savat toʻla');
    fireEvent.click(within(toasts()).getByRole('button', { name: 'Yopish' }));
    expect(screen.queryByRole('region', { name: 'Bildirishnomalar' })).not.toBeInTheDocument();
  });

  it('brauzer xotirasiga yozib bo‘lmasa — «savat to‘la» emas, Telegram yoki telefon taklif qilinadi', async () => {
    await renderProduct();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota', 'QuotaExceededError');
    });
    fireEvent.click(addButton());
    expect(getCart()).toEqual([]);
    const alert = toasts();
    expect(alert).toHaveTextContent('Savatga qoʻshib boʻlmadi — Telegram yoki telefon orqali buyurtma bering');
    expect(within(alert).queryByRole('link')).not.toBeInTheDocument();
    expect(tracked('/track/meta').map((event) => event.event)).not.toContain('AddToCart');
  });

  it('chegirmali narx savatga va AddToCart ga yoziladi', async () => {
    await renderProduct(detail({ salePrice: 151_000, discountPercent: 20, saleEndsAt: iso(60 * MINUTE) }));
    fireEvent.click(addButton());
    expect(getCart()).toEqual([expect.objectContaining({ productId: 7, quantity: 1, price: 151_000 })]);
    expect(tracked('/track/meta')).toContainEqual(expect.objectContaining({ event: 'AddToCart', value: 151_000 }));
  });

  it('S: suzuvchi Telegram tugmasi xarid tugmalari ekranda turganda yashiriladi («+» ni yopmaydi)', async () => {
    let notify: (entries: Partial<IntersectionObserverEntry>[]) => void = () => {};
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback: typeof notify) {
          notify = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    const view = await renderProduct();
    const offset = () => document.documentElement.style.getPropertyValue('--floating-offset');
    // Serverdan kelgan boshlang'ich holat — gidratsiyagacha ham yashirin
    expect(document.querySelector('style')?.textContent).toContain('--floating-offset:calc(-120px');
    act(() => notify([{ isIntersecting: true }]));
    expect(offset()).toBe('calc(-120px - env(safe-area-inset-bottom))');
    // Tavsifni o'qiyotganda (tugmalar ekrandan chiqdi) — suzuvchi tugma qaytadi
    act(() => notify([{ isIntersecting: false }]));
    expect(offset()).toBe('0px');
    view.unmount();
    expect(offset()).toBe('');
  });

  it('ViewContent va ko‘rish statistikasi — bir marta, sessiya ID bilan', async () => {
    const view = await renderProduct();
    expect(tracked('/track/meta')).toEqual([
      expect.objectContaining({ event: 'ViewContent', contentIds: ['7'], value: 189_000 }),
    ]);
    const [stat] = tracked('/track/product-view');
    expect(stat).toEqual({ productId: 7, sessionId: expect.stringMatching(/^[A-Za-z0-9_-]{8,64}$/) });
    expect(sessionStorage.getItem('nafis:session:v1')).toBe(stat?.sessionId);
    // Qayta chizish (masalan, aksiya tugab yangilanish) — hodisa takrorlanmaydi
    view.rerender(await pageTree());
    expect(tracked('/track/product-view')).toHaveLength(1);
  });

  it('META-02 C: chegirmali narx — ViewContent value chegirmali narx (UZS)', async () => {
    await renderProduct(detail({ salePrice: 151_000, discountPercent: 20, saleEndsAt: iso(60 * MINUTE) }));
    expect(tracked('/track/meta')).toEqual([
      expect.objectContaining({ event: 'ViewContent', contentIds: ['7'], value: 151_000 }),
    ]);
  });

  it('TC10: «Telegramda yozish» — xabarda mahsulot nomi va havolasi', async () => {
    await renderProduct();
    const link = screen.getByRole('link', { name: 'Telegramda yozish' });
    const href = new URL(link.getAttribute('href')!);
    expect(href.origin + href.pathname).toBe('https://t.me/nafis_uz');
    expect(href.searchParams.get('text')).toBe(
      `Assalomu alaykum! Shu mahsulot boʻyicha savolim bor: ${NAME}\nhttps://nafis.uz/uz/product/paxta-futbolka`,
    );
    expect(screen.getByRole('link', { name: 'Qoʻngʻiroq qilish' })).toHaveAttribute('href', 'tel:+998901234567');
  });
});

describe('Mahsulot sahifasi: non ushoqlari, o‘xshash mahsulotlar, to‘lov', () => {
  it('TC8: non ushoqlari — kategoriyalar katalogga olib boradi', async () => {
    await renderProduct();
    const crumbs = screen.getByRole('navigation', { name: 'Joylashuv' });
    const links = within(crumbs).getAllByRole('link');
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Bosh sahifa', '/uz'],
      ['Kiyim', '/uz/catalog/kiyim'],
      ['Futbolkalar', '/uz/catalog/futbolkalar'],
    ]);
    // Joriy sahifa (mahsulot) ro'yxatda yo'q — kategoriyaga «joriy» belgisi qo'yilmaydi
    for (const link of links) expect(link).not.toHaveAttribute('aria-current');
  });

  it('TC8: o‘xshash mahsulotlarda sahifadagi mahsulotning o‘zi yo‘q', async () => {
    await renderProduct();
    const section = screen.getByRole('heading', { level: 2, name: 'Sizga yoqishi mumkin' }).closest('section')!;
    const names = within(section)
      .getAllByRole('link')
      .map((link) => link.getAttribute('href'));
    expect(names).toEqual(['/uz/product/mahsulot-11', '/uz/product/mahsulot-12']);
    expect(requests('/catalog/products/paxta-futbolka/similar')[0]?.url.searchParams.get('limit')).toBe('8');
  });

  it('o‘xshash mahsulotlar olinmasa — blok yo‘q, sahifa ochiladi', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    api.similar = 500;
    await renderProduct();
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(screen.queryByText('Sizga yoqishi mumkin')).not.toBeInTheDocument();
  });

  it('TC7: to‘lov va yetkazish — mahsulotning o‘z matni yoki umumiy matn', async () => {
    await renderProduct();
    const section = screen.getByRole('heading', { level: 2, name: 'Toʻlov va yetkazish' }).closest('section')!;
    expect(section).toHaveTextContent('Toshkent boʻylab 1–2 kunda yetkazamiz.');

    api.products['boshqa'] = detail({
      slug: 'boshqa',
      deliveryTerms: { source: 'product', content: doc(paragraph(text('Bu mahsulot faqat oldindan toʻlov bilan.'))) },
    });
    render(await pageTree('boshqa'));
    expect(screen.getAllByText('Bu mahsulot faqat oldindan toʻlov bilan.')).toHaveLength(1);
  });

  it('tavsif, xususiyatlar va to‘lov matni bo‘lmasa — bo‘limlar chiqmaydi', async () => {
    await renderProduct(
      detail({
        description: doc(paragraph(), paragraph(text('  '))),
        attributes: [],
        deliveryTerms: { source: 'default', content: null },
      }),
    );
    const titles = screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);
    expect(titles).toEqual(['Sizga yoqishi mumkin']);
  });

  it('xususiyatlar — nom va qiymat juftligi', async () => {
    await renderProduct();
    const list = screen
      .getByRole('heading', { level: 2, name: 'Xususiyatlar' })
      .closest('section')!
      .querySelector('dl')!;
    expect([...list.querySelectorAll('dt')].map((dt) => dt.textContent)).toEqual(['Material', 'Zichlik']);
    expect([...list.querySelectorAll('dd')].map((dd) => dd.textContent)).toEqual(['100% paxta', '180 g/m²']);
  });
});

describe('Tavsif (muharrir bloklari)', () => {
  const renderDoc = (value: EditorDoc, locale: Locale = 'uz') =>
    render(
      <I18nProvider locale={locale} messages={getMessages(locale)}>
        <ProductRichText doc={value} locale={locale} fallbackAlt="Futbolka" />
      </I18nProvider>,
    );
  const cell = (type: 'tableHeader' | 'tableCell', value: string, attrs?: Record<string, unknown>): EditorNode => ({
    type,
    attrs,
    content: [paragraph(text(value))],
  });
  const row = (...cells: EditorNode[]): EditorNode => ({ type: 'tableRow', content: cells });

  it('TC6: o‘lchamlar jadvali — sarlavha qatori, o‘z ichida gorizontal suriladi', () => {
    renderDoc(
      doc({
        type: 'table',
        content: [
          row(cell('tableHeader', 'Oʻlcham'), cell('tableHeader', 'Koʻkrak')),
          row(cell('tableCell', 'M'), cell('tableCell', '96–100')),
          row(cell('tableCell', 'Hammasi', { colspan: 2 })),
        ],
      }),
    );
    const table = screen.getByRole('table');
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((th) => th.textContent),
    ).toEqual(['Oʻlcham', 'Koʻkrak']);
    expect(within(table).getAllByRole('columnheader')[0]).toHaveAttribute('scope', 'col');
    expect(within(table).getByRole('cell', { name: 'Hammasi' })).toHaveAttribute('colspan', '2');
    // Jadval keng bo'lsa — o'rovchi suriladi, sahifa emas
    expect(table.parentElement).toHaveClass('overflow-x-auto', 'overscroll-x-contain');
    expect(table).toHaveClass('w-max', 'min-w-full');
    // Uzun matnli katak jadvalni cheksiz kengaytirmaydi
    expect(within(table).getByRole('cell', { name: 'M' }).firstElementChild).toHaveClass('max-w-72');
  });

  it('jadvalda bo‘sh birinchi qator — ortiqcha «0» chiqmaydi, sarlavha qatori yo‘q', () => {
    renderDoc(doc({ type: 'table', content: [row(), row(cell('tableCell', 'M'), cell('tableCell', '96–100'))] }));
    const table = screen.getByRole('table');
    expect(table.querySelector('thead')).toBeNull();
    expect(table.textContent).toBe('M96–100');
  });

  it('TC6: galereya, rasm izohi, savol-javob va tugma', () => {
    renderDoc(
      doc(
        {
          type: 'gallery',
          content: [1, 2, 3].map((n) => ({
            type: 'image',
            attrs: { src: `http://media.test/g${n}.jpg`, alt: `G${n}` },
          })),
        },
        { type: 'image', attrs: { src: 'http://media.test/m.jpg', alt: '', caption: 'Mato yaqindan' } },
        {
          type: 'details',
          content: [
            { type: 'detailsSummary', content: [text('Yuvsa boʻladimi?')] },
            { type: 'detailsContent', content: [paragraph(text('Ha, 30 °C da.'))] },
          ],
        },
        { type: 'button', attrs: { kind: 'telegram', text: 'Maslahat', href: 'https://t.me/nafis_uz' } },
        { type: 'button', attrs: { kind: 'link', text: 'Katalog', href: '/catalog/kiyim' } },
        { type: 'button', attrs: { kind: 'phone', text: 'Qoʻngʻiroq', href: 'tel:+998901234567' } },
        // Noto'g'ri havolali tugma chiqmaydi
        { type: 'button', attrs: { kind: 'link', text: 'Xavfli', href: 'javascript:alert(1)' } },
      ),
    );
    expect(screen.getAllByRole('img', { name: /^G\d$/ })).toHaveLength(3);
    // Alt bo'sh — izoh, izoh ham bo'lmasa — mahsulot nomi
    expect(screen.getByRole('img', { name: 'Mato yaqindan' }).closest('figure')).toHaveTextContent('Mato yaqindan');
    const summary = screen.getByText('Yuvsa boʻladimi?');
    expect(summary.closest('details')).not.toHaveAttribute('open');
    expect(summary.closest('details')).toHaveTextContent('Ha, 30 °C da.');
    expect(screen.getByRole('link', { name: 'Maslahat' })).toHaveAttribute('href', 'https://t.me/nafis_uz');
    expect(screen.getByRole('link', { name: 'Katalog' })).toHaveAttribute('href', '/uz/catalog/kiyim');
    expect(screen.getByRole('link', { name: 'Qoʻngʻiroq' })).toHaveAttribute('href', 'tel:+998901234567');
    expect(screen.queryByText('Xavfli')).not.toBeInTheDocument();
  });

  it('sarlavhalar sahifa tuzilishiga moslanadi (h1 — mahsulot nomi): H2 → h3', () => {
    renderDoc(doc({ type: 'heading', attrs: { level: 2 }, content: [text('Mahsulot haqida')] }));
    expect(screen.getByRole('heading', { level: 3, name: 'Mahsulot haqida' })).toBeInTheDocument();
  });

  it('havolalar: ichki — til bilan, tashqi — yangi oynada, xavfli — oddiy matn', () => {
    renderDoc(
      doc(
        paragraph(
          text('katalog', [{ type: 'link', attrs: { href: '/catalog/kiyim' } }]),
          text(' '),
          text('sayt', [{ type: 'link', attrs: { href: 'https://example.com', target: '_blank' } }]),
          text(' '),
          text('xavfli', [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }]),
          text(' '),
          text('qalin', [{ type: 'bold' }, { type: 'textStyle', attrs: { color: 'red; background:url(x)' } }]),
        ),
      ),
    );
    expect(screen.getByRole('link', { name: 'katalog' })).toHaveAttribute('href', '/uz/catalog/kiyim');
    const external = screen.getByRole('link', { name: 'sayt' });
    expect(external).toHaveAttribute('target', '_blank');
    expect(external).toHaveAttribute('rel', expect.stringContaining('noopener'));
    expect(screen.queryByRole('link', { name: 'xavfli' })).not.toBeInTheDocument();
    expect(screen.getByText('xavfli')).toBeInTheDocument();
    const bold = screen.getByText('qalin');
    expect(bold.closest('strong')).not.toBeNull();
    expect(bold.closest('body [style]')).toBeNull();
  });

  it('YouTube bloki — muqova, bosilganda pleyer; noma’lum tugun ichidagi matn yo‘qolmaydi', () => {
    renderDoc(
      doc(
        { type: 'youtube', attrs: { src: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', start: 30 } },
        { type: 'kelajakdagiBlok', content: [paragraph(text('Ichidagi matn'))] },
      ),
    );
    const play = screen.getByRole('link', { name: /^Videoni koʻrish/ });
    expect(play).toHaveAttribute('href', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=30');
    expect(screen.getByText('Ichidagi matn')).toBeInTheDocument();
  });

  it('video fayl — muqova (poster) bilan; xavfli manzil va muqova tashlanadi', () => {
    const { container } = renderDoc(
      doc(
        {
          type: 'video',
          attrs: { src: 'https://cdn.nafis.uz/v/olcham.mp4', poster: 'https://cdn.nafis.uz/v/olcham.jpg' },
        },
        { type: 'video', attrs: { src: 'https://cdn.nafis.uz/v/ikki.mp4', poster: 'javascript:alert(1)' } },
        { type: 'video', attrs: { src: 'javascript:alert(1)' } },
      ),
    );
    const videos = container.querySelectorAll('video');
    expect(videos).toHaveLength(2);
    expect(videos[0]).toHaveAttribute('src', 'https://cdn.nafis.uz/v/olcham.mp4');
    expect(videos[0]).toHaveAttribute('poster', 'https://cdn.nafis.uz/v/olcham.jpg');
    expect(videos[0]).toHaveAttribute('preload', 'none');
    expect(videos[1]).not.toHaveAttribute('poster');
  });

  it('bo‘sh tavsif aniqlanadi: bo‘sh paragraflar bo‘limni ochmaydi', () => {
    expect(hasRichContent(doc(paragraph(), paragraph(text('  '))))).toBe(false);
    expect(hasRichContent(doc({ type: 'video', attrs: { src: 'https://cdn.nafis.uz/v/a.mp4' } }))).toBe(true);
    expect(hasRichContent(doc(paragraph(text('Matn'))))).toBe(true);
  });

  it('rasm alt-matnsiz va izohsiz — mahsulot nomi; 4 rasmli galereya desktopda bir qatorda', () => {
    renderDoc(
      doc(
        { type: 'image', attrs: { src: 'http://media.test/a.jpg' } },
        {
          type: 'gallery',
          content: [1, 2, 3, 4].map((n) => ({
            type: 'image',
            attrs: { src: `http://media.test/g${n}.jpg`, alt: `G${n}` },
          })),
        },
      ),
    );
    expect(screen.getByRole('img', { name: 'Futbolka' })).toHaveAttribute('src', 'http://media.test/a.jpg');
    const grid = screen.getByRole('img', { name: 'G1' }).closest('figure')!.parentElement;
    expect(grid).toHaveClass('grid-cols-2', 'md:grid-cols-4');
  });

  it('youtu.be havolasi ham taniladi (?t= — boshlanish), tugmalar telefonda to‘liq kenglikda, WhatsApp — ikonka bilan', () => {
    const { container } = renderDoc(
      doc(
        { type: 'youtube', attrs: { src: 'https://youtu.be/dQw4w9WgXcQ?t=45' } },
        { type: 'button', attrs: { kind: 'whatsapp', text: 'WhatsApp orqali', href: 'https://wa.me/998901234567' } },
      ),
    );
    expect(screen.getByRole('link', { name: /^Videoni koʻrish/ })).toHaveAttribute(
      'href',
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=45',
    );
    // Sahifa ochilganda iframe yo'q — faqat muqova
    expect(container.querySelector('iframe')).toBeNull();
    const whatsapp = screen.getByRole('link', { name: 'WhatsApp orqali' });
    expect(whatsapp).toHaveClass('max-sm:w-full');
    expect(whatsapp.querySelector('svg')).not.toBeNull();
  });
});
