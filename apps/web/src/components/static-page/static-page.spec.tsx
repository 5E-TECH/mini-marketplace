import { act, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import StaticPage, { generateMetadata } from '@/app/[locale]/(site)/page/[slug]/page';
import { getMessages, getT } from '@/i18n';
import type { Locale } from '@/i18n/config';
import { I18nProvider } from '@/i18n/provider';
import type { EditorDoc, SiteConfig, SitePage } from '@/lib/api/types';

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

/* ---------- API ma'lumotlari (lokal seed'dagidek) ---------- */

const shop: SiteConfig['shop'] = {
  name: 'Tarvuz market',
  phone: '+998901234567',
  telegram: 'nafis_uz',
  instagram: 'nafis.uz',
  facebook: null,
  youtube: null,
  tiktok: null,
  address: 'Toshkent, Chilonzor tumani, Bunyodkor koʻchasi 1',
  workingHours: 'Har kuni 9:00–21:00',
};
const delivery: SiteConfig['delivery'] = {
  tashkentCity: 30_000,
  tashkentRegion: 45_000,
  otherRegions: null,
  freeFrom: 500_000,
  pickupAddress: 'Toshkent, Chilonzor tumani, Bunyodkor koʻchasi 1',
};
const FOOTER_PAGES = [
  { slug: 'biz-haqimizda', title: 'Biz haqimizda' },
  { slug: 'yetkazib-berish-va-tolov', title: 'Yetkazib berish va toʻlov' },
  { slug: 'aloqa', title: 'Aloqa' },
  { slug: 'ommaviy-oferta', title: 'Ommaviy oferta' },
  { slug: 'maxfiylik-siyosati', title: 'Maxfiylik siyosati' },
];
const config: SiteConfig = {
  shop,
  announcement: null,
  footerPages: FOOTER_PAGES,
  languages: { default: 'uz', available: ['uz', 'ru'] },
  delivery,
  meta: { pixelId: null, domainVerification: null },
};

const docOf = (value: string): EditorDoc => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: value }] }],
});
const pageOf = (slug: string, title: string, extra: Partial<SitePage> = {}): SitePage => ({
  slug,
  title,
  content: docOf(`${title} — admin matni`),
  locale: 'uz',
  fallback: false,
  seo: { title, description: null },
  updatedAt: '2026-12-07T15:04:14.900Z',
  ...extra,
});

const api = vi.hoisted(() => ({ pages: new Map<string, unknown>(), down: false }));
const fetchMock = vi.fn<typeof fetch>();
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

beforeEach(() => {
  api.down = false;
  api.pages = new Map<string, unknown>([
    ['biz-haqimizda', pageOf('biz-haqimizda', 'Biz haqimizda')],
    ['yetkazib-berish-va-tolov', pageOf('yetkazib-berish-va-tolov', 'Yetkazib berish va toʻlov', { delivery })],
    ['aloqa', pageOf('aloqa', 'Aloqa', { contacts: shop })],
    ['ommaviy-oferta', pageOf('ommaviy-oferta', 'Ommaviy oferta')],
    ['maxfiylik-siyosati', pageOf('maxfiylik-siyosati', 'Maxfiylik siyosati')],
  ]);
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (input) => {
    const url = new URL(String(input));
    if (api.down) throw new TypeError('fetch failed');
    if (url.pathname === '/site/config') return json(config);
    const slug = url.pathname.match(/^\/site\/pages\/(.+)$/)?.[1];
    if (slug) {
      const page = api.pages.get(decodeURIComponent(slug));
      return page ? json(page) : json({ statusCode: 404, code: 'NOT_FOUND', message: 'Sahifa topilmadi' }, 404);
    }
    // Meta Contact hodisasi (ContactLink)
    return new Response(null, { status: 202 });
  });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const params = (locale: string, slug: string) => ({ params: Promise.resolve({ locale, slug }) });

async function renderPage(slug: string, locale: Locale = 'uz') {
  const element = (await StaticPage(params(locale, slug))) as ReactElement;
  return render(
    <I18nProvider locale={locale} messages={getMessages(locale)}>
      {element}
    </I18nProvider>,
  );
}

/** Narxlarda bo'linmas bo'shliq (formatPrice) — oddiy bo'shliqqa */
const plain = (value: string | null | undefined) => (value ?? '').replace(/\s+/g, ' ');
const named = (name: string) => (accessibleName: string) => plain(accessibleName) === name;

const pageRequests = () =>
  fetchMock.mock.calls
    .map(([input]) => new URL(String(input)))
    .filter((url) => url.pathname.startsWith('/site/pages/'));
const contactEvents = () =>
  fetchMock.mock.calls
    .map(([, init]) => (typeof init?.body === 'string' ? (JSON.parse(init.body) as { event?: string }).event : null))
    .filter(Boolean);

describe('Statik sahifa — bitta shablon', () => {
  it.each(FOOTER_PAGES)(
    'TC1: «$title» — sarlavha va matn admindagidek, yon menyuda faol band',
    async ({ slug, title }) => {
      await renderPage(slug);
      expect(screen.getByRole('heading', { level: 1, name: title })).toBeInTheDocument();
      expect(screen.getByText(`${title} — admin matni`)).toBeInTheDocument();
      expect(pageRequests().map((url) => url.searchParams.get('lang'))).toEqual(['uz']);

      const nav = screen.getByRole('navigation', { name: 'Maʼlumot sahifalari' });
      const links = within(nav).getAllByRole('link');
      expect(links.map((link) => link.textContent)).toEqual(FOOTER_PAGES.map((page) => page.title));
      expect(links.map((link) => link.getAttribute('href'))).toEqual(
        FOOTER_PAGES.map((page) => `/uz/page/${page.slug}`),
      );
      const active = within(nav).getByRole('link', { current: 'page' });
      expect(active).toHaveTextContent(title);
      expect(links.filter((link) => link.hasAttribute('aria-current'))).toHaveLength(1);

      // Non ushoqlari: Bosh sahifa › sahifa nomi
      const breadcrumbs = screen.getByRole('navigation', { name: 'Joylashuv' });
      expect(within(breadcrumbs).getByRole('link', { name: 'Bosh sahifa' })).toHaveAttribute('href', '/uz');
      expect(within(breadcrumbs).getByText(title)).toHaveAttribute('aria-current', 'page');
      expect(screen.getByText('Oxirgi yangilanish: 7-dekabr')).toBeInTheDocument();
    },
  );

  it('ruscha: so‘rov ?lang=ru, matnlar ruscha', async () => {
    api.pages.set(
      'biz-haqimizda',
      pageOf('biz-haqimizda', 'О нас', { content: docOf('Tarvuz market — магазин'), locale: 'ru' }),
    );
    const { container } = await renderPage('biz-haqimizda', 'ru');
    expect(pageRequests()[0]?.searchParams.get('lang')).toBe('ru');
    expect(screen.getByRole('heading', { level: 1, name: 'О нас' })).toBeInTheDocument();
    expect(screen.getByText('Последнее обновление: 7 декабря')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Главная' })).toHaveAttribute('href', '/ru');
    expect(container.querySelector('[lang]')).toBeNull();
  });

  it('C: ruscha matn yo‘q — o‘zbekchasi chiqadi (lang="uz" bilan) va bu haqda yoziladi', async () => {
    api.pages.set(
      'ommaviy-oferta',
      pageOf('ommaviy-oferta', 'Ommaviy oferta', {
        content: docOf('Ushbu ommaviy oferta…'),
        locale: 'uz',
        fallback: true,
      }),
    );
    await renderPage('ommaviy-oferta', 'ru');
    expect(screen.getByText('Ushbu ommaviy oferta…').closest('[lang]')).toHaveAttribute('lang', 'uz');
    expect(screen.getByText('Эта страница пока доступна только на узбекском языке.')).toBeInTheDocument();
  });

  it('C: ruscha matn bor, faqat ruscha sarlavha yo‘q (API fallback: true, locale: ru) — eslatma chiqmaydi', async () => {
    api.pages.set(
      'ommaviy-oferta',
      pageOf('ommaviy-oferta', 'Ommaviy oferta', { content: docOf('Публичная оферта…'), locale: 'ru', fallback: true }),
    );
    const { container } = await renderPage('ommaviy-oferta', 'ru');
    expect(screen.getByText('Публичная оферта…')).toBeInTheDocument();
    expect(screen.queryByText('Эта страница пока доступна только на узбекском языке.')).toBeNull();
    expect(container.querySelector('article [lang]')).toBeNull();
  });

  it('TC6: qoralama (API 404) — notFound()', async () => {
    await expect(StaticPage(params('uz', 'qoralama-sahifa'))).rejects.toThrow('NEXT_NOT_FOUND');
    expect(pageRequests()).toHaveLength(1);
  });

  it('noto‘g‘ri manzil (katta harf, belgi) — API ga bormasdan 404', async () => {
    await expect(StaticPage(params('uz', 'Aloqa'))).rejects.toThrow('NEXT_NOT_FOUND');
    await expect(StaticPage(params('uz', 'a%2Fb'))).rejects.toThrow('NEXT_NOT_FOUND');
    await expect(StaticPage(params('en', 'aloqa'))).rejects.toThrow('NEXT_NOT_FOUND');
    expect(pageRequests()).toHaveLength(0);
  });

  it('API ishlamasa — xato yuqoriga ketadi (error.tsx «Sahifani ochib bo‘lmadi»), 404 emas', async () => {
    api.down = true;
    await expect(StaticPage(params('uz', 'aloqa'))).rejects.toMatchObject({ code: 'API_UNAVAILABLE' });
  });

  it('matni bo‘sh sahifa — «tayyorlanmoqda», bo‘sh joy emas', async () => {
    api.pages.set('biz-haqimizda', pageOf('biz-haqimizda', 'Biz haqimizda', { content: null }));
    await renderPage('biz-haqimizda');
    expect(screen.getByText('Sahifa matni hozircha tayyorlanmoqda.')).toBeInTheDocument();
  });

  it('mobil: sahifa oxirida «Savolingiz qoldimi?» — Telegram va qo‘ng‘iroq (Contact hodisasi)', async () => {
    await renderPage('biz-haqimizda');
    // Yon ustundagisi (desktop) va sahifa oxiridagisi (mobil) — CSS bilan bittasi ko'rinadi
    const [aside, help] = screen.getAllByRole('region', { name: 'Savolingiz qoldimi?' });
    expect(aside?.closest('aside')).toHaveClass('hidden', 'md:flex');
    expect(help).toHaveClass('md:hidden');
    if (!help) throw new Error('help');
    const telegram = within(help).getByRole('link', { name: 'Telegram' });
    expect(telegram).toHaveAttribute('href', 'https://t.me/nafis_uz');
    expect(within(help).getByRole('link', { name: 'Qoʻngʻiroq' })).toHaveAttribute('href', 'tel:+998901234567');
    fireEvent.click(telegram);
    expect(contactEvents()).toEqual(['Contact']);
  });

  it('metadata: SEO sarlavhasi va hreflang; sahifa yo‘q — «Bu sahifa topilmadi»', async () => {
    api.pages.set(
      'biz-haqimizda',
      pageOf('biz-haqimizda', 'Biz haqimizda', { seo: { title: 'Tarvuz market haqida', description: 'Tavsif' } }),
    );
    const meta = await generateMetadata(params('uz', 'biz-haqimizda'));
    expect(meta.title).toBe('Tarvuz market haqida');
    expect(meta.description).toBe('Tavsif');
    expect(meta.alternates?.canonical).toBe('/uz/page/biz-haqimizda');
    // Layout'dagi umumiy OG maydonlari yo'qolmaydi (Next openGraph ni almashtiradi)
    expect(meta.openGraph).toMatchObject({
      title: 'Tarvuz market haqida',
      description: 'Tavsif',
      siteName: 'Tarvuz market',
      locale: 'uz_UZ',
      type: 'website',
    });
    expect((await generateMetadata(params('ru', 'yoq'))).title).toBe('Страница не найдена');
  });

  it('metadata: admin SEO tavsifini bo‘sh qoldirsa — saytning umumiy tavsifi (layout’dagisi o‘chib ketmaydi)', async () => {
    const meta = await generateMetadata(params('ru', 'aloqa'));
    expect(meta.description).toBe(getT('ru')('meta.description'));
    expect(meta.description).toBeTruthy();
    expect(meta.openGraph).toMatchObject({ description: getT('ru')('meta.description') });
  });
});

describe('Yetkazib berish va to‘lov — narxlar jadvali', () => {
  it('TC4: jadval sozlamadagi narxlar bilan bir xil', async () => {
    await renderPage('yetkazib-berish-va-tolov');
    const table = screen.getByRole('table');
    const rows = within(table)
      .getAllByRole('row')
      .slice(1)
      .map((row) => [
        plain(within(row).getByRole('rowheader').textContent),
        plain(within(row).getByRole('cell').textContent),
      ]);
    expect(rows).toEqual([
      ['Toshkent shahri', '30 000 soʻm'],
      ['Toshkent viloyati', '45 000 soʻm'],
      ['Boshqa viloyatlar', 'Menejer bilan kelishiladi'],
      ['Doʻkondan olib ketishToshkent, Chilonzor tumani, Bunyodkor koʻchasi 1', 'Bepul'],
    ]);
    expect(
      screen.getByText((text) => plain(text) === '500 000 soʻm va undan qimmat buyurtmalarni kuryer bepul yetkazadi.'),
    ).toBeInTheDocument();
  });

  it('S: jadval tor ekranda o‘z ichida suriladi (klaviatura bilan ham), sahifa emas', async () => {
    await renderPage('yetkazib-berish-va-tolov');
    const scroller = screen.getByRole('region', { name: 'Yetkazib berish narxlari' });
    expect(scroller).toHaveClass('overflow-x-auto');
    expect(scroller).toHaveAttribute('tabindex', '0');
    expect(scroller).toContainElement(screen.getByRole('table'));
  });

  it('admin narxni o‘zgartirsa — jadval ham (ruscha)', async () => {
    api.pages.set(
      'yetkazib-berish-va-tolov',
      pageOf('yetkazib-berish-va-tolov', 'Доставка и оплата', {
        delivery: { ...delivery, tashkentCity: 35_000, otherRegions: 0, freeFrom: null, pickupAddress: null },
      }),
    );
    await renderPage('yetkazib-berish-va-tolov', 'ru');
    expect(screen.getByRole('row', { name: named('Ташкент 35 000 сум') })).toBeInTheDocument();
    expect(screen.getByRole('row', { name: named('Другие регионы Бесплатно') })).toBeInTheDocument();
    expect(screen.queryByText(/курьер доставит бесплатно/)).toBeNull();
    expect(screen.queryByText('Самовывоз из магазина')).toBeNull();
  });

  it('«bepul yetkazish chegarasi» 0 — checkout kabi hamma hudud bepul, eslatma yo‘q', async () => {
    api.pages.set(
      'yetkazib-berish-va-tolov',
      pageOf('yetkazib-berish-va-tolov', 'Yetkazib berish va toʻlov', { delivery: { ...delivery, freeFrom: 0 } }),
    );
    await renderPage('yetkazib-berish-va-tolov');
    const prices = within(screen.getByRole('table'))
      .getAllByRole('row')
      .slice(1)
      .map((row) => plain(within(row).getByRole('cell').textContent));
    expect(prices).toEqual(['Bepul', 'Bepul', 'Bepul', 'Bepul']);
    expect(screen.queryByText(/kuryer bepul yetkazadi/)).toBeNull();
  });
});

describe('Aloqa — kontaktlar va xarita', () => {
  /** Xarita maydoni o'lchami (jsdom o'lchamaydi): telefondagi kabi 356×300 */
  const mapArea = { width: 356, height: 300 };
  beforeEach(() => {
    Object.assign(mapArea, { width: 356, height: 300 });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
      () => ({ ...mapArea, x: 0, y: 0, top: 0, left: 0, right: mapArea.width, bottom: mapArea.height }) as DOMRect,
    );
  });
  afterEach(() => vi.restoreAllMocks());

  it('TC3: telefon, Telegram, Instagram — to‘g‘ri havolalar; telefon va Telegram Contact yuboradi', async () => {
    await renderPage('aloqa');
    const cards = screen.getByRole('list', { name: 'Kontaktlar' });
    const phone = within(cards).getByRole('link', { name: /\+998 90 123 45 67/ });
    const telegram = within(cards).getByRole('link', { name: /@nafis_uz/ });
    const instagram = within(cards).getByRole('link', { name: /@nafis\.uz/ });
    expect(phone).toHaveAttribute('href', 'tel:+998901234567');
    expect(telegram).toHaveAttribute('href', 'https://t.me/nafis_uz');
    expect(telegram).toHaveAttribute('target', '_blank');
    expect(instagram).toHaveAttribute('href', 'https://www.instagram.com/nafis.uz/');
    expect(instagram).toHaveAttribute('rel', 'noopener noreferrer');
    expect(within(cards).getByText('Har kuni 9:00–21:00')).toBeInTheDocument();

    fireEvent.click(phone);
    fireEvent.click(telegram);
    fireEvent.click(instagram);
    expect(contactEvents()).toEqual(['Contact', 'Contact']);
  });

  it('TC2: xarita do‘kon manzili bilan; «Xaritada ochish» → Yandex, yana Google havolasi', async () => {
    const { container } = await renderPage('aloqa');
    const frame = container.querySelector('iframe');
    expect(frame).toHaveAttribute('title', `Doʻkon joylashuvi xaritasi: ${shop.address}`);
    expect(frame).toHaveAttribute('loading', 'lazy');
    const src = new URL(frame?.getAttribute('src') ?? '');
    expect(src.origin + src.pathname).toBe('https://yandex.uz/map-widget/v1/');
    expect(src.searchParams.get('text')).toBe(shop.address);
    expect(src.searchParams.get('ol')).toBe('geo');

    const open = screen.getByRole('link', { name: /Xaritada ochish/ });
    expect(new URL(open.getAttribute('href') ?? '').hostname).toBe('yandex.uz');
    expect(open).toHaveAttribute('target', '_blank');
    const google = screen.getByRole('link', { name: /Google xaritada/ });
    expect(new URL(google.getAttribute('href') ?? '').searchParams.get('query')).toBe(shop.address);
  });

  it('xarita maydoni kichik — iframe Yandex nuqta qo‘yadigan o‘lchamda (≥ 480×420) chiziladi va kichraytiriladi', async () => {
    const first = await renderPage('aloqa');
    let frame = first.container.querySelector('iframe');
    expect(frame?.style.width).toBe('499px');
    expect(frame?.style.height).toBe('420px');
    expect(parseFloat(frame?.style.transform.replace('scale(', '') ?? '')).toBeCloseTo(300 / 420, 5);
    first.unmount();

    // Katta maydon — kichraytirilmaydi
    Object.assign(mapArea, { width: 900, height: 480 });
    const second = await renderPage('aloqa');
    frame = second.container.querySelector('iframe');
    expect(frame?.style.width).toBe('900px');
    expect(frame?.style.transform).toBe('scale(1)');
  });

  it('C: xarita yuklanmasa (JavaScript o‘chiq, Yandex ochilmaydi) — chizma, manzil matni va havolalar bor', async () => {
    Object.assign(mapArea, { width: 0, height: 0 });
    const { container } = await renderPage('aloqa');
    expect(container.querySelector('iframe')).toBeNull();
    expect(screen.getByText('Tarvuz market doʻkoni')).toBeInTheDocument();
    const caption = container.querySelector('figcaption');
    expect(caption).toHaveTextContent(`Manzil${shop.address}`);
    expect(within(caption as HTMLElement).getByRole('link', { name: /Xaritada ochish/ })).toBeInTheDocument();
    expect(within(caption as HTMLElement).getByRole('link', { name: /Google xaritada/ })).toBeInTheDocument();
  });

  it('S: xarita sahifa surilishini ushlamaydi — bosilgandagina ishlaydi, «×» bilan qaytadi', async () => {
    const { container } = await renderPage('aloqa');
    const frame = container.querySelector('iframe');
    expect(frame).toHaveClass('pointer-events-none');
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Xaritani surish uchun bosing' })));
    expect(frame).not.toHaveClass('pointer-events-none');
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Xaritadan chiqish' })));
    expect(frame).toHaveClass('pointer-events-none');
    // Sichqoncha xaritadan chiqsa ham
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Xaritani surish uchun bosing' })));
    fireEvent.pointerLeave(container.querySelector('figure') as HTMLElement, { pointerType: 'mouse' });
    expect(frame).toHaveClass('pointer-events-none');
  });

  it('klaviatura: Enter — fokus «×» ga, «×» yoki Escape — fokus xarita tugmasiga qaytadi (yo‘qolmaydi)', async () => {
    await renderPage('aloqa');
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Xaritani surish uchun bosing' })));
    const close = screen.getByRole('button', { name: 'Xaritadan chiqish' });
    expect(close).toHaveFocus();
    act(() => fireEvent.keyDown(close, { key: 'Escape' }));
    expect(screen.getByRole('button', { name: 'Xaritani surish uchun bosing' })).toHaveFocus();
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Xaritani surish uchun bosing' })));
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Xaritadan chiqish' })));
    expect(screen.getByRole('button', { name: 'Xaritani surish uchun bosing' })).toHaveFocus();
  });

  it('manzil kiritilmagan — xarita yo‘q, kartalar bor; kontakt umuman yo‘q — bo‘lim yo‘q', async () => {
    api.pages.set('aloqa', pageOf('aloqa', 'Aloqa', { contacts: { ...shop, address: null } }));
    const first = await renderPage('aloqa');
    expect(first.container.querySelector('iframe')).toBeNull();
    expect(screen.getByRole('list', { name: 'Kontaktlar' })).toBeInTheDocument();
    first.unmount();

    api.pages.set(
      'aloqa',
      pageOf('aloqa', 'Aloqa', {
        contacts: { ...shop, phone: null, telegram: null, instagram: null, workingHours: null, address: null },
      }),
    );
    await renderPage('aloqa');
    expect(screen.queryByRole('list', { name: 'Kontaktlar' })).toBeNull();
    expect(screen.getByText('Aloqa — admin matni')).toBeInTheDocument();
  });
});
