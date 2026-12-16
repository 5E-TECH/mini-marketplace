import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { StrictMode, type ReactNode } from 'react';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { getMessages, getT } from '@/i18n';
import type { Locale } from '@/i18n/config';
import { I18nProvider } from '@/i18n/provider';
import { readAttribution, resetAttributionMemory } from '@/lib/analytics/attribution';
import type { MenuCategory, ShopInfo } from '@/lib/api/types';
import { CART_STORAGE_KEY } from '@/lib/cart/store';
import { AnnouncementBar } from './AnnouncementBar';
import { AttributionCapture } from './AttributionCapture';
import { CartLink } from './CartLink';
import { FloatingContact } from './FloatingContact';
import { MobileMenu } from './MobileMenu';
import { SimpleHeader } from './SimpleHeader';
import { SiteFooter } from './SiteFooter';
import { SiteHeader } from './SiteHeader';

const navigation = vi.hoisted(() => ({ pathname: '/uz', push: vi.fn() }));
vi.mock('next/navigation', () => ({
  usePathname: () => navigation.pathname,
  useRouter: () => ({ push: navigation.push }),
  useSearchParams: () => new URLSearchParams(),
}));

// jsdom'da <dialog> modal rejimi yo'q — brauzerdagidek ochiladi/yopiladi
beforeAll(() => {
  const proto = HTMLDialogElement.prototype;
  if (!proto.showModal || !String(proto.showModal).includes('[native code]')) {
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

// jsdom'da matchMedia yo'q: ekran kengligi qo'lda almashtiriladi (mobil ↔ desktop)
type MediaListener = (event: { matches: boolean }) => void;
const media = { listeners: new Set<MediaListener>() };
const setDesktop = (matches: boolean) =>
  act(() => {
    for (const listener of media.listeners) listener({ matches });
  });

const fetchMock = vi.fn(() => Promise.resolve(new Response(null, { status: 202 })));
const scrollToMock = vi.fn();
beforeEach(() => {
  scrollToMock.mockClear();
  vi.stubGlobal('scrollTo', scrollToMock);
  navigation.pathname = '/uz';
  window.localStorage.clear();
  fetchMock.mockClear();
  vi.stubGlobal('fetch', fetchMock);
  media.listeners.clear();
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener: (_: 'change', listener: MediaListener) => media.listeners.add(listener),
    removeEventListener: (_: 'change', listener: MediaListener) => media.listeners.delete(listener),
  }));
});
afterEach(() => vi.unstubAllGlobals());

const shop: ShopInfo = {
  name: 'Tarvuz market',
  phone: '+998712000000',
  telegram: 'nafis_uz',
  instagram: 'nafis.uz',
  facebook: null,
  youtube: null,
  tiktok: null,
  address: 'Toshkent, Chilonzor tumani',
  workingHours: 'Har kuni 9:00–21:00',
};

const categories: MenuCategory[] = [
  {
    slug: 'kiyim',
    name: 'Kiyim',
    icon: null,
    showOnHome: true,
    count: 28,
    children: [
      ['futbolkalar', 'Futbolkalar', 9],
      ['shimlar', 'Shimlar', 5],
      ['sviterlar', 'Sviterlar', 5],
      ['kurtkalar', 'Kurtkalar', 4],
      ['hudilar', 'Hudilar', 5],
    ].map(([slug, name, count]) => ({
      slug: slug as string,
      name: name as string,
      icon: null,
      count: count as number,
    })),
  },
  { slug: 'uy-uchun', name: 'Uy uchun', icon: null, showOnHome: false, count: 2, children: [] },
];

const pages = [
  { slug: 'biz-haqimizda', title: 'Biz haqimizda' },
  { slug: 'ommaviy-oferta', title: 'Ommaviy oferta' },
];

function wrap(ui: ReactNode, locale: Locale = 'uz') {
  return render(
    <I18nProvider locale={locale} messages={getMessages(locale)}>
      {ui}
    </I18nProvider>,
  );
}

function sentEvents() {
  return fetchMock.mock.calls.map(
    (call) => JSON.parse((call as unknown as [string, RequestInit])[1].body as string).event,
  );
}

describe('MobileMenu', () => {
  const renderMenu = (props: Partial<Parameters<typeof MobileMenu>[0]> = {}) =>
    wrap(<MobileMenu categories={categories} promo={null} pages={pages} shop={shop} {...props} />);

  it('TC1: ochiladi, × va tashqarini bosish yopadi; ochiq paytda sahifa surilmaydi', () => {
    renderMenu();
    const trigger = screen.getByRole('button', { name: 'Menyu' });
    const dialog = document.querySelector('dialog')!;
    expect(dialog.open).toBe(false);
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    // Sahifa pastroqqa surilgan holda ochiladi — body o'sha joyda qotadi (iOS Safari ham surolmaydi)
    vi.stubGlobal('scrollY', 640);
    fireEvent.click(trigger);
    expect(dialog.open).toBe(true);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(document.documentElement.style.overflow).toBe('hidden');
    expect(document.body.style.position).toBe('fixed');
    expect(document.body.style.top).toBe('-640px');

    // Menyu ochiq paytda boshqa kod qo'ygan uslub yopilgandan keyin ham qoladi (FloatingOffset)
    document.documentElement.style.setProperty('--floating-offset', '76px');

    // × (panel sarlavhasidagi birinchi «Menyuni yopish») — body bo'shatiladi, scroll joyiga qaytadi
    fireEvent.click(within(dialog).getAllByRole('button', { name: 'Menyuni yopish', hidden: true })[0]!);
    expect(dialog.open).toBe(false);
    expect(document.documentElement.style.overflow).toBe('');
    expect(document.body.style.position).toBe('');
    expect(document.body.style.top).toBe('');
    expect(scrollToMock).toHaveBeenLastCalledWith(0, 640);
    expect(document.documentElement.style.getPropertyValue('--floating-offset')).toBe('76px');
    document.documentElement.style.removeProperty('--floating-offset');
    vi.stubGlobal('scrollY', 0);

    // Tashqi qorong'i joy
    fireEvent.click(trigger);
    const outside = within(dialog).getAllByRole('button', { name: 'Menyuni yopish', hidden: true })[1]!;
    expect(outside).toHaveAttribute('tabindex', '-1');
    fireEvent.click(outside);
    expect(dialog.open).toBe(false);
    expect(media.listeners.size).toBe(0);

    // Ochiq menyu bilan oyna desktop kengligiga kengaytirildi — menyu yopiladi, scroll qaytadi
    fireEvent.click(trigger);
    expect(media.listeners.size).toBe(1);
    setDesktop(true);
    expect(dialog.open).toBe(false);
    expect(document.body.style.position).toBe('');
  });

  it('TC1–TC2: kategoriyalar 2 darajada, soni bilan; «Kiyim» → 5 bola, havolalar katalogga', () => {
    renderMenu();
    fireEvent.click(screen.getByRole('button', { name: 'Menyu' }));
    const kiyim = screen.getByRole('button', { name: /Kiyim\s*28/, hidden: true });
    expect(kiyim).toHaveAttribute('aria-expanded', 'false');
    const panel = document.getElementById(kiyim.getAttribute('aria-controls')!)!;
    expect(panel).not.toBeVisible();

    fireEvent.click(kiyim);
    expect(kiyim).toHaveAttribute('aria-expanded', 'true');
    expect(panel).toBeVisible();
    const links = within(panel).getAllByRole('link', { hidden: true });
    expect(links).toHaveLength(6);
    expect(links[0]).toHaveTextContent('Hammasini koʻrish28');
    expect(links[0]).toHaveAttribute('href', '/uz/catalog/kiyim');
    expect(links.slice(1).map((link) => link.getAttribute('href'))).toEqual([
      '/uz/catalog/futbolkalar',
      '/uz/catalog/shimlar',
      '/uz/catalog/sviterlar',
      '/uz/catalog/kurtkalar',
      '/uz/catalog/hudilar',
    ]);
    expect(links[1]).toHaveTextContent('Futbolkalar9');

    // Bolasiz kategoriya — to'g'ridan-to'g'ri havola
    expect(screen.getByRole('link', { name: /Uy uchun\s*2/, hidden: true })).toHaveAttribute(
      'href',
      '/uz/catalog/uy-uchun',
    );

    // Havola bosilsa menyu yopiladi
    fireEvent.click(links[1]!);
    expect(document.querySelector('dialog')!.open).toBe(false);
  });

  it('katalog sahifasida ochilsa — joriy bo‘lim ochiq turadi', () => {
    navigation.pathname = '/uz/catalog/shimlar';
    renderMenu();
    fireEvent.click(screen.getByRole('button', { name: 'Menyu' }));
    expect(screen.getByRole('button', { name: /Kiyim/, hidden: true })).toHaveAttribute('aria-expanded', 'true');
  });

  it('boshqa sahifaga o‘tilganda yopiladi', () => {
    const { rerender } = renderMenu();
    fireEvent.click(screen.getByRole('button', { name: 'Menyu' }));
    navigation.pathname = '/uz/catalog/kiyim';
    rerender(
      <I18nProvider locale="uz" messages={getMessages('uz')}>
        <MobileMenu categories={categories} promo={null} pages={pages} shop={shop} />
      </I18nProvider>,
    );
    expect(document.querySelector('dialog')!.open).toBe(false);
    // Yangi sahifa o'z boshidan ochiladi — eski scroll joyi qaytarilmaydi
    expect(scrollToMock).not.toHaveBeenCalled();
    expect(document.body.style.position).toBe('');
  });

  it('C: 30 ta kategoriya — hammasi ro‘yxatda (panel ichida suriladi)', () => {
    const many = Array.from({ length: 30 }, (_, i) => ({
      slug: `k-${i}`,
      name: `Kategoriya ${i + 1}`,
      icon: null,
      showOnHome: false,
      count: i + 1,
      children: [],
    }));
    renderMenu({ categories: many });
    expect(screen.getAllByRole('link', { name: /^Kategoriya \d+/, hidden: true })).toHaveLength(30);
  });

  it('aksiyalar kartasi, «Xaridorlarga» sahifalari va til', () => {
    renderMenu({ promo: { names: 'Kuzgi aksiya · Sumkalar haftaligi', badge: '−20%' } });
    const promo = screen.getByRole('link', { name: /Aksiyalar/, hidden: true });
    expect(promo).toHaveAttribute('href', '/uz/promotions');
    expect(promo).toHaveTextContent('Kuzgi aksiya · Sumkalar haftaligi');
    expect(promo).toHaveTextContent('−20%');
    expect(screen.getByRole('link', { name: 'Ommaviy oferta', hidden: true })).toHaveAttribute(
      'href',
      '/uz/page/ommaviy-oferta',
    );
    expect(screen.getByRole('link', { name: 'Русский', hidden: true })).toHaveAttribute('href', '/ru');
  });

  it('TC5: telefon → tel:, Telegram → do‘kon akkaunti; ikkalasi Contact hodisasini yuboradi', () => {
    renderMenu();
    const call = screen.getByRole('link', { name: 'Qoʻngʻiroq', hidden: true });
    const telegram = screen.getByRole('link', { name: 'Telegram', hidden: true });
    expect(call).toHaveAttribute('href', 'tel:+998712000000');
    expect(telegram).toHaveAttribute('href', 'https://t.me/nafis_uz');
    expect(telegram).toHaveAttribute('target', '_blank');
    expect(screen.getByText('+998 71 200 00 00')).toBeInTheDocument();

    fireEvent.click(call);
    fireEvent.click(telegram);
    expect(sentEvents()).toEqual(['Contact', 'Contact']);

    // Instagram — Contact emas
    fireEvent.click(screen.getByRole('link', { name: 'Instagram', hidden: true }));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('kontakt kiritilmagan bo‘lsa — bo‘sh tugma chiqmaydi', () => {
    renderMenu({ shop: { ...shop, phone: null, telegram: null, instagram: null, address: null, workingHours: null } });
    expect(screen.queryByRole('link', { name: 'Telegram', hidden: true })).toBeNull();
    expect(screen.queryByText('Savollar boʻlsa, qoʻngʻiroq qiling')).toBeNull();
  });

  it('telefon yo‘q, Telegram bor — «qo‘ng‘iroq qiling» yozilmaydi, faqat Telegram tugmasi', () => {
    renderMenu({ shop: { ...shop, phone: null, instagram: null } });
    expect(screen.queryByText('Savollar boʻlsa, qoʻngʻiroq qiling')).toBeNull();
    expect(screen.getByText('Aloqa')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Telegram', hidden: true })).toHaveAttribute(
      'href',
      'https://t.me/nafis_uz',
    );
    expect(screen.queryByRole('link', { name: /Qoʻngʻiroq/, hidden: true })).toBeNull();
  });
});

describe('CartLink', () => {
  it('TC3: savatdagi soni ko‘rinadi va yangilanadi; C: 120 → «99+»', () => {
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({ items: [{ productId: 1, quantity: 2 }] }));
    wrap(<CartLink variant="icon" />);
    const link = screen.getByRole('link');
    expect(link).toHaveAttribute('href', '/uz/cart');
    expect(link).toHaveAccessibleName('Savat, 2 ta mahsulot');
    expect(link).toHaveTextContent('2');

    act(() => {
      window.localStorage.setItem(
        CART_STORAGE_KEY,
        JSON.stringify({
          items: [
            { productId: 1, quantity: 99 },
            { productId: 2, quantity: 21 },
          ],
        }),
      );
      window.dispatchEvent(new StorageEvent('storage', { key: CART_STORAGE_KEY }));
    });
    expect(link).toHaveTextContent('99+');
    expect(link).toHaveAccessibleName('Savat, 120 ta mahsulot');
  });

  it('bo‘sh savat — belgisiz; ruscha nomda son shakli to‘g‘ri', () => {
    const { unmount } = wrap(<CartLink variant="button" />);
    expect(screen.getByRole('link')).toHaveAccessibleName('Savat');
    expect(screen.getByRole('link')).toHaveTextContent(/^Savat$/);
    unmount();

    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({ items: [{ productId: 1, quantity: 2 }] }));
    wrap(<CartLink variant="button" />, 'ru');
    expect(screen.getByRole('link')).toHaveAccessibleName('Корзина, 2 товара');
    expect(screen.getByRole('link')).toHaveAttribute('href', '/ru/cart');
  });
});

describe('AttributionCapture', () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'http://api.test');
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    window.history.replaceState(null, '', '/');
    window.sessionStorage.clear();
    resetAttributionMemory();
  });

  const visits = () =>
    (fetchMock.mock.calls as unknown as [string, RequestInit][])
      .filter(([url]) => String(url) === 'http://api.test/track/visit')
      .map(([, init]) => ({ body: JSON.parse(String(init.body)) as Record<string, unknown>, init }));

  it('reklamadan sarlavhasiz buyurtma sahifasiga tushgan mijoz manbasi savat buyurtmasiga ham oʻtadi (FE-08 → FE-10)', () => {
    window.history.replaceState(null, '', '/uz/order/polo?utm_source=ig&utm_campaign=yoz&fbclid=f1');
    render(<AttributionCapture />);
    // Mijoz logotip orqali saytga o'tib, savatdan buyurtma beradi
    window.history.replaceState(null, '', '/uz/cart');
    expect(readAttribution()).toEqual({
      utm: { source: 'ig', campaign: 'yoz' },
      fbclid: 'f1',
      landingPath: '/uz/order/polo',
    });
  });

  it.each(['/uz/cart/thank-you/0f8e2a1c-3b4d-4e5f-8a9b-0c1d2e3f4a5b', '/ru/order/polo/success?t=abc'])(
    'rahmat sahifasi (%s) kirish sahifasi boʻlib yozilmaydi',
    (path) => {
      window.history.replaceState(null, '', path);
      render(<AttributionCapture />);
      expect(readAttribution()).toEqual({});
      expect(window.sessionStorage.length).toBe(0);
    },
  );

  it('UTMsiz kirish — faqat sessiyaning birinchi sahifasi', () => {
    window.history.replaceState(null, '', '/uz/order/polo?ref=x');
    render(<AttributionCapture />);
    expect(readAttribution()).toEqual({ landingPath: '/uz/order/polo?ref=x' });
  });

  it('META-05: reklama havolasi bilan kirish — «Reklama havolalari» bosishi (POST /track/visit) bir marta', () => {
    window.history.replaceState(
      null,
      '',
      '/uz/promotions?utm_source=Instagram&utm_medium=paid_social&utm_campaign=kuzgi_aksiya&utm_content=Reels%203&promotion=3&fbclid=f1',
    );
    // StrictMode effektni ikki marta chaqiradi, til almashganda layout qayta chiziladi — bosish bitta
    const { unmount } = render(
      <StrictMode>
        <AttributionCapture />
      </StrictMode>,
    );
    unmount();
    render(<AttributionCapture />);
    expect(visits()).toHaveLength(1);
    const [visit] = visits();
    expect(visit?.body).toEqual({
      sessionId: expect.stringMatching(/^[A-Za-z0-9_-]{8,64}$/),
      path: '/uz/promotions?promotion=3',
      utm: { source: 'instagram', medium: 'paid_social', campaign: 'kuzgi_aksiya', content: 'Reels 3' },
    });
    expect(visit?.init).toMatchObject({ method: 'POST', keepalive: true, credentials: 'omit' });
    // Sessiya identifikatori — mahsulot ko'rishlari bilan bir xil (sessionStorage)
    expect(visit?.body.sessionId).toBe(window.sessionStorage.getItem('nafis:session:v1'));
  });

  it.each([
    ['UTMsiz', '/uz/product/polo', ''],
    ['faqat fbclid (utm_source yo‘q)', '/uz/product/polo?fbclid=f1&utm_campaign=kuz', ''],
    ['o‘z saytimizdagi UTM li havola', '/uz/catalog/kiyim?utm_source=banner', 'http://localhost:3000/uz'],
    ['rahmat sahifasi', '/uz/order/polo/success?t=abc&utm_source=ig', ''],
  ])('%s — bosish yuborilmaydi', (_, path, referrer) => {
    vi.spyOn(document, 'referrer', 'get').mockReturnValue(
      referrer.replace('http://localhost:3000', window.location.origin),
    );
    window.history.replaceState(null, '', path);
    render(<AttributionCapture />);
    expect(visits()).toHaveLength(0);
  });

  it('META-05 TC6: til almashtirilganda utm va fbclid manzilda qoladi, manba o‘zgarmaydi', () => {
    navigation.pathname = '/uz/order/polo';
    navigation.push.mockClear();
    window.history.replaceState(null, '', '/uz/order/polo?utm_source=ig&utm_content=Reels%203&fbclid=f1');
    render(<AttributionCapture />);
    wrap(<LanguageSwitcher />);
    fireEvent.click(screen.getByRole('link', { name: 'Русский' }));
    expect(navigation.push).toHaveBeenCalledWith('/ru/order/polo?utm_source=ig&utm_content=Reels%203&fbclid=f1');
    // Yangi tildagi sahifa (layout qayta o'rnatiladi) — manba o'sha, bosish qayta sanalmaydi
    window.history.replaceState(null, '', '/ru/order/polo?utm_source=ig&utm_content=Reels%203&fbclid=f1');
    render(<AttributionCapture />);
    expect(readAttribution()).toEqual({
      utm: { source: 'ig', content: 'Reels 3' },
      fbclid: 'f1',
      landingPath: '/uz/order/polo',
    });
    expect(visits()).toHaveLength(1);
  });

  it('META-05 C4: ichki banner (UTM bilan) va til almashtirish — reklama manbasi o‘zgarmaydi, banner bosish emas', () => {
    vi.spyOn(document, 'referrer', 'get').mockReturnValue('https://l.instagram.com/');
    window.history.replaceState(null, '', '/uz/product/polo?utm_source=instagram&utm_campaign=kuz');
    render(<AttributionCapture />);
    // Bannerdagi ichki havola (Link, layout qoladi), keyin «RU» (layout qayta o'rnatiladi) — referrer hali Instagram
    window.history.replaceState(null, '', '/ru/promotions?promotion=3&utm_source=banner&utm_campaign=bahor');
    render(<AttributionCapture />);
    expect(readAttribution().utm).toEqual({ source: 'instagram', campaign: 'kuz' });
    expect(visits().map(({ body }) => body.utm)).toEqual([{ source: 'instagram', campaign: 'kuz' }]);
  });

  it('cookie va xotira o‘chirilgan — xato yo‘q, manba va bosish sahifa xotirasida', () => {
    const denied = () => {
      throw new DOMException('The operation is insecure.', 'SecurityError');
    };
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(denied);
    vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(denied);
    window.history.replaceState(null, '', '/ru/order/polo?utm_source=ig&utm_campaign=yoz');
    expect(() => render(<AttributionCapture />)).not.toThrow();
    expect(visits()).toHaveLength(1);
    window.history.replaceState(null, '', '/ru/cart');
    expect(readAttribution()).toEqual({ utm: { source: 'ig', campaign: 'yoz' }, landingPath: '/ru/order/polo' });
  });
});

describe('SiteFooter', () => {
  const renderFooter = (overrides: Partial<ShopInfo> = {}, showPromotions = true) =>
    wrap(
      <SiteFooter
        locale="uz"
        t={getT('uz')}
        shop={{ ...shop, ...overrides }}
        categories={categories}
        pages={pages}
        showPromotions={showPromotions}
      />,
    );

  it('TC6–TC7: kontaktlar sozlamadan, havolalar to‘g‘ri sahifaga', () => {
    renderFooter({ phone: '+998901234567' });
    const footer = screen.getByRole('contentinfo');
    const phoneLinks = within(footer).getAllByRole('link', { name: '+998 90 123 45 67', hidden: true });
    expect(phoneLinks[0]).toHaveAttribute('href', 'tel:+998901234567');

    const hrefs = within(footer)
      .getAllByRole('link', { hidden: true })
      .map((link) => link.getAttribute('href'));
    expect(hrefs).toEqual(
      expect.arrayContaining([
        '/uz',
        '/uz/catalog/kiyim',
        '/uz/promotions',
        '/uz/page/biz-haqimizda',
        '/uz/page/ommaviy-oferta',
        'https://t.me/nafis_uz',
        'https://www.instagram.com/nafis.uz/',
        '/ru',
      ]),
    );
    // O'lik havola yo'q
    for (const href of hrefs) expect(href).toMatch(/^(\/(uz|ru)(\/|$)|https:\/\/|tel:\+)/);
    expect(footer).toHaveTextContent(`© ${new Date().getFullYear()} Tarvuz market`);
    // Logotip — to'q fon varianti, bosh sahifaga havola
    const logo = within(footer).getByRole('link', { name: 'Tarvuz market' });
    expect(logo).toHaveAttribute('href', '/uz');
    expect(within(logo).getByRole('img', { name: 'Tarvuz market' }).querySelector('path')).toHaveClass(
      'fill-logo-cream',
    );
  });

  it('C: ijtimoiy tarmoq kiritilmagan — ikonkasi chiqmaydi', () => {
    renderFooter({ instagram: null, telegram: null, youtube: 'https://youtube.com/@nafis' });
    expect(screen.queryAllByRole('link', { name: 'Instagram', hidden: true })).toHaveLength(0);
    expect(screen.queryAllByRole('link', { name: 'Telegram', hidden: true })).toHaveLength(0);
    expect(screen.getAllByRole('link', { name: 'YouTube', hidden: true })[0]).toHaveAttribute(
      'href',
      'https://youtube.com/@nafis',
    );
  });

  it('Telegram ikonkasi Contact hodisasini yuboradi', () => {
    renderFooter();
    fireEvent.click(screen.getAllByRole('link', { name: 'Telegram', hidden: true })[0]!);
    expect(sentEvents()).toEqual(['Contact']);
  });
});

describe('SiteHeader', () => {
  it('logotip «Tarvuz market»: telefon va desktop qatorida bosh sahifaga havola, och fon varianti', () => {
    wrap(
      <SiteHeader locale="ru" t={getT('ru')} categories={categories} promo={null} pages={pages} shop={shop} />,
      'ru',
    );
    const header = screen.getByRole('banner');
    // Telefon va desktop qatori (CSS bilan bittasi ko'rinadi); yopiq menyudagi logotip hisobga kirmaydi
    const logos = within(header).getAllByRole('link', { name: 'Tarvuz market' });
    expect(logos).toHaveLength(2);
    for (const link of logos) {
      expect(link).toHaveAttribute('href', '/ru');
      const img = within(link).getByRole('img', { name: 'Tarvuz market' });
      expect(img.querySelector('path')).toHaveClass('fill-logo-ink');
    }
    // Menyu ochilganda uning sarlavhasida ham logotip
    fireEvent.click(screen.getByRole('button', { name: 'Меню' }));
    const dialog = document.querySelector('dialog')!;
    expect(within(dialog).getByRole('link', { name: 'Tarvuz market', hidden: true })).toHaveAttribute('href', '/ru');
  });

  it('desktop: kategoriyalar, aksiyalar, qidiruv formasi va savat; ko‘p kategoriya → «Barcha kategoriyalar»', () => {
    const many = Array.from({ length: 9 }, (_, i) => ({ ...categories[1]!, slug: `k-${i}`, name: `K${i}` }));
    wrap(
      <SiteHeader
        locale="uz"
        t={getT('uz')}
        categories={many}
        promo={{ names: 'Kuzgi aksiya', badge: '−20%' }}
        pages={pages}
        shop={shop}
      />,
    );
    const nav = screen.getByRole('navigation', { name: 'Kategoriyalar' });
    const names = within(nav)
      .getAllByRole('link')
      .map((link) => link.textContent);
    expect(names).toEqual(['K0', 'K1', 'K2', 'K3', 'K4', 'K5', 'Barcha kategoriyalar', 'Aksiyalar']);
    const search = screen.getByRole('search');
    expect(search).toHaveAttribute('action', '/uz/search');
    // Sarlavha bitta qatorda: sig'magan kategoriyalar «Yana» ga o'tadi (HeaderNav), qidiruv 200 px dan qisqarmaydi —
    // har qanday enda (240 px da 1280 px dagi qatorga seed'dagi 5 kategoriya sig'masdi, QA a3-rv-R3)
    expect(search).toHaveClass('min-w-[200px]', 'flex-[1_1_200px]');
    expect(search.className).not.toMatch(/lg:(min-w|flex)-/);
    // FE-05: maydon — takliflar bilan combobox
    expect(within(search).getByRole('combobox')).toHaveAttribute('name', 'q');
    expect(screen.getAllByRole('link', { name: 'Savat' })).toHaveLength(2);

    // Til: ko'rinadigan «UZ»/«RU» nomning boshida qoladi (ovozli boshqaruv «RU» deb bosa oladi)
    const ru = screen.getAllByRole('link', { name: 'RU (Русский)' });
    expect(ru.length).toBeGreaterThan(0);
    expect(ru[0]).toHaveAttribute('href', '/ru');
    expect(screen.getAllByRole('link', { name: 'UZ (Oʻzbekcha)' })[0]).toHaveAttribute('aria-current', 'true');
  });
});

describe('SimpleHeader (404, xato sahifasi)', () => {
  it('logotip «Tarvuz market» — bosh sahifaga; til — ixcham «UZ · RU» (telefonda logotip 20 px dan kichraymaydi)', () => {
    navigation.pathname = '/ru/yoq-sahifa';
    wrap(<SimpleHeader locale="ru" />, 'ru');
    const header = screen.getByRole('banner');
    const logo = within(header).getByRole('link', { name: 'Tarvuz market' });
    expect(logo).toHaveAttribute('href', '/ru');
    expect(within(logo).getByRole('img', { name: 'Tarvuz market' })).toHaveClass('h-7', 'md:h-6');
    const nav = within(header).getByRole('navigation', { name: 'Язык' });
    // To'liq «Oʻzbekcha | Русский» (~190 px) emas — «UZ · RU» (~85 px)
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['UZ (Oʻzbekcha)', 'RU (Русский)']);
    expect(within(nav).getByRole('link', { name: 'RU (Русский)' })).toHaveAttribute('aria-current', 'true');
    expect(within(nav).getByRole('link', { name: 'UZ (Oʻzbekcha)' })).toHaveAttribute('href', '/uz/yoq-sahifa');
    expect(logo.parentElement).toHaveClass('gap-4');
  });
});

describe('FloatingContact', () => {
  const t = getT('uz');

  it('Telegram bor — «Telegramda yozish», bosilsa Contact', () => {
    wrap(<FloatingContact shop={shop} t={t} />);
    const button = screen.getByRole('link', { name: 'Telegramda yozish' });
    expect(button).toHaveAttribute('href', 'https://t.me/nafis_uz');
    fireEvent.click(button);
    expect(sentEvents()).toEqual(['Contact']);
  });

  it('Telegram yo‘q — qo‘ng‘iroq; hech narsa yo‘q — chiqmaydi', () => {
    const { unmount } = wrap(<FloatingContact shop={{ ...shop, telegram: null }} t={t} />);
    expect(screen.getByRole('link', { name: 'Qoʻngʻiroq' })).toHaveAttribute('href', 'tel:+998712000000');
    unmount();
    const { container } = wrap(<FloatingContact shop={{ ...shop, telegram: null, phone: null }} t={t} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('AnnouncementBar', () => {
  it('sayt yo‘li til bilan, tashqi havola yangi oynada, o‘chirilgan — chiqmaydi', () => {
    const { unmount } = render(<AnnouncementBar locale="ru" announcement={{ text: 'Акция', path: '/promotions' }} />);
    expect(screen.getByRole('link', { name: 'Акция' })).toHaveAttribute('href', '/ru/promotions');
    unmount();

    const second = render(<AnnouncementBar locale="uz" announcement={{ text: 'Kanal', path: 'https://t.me/nafis' }} />);
    expect(screen.getByRole('link', { name: 'Kanal' })).toHaveAttribute('target', '_blank');
    second.unmount();

    // Admin katta harf bilan yozgan sxema ham tashqi havola
    const upper = render(<AnnouncementBar locale="uz" announcement={{ text: 'Sayt', path: 'HTTPS://nafis.uz/x' }} />);
    expect(screen.getByRole('link', { name: 'Sayt' })).toHaveAttribute('href', 'HTTPS://nafis.uz/x');
    upper.unmount();

    // Xavfli sxema havola bo'lmaydi — oddiy matn
    const unsafe = render(
      <AnnouncementBar locale="uz" announcement={{ text: 'Xavfli', path: 'javascript:alert(1)' }} />,
    );
    expect(screen.queryByRole('link')).toBeNull();
    unsafe.unmount();

    const third = render(<AnnouncementBar locale="uz" announcement={{ text: 'Faqat matn', path: null }} />);
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText('Faqat matn')).toBeInTheDocument();
    third.unmount();

    const { container } = render(<AnnouncementBar locale="uz" announcement={null} />);
    expect(container).toBeEmptyDOMElement();
  });
});
