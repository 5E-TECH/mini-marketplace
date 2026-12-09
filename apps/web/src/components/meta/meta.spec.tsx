import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { Children, StrictMode, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import LocaleLayout from '@/app/[locale]/layout';
import { UpcomingPromotions } from '@/components/promotions/UpcomingPromotions';
import { getT } from '@/i18n';
import type { SiteConfig } from '@/lib/api/types';
import { resetMetaSentMemory, trackInitiateCheckout, trackPurchase } from '@/lib/meta/checkout';
import { PIXEL_SCRIPT_URL, pixelScript, resolvePixelId } from '@/lib/meta/pixel';
import { metaEnabled, trackContact, trackMetaEvent } from '@/lib/meta/track';
import { MetaPageView } from './MetaPageView';
import { MetaPixel } from './MetaPixel';
import { PurchaseTracker } from './PurchaseTracker';

/*
 * META-02: Pixel yuklovchi, PageView (SPA), muhitlar va reklama bloklovchi. Qolgan hodisalar o'z sahifalarining
 * spec'larida: ViewContent/AddToCart — product.spec, order-page.spec; InitiateCheckout — cart, order-page,
 * quick-order; Purchase — cart, order-page, quick-order; Contact — layout, static-page (va pastda — aksiyalar).
 */

const PIXEL = '1234567890123';
const PROD_PIXEL = '998877665544332';
const LOADER = pixelScript(PIXEL);

const nav = vi.hoisted(() => ({ pathname: '/uz' }));
vi.mock('next/navigation', () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const site = vi.hoisted(() => ({ getSiteConfig: vi.fn() }));
vi.mock('@/lib/api/site', () => ({ getSiteConfig: site.getSiteConfig }));

// next/font faqat Next build'ida ishlaydi
vi.mock('@/app/fonts', () => ({ inter: { variable: 'font-inter' }, manrope: { variable: 'font-manrope' } }));

const fetchMock = vi.fn<typeof fetch>();
const fbq = vi.fn();

type TrackBody = { event: string; eventId: string; sourceUrl: string; contentIds?: string[]; value?: number };
const serverEvents = () =>
  fetchMock.mock.calls
    .filter(([url]) => String(url).endsWith('/track/meta'))
    .map(([, init]) => JSON.parse(String(init?.body)) as TrackBody);
const pixelEvents = () => fbq.mock.calls.filter(([command]) => command === 'track');

const config = (pixelId: string | null) => ({ meta: { pixelId, domainVerification: null } }) as unknown as SiteConfig;

function clearPixelGlobals() {
  Reflect.deleteProperty(window, 'fbq');
  Reflect.deleteProperty(window, '_fbq');
  Reflect.deleteProperty(window, 'nafisMeta');
}

/** Sahifa HTML idagi yuklovchini bajaradi (brauzer kabi — sahifadagi birinchi `<script>` oldiga fbevents.js qo'yadi) */
function runLoader(pixelId = PIXEL) {
  const own = document.createElement('script');
  own.id = 'meta-pixel';
  document.body.append(own);
  new Function(pixelScript(pixelId))();
}

beforeEach(() => {
  nav.pathname = '/uz';
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(new Response(null, { status: 202 }));
  vi.stubGlobal('fetch', fetchMock);
  fbq.mockReset();
  window.fbq = fbq as unknown as typeof window.fbq;
  window.nafisMeta = { pixelId: PIXEL };
  window.localStorage.clear();
  resetMetaSentMemory();
  site.getSiteConfig.mockReset();
  window.history.replaceState(null, '', '/uz');
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
  clearPixelGlobals();
  document.body.innerHTML = '';
  document.querySelectorAll('script').forEach((script) => script.remove());
  // Testlar production sahifasi bilan boshlanadi (test-setup)
  window.nafisMeta = { pixelId: PIXEL };
});

describe('Pixel ID va muhit (Q: sozlamalardan; C: adminda va stagingda production Pixel’ga ketmaydi)', () => {
  it('production (SITE_INDEXING=true): admin sozlamalaridagi ID', async () => {
    const load = vi.fn(() => Promise.resolve(PROD_PIXEL));
    await expect(resolvePixelId(load)).resolves.toBe(PROD_PIXEL);
    expect(load).toHaveBeenCalledTimes(1);
    await expect(resolvePixelId(() => Promise.resolve(` ${PROD_PIXEL} `))).resolves.toBe(PROD_PIXEL);
  });

  it('C: Pixel ID bo‘sh yoki noto‘g‘ri — Pixel yo‘q, xato tashlanmaydi', async () => {
    await expect(resolvePixelId(() => Promise.resolve(null))).resolves.toBeNull();
    await expect(resolvePixelId(() => Promise.resolve(''))).resolves.toBeNull();
    await expect(resolvePixelId(() => Promise.resolve(undefined))).resolves.toBeNull();
    await expect(resolvePixelId(() => Promise.resolve('123'))).resolves.toBeNull();
    await expect(resolvePixelId(() => Promise.resolve('1234567890</script><script>alert(1)'))).resolves.toBeNull();
    // Sozlamalarni olib bo'lmadi — sahifa o'z xatosini ko'rsatadi, Pixel jim o'chadi
    await expect(resolvePixelId(() => Promise.reject(new Error('API_UNAVAILABLE')))).resolves.toBeNull();
  });

  it('C: staging va lokal (SITE_INDEXING yo‘q) — production ID bo‘lsa ham Pixel yo‘q, sozlamalar so‘ralmaydi', async () => {
    vi.stubEnv('SITE_INDEXING', '');
    const load = vi.fn(() => Promise.resolve(PROD_PIXEL));
    await expect(resolvePixelId(load)).resolves.toBeNull();
    expect(load).not.toHaveBeenCalled();
  });

  it('META_PIXEL_ID: staging test Pixel bilan tekshiriladi; `off` — productionda ham o‘chiq', async () => {
    const load = vi.fn(() => Promise.resolve(PROD_PIXEL));
    vi.stubEnv('SITE_INDEXING', '');
    vi.stubEnv('META_PIXEL_ID', '1111222233334');
    await expect(resolvePixelId(load)).resolves.toBe('1111222233334');
    vi.stubEnv('SITE_INDEXING', 'true');
    await expect(resolvePixelId(load)).resolves.toBe('1111222233334');
    vi.stubEnv('META_PIXEL_ID', 'off');
    await expect(resolvePixelId(load)).resolves.toBeNull();
    // Admin sozlamalaridagi (production) ID hech qachon olinmadi
    expect(load).not.toHaveBeenCalled();
  });

  it('MetaPixel: ID bor — yuklovchi skript va PageView; yo‘q yoki staging — hech narsa', async () => {
    site.getSiteConfig.mockResolvedValue(config(PROD_PIXEL));
    const html = renderToStaticMarkup(await MetaPixel({ locale: 'uz' }));
    expect(site.getSiteConfig).toHaveBeenCalledWith('uz');
    expect(html).toBe(`<script id="meta-pixel">${pixelScript(PROD_PIXEL)}</script>`);
    // Klientda MetaPageView ham bor — PageView ketadi
    render(await MetaPixel({ locale: 'uz' }));
    expect(pixelEvents().map(([, event]) => event)).toEqual(['PageView']);
    expect(serverEvents().map(({ event }) => event)).toEqual(['PageView']);

    site.getSiteConfig.mockResolvedValue(config(null));
    expect(await MetaPixel({ locale: 'ru' })).toBeNull();
    expect(renderToStaticMarkup(<>{await MetaPixel({ locale: 'ru' })}</>)).toBe('');

    site.getSiteConfig.mockRejectedValue(new Error('API_UNAVAILABLE'));
    expect(await MetaPixel({ locale: 'uz' })).toBeNull();

    site.getSiteConfig.mockClear();
    site.getSiteConfig.mockResolvedValue(config(PROD_PIXEL));
    vi.stubEnv('SITE_INDEXING', '');
    expect(await MetaPixel({ locale: 'uz' })).toBeNull();
    expect(site.getSiteConfig).not.toHaveBeenCalled();
  });

  it('layout: MetaPixel `<body>` ning birinchi bolasi — har sahifada (do‘kon va `/order/<slug>`), boshqa hodisalardan oldin', async () => {
    type El = ReactElement<{ children: ReactNode; locale?: string }>;
    const html = (await LocaleLayout({ children: <p>sahifa</p>, params: Promise.resolve({ locale: 'ru' }) })) as El;
    const body = html.props.children as El;
    expect(body.type).toBe('body');
    const first = Children.toArray(body.props.children)[0] as El;
    expect(first.type).toBe(MetaPixel);
    expect(first.props.locale).toBe('ru');
  });

  it('C: admin panel (apps/admin) Pixel’ni yuklamaydi; saytda yuklovchi bitta joyda', () => {
    const PIXEL_CODE = /fbevents\.js|connect\.facebook\.net|\bfbq\s*\(/;
    const files = (dir: string): string[] =>
      readdirSync(dir).flatMap((name) => {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) return name === 'node_modules' ? [] : files(path);
        return /\.(tsx?|html|js)$/.test(name) && !/\.spec\.tsx?$/.test(name) ? [path] : [];
      });
    const admin = join(process.cwd(), '..', 'admin');
    if (existsSync(admin)) {
      const adminFiles = [...files(join(admin, 'src')), join(admin, 'index.html')].filter(existsSync);
      expect(adminFiles.length).toBeGreaterThan(10);
      expect(adminFiles.filter((path) => PIXEL_CODE.test(readFileSync(path, 'utf8')))).toEqual([]);
    }
    const src = join(process.cwd(), 'src');
    const loaders = files(src).filter((path) => /connect\.facebook\.net/.test(readFileSync(path, 'utf8')));
    expect(loaders.map((path) => relative(src, path))).toEqual(['lib/meta/pixel.ts']);
  });
});

describe('Yuklovchi skript (HTML dagi inline)', () => {
  beforeEach(clearPixelGlobals);

  it('fbq navbati, init — sozlamalardagi ID bilan; fbevents.js asinxron; o‘zi PageView yubormaydi', () => {
    runLoader(PROD_PIXEL);
    expect(window.nafisMeta).toEqual({ pixelId: PROD_PIXEL });
    expect(metaEnabled()).toBe(true);
    const queued = window.fbq as unknown as { queue: unknown[][]; disablePushState: boolean; loaded: boolean };
    expect(typeof window.fbq).toBe('function');
    expect(queued.queue.map((args) => Array.from(args))).toEqual([
      ['set', 'autoConfig', false, PROD_PIXEL],
      ['init', PROD_PIXEL],
    ]);
    // SPA o'tishlarida Pixel o'zi PageView yubormaydi — faqat MetaPageView (eventID bilan)
    expect(queued.disablePushState).toBe(true);
    const loader = document.querySelector<HTMLScriptElement>(`script[src="${PIXEL_SCRIPT_URL}"]`);
    expect(loader).not.toBeNull();
    expect(loader?.async).toBe(true);

    // Komponentlar hodisasi navbatga tushadi (skript yuklanganda Meta'ga ketadi)
    const eventId = trackContact();
    expect(queued.queue.map((args) => Array.from(args)).at(-1)).toEqual(['track', 'Contact', {}, { eventID: eventId }]);
    expect(serverEvents()).toEqual([expect.objectContaining({ event: 'Contact', eventId })]);
  });

  it('noto‘g‘ri ID skriptga tushmaydi', () => {
    expect(() => pixelScript('1234567890");alert(1);("')).toThrow();
    expect(() => pixelScript('')).toThrow();
  });

  it('C: reklama bloklovchi fbq ga yozishni taqiqlasa — xato yo‘q, server nusxasi baribir ketadi', () => {
    Object.defineProperty(window, 'fbq', {
      configurable: true,
      get: () => undefined,
      set: () => {
        throw new ReferenceError('blocked');
      },
    });
    expect(() => runLoader()).not.toThrow();
    expect(metaEnabled()).toBe(true);
    expect(document.querySelector(`script[src="${PIXEL_SCRIPT_URL}"]`)).toBeNull();
    let eventId: string | null = null;
    expect(() => {
      eventId = trackMetaEvent('AddToCart', { contentIds: [7], value: 189_000, numItems: 1 });
    }).not.toThrow();
    expect(serverEvents()).toEqual([
      expect.objectContaining({ event: 'AddToCart', eventId, contentIds: ['7'], value: 189_000 }),
    ]);
  });

  it('C: bloklovchi o‘z soxta fbq sini qo‘ygan yoki tarmoq so‘rovini to‘xtatgan — xato yo‘q', () => {
    const fake = vi.fn(() => {
      throw new Error('noop');
    });
    window.fbq = fake as unknown as typeof window.fbq;
    expect(() => runLoader()).not.toThrow();
    // Soxtasi almashtirilmaydi (Meta snippeti qoidasi), hodisalar sahifani buzmaydi
    expect(window.fbq).toBe(fake);
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    expect(() => trackContact()).not.toThrow();
    expect(serverEvents()).toHaveLength(1);
  });

  it('C: bloklovchi fbq ni o‘qishni ham taqiqlasa — hodisalar va rahmat sahifasi (Purchase) xatosiz', () => {
    const blocked = () => {
      throw new ReferenceError('blocked');
    };
    Object.defineProperty(window, 'fbq', { configurable: true, get: blocked, set: blocked });
    expect(() => runLoader()).not.toThrow();
    expect(metaEnabled()).toBe(true);
    expect(() => trackContact()).not.toThrow();
    expect(serverEvents()).toEqual([expect.objectContaining({ event: 'Contact' })]);
    const purchase = { eventId: 'evt-2-abcdefgh', value: 1, currency: 'UZS', contentIds: ['7'], numItems: 1 };
    expect(() =>
      render(<PurchaseTracker purchase={{ ...purchase, alreadySent: false }} orderNumber={2} />),
    ).not.toThrow();
    // Kutmasdan trackPurchase ga yetdi va belgiladi — qayta yuborilmaydi
    expect(trackPurchase(purchase, 2)).toBe(false);
  });
});

describe('PageView (TC1, TC8)', () => {
  it('TC1: bosh sahifa — PageView 1 ta (StrictMode effektni ikki marta ishga tushirsa ham), Pixel va server bitta eventId', () => {
    render(
      <StrictMode>
        <MetaPageView loader={LOADER} />
      </StrictMode>,
    );
    expect(pixelEvents()).toHaveLength(1);
    const [, event, params, options] = pixelEvents()[0]!;
    expect([event, params]).toEqual(['PageView', {}]);
    expect(serverEvents()).toEqual([
      { event: 'PageView', eventId: (options as { eventID: string }).eventID, sourceUrl: 'http://localhost:3000/uz' },
    ]);
  });

  it('TC8: SPA o‘tishlari — har sahifada 1 ta; filtr/qidiruv (?…) va refresh — yangi sahifa emas', () => {
    const view = render(<MetaPageView loader={LOADER} />);
    const navigate = (path: string) => {
      const url = new URL(path, window.location.origin);
      window.history.pushState(null, '', url);
      nav.pathname = url.pathname;
      view.rerender(<MetaPageView loader={LOADER} />);
    };
    navigate('/uz/catalog/ayollar');
    navigate('/uz/catalog/ayollar?sort=price_asc&size=M');
    view.rerender(<MetaPageView loader={LOADER} />);
    navigate('/uz/product/paxta-futbolka');
    navigate('/uz/cart');
    navigate('/uz/product/paxta-futbolka');

    const events = serverEvents();
    expect(events.map((item) => [item.event, new URL(item.sourceUrl).pathname])).toEqual([
      ['PageView', '/uz'],
      ['PageView', '/uz/catalog/ayollar'],
      ['PageView', '/uz/product/paxta-futbolka'],
      ['PageView', '/uz/cart'],
      ['PageView', '/uz/product/paxta-futbolka'],
    ]);
    expect(pixelEvents().map(([, event, , options]) => [event, (options as { eventID: string }).eventID])).toEqual(
      events.map((item) => ['PageView', item.eventId]),
    );
    expect(new Set(events.map((item) => item.eventId)).size).toBe(5);
  });
});

describe('Sahifa klientda chizilgan (`notFound()` 404 — `__next_error__` qobig‘i): HTML dagi skript bajarilmagan', () => {
  beforeEach(clearPixelGlobals);

  it('MetaPageView yuklovchini o‘zi qo‘yadi — init, keyin PageView (Pixel va server bitta eventId)', () => {
    // Brauzer qo'shilgan inline skriptni darhol, sahifa global'ida bajaradi. jsdom uni o'z oynasida (testdagi
    // `window` emas) bajarardi — shuning uchun skript matni test global'ida bajariladi, jsdom'niki o'chiriladi
    const append = document.head.append.bind(document.head);
    vi.spyOn(document.head, 'append').mockImplementation((...nodes) => {
      const inline = nodes.filter((node) => node instanceof HTMLScriptElement && !node.src) as HTMLScriptElement[];
      for (const script of inline) script.type = 'text/plain';
      append(...nodes);
      for (const script of inline) new Function(script.text)();
    });
    render(
      <StrictMode>
        <MetaPageView loader={LOADER} />
      </StrictMode>,
    );
    expect(window.nafisMeta).toEqual({ pixelId: PIXEL });
    const queued = (window.fbq as unknown as { queue: unknown[][] }).queue.map((args) => Array.from(args));
    expect(queued.slice(0, 2)).toEqual([
      ['set', 'autoConfig', false, PIXEL],
      ['init', PIXEL],
    ]);
    const pageViews = queued.filter(([command, event]) => command === 'track' && event === 'PageView');
    expect(pageViews).toHaveLength(1);
    expect(serverEvents()).toEqual([
      expect.objectContaining({ event: 'PageView', eventId: (pageViews[0]![3] as { eventID: string }).eventID }),
    ]);
    // Yuklovchi bir marta: fbevents.js bitta, takror init yo'q
    expect(document.querySelectorAll(`script[src="${PIXEL_SCRIPT_URL}"]`)).toHaveLength(1);
  });

  it('HTML dagi yuklovchi ishlagan bo‘lsa — ikkinchi marta qo‘yilmaydi', () => {
    runLoader();
    const append = vi.spyOn(document.head, 'append');
    render(<MetaPageView loader={LOADER} />);
    expect(append).not.toHaveBeenCalled();
    const queued = (window.fbq as unknown as { queue: unknown[][] }).queue.map((args) => Array.from(args));
    expect(queued.filter(([command]) => command === 'init')).toHaveLength(1);
    expect(document.querySelectorAll(`script[src="${PIXEL_SCRIPT_URL}"]`)).toHaveLength(1);
  });
});

describe('Meta o‘chiq (Pixel ID yo‘q, staging) — hech qanday hodisa', () => {
  beforeEach(() => {
    Reflect.deleteProperty(window, 'nafisMeta');
  });

  // PageView: MetaPixel o'chiq muhitda MetaPageView ni umuman chizmaydi (yuqoridagi «MetaPixel» testi)
  it('Contact, ViewContent/AddToCart, InitiateCheckout, Purchase — na Pixel, na /track/meta', () => {
    vi.useFakeTimers();
    expect(trackContact()).toBeNull();
    expect(trackMetaEvent('AddToCart', { contentIds: [7], value: 1 })).toBeNull();
    expect(trackInitiateCheckout('attempt-1', { contentIds: [7], value: 1 })).toBe(false);
    const purchase = { eventId: 'evt-1-abcdefgh', value: 1, currency: 'UZS', contentIds: ['7'], numItems: 1 };
    expect(trackPurchase(purchase, 1)).toBe(false);
    render(<PurchaseTracker purchase={{ ...purchase, alreadySent: false }} orderNumber={1} />);
    act(() => vi.advanceTimersByTime(10_000));
    expect(fbq).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('Contact (TC6) — aksiyalar sahifasidagi Telegram tugmasi', () => {
  it('«Telegram kanaliga obuna» bosilsa — Contact (Pixel + server)', () => {
    const t = getT('uz');
    render(
      <UpcomingPromotions
        promotions={[
          {
            id: 3,
            name: 'Qishki aksiya',
            description: null,
            badge: '−20%',
            type: 'PERCENT',
            value: 20,
            startsAt: '2030-12-20T00:00:00.000Z',
            endsAt: '2030-12-31T00:00:00.000Z',
            showTimer: false,
            showOnHome: false,
          },
        ]}
        telegram="https://t.me/nafis_uz"
        t={t}
        now={Date.parse('2030-12-01T00:00:00.000Z')}
      />,
    );
    const link = screen.getByRole('link', { name: /Telegram/ });
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    link.addEventListener('click', (event) => event.preventDefault());
    fireEvent.click(link);
    expect(pixelEvents().map(([, event]) => event)).toEqual(['Contact']);
    expect(serverEvents().map((item) => item.event)).toEqual(['Contact']);
  });
});
