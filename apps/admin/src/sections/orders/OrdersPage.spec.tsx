import { act, configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetApiStateForTests } from '@/api/client';
import { APP_TITLE } from '@/hooks/useDocumentTitle';
import { ADMIN, installFakeApi, MANAGER } from '@/test/fake-api';
import { changeByOther, installFakeOrders, makeItem, makeOrder, makeOrders, type FakeOrder } from '@/test/fake-orders';
import { renderApp } from '@/test/render-app';
import { setReducedMotion, setViewportWidth } from '@/test/viewport';
import { resetKnownSourcesForTests } from './controls';
import { TAP_GUARD_MS } from './dialogs';
import { LIST_POLL_MS } from './useOrderList';

// jsdom'da Ant Design jadvali brauzerdan bir necha baravar sekin — uzun ssenariylar uchun
vi.setConfig({ testTimeout: 30_000 });
configure({ asyncUtilTimeout: 4_000 });

const tableRows = () => [...document.querySelectorAll<HTMLElement>('.adm-od-table tbody tr.ant-table-row')];
const cards = () => screen.queryAllByRole('link', { name: /^Buyurtma #\d+, / });
/** Qatorlar/kartalar chiqdi va antd `Spin` (yuklanish xiraligi) o'chdi — u effektda, bir chizishdan keyin o'chadi */
const waitRows = (count: number) =>
  waitFor(
    () => {
      expect(tableRows()).toHaveLength(count);
      expect(document.querySelector('.adm-od-list .ant-spin-spinning')).toBeNull();
    },
    { timeout: 6000 },
  );
const waitCards = (count: number) =>
  waitFor(
    () => {
      expect(cards()).toHaveLength(count);
      expect(document.querySelector('.adm-od-list .ant-spin-spinning')).toBeNull();
    },
    { timeout: 6000 },
  );
/** Ro'yxat so'rovlari (menyudagi «Yangi» nishonining `pageSize=1` so'rovisiz) */
const listCalls = (fake: { calls: string[] }) =>
  fake.calls.filter((call) => call.startsWith('GET /admin/orders?') && !/[?&]pageSize=1(&|$)/.test(call));
const lastListQuery = (fake: { calls: string[] }) =>
  new URL(listCalls(fake).at(-1)!.split(' ')[1]!, 'http://x').searchParams;
/**
 * Yuklangan tafsilot: kompyuterda o'ngdagi panel (`complementary`), telefonda alohida ekran (`region`).
 * Yuklanish paytidagi ramka keyin almashadi — shuning uchun yuklanib bo'lganini kutamiz.
 */
const loadedPanel = (number: number, role: 'complementary' | 'region' = 'complementary') =>
  waitFor(
    () => {
      const element = screen.getByRole(role, { name: `Buyurtma #${number}` });
      expect(element.querySelector('.adm-od-head .adm-od-status')).not.toBeNull();
      return element;
    },
    { timeout: 6000 },
  );
const headStatus = (panel: HTMLElement) => panel.querySelector('.adm-od-head .adm-od-status');
const row = (number: number) => tableRows().find((element) => element.querySelector(`[data-order-link="${number}"]`));
const lastPatch = (fake: { calls: string[] }) => fake.calls.filter((call) => call.startsWith('PATCH ')).at(-1);
/** toHaveTextContent bo'shliqlarni (NBSP ham) oddiy bo'shliqqa aylantiradi */
const money = (value: string) => `${value} soʻm`;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function setup(orders: FakeOrder[], options: Parameters<typeof installFakeOrders>[2] = {}, me = ADMIN) {
  const api = installFakeApi({ me });
  const fake = installFakeOrders(api, orders, options);
  return { api, fake };
}

/** Sarlavhasi shu matn bo'lgan ochiq oyna (Modal yoki pastdan chiqadigan varaq) */
async function openDialog(title: string | RegExp) {
  let found: HTMLElement | undefined;
  await waitFor(() => {
    found = screen
      .getAllByRole('dialog')
      .find((dialog) =>
        typeof title === 'string' ? dialog.textContent?.includes(title) : title.test(dialog.textContent ?? ''),
      );
    expect(found).toBeDefined();
  });
  return found!;
}

/** antd Select: ochib, variantni tanlash */
async function choose(user: ReturnType<typeof userEvent.setup>, combobox: HTMLElement, option: string) {
  fireEvent.mouseDown(combobox);
  const visible = () =>
    screen
      .queryAllByTitle(option)
      .filter((element) => element.closest('.ant-select-dropdown:not(.ant-select-dropdown-hidden)'));
  await waitFor(() => expect(visible()).not.toHaveLength(0));
  await user.click(visible().at(-1)!);
}

/** Ochiq ro'yxatdagi variantlar matni */
const openOptions = () =>
  [...document.querySelectorAll('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option')].map(
    (option) => option.textContent,
  );

beforeEach(() => {
  resetApiStateForTests();
  resetKnownSourcesForTests();
  setReducedMotion(true);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const NOW = Date.now();
const minutesAgo = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();
/** `minutesAgo`, lekin Toshkentdagi bugungi kundan erta emas: yarim tundan keyingi daqiqalarda ham «Bugun» */
const todayMinutesAgo = (minutes: number) => {
  const now = Date.now();
  const midnight = now - ((now + 5 * 3_600_000) % 86_400_000);
  return new Date(Math.max(now - minutes * 60_000, midnight)).toISOString();
};

describe('roʻyxat (kompyuter)', () => {
  it('maketdagi ustunlar: raqam, mijoz va telefon, summa, manba (UTM + «Buyurtma sahifasi»), holat, vaqt', async () => {
    setup([
      makeOrder(1048, {
        customerName: 'Dilnoza Rahimova',
        customerPhone: '+998901234512',
        source: 'ORDER_PAGE',
        utmSource: 'instagram',
        utmCampaign: 'kuzgi_aksiya',
        items: [makeItem(1, { unitPrice: 189_000 }), makeItem(2, { unitPrice: 279_000 })],
        createdAt: todayMinutesAgo(5),
      }),
      makeOrder(1047, { status: 'CONFIRMED', createdAt: minutesAgo(30) }),
    ]);
    renderApp('/orders');
    await waitRows(2);
    const first = row(1048)!;
    expect(first).toHaveTextContent('Dilnoza Rahimova');
    expect(first).toHaveTextContent('+998 90 123 45 12');
    expect(first).toHaveTextContent(money('468 000'));
    expect(first).toHaveTextContent('instagram / kuzgi_aksiya');
    expect(within(first).getByText('Buyurtma sahifasi')).toHaveClass('adm-od-badge--page');
    expect(within(first).getByText('Yangi')).toHaveClass('adm-od-status--NEW');
    expect(first).toHaveTextContent(/Bugun, \d\d:\d\d/);
    expect(row(1047)).toHaveTextContent('Toʻgʻridan-toʻgʻri');
    expect(within(row(1047)!).getByText('Tasdiqlandi')).toHaveClass('adm-od-status--CONFIRMED');
    // Tablar sonlari, «Yangi» — qizil nishon; ro'yxat tepasida son va summa
    expect(screen.getByRole('tab', { name: 'Hammasi 2' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Yangi 1' }).querySelector('.adm-od-tab__badge')).not.toBeNull();
    expect(screen.getByText(/2 ta buyurtma ·/)).toHaveTextContent(money('657 000'));
    expect(screen.getByRole('complementary', { name: 'Buyurtma tafsilotlari' })).toHaveTextContent(
      'Buyurtmani tanlang',
    );
  });

  it('dashboard va menyu havolalari: ?status=NEW, ?from=…&to=… — o‘sha filtr bilan ochiladi', async () => {
    const { fake } = setup(makeOrders(5, (_, index) => ({ status: index < 2 ? 'NEW' : 'DELIVERED' })));
    renderApp('/orders?status=NEW');
    await waitRows(2);
    expect(screen.getByRole('tab', { name: 'Yangi 2' })).toHaveAttribute('aria-selected', 'true');
    expect(lastListQuery(fake).get('status')).toBe('NEW');
  });

  it('noto‘g‘ri manzil parametrlari e’tiborsiz (API 400 bermaydi), «dan» > «gacha» almashtiriladi', async () => {
    const { fake } = setup(makeOrders(3));
    renderApp('/orders?status=ALL&from=2026-02-30&to=x&source=web&page=-1&foo=1');
    await waitRows(3);
    expect(lastListQuery(fake).toString()).toBe('page=1&pageSize=20');
    fake.calls.length = 0;
    renderApp('/orders?from=2026-12-08&to=2026-12-01');
    await waitFor(() => expect(lastListQuery(fake).get('from')).toBe('2026-12-01'));
    expect(lastListQuery(fake).get('to')).toBe('2026-12-08');
  });

  it('TC5: holat + sana + manba (+ reklama) → son va jami to‘g‘ri; tablar sonlari shu filtr bilan', async () => {
    const user = userEvent.setup();
    const day = (date: string, hour: number) =>
      new Date(`${date}T${String(hour).padStart(2, '0')}:00:00+05:00`).toISOString();
    const orders = [
      makeOrder(1, { createdAt: day('2026-12-01', 10), source: 'ORDER_PAGE', utmSource: 'instagram' }),
      makeOrder(2, { createdAt: day('2026-12-02', 23), source: 'ORDER_PAGE', utmSource: 'facebook' }),
      makeOrder(3, {
        createdAt: day('2026-12-02', 9),
        source: 'ORDER_PAGE',
        utmSource: 'instagram',
        status: 'CONFIRMED',
      }),
      makeOrder(4, { createdAt: day('2026-12-02', 1), source: 'CART', utmSource: 'instagram' }),
      // Toshkent bo'yicha 3-dekabr 00:30 — oraliqdan tashqarida
      makeOrder(5, {
        createdAt: day('2026-12-03', 0).replace('T19:00', 'T19:30'),
        source: 'ORDER_PAGE',
        utmSource: 'instagram',
      }),
      makeOrder(6, { createdAt: day('2026-11-30', 12), source: 'ORDER_PAGE', utmSource: 'instagram' }),
    ];
    const { fake } = setup(orders);
    const { location } = renderApp('/orders?from=2026-12-01&to=2026-12-02&source=ORDER_PAGE');
    await waitRows(3);
    expect(screen.getByRole('tab', { name: 'Hammasi 3' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Yangi 2' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Tasdiqlandi 1' })).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Yangi 2' }));
    await waitFor(() => expect(location()).toBe('/orders?status=NEW&from=2026-12-01&to=2026-12-02&source=ORDER_PAGE'));
    await waitRows(2);
    expect(screen.getByText(/2 ta buyurtma ·/)).toBeInTheDocument();

    await choose(user, screen.getByRole('combobox', { name: 'Reklama manbasi (utm_source)' }), 'instagram');
    await waitFor(() => expect(location()).toContain('utmSource=instagram'));
    await waitRows(1);
    expect(row(1)).toBeDefined();
    expect(Object.fromEntries(lastListQuery(fake))).toEqual({
      status: 'NEW',
      source: 'ORDER_PAGE',
      utmSource: 'instagram',
      from: '2026-12-01',
      to: '2026-12-02',
      page: '1',
      pageSize: '20',
    });

    await user.click(screen.getByRole('button', { name: 'Tozalash' }));
    await waitFor(() => expect(location()).toBe('/orders?status=NEW'));
  });

  it('TC6: telefonning oxirgi 4 raqami bilan qidirish → topadi; ism bilan ham', async () => {
    const user = userEvent.setup();
    const { fake } = setup([
      makeOrder(1101, { customerName: 'Aziz Karimov', customerPhone: '+998901234567' }),
      makeOrder(1102, { customerName: 'Jasur Toshev', customerPhone: '+998935550011' }),
      makeOrder(1103, { customerName: 'Madina Karimova', customerPhone: '+998971114567' }),
    ]);
    const { location } = renderApp('/orders');
    await waitRows(3);
    await user.type(screen.getByRole('searchbox', { name: 'Raqam, ism yoki telefon' }), '4567');
    await waitFor(() => expect(location()).toBe('/orders?q=4567'));
    await waitRows(2);
    expect(row(1101)).toBeDefined();
    expect(row(1103)).toBeDefined();
    expect(lastListQuery(fake).get('q')).toBe('4567');

    await user.clear(screen.getByRole('searchbox', { name: 'Raqam, ism yoki telefon' }));
    await user.type(screen.getByRole('searchbox', { name: 'Raqam, ism yoki telefon' }), 'jasur{Enter}');
    await waitRows(1);
    expect(row(1102)).toBeDefined();

    // «#1103» (Telegram xabaridan nusxa) — API'ga raqam sifatida
    await user.clear(screen.getByRole('searchbox', { name: 'Raqam, ism yoki telefon' }));
    await user.type(screen.getByRole('searchbox', { name: 'Raqam, ism yoki telefon' }), '#1103{Enter}');
    await waitFor(() => expect(lastListQuery(fake).get('q')).toBe('1103'));
    await waitRows(1);
    expect(row(1103)).toBeDefined();
  });

  it('bo‘sh natija — tushunarli matn va «Filtrlarni tozalash»', async () => {
    const user = userEvent.setup();
    setup(makeOrders(2));
    const { location } = renderApp('/orders?q=9999');
    expect(await screen.findByText('Hech narsa topilmadi', {}, { timeout: 6000 })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Filtrlarni tozalash' }));
    await waitFor(() => expect(location()).toBe('/orders'));
    await waitRows(2);
  });

  it('C4: 10 000 buyurtma — bitta so‘rovda 20 qator, sahifa almashtirish ham bitta so‘rov', async () => {
    const user = userEvent.setup();
    const { fake } = setup(makeOrders(10_000));
    const started = performance.now();
    renderApp('/orders');
    await waitRows(20);
    const firstRender = performance.now() - started;
    expect(listCalls(fake)).toHaveLength(1);
    expect(screen.getByRole('tab', { name: /^Hammasi 10\s000$/ })).toBeInTheDocument();
    fake.calls.length = 0;
    await user.click(screen.getByRole('button', { name: 'Sahifa 500' }));
    await waitFor(() => expect(row(1001)).toBeDefined());
    expect(listCalls(fake)).toHaveLength(1);
    expect(lastListQuery(fake).get('page')).toBe('500');
    // jsdom'da antd jadvali sekin; brauzerda o'lchov PR matnida. Bu yerda — chegaradan oshmasin
    expect(firstRender).toBeLessThan(8_000);
  });

  it('URL’dagi sahifa oxirgisidan katta → oxirgi sahifaga', async () => {
    setup(makeOrders(25));
    const { location } = renderApp('/orders?page=9');
    await waitFor(() => expect(location()).toBe('/orders?page=2'));
    await waitRows(5);
  });

  it('Menejer ham ko‘radi', async () => {
    setup(makeOrders(3), {}, MANAGER);
    renderApp('/orders');
    await waitRows(3);
  });
});

describe('tafsilot (TC2, C2, C3)', () => {
  it('mijoz, telefon (qoʻngʻiroq, Telegram), mahsulotlar (oʻchirilgani ham), jami, yetkazish, izoh 1000 belgi, UTM', async () => {
    const user = userEvent.setup();
    const comment = 'Uzun izoh '.repeat(100).slice(0, 1000);
    setup([
      makeOrder(1048, {
        customerName: 'Dilnoza Rahimova',
        customerPhone: '+998901234512',
        deliveryMethod: 'COURIER',
        address: 'Toshkent, Chilonzor tumani, 9-kvartal',
        deliveryFee: 25_000,
        comment,
        source: 'ORDER_PAGE',
        utmSource: 'instagram',
        utmMedium: 'paid_social',
        utmCampaign: 'kuzgi_aksiya',
        utmContent: 'video_1',
        landingPath: '/order/kuzgi-kurtka',
        items: [
          makeItem(1, { productName: 'Paxta futbolka, oversize', unitPrice: 189_000, basePrice: 239_000 }),
          makeItem(2, {
            productId: null,
            productSlug: null,
            productName: 'Eski sumka (oʻchirilgan)',
            sku: 'NF-0007',
            unitPrice: 279_000,
          }),
        ],
      }),
    ]);
    const { location } = renderApp('/orders');
    await waitRows(1);
    await user.click(screen.getByRole('link', { name: 'Buyurtma #1048: tafsilot' }));
    await waitFor(() => expect(location()).toBe('/orders/1048'));
    const aside = await loadedPanel(1048);
    await within(aside).findByText('Dilnoza Rahimova');
    expect(aside).toHaveTextContent('+998 90 123 45 12');
    expect(within(aside).getByRole('link', { name: /Qoʻngʻiroq/ })).toHaveAttribute('href', 'tel:+998901234512');
    expect(within(aside).getByRole('link', { name: 'Telegram (yangi oynada)' })).toHaveAttribute(
      'href',
      'https://t.me/+998901234512',
    );
    expect(aside).toHaveTextContent('Kuryer orqali');
    expect(aside).toHaveTextContent('Toshkent, Chilonzor tumani, 9-kvartal');
    expect(aside).toHaveTextContent('instagram / paid_social / kuzgi_aksiya');
    expect(aside).toHaveTextContent('eʼlon: video_1');
    expect(aside).toHaveTextContent('sahifa: /order/kuzgi-kurtka');
    expect(within(aside).getByText('Buyurtma sahifasi')).toHaveClass('adm-od-badge--page');
    // Izoh to'liq (1000 belgi), qator ko'chishi bilan
    const note = within(aside).getByText(comment.trim());
    expect(note).toHaveClass('adm-od-text');
    // Mahsulotlar: chegirma, o'chirilgan mahsulot nomi va narxi
    expect(within(aside).getByRole('link', { name: 'Paxta futbolka, oversize' })).toHaveAttribute(
      'href',
      '/products/101',
    );
    expect(aside).toHaveTextContent('Eski sumka (oʻchirilgan)');
    expect(aside).toHaveTextContent('mahsulot oʻchirilgan');
    expect(aside).toHaveTextContent(money('279 000'));
    expect(aside).toHaveTextContent(`Chegirma−${money('50 000')}`);
    expect(aside).toHaveTextContent(`Yetkazish${money('25 000')}`);
    expect(aside).toHaveTextContent(`Jami${money('493 000')}`);
    // Tanlangan qator ajralib turadi
    expect(row(1048)).toHaveClass('adm-od-row--selected');
    // Tarix
    expect(within(aside).getByRole('region', { name: 'Tarix' })).toHaveTextContent('Buyurtma qabul qilindi');
  });

  it('/orders/:id to‘g‘ridan-to‘g‘ri (dashboard havolasi) ochiladi; yo‘q buyurtma — «Buyurtma topilmadi»', async () => {
    setup(makeOrders(3));
    renderApp('/orders/1002');
    expect(await loadedPanel(1002)).toBeInTheDocument();
    renderApp('/orders/9999');
    expect(await screen.findByText('Buyurtma topilmadi')).toBeInTheDocument();
  });

  it('noto‘g‘ri manzil (/orders/abc, /orders/0) — so‘rovsiz «Buyurtma topilmadi»', async () => {
    const { fake } = setup(makeOrders(2));
    renderApp('/orders/abc');
    expect(await screen.findByText('Buyurtma topilmadi')).toBeInTheDocument();
    expect(screen.getByText('Manzildagi buyurtma raqami notoʻgʻri.')).toBeInTheDocument();
    await waitRows(2);
    expect(fake.calls.some((call) => /^GET \/admin\/orders\/[^?]/.test(call))).toBe(false);
  });

  it('×: panel yopiladi, filtr saqlanadi, fokus qatorga qaytadi', async () => {
    const user = userEvent.setup();
    setup(makeOrders(3));
    const { location } = renderApp('/orders?status=NEW');
    await waitRows(3);
    await user.click(row(1002)!.querySelectorAll('td')[1]!);
    await waitFor(() => expect(location()).toBe('/orders/1002?status=NEW'));
    await user.click(
      await within(await loadedPanel(1002)).findByRole('button', {
        name: 'Tafsilotni yopish',
      }),
    );
    await waitFor(() => expect(location()).toBe('/orders?status=NEW'));
    await waitFor(() => expect(document.activeElement).toHaveAttribute('data-order-link', '1002'));
  });
});

describe('META-06 TC6: reklama buyurtmasi — kampaniya va eʼlon nomi', () => {
  /** ADM-12 «Buyurtma sahifasi» havolasi, Meta `{{ad.name}}` o'rniga eʼlon nomini qo'ygan */
  const adOrder = () =>
    makeOrder(1052, {
      customerName: 'META06 Test',
      source: 'ORDER_PAGE',
      utmSource: 'instagram',
      utmMedium: 'paid_social',
      utmCampaign: 'kuzgi_aksiya',
      utmContent: 'Kuzgi video 1 — qoʻl soati',
      fbclid: 'IwAR0meta06',
      landingPath: '/uz/order/paxta-futbolka',
      createdAt: todayMinutesAgo(3),
    });

  it('kompyuter: roʻyxatda kampaniya, tafsilotda kampaniya va eʼlon nomi (yorliq bilan), buyurtma sahifasi', async () => {
    const user = userEvent.setup();
    setup([adOrder()]);
    renderApp('/orders');
    await waitRows(1);
    expect(row(1052)).toHaveTextContent('instagram / kuzgi_aksiya');
    expect(within(row(1052)!).getByText('Buyurtma sahifasi')).toHaveClass('adm-od-badge--page');
    await user.click(screen.getByRole('link', { name: 'Buyurtma #1052: tafsilot' }));
    const aside = await loadedPanel(1052);
    expect(aside).toHaveTextContent('instagram / paid_social / kuzgi_aksiya');
    expect(within(aside).getByText('eʼlon: Kuzgi video 1 — qoʻl soati')).toHaveClass('adm-od-utm-extra');
    expect(aside).toHaveTextContent('sahifa: /uz/order/paxta-futbolka');
    expect(aside).not.toHaveTextContent('content:');
  });

  it('telefon 390 px: tafsilotda ham kampaniya va eʼlon nomi', async () => {
    setViewportWidth(390);
    setup([adOrder()]);
    renderApp('/orders/1052');
    const detail = await loadedPanel(1052, 'region');
    expect(detail).toHaveTextContent('Reklama manbasi (UTM)');
    expect(detail).toHaveTextContent('instagram / paid_social / kuzgi_aksiya');
    expect(within(detail).getByText('eʼlon: Kuzgi video 1 — qoʻl soati')).toBeInTheDocument();
  });
});

describe('QA: dashboard tushumi, sahifa nomi va fbclid', () => {
  const day = (date: string, hour: number) =>
    new Date(`${date}T${String(hour).padStart(2, '0')}:00:00+05:00`).toISOString();
  /** Dashboard «7 kunlik tushum» kartasi ochadigan oraliq: 3 buyurtma, bittasi bekor qilingan */
  const range = () => [
    makeOrder(1, {
      status: 'DELIVERED',
      items: [makeItem(11, { unitPrice: 300_000 })],
      createdAt: day('2026-12-01', 10),
    }),
    makeOrder(2, {
      status: 'CANCELLED',
      items: [makeItem(21, { unitPrice: 100_000 })],
      createdAt: day('2026-12-02', 9),
    }),
    makeOrder(3, { status: 'NEW', items: [makeItem(31, { unitPrice: 200_000 })], createdAt: day('2026-12-02', 11) }),
  ];

  it('a1-01: sana oralig‘ida bekor qilingan bo‘lsa — jami summa yonida «N ta bekor» va dashboard bilan bir xil tushum', async () => {
    const user = userEvent.setup();
    setup(range());
    renderApp('/orders?from=2026-12-01&to=2026-12-02');
    await waitRows(3);
    // Oldin faqat «3 ta buyurtma · 600 000 soʻm» (bekor qilingani bilan) — dashboard'dagi 500 000 bilan farqi tushuntirilmasdi
    expect(screen.getByText(/3 ta buyurtma ·/)).toHaveTextContent(
      `3 ta buyurtma · ${money('600 000')} · 1 ta bekor · tushum ${money('500 000')}`,
    );
    // Holat tanlansa bekor qilinganlar yo'q — tushum qatori ham yo'q (Excel bilan bir xil son va summa)
    await user.click(screen.getByRole('tab', { name: 'Yangi 1' }));
    await waitRows(1);
    expect(screen.getByText(/1 ta buyurtma ·/).textContent?.replace(/\s/g, ' ')).toBe(
      `1 ta buyurtma · ${money('200 000')}`,
    );
  });

  it('a1-01 (telefon 390 px): filtrlangan roʻyxatda ham tushum va bekor qilinganlar', async () => {
    setViewportWidth(390);
    setup(range(), {}, MANAGER);
    renderApp('/orders?from=2026-12-01&to=2026-12-02');
    await waitCards(3);
    expect(screen.getByText(/3 ta buyurtma ·/)).toHaveTextContent(
      `3 ta buyurtma · ${money('600 000')} · 1 ta bekor · tushum ${money('500 000')}`,
    );
  });

  it('a1-04: kompyuterda ham tafsilot ochiq — «Buyurtma #N · <admin nomi>»; yopilganda «Buyurtmalar»', async () => {
    const user = userEvent.setup();
    setup(makeOrders(3));
    const { location } = renderApp('/orders/1002');
    await loadedPanel(1002);
    await waitFor(() => expect(document.title).toBe(`Buyurtma #1002 · ${APP_TITLE}`));
    await user.click(screen.getByRole('link', { name: 'Buyurtma #1003: tafsilot' }));
    await loadedPanel(1003);
    await waitFor(() => expect(document.title).toBe(`Buyurtma #1003 · ${APP_TITLE}`));
    await user.click(screen.getByRole('button', { name: 'Tafsilotni yopish' }));
    await waitFor(() => expect(location()).toBe('/orders'));
    await waitFor(() => expect(document.title).toBe(`Buyurtmalar · ${APP_TITLE}`));
  });

  it('a1-04 (telefon 390 px): yoʻq buyurtma — tab nomi kompyuterdagidek «Buyurtmalar · …», umumiy nom emas', async () => {
    setViewportWidth(390);
    setup(makeOrders(3));
    document.title = APP_TITLE;
    renderApp('/orders/9999');
    expect(await screen.findByText('Buyurtma topilmadi')).toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe(`Buyurtmalar · ${APP_TITLE}`));
  });

  it('a1-04 (telefon 390 px): ochilgan buyurtma — oʻz nomi «Buyurtma #N · …» (sahifa nomi ustidan)', async () => {
    setViewportWidth(390);
    setup(makeOrders(3));
    document.title = APP_TITLE;
    renderApp('/orders/1002');
    await loadedPanel(1002, 'region');
    await waitFor(() => expect(document.title).toBe(`Buyurtma #1002 · ${APP_TITLE}`));
  });

  it('m4: sarlavha izohi Telegram holatiga qarab — qizil ogohlantirish ostida «xabar boradi» demaydi; tuzalgach qaytadi', async () => {
    const { api } = setup(makeOrders(1));
    api.telegram = 'FAILING';
    api.alerts = [
      {
        code: 'TELEGRAM_BOT_REMOVED',
        level: 'error',
        title: 'Telegram xabarlari yuborilmayapti',
        message: "Bot guruhdan chiqarilgan. Botni guruhga qayta qo'shing",
        since: '2026-12-12T13:26:27.000Z',
        section: 'settings.telegram',
      },
    ];
    renderApp('/orders');
    await waitRows(1);
    expect(
      await screen.findByText(
        'Telegram guruhga xabarlar hozir yetib bormayapti — yangi buyurtmalarni shu yerda kuzating',
      ),
    ).toHaveClass('adm-page-desc');
    expect(screen.getByRole('region', { name: 'Tizim ogohlantirishlari' })).toHaveTextContent(
      'Telegram xabarlari yuborilmayapti',
    );
    expect(screen.queryByText(/Telegram guruhga ham xabar boradi/)).not.toBeInTheDocument();

    // Telegram tuzaldi — keyingi tekshiruvda (oyna qaytganda ham) izoh yangilanadi
    api.telegram = 'ON';
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(await screen.findByText('Yangi buyurtma kelganda Telegram guruhga ham xabar boradi')).toHaveClass(
      'adm-page-desc',
    );
  });

  it.each([
    ['NOT_CONFIGURED', 'Telegram ulanmagan — yangi buyurtmalar faqat shu yerda koʻrinadi'],
    ['OFF', 'Telegram guruhga yangi buyurtma xabari oʻchirilgan — buyurtmalar faqat shu yerda koʻrinadi'],
  ] as const)('m4: Telegram %s — sarlavha izohi xabar boradi deb va’da qilmaydi', async (telegram, text) => {
    const { api } = setup(makeOrders(1));
    api.telegram = telegram;
    renderApp('/orders');
    await waitRows(1);
    expect(await screen.findByText(text)).toHaveClass('adm-page-desc');
    expect(screen.queryByText(/Telegram guruhga ham xabar boradi/)).not.toBeInTheDocument();
  });

  it('a4-01: fbclid tafsilotdagi reklama blokida (kompyuter va telefon); fbclid yoʻq buyurtmada qator yoʻq', async () => {
    const ad = makeOrder(1060, {
      source: 'ORDER_PAGE',
      utmSource: 'instagram',
      utmMedium: 'paid_social',
      utmCampaign: 'kuzgi_aksiya',
      fbclid: 'IwAR0qaFbclid123',
      landingPath: '/uz/order/paxta-futbolka',
    });
    setup([ad, makeOrder(1059)]);
    renderApp('/orders/1060');
    const aside = await loadedPanel(1060);
    expect(within(aside).getByText('fbclid: IwAR0qaFbclid123')).toHaveClass('adm-od-utm-extra');
    renderApp('/orders/1059');
    expect(await loadedPanel(1059)).not.toHaveTextContent('fbclid');

    setViewportWidth(390);
    renderApp('/orders/1060');
    expect(within(await loadedPanel(1060, 'region')).getByText('fbclid: IwAR0qaFbclid123')).toBeInTheDocument();
  });
});

describe('holatlar (TC3, TC4)', () => {
  it('TC3: Yangi → Tasdiqlandi → Yuborildi → Yetkazildi — faqat ruxsat etilgani, rang va tarix yangilanadi', async () => {
    const user = userEvent.setup();
    const { fake } = setup([makeOrder(1048, { items: [makeItem(1, { productId: 7, quantity: 2 })] })], {
      stock: new Map([[7, 10]]),
    });
    renderApp('/orders/1048');
    const aside = await loadedPanel(1048);
    const select = await within(aside).findByRole('combobox', { name: 'Holatni oʻzgartirish' });
    const save = within(aside).getByRole('button', { name: 'Saqlash' });
    expect(save).toBeDisabled();

    // Yangi: faqat Tasdiqlandi va Bekor qilindi (Yuborildi yo'q)
    fireEvent.mouseDown(select);
    await waitFor(() => expect(openOptions()).toEqual(['Yangi (hozirgi)', 'Tasdiqlandi', 'Bekor qilindi']));

    const steps: [string, string][] = [
      ['Tasdiqlandi', 'CONFIRMED'],
      ['Yuborildi', 'SHIPPED'],
      ['Yetkazildi', 'DELIVERED'],
    ];
    for (const [label, status] of steps) {
      // Birinchi qadamda ro'yxat allaqachon ochiq
      if (status === 'CONFIRMED') await user.click(screen.getAllByTitle(label).at(-1)!);
      else await choose(user, within(aside).getByRole('combobox', { name: 'Holatni oʻzgartirish' }), label);
      await user.click(within(aside).getByRole('button', { name: 'Saqlash' }));
      await waitFor(() => expect(headStatus(aside)).toHaveClass(`adm-od-status--${status}`));
      expect(headStatus(aside)).toHaveTextContent(label);
      expect(lastPatch(fake)).toMatch(new RegExp(`^PATCH /admin/orders/1048 .*"status":"${status}"`));
      // Ro'yxatdagi qator ham
      await waitFor(() => expect(within(row(1048)!).getByText(label)).toHaveClass(`adm-od-status--${status}`));
    }
    expect(fake.stock.get(7)).toBe(8);
    const history = within(aside).getByRole('region', { name: 'Tarix' });
    expect(history).toHaveTextContent('Holat: Yangi → Tasdiqlandi');
    expect(history).toHaveTextContent('Holat: Tasdiqlandi → Yuborildi');
    expect(history).toHaveTextContent('Holat: Yuborildi → Yetkazildi');
    // Yopilgan: holat tanlash yo'q
    expect(within(aside).queryByRole('combobox', { name: 'Holatni oʻzgartirish' })).toBeNull();
    expect(aside).toHaveTextContent('Buyurtma yopilgan');
    // Versiya har safar yuborildi
    expect(
      fake.calls
        .filter((call) => call.startsWith('PATCH'))
        .map((call) => JSON.parse(call.split(' ').slice(2).join(' ')).version),
    ).toEqual([1, 2, 3]);
  });

  it('TC4: bekor qilish — sabab so‘raladi, qoldiq qaytadi', async () => {
    const user = userEvent.setup();
    const { fake } = setup([makeOrder(1048, { items: [makeItem(1, { productId: 7, quantity: 3 })] })], {
      stock: new Map([[7, 10]]),
    });
    renderApp('/orders/1048');
    const aside = await loadedPanel(1048);
    await choose(user, await within(aside).findByRole('combobox', { name: 'Holatni oʻzgartirish' }), 'Tasdiqlandi');
    await user.click(within(aside).getByRole('button', { name: 'Saqlash' }));
    expect(await screen.findByText('#1048 tasdiqlandi. Qoldiqdan 3 dona ayrildi')).toBeInTheDocument();
    expect(fake.stock.get(7)).toBe(7);

    await choose(user, within(aside).getByRole('combobox', { name: 'Holatni oʻzgartirish' }), 'Bekor qilindi');
    await user.click(within(aside).getByRole('button', { name: 'Saqlash' }));
    const dialog = await openDialog('#1048 buyurtmani bekor qilish');
    expect(dialog).toHaveTextContent('qoldiqdan 3 dona ayrilgan — bekor qilinsa omborga qaytadi');
    // Sababsiz — yuborilmaydi
    const patches = () => fake.calls.filter((call) => call.startsWith('PATCH')).length;
    const before = patches();
    await sleep(TAP_GUARD_MS);
    await user.click(within(dialog).getByRole('button', { name: 'Bekor qilish' }));
    expect(await within(dialog).findByText('Bekor qilish sababini yozing')).toBeInTheDocument();
    expect(patches()).toBe(before);
    await user.click(within(dialog).getByRole('button', { name: 'Mijoz javob bermadi' }));
    await user.click(within(dialog).getByRole('button', { name: 'Bekor qilish' }));
    expect(await screen.findByText('#1048 bekor qilindi. Omborga 3 dona qaytarildi')).toBeInTheDocument();
    expect(lastPatch(fake)).toContain('"status":"CANCELLED","cancelReason":"Mijoz javob bermadi"');
    expect(fake.stock.get(7)).toBe(10);
    await waitFor(() => expect(aside).toHaveTextContent('Bekor qilish sababiMijoz javob bermadi'));
    expect(within(aside).getByRole('region', { name: 'Tarix' })).toHaveTextContent(
      'Holat: Tasdiqlandi → Bekor qilindi',
    );
  });

  it('qoldiq yetmasa tasdiqlanmaydi — sabab ko‘rsatiladi', async () => {
    const user = userEvent.setup();
    setup([makeOrder(1048, { items: [makeItem(1, { productId: 7, quantity: 3, productName: 'Kurtka' })] })], {
      stock: new Map([[7, 1]]),
    });
    renderApp('/orders/1048');
    const aside = await loadedPanel(1048);
    await choose(user, await within(aside).findByRole('combobox', { name: 'Holatni oʻzgartirish' }), 'Tasdiqlandi');
    await user.click(within(aside).getByRole('button', { name: 'Saqlash' }));
    expect(await within(aside).findByText('Qoldiq yetarli emas')).toBeInTheDocument();
    expect(aside).toHaveTextContent('Kurtka (1 dona bor)');
    expect(headStatus(aside)).toHaveClass('adm-od-status--NEW');
  });

  it('ichki izoh saqlanadi; saqlanmagan izoh bilan boshqa buyurtmaga o‘tish — ogohlantirish', async () => {
    const user = userEvent.setup();
    const { fake } = setup(makeOrders(2));
    const { location } = renderApp('/orders/1002');
    const aside = await loadedPanel(1002);
    const note = await within(aside).findByRole('textbox', { name: /Ichki izoh/ });
    await user.type(note, 'Ertaga 10:00 da');
    await waitRows(2);
    await user.click(screen.getByRole('link', { name: 'Buyurtma #1001: tafsilot' }));
    const leave = await openDialog('Saqlanmagan oʻzgarishlar bor');
    await user.click(within(leave).getByRole('button', { name: /Qolish/ }));
    expect(location()).toBe('/orders/1002');
    await user.click(within(aside).getByRole('button', { name: 'Saqlash' }));
    expect(await screen.findByText('Ichki izoh saqlandi')).toBeInTheDocument();
    expect(lastPatch(fake)).toBe('PATCH /admin/orders/1002 {"version":1,"adminNote":"Ertaga 10:00 da"}');
    await user.click(screen.getByRole('link', { name: 'Buyurtma #1001: tafsilot' }));
    await waitFor(() => expect(location()).toBe('/orders/1001'));
  });
});

describe('holatlar — chekka holatlar', () => {
  it('bekor qilingan buyurtmaga ham ichki izoh yoziladi; yangi qator bo‘shliqqa aylanadi', async () => {
    const user = userEvent.setup();
    const { fake } = setup([makeOrder(1048, { status: 'CANCELLED', cancelReason: 'Mijoz rad etdi' })]);
    renderApp('/orders/1048');
    const aside = await loadedPanel(1048);
    expect(within(aside).queryByRole('combobox', { name: 'Holatni oʻzgartirish' })).toBeNull();
    const note = await within(aside).findByRole('textbox', { name: /Ichki izoh/ });
    await user.type(note, 'Qaytib{Enter}qoʻngʻiroq qildi');
    expect(note).toHaveValue('Qaytib qoʻngʻiroq qildi');
    await user.click(within(aside).getByRole('button', { name: 'Saqlash' }));
    expect(await screen.findByText('Ichki izoh saqlandi')).toBeInTheDocument();
    expect(lastPatch(fake)).toBe('PATCH /admin/orders/1048 {"version":1,"adminNote":"Qaytib qoʻngʻiroq qildi"}');
  });

  it('bekor qilishda o‘chirilgan mahsulot qoldiqqa qo‘shib aytilmaydi', async () => {
    const user = userEvent.setup();
    const { fake } = setup(
      [
        makeOrder(1048, {
          status: 'CONFIRMED',
          items: [
            makeItem(1, { productId: 7, quantity: 3, stockDeducted: 3 }),
            makeItem(2, { productId: null, productSlug: null, quantity: 2, stockDeducted: 2 }),
          ],
        }),
      ],
      { stock: new Map([[7, 4]]) },
    );
    renderApp('/orders/1048');
    const aside = await loadedPanel(1048);
    await choose(user, await within(aside).findByRole('combobox', { name: 'Holatni oʻzgartirish' }), 'Bekor qilindi');
    await user.click(within(aside).getByRole('button', { name: 'Saqlash' }));
    const dialog = await openDialog('#1048 buyurtmani bekor qilish');
    expect(dialog).toHaveTextContent('qoldiqdan 3 dona ayrilgan — bekor qilinsa omborga qaytadi');
    await sleep(TAP_GUARD_MS);
    await user.click(within(dialog).getByRole('button', { name: 'Mijoz javob bermadi' }));
    await user.click(within(dialog).getByRole('button', { name: 'Bekor qilish' }));
    expect(await screen.findByText('#1048 bekor qilindi. Omborga 3 dona qaytarildi')).toBeInTheDocument();
    expect(fake.stock.get(7)).toBe(7);
  });
});

describe('saqlash natijasi noma’lum', () => {
  it('504: o‘zgarish aslida saqlangan bo‘lsa — «Oʻzgarish saqlangan», «boshqa menejer» to‘qnashuvi emas', async () => {
    const user = userEvent.setup();
    const { fake } = setup([makeOrder(1048)]);
    const inner = globalThis.fetch;
    // Proksi kutib charchadi: API o'zgarishni saqladi, lekin brauzer 504 oldi
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const response = await inner(input, init);
      return init.method === 'PATCH'
        ? new Response('<html>504 Gateway Time-out</html>', { status: 504, headers: { 'Content-Type': 'text/html' } })
        : response;
    });
    renderApp('/orders/1048');
    const aside = await loadedPanel(1048);
    await choose(user, await within(aside).findByRole('combobox', { name: 'Holatni oʻzgartirish' }), 'Tasdiqlandi');
    await user.click(within(aside).getByRole('button', { name: 'Saqlash' }));
    expect(await within(aside).findByText('Oʻzgarish saqlangan')).toBeInTheDocument();
    await waitFor(() => expect(headStatus(aside)).toHaveClass('adm-od-status--CONFIRMED'));
    expect(fake.orders[0]!.version).toBe(2);
    expect(aside).not.toHaveTextContent('boshqa menejer');
  });
});

describe('ikki menejer (C1)', () => {
  it('orada boshqa menejer o‘zgartirgan → ikkinchisiga xabar, yangi holat ko‘rsatiladi', async () => {
    const user = userEvent.setup();
    const { fake } = setup([makeOrder(1048)]);
    renderApp('/orders/1048');
    const aside = await loadedPanel(1048);
    await choose(user, await within(aside).findByRole('combobox', { name: 'Holatni oʻzgartirish' }), 'Tasdiqlandi');
    // Birinchi menejer allaqachon tasdiqlab, yuborib qo'ydi
    changeByOther(fake.orders[0]!, { status: 'SHIPPED' });
    await user.click(within(aside).getByRole('button', { name: 'Saqlash' }));
    expect(await within(aside).findByText('Bu buyurtmani boshqa menejer oʻzgartirdi')).toBeInTheDocument();
    await waitFor(() => expect(headStatus(aside)).toHaveClass('adm-od-status--SHIPPED'));
    expect(aside).toHaveTextContent('holati «Yuborildi»');
    expect(fake.orders[0]!.status).toBe('SHIPPED');
    // Ro'yxat qatori va tab sonlari ham darhol (30 s kutmasdan)
    await waitFor(() => expect(row(1048)!.querySelector('.adm-od-status')).toHaveClass('adm-od-status--SHIPPED'));
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Yuborildi 1' })).toBeInTheDocument());
  });

  it('boshqa menejer izohni o‘zgartirsa — tahrirlanmagan izoh yangisiga ergashadi, holat saqlashda ustidan yozilmaydi', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const user = userEvent.setup();
    const { fake } = setup([makeOrder(1048, { adminNote: 'Ertaga 10:00' }), makeOrder(1047)]);
    const { location } = renderApp('/orders/1048');
    const aside = await loadedPanel(1048);
    const note = within(aside).getByRole('textbox', { name: /Ichki izoh/ });
    expect(note).toHaveValue('Ertaga 10:00');
    changeByOther(fake.orders[0]!, { adminNote: 'Mijoz 18:00 dan keyin' });
    await act(async () => {
      vi.advanceTimersByTime(LIST_POLL_MS);
    });
    await waitFor(() => expect(note).toHaveValue('Mijoz 18:00 dan keyin'));
    // Saqlanmagan o'zgarish yo'q — boshqa buyurtmaga ogohlantirishsiz o'tiladi
    await user.click(screen.getByRole('link', { name: 'Buyurtma #1047: tafsilot' }));
    await waitFor(() => expect(location()).toBe('/orders/1047'));
    expect(screen.queryByText('Saqlanmagan oʻzgarishlar bor')).toBeNull();
    await user.click(screen.getByRole('link', { name: 'Buyurtma #1048: tafsilot' }));
    const again = await loadedPanel(1048);
    await choose(user, within(again).getByRole('combobox', { name: 'Holatni oʻzgartirish' }), 'Tasdiqlandi');
    await user.click(within(again).getByRole('button', { name: 'Saqlash' }));
    await waitFor(() => expect(headStatus(again)).toHaveClass('adm-od-status--CONFIRMED'));
    expect(lastPatch(fake)).toBe('PATCH /admin/orders/1048 {"version":2,"status":"CONFIRMED"}');
    expect(fake.orders[0]!.adminNote).toBe('Mijoz 18:00 dan keyin');
  });

  it('tahrirlangan izoh qayta yuklashda qoladi; boshqa menejer izohi ko‘rsatiladi va tanlash mumkin', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const user = userEvent.setup();
    const { fake } = setup([makeOrder(1048, { adminNote: 'Ertaga 10:00' })]);
    renderApp('/orders/1048');
    const aside = await loadedPanel(1048);
    const note = within(aside).getByRole('textbox', { name: /Ichki izoh/ });
    await user.type(note, ', qoʻngʻiroq qilish');
    changeByOther(fake.orders[0]!, { adminNote: 'Mijoz 18:00 dan keyin' });
    await act(async () => {
      vi.advanceTimersByTime(LIST_POLL_MS);
    });
    // Saqlanmagan izoh bor — panel o'zi yangilanmaydi, menejer «Yangilash» ni bosadi
    await user.click(await within(aside).findByRole('button', { name: 'Yangilash' }));
    expect(
      await within(aside).findByText(/Ichki izohni ham oʻzgartirgan: «Mijoz 18:00 dan keyin»/),
    ).toBeInTheDocument();
    expect(note).toHaveValue('Ertaga 10:00, qoʻngʻiroq qilish');
    await user.click(within(aside).getByRole('button', { name: 'Yangi izohni olish' }));
    expect(note).toHaveValue('Mijoz 18:00 dan keyin');
    expect(within(aside).queryByText(/Ichki izohni ham/)).toBeNull();
    expect(within(aside).getByRole('button', { name: 'Saqlash' })).toBeDisabled();
  });

  it('ro‘yxat avtomatik yangilanganda versiya o‘zgargani ko‘rinadi — tafsilot o‘zi yangilanadi', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const { fake } = setup(makeOrders(2));
    renderApp('/orders/1002');
    const aside = await loadedPanel(1002);
    await waitRows(2);
    changeByOther(fake.orders[0]!, { status: 'CONFIRMED' });
    await act(async () => {
      vi.advanceTimersByTime(LIST_POLL_MS);
    });
    await waitFor(() => expect(headStatus(aside)).toHaveClass('adm-od-status--CONFIRMED'));
    expect(aside).toHaveTextContent('Bu buyurtmani boshqa menejer oʻzgartirdi');
  });
});

describe('sessiya', () => {
  it('sessiya tugasa ro‘yxat so‘ralmaydi — «Sessiya tugadi» qayta-qayta ochilmaydi; qayta kirilgach yangilanadi', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const user = userEvent.setup();
    const { api } = setup(makeOrders(2));
    const requests: string[] = [];
    const inner = globalThis.fetch;
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push(String(input));
      return inner(input, init);
    });
    const listRequests = () =>
      requests.filter((url) => url.includes('/admin/orders?') && !/[?&]pageSize=1(&|$)/.test(url)).length;
    renderApp('/orders');
    await waitRows(2);

    api.me = null;
    api.expired = true;
    await act(async () => {
      vi.advanceTimersByTime(LIST_POLL_MS);
    });
    const dialog = await openDialog('Sessiya tugadi');
    // Menejer oynani yopib, saqlanmagan matnni nusxalayapti — keyingi 90 s da so'rov ham, oyna ham yo'q
    await user.click(within(dialog).getByText('Yopish', { selector: 'button > span' }));
    await waitFor(() => expect(screen.queryAllByRole('button', { name: 'Yopish' })).toHaveLength(0));
    const before = listRequests();
    await act(async () => {
      vi.advanceTimersByTime(LIST_POLL_MS * 3);
    });
    expect(listRequests()).toBe(before);
    expect(screen.queryAllByRole('button', { name: 'Yopish' })).toHaveLength(0);

    // Boshqa oynada qayta kirdi — ro'yxat bir marta darhol yangilanadi
    api.me = ADMIN;
    const otherTab = new BroadcastChannel('nafis-admin-auth');
    otherTab.postMessage({ type: 'login', from: 'boshqa-oyna' });
    otherTab.close();
    await waitFor(() => expect(listRequests()).toBe(before + 1));
  });
});

describe('yangi buyurtma (TC1)', () => {
  it('sahifani yangilamasdan 30 s ichida ro‘yxatda chiqadi, ekran o‘quvchiga aytiladi', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const { fake } = setup([makeOrder(1001, { createdAt: minutesAgo(10) })]);
    renderApp('/orders?status=NEW');
    await waitRows(1);
    fake.orders.push(makeOrder(1002, { createdAt: minutesAgo(0), customerName: 'Yangi Mijoz' }));
    await act(async () => {
      vi.advanceTimersByTime(LIST_POLL_MS);
    });
    await waitRows(2);
    expect(row(1002)).toHaveClass('adm-od-row--arrived');
    expect(screen.getByText('1 ta yangi buyurtma keldi: #1002')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Yangi 2' })).toBeInTheDocument();
  });
});

describe('Excel (TC7)', () => {
  it('ekrandagi filtr bilan, sahifasiz; fayldagi son va summa ro‘yxat bilan teng', async () => {
    const user = userEvent.setup();
    const { fake } = setup(
      makeOrders(45, (id) => ({ status: id % 3 === 0 ? 'CANCELLED' : 'NEW', source: id % 2 ? 'ORDER_PAGE' : 'CART' })),
    );
    const createObjectURL = vi.fn(() => 'blob:eksport');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }));
    const clicked: { download: string; href: string }[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push({ download: this.download, href: this.href });
    });
    renderApp('/orders?status=NEW&source=ORDER_PAGE&page=2&size=50');
    await waitFor(() => expect(screen.getByText(/ta buyurtma ·/)).toBeInTheDocument(), { timeout: 6000 });
    const summary = screen.getByText(/ta buyurtma ·/).textContent!;
    await user.click(screen.getByRole('button', { name: /Excelʼga eksport/ }));
    const file = fake.exports[0]!;
    await waitFor(() => expect(fake.exports).toHaveLength(1));
    expect(file.query.toString()).toBe('status=NEW&source=ORDER_PAGE');
    const expected = `${file.rows} ta buyurtma · ${new Intl.NumberFormat('ru-RU').format(file.sum).replace(/\s/g, ' ')} soʻm`;
    expect(summary.replace(/\s/g, ' ')).toBe(expected.replace(/\s/g, ' '));
    expect(await screen.findByText(/^Excel fayl tayyor: \d+ ta buyurtma, jami/)).toBeInTheDocument();
    expect(clicked).toEqual([
      { download: expect.stringMatching(/^buyurtmalar-\d{4}-\d{2}-\d{2}\.xlsx$/), href: 'blob:eksport' },
    ]);
  });

  it('ro‘yxat yangilanmasdan buyurtma kelgan bo‘lsa — xabarda eksport paytidagi son, ro‘yxat ham yangilanadi', async () => {
    const user = userEvent.setup();
    const { fake } = setup(makeOrders(3));
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:eksport'), revokeObjectURL: vi.fn() }),
    );
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    renderApp('/orders');
    await waitRows(3);
    fake.orders.push(makeOrder(1004));
    await user.click(screen.getByRole('button', { name: /Excelʼga eksport/ }));
    expect(await screen.findByText(/^Excel fayl tayyor: 4 ta buyurtma/)).toBeInTheDocument();
    expect(fake.exports[0]!.rows).toBe(4);
    await waitRows(4);
  });
});

describe('telefon 390 px', () => {
  beforeEach(() => setViewportWidth(390));

  it('kartochkalar; bosilsa tafsilot, «Orqaga» — ro‘yxat o‘sha joyida (qayta chizilmaydi)', async () => {
    const user = userEvent.setup();
    setup(makeOrders(3, (id) => ({ customerName: `Mijoz ${id}` })));
    const { location } = renderApp('/orders?status=NEW');
    await waitCards(3);
    const card = screen.getByRole('link', { name: /^Buyurtma #1002, Mijoz 1002, / });
    expect(card).toHaveTextContent('Yangi');
    await user.click(card);
    await waitFor(() => expect(location()).toBe('/orders/1002?status=NEW'));
    const detail = await loadedPanel(1002, 'region');
    expect(within(detail).getByRole('heading', { level: 1, name: '#1002' })).toBeInTheDocument();
    // Ro'yxat yashirin, lekin joyida
    expect(card.isConnected).toBe(true);
    expect(card.closest('.adm-od-mlist')).toHaveAttribute('hidden');
    // Qo'ng'iroq va Telegram
    expect(within(detail).getByRole('link', { name: /Qoʻngʻiroq qilish/ })).toHaveAttribute(
      'href',
      'tel:+998901201002',
    );
    expect(within(detail).getByRole('link', { name: 'Telegram (yangi oynada)' })).toHaveAttribute(
      'href',
      'https://t.me/+998901201002',
    );

    await user.click(within(detail).getByRole('button', { name: 'Orqaga, buyurtmalar roʻyxatiga' }));
    await waitFor(() => expect(location()).toBe('/orders?status=NEW'));
    expect(card.isConnected).toBe(true);
    expect(card.closest('.adm-od-mlist')).not.toHaveAttribute('hidden');
    await waitFor(() => expect(document.activeElement).toBe(card));
  });

  it('tasdiqlash pastda, ikki bosqichli; tasodifiy (darhol) bosish ishlamaydi', async () => {
    const user = userEvent.setup();
    const { fake } = setup([makeOrder(1048)]);
    renderApp('/orders/1048');
    const detail = await loadedPanel(1048, 'region');
    const confirm = within(detail).getByRole('button', { name: 'Tasdiqlash' });
    expect(confirm.closest('.adm-od-actionbar')).not.toBeNull();
    expect(within(detail).getByRole('button', { name: 'Bekor qilish' })).toBeInTheDocument();
    // Ochilgan zahoti (karta bosilgan barmoq) — e'tiborsiz
    await user.click(confirm);
    expect(screen.queryByRole('dialog')).toBeNull();
    await sleep(TAP_GUARD_MS);
    await user.click(confirm);
    const sheet = await openDialog('Buyurtmani tasdiqlaysizmi?');
    const yes = within(sheet).getByRole('button', { name: 'Ha, tasdiqlash' });
    await user.click(yes);
    expect(fake.calls.some((call) => call.startsWith('PATCH'))).toBe(false);
    await sleep(TAP_GUARD_MS);
    await user.click(yes);
    await waitFor(() => expect(fake.orders[0]!.status).toBe('CONFIRMED'));
    await waitFor(() =>
      expect(within(detail).getByRole('button', { name: 'Yuborildi deb belgilash' })).toBeInTheDocument(),
    );
  });

  it('bekor qilish — pastdan varaq, sabab bilan', async () => {
    const user = userEvent.setup();
    const { fake } = setup([makeOrder(1048, { status: 'CONFIRMED' })]);
    renderApp('/orders/1048');
    const detail = await loadedPanel(1048, 'region');
    await sleep(TAP_GUARD_MS);
    await user.click(within(detail).getByRole('button', { name: 'Bekor qilish' }));
    const sheet = await openDialog('#1048 buyurtmani bekor qilish');
    await user.type(within(sheet).getByRole('textbox', { name: 'Sabab' }), 'Mijoz boshqa rang soʻradi');
    await sleep(TAP_GUARD_MS);
    await user.click(within(sheet).getByRole('button', { name: 'Bekor qilish' }));
    await waitFor(() => expect(fake.orders[0]!.status).toBe('CANCELLED'));
    expect(fake.orders[0]!.cancelReason).toBe('Mijoz boshqa rang soʻradi');
    await waitFor(() => expect(detail).toHaveTextContent('Buyurtma yopilgan'));
  });

  it('holat segmenti, qidiruv tugmasi va filtr varag‘i', async () => {
    const user = userEvent.setup();
    setup(
      makeOrders(4, (_, index) => ({
        status: index === 0 ? 'NEW' : 'DELIVERED',
        source: index === 0 ? 'ORDER_PAGE' : 'CART',
      })),
    );
    const { location } = renderApp('/orders');
    await waitCards(4);
    const tabs = screen.getAllByRole('tab').map((tab) => tab.textContent);
    expect(tabs.slice(0, 4)).toEqual(['Yangi 1', 'Tasdiqlandi 0', 'Yuborildi 0', 'Hammasi 4']);
    await user.click(screen.getByRole('button', { name: 'Buyurtma qidirish' }));
    expect(screen.getByRole('searchbox', { name: 'Raqam, ism yoki telefon' })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Filtr' }));
    const sheet = await openDialog('Filtr');
    await choose(user, within(sheet).getByRole('combobox', { name: 'Manba' }), 'Buyurtma sahifasi');
    await waitFor(() => expect(location()).toBe('/orders?source=ORDER_PAGE'));
    await waitFor(() =>
      expect(within(sheet).getByRole('button', { name: '1 ta buyurtmani koʻrsatish' })).toBeInTheDocument(),
    );
  });
  it('birinchi yuklanishda antd’ning umumiy «Maʼlumot yoʻq» rasmi chiqmaydi', async () => {
    const { fake } = setup(makeOrders(2));
    const inner = globalThis.fetch;
    // Ro'yxat so'rovi javobsiz qoladi (menyu soni — javob beradi)
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) =>
      /\/admin\/orders\?/.test(String(input)) && !/[?&]pageSize=1(&|$)/.test(String(input))
        ? new Promise<Response>(() => undefined)
        : inner(input, init),
    );
    renderApp('/orders');
    await waitFor(() => expect(document.querySelector('.adm-od-list[aria-busy="true"]')).not.toBeNull());
    await waitFor(() => expect(fake.calls.some((call) => call.includes('pageSize=1'))).toBe(true));
    expect(document.querySelector('.ant-empty')).toBeNull();
  });

  it('tizimning «orqaga» ishorasidan keyin fokus aynan ochilgan kartaga qaytadi', async () => {
    const user = userEvent.setup();
    setup(makeOrders(3, (id) => ({ customerName: `Mijoz ${id}` })));
    const { router, location } = renderApp('/orders?status=NEW');
    await waitCards(3);
    await user.click(screen.getByRole('link', { name: /^Buyurtma #1003, / }));
    await loadedPanel(1003, 'region');
    await user.click(screen.getByRole('button', { name: 'Orqaga, buyurtmalar roʻyxatiga' }));
    await waitFor(() => expect(location()).toBe('/orders?status=NEW'));
    await user.click(screen.getByRole('link', { name: /^Buyurtma #1001, / }));
    await loadedPanel(1001, 'region');
    // Android orqaga ishorasi / brauzer «Orqaga» — ilovaning tugmasi emas
    await act(() => router.navigate(-1));
    await waitFor(() => expect(location()).toBe('/orders?status=NEW'));
    await waitFor(() => expect(document.activeElement).toHaveAttribute('data-order-link', '1001'));
  });

  it('qidiruv maydoni tafsilotdan qaytganda ham ochiq; qidiruv faol bo‘lsa tugma maydonni yopmaydi', async () => {
    const user = userEvent.setup();
    setup(makeOrders(3, (id) => ({ customerName: `Mijoz ${id}` })));
    renderApp('/orders');
    await waitCards(3);
    const toggle = () => screen.getByRole('button', { name: 'Buyurtma qidirish' });
    await user.click(toggle());
    expect(screen.getByRole('searchbox', { name: 'Raqam, ism yoki telefon' })).toHaveFocus();
    await user.click(screen.getByRole('link', { name: /^Buyurtma #1002, / }));
    await loadedPanel(1002, 'region');
    await user.click(screen.getByRole('button', { name: 'Orqaga, buyurtmalar roʻyxatiga' }));
    await waitFor(() => expect(document.activeElement).toHaveAttribute('data-order-link', '1002'));
    expect(screen.getByRole('searchbox', { name: 'Raqam, ism yoki telefon' })).toBeInTheDocument();

    await user.type(screen.getByRole('searchbox', { name: 'Raqam, ism yoki telefon' }), 'Mijoz 1003{Enter}');
    await waitCards(1);
    await user.click(screen.getByRole('link', { name: /^Buyurtma #1003, / }));
    await user.click(await screen.findByRole('button', { name: 'Orqaga, buyurtmalar roʻyxatiga' }));
    await waitCards(1);
    await user.click(toggle());
    expect(screen.getByRole('searchbox', { name: 'Raqam, ism yoki telefon' })).toHaveFocus();
    expect(toggle()).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('planshet burilishi (900 px chegarasi)', () => {
  /** Test muhitidagi matchMedia `change` hodisasini chiqarmaydi — bu yerda chiqaradigan nusxasi */
  function rotatableScreen() {
    type Listener = (event: { matches: boolean; media: string }) => void;
    const listeners = new Map<Listener, string>();
    const original = window.matchMedia;
    const spy = vi.spyOn(window, 'matchMedia').mockImplementation(
      (query) =>
        Object.assign(Object.create(original(query)) as MediaQueryList, {
          addEventListener: (_type: string, listener: Listener) => listeners.set(listener, query),
          removeEventListener: (_type: string, listener: Listener) => listeners.delete(listener),
        }) as MediaQueryList,
    );
    return {
      rotate(width: number) {
        act(() => {
          setViewportWidth(width);
          [...listeners].forEach(([listener, query]) => listener({ matches: original(query).matches, media: query }));
        });
      },
      restore: () => spy.mockRestore(),
    };
  }

  it('kompyuterda tanlangan holat telefonga o‘tmaydi (u yerda ko‘rinmaydi); izoh qoralamasi o‘tadi', async () => {
    const screenSize = rotatableScreen();
    try {
      const user = userEvent.setup();
      setup(makeOrders(2));
      const { location } = renderApp('/orders/1002');
      const aside = await loadedPanel(1002);
      await choose(user, await within(aside).findByRole('combobox', { name: 'Holatni oʻzgartirish' }), 'Tasdiqlandi');
      await user.type(within(aside).getByRole('textbox', { name: /Ichki izoh/ }), 'Ertaga 10:00 da');

      screenSize.rotate(390);
      const detail = await loadedPanel(1002, 'region');
      expect(within(detail).getByRole('textbox', { name: /Ichki izoh/ })).toHaveValue('Ertaga 10:00 da');
      // Izoh qaytarilgach ekranda saqlanmagan narsa yo'q — «Orqaga» ogohlantirishsiz ro'yxatga qaytaradi
      await user.click(within(detail).getByRole('button', { name: 'Izohni qaytarish' }));
      await user.click(within(detail).getByRole('button', { name: 'Orqaga, buyurtmalar roʻyxatiga' }));
      await waitFor(() => expect(location()).toMatch(/^\/orders(\?|$)/));
      expect(screen.queryByText('Saqlanmagan oʻzgarishlar bor')).toBeNull();
    } finally {
      screenSize.restore();
    }
  });
});
