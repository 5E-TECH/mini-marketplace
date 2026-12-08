import { act, configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetApiStateForTests } from '@/api/client';
import { ADMIN, installFakeApi, MANAGER, type FakeApiState } from '@/test/fake-api';
import { renderApp } from '@/test/render-app';
import { setViewportWidth } from '@/test/viewport';
import { at, fakeToday, installFakeDashboard, listOrders, order, type FakeDashboardState } from './dashboard.fake';
import { addDays, formatNumber } from './format';

const NBSP = ' ';
const n = (value: number) => formatNumber(value);
/** `toHaveTextContent` bo'shliqlarni (NBSP ham) oddiy bo'shliqqa keltiradi */
const spaces = (text: string) => text.replace(/\u00A0/g, ' ');
const today = fakeToday();
const day = (offset: number) => addDays(today, offset);

/** Bir hafta: bugun 3 ta (bittasi bekor), kecha 2 ta, 5 kun oldin 1 ta; 3 tasi «Yangi»; 3 xil manba */
function weekOrders() {
  return [
    order(day(0), { status: 'NEW', total: 468_000, utmSource: 'instagram', utmCampaign: 'kuzgi_aksiya' }),
    order(day(0), { status: 'NEW', total: 299_000, utmSource: 'facebook', utmCampaign: 'kuzgi_aksiya' }),
    order(day(0), { status: 'CANCELLED', total: 1_000_000, utmSource: 'instagram', utmCampaign: 'kuzgi_aksiya' }),
    order(day(-1), { status: 'NEW', total: 189_000, createdAt: at(day(-1), '10:15') }),
    order(day(-1), { status: 'CONFIRMED', total: 738_000 }),
    order(day(-5), { status: 'DELIVERED', total: 175_000, utmSource: 'instagram', utmCampaign: 'yangi_kolleksiya' }),
    // 20 kun oldin — faqat 30 kunlik davrda
    order(day(-20), { status: 'DELIVERED', total: 2_000_000, utmSource: 'telegram', utmCampaign: 'kanal' }),
  ];
}

let api: FakeApiState;
let store: FakeDashboardState;

function setup(options: Partial<FakeDashboardState> = {}, me = ADMIN) {
  api = installFakeApi({ me });
  store = installFakeDashboard(api, { orders: weekOrders(), views: { [day(0)]: 40, [day(-1)]: 60 }, ...options });
}

const kpi = (label: string) => {
  const element = screen.getByText(label, { selector: '.dash-kpi__label' }).closest('.dash-kpi');
  if (!(element instanceof HTMLElement)) throw new Error(`karta yo'q: ${label}`);
  return element;
};
const kpiValue = (label: string) => kpi(label).querySelector('.dash-kpi__value')?.textContent;
const block = (title: string) => {
  const element = screen.getByRole('heading', { name: title, level: 2 }).closest('section');
  if (!(element instanceof HTMLElement)) throw new Error(`blok yo'q: ${title}`);
  return element;
};
/** Dashboard javobi keldi (bugungi buyurtmalar — 3 ta) */
const waitForData = () => waitFor(() => expect(kpiValue('Bugungi buyurtmalar')).toBe('3'));

// Sahifa bo'lagi (lazy) birinchi marta yuklanadi va bir nechta so'rov ketadi — sekin mashinada 1 s yetmaydi
configure({ asyncUtilTimeout: 5_000 });

beforeEach(() => {
  resetApiStateForTests();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('dashboard (desktop)', { timeout: 20_000 }, () => {
  it('TC1: bugungi buyurtmalar soni = ro‘yxatning shu kun filtri; karta o‘sha ro‘yxatga olib boradi', async () => {
    setup();
    const { location } = renderApp('/');
    await waitForData();
    const card = kpi('Bugungi buyurtmalar');
    expect(kpiValue('Bugungi buyurtmalar')).toBe('3');
    expect(card).toHaveTextContent('Kecha: 2');
    expect(card).toHaveAttribute('href', `/orders?from=${today}&to=${today}`);

    // Ro'yxat xuddi shu filtr bilan ochilsa — son bir xil (bekor qilingani ham sanaladi)
    const href = card.getAttribute('href') ?? '';
    expect(listOrders(store, new URL(href, 'http://admin.test').searchParams).total).toBe(3);

    fireEvent.click(card);
    await waitFor(() => expect(location()).toBe(`/orders?from=${today}&to=${today}`));
  });

  it('TC2: davr «30 kun» → grafik, manbalar va tushum yangilanadi, davr manzilda saqlanadi', async () => {
    const user = userEvent.setup();
    setup();
    const { location } = renderApp('/');
    await waitForData();
    // 7 kun: tushum bekor qilinmaganlar (468 000 + 299 000 + 189 000 + 738 000 + 175 000)
    expect(kpiValue('7 kunlik tushum')).toBe(`1${NBSP}869${NBSP}000${NBSP}soʻm`);
    expect(within(block('Buyurtmalar · soʻnggi 7 kun')).getAllByRole('button')).toHaveLength(7);
    expect(within(block('Reklama manbalari')).queryByText('telegram')).not.toBeInTheDocument();

    await user.selectOptions(screen.getByRole('combobox', { name: 'Davr' }), '30d');

    expect(await screen.findByText('30 kunlik tushum')).toBeInTheDocument();
    expect(kpiValue('30 kunlik tushum')).toBe(`3${NBSP}869${NBSP}000${NBSP}soʻm`);
    const chart = block('Buyurtmalar · soʻnggi 30 kun');
    expect(within(chart).getAllByRole('button')).toHaveLength(30);
    expect(within(block('Reklama manbalari')).getByText('telegram')).toBeInTheDocument();
    expect(location()).toBe('/?period=30d');
    expect(api.calls).toContain('GET /admin/dashboard?period=30d');

    await user.selectOptions(screen.getByRole('combobox', { name: 'Davr' }), 'today');
    expect(await screen.findByText('Buyurtmalar · bugun, soatlar boʻyicha')).toBeInTheDocument();
    expect(within(block('Buyurtmalar · bugun, soatlar boʻyicha')).getAllByRole('button')).toHaveLength(24);
    expect(kpi('Bugungi tushum')).toHaveTextContent('767 000 soʻm');
  });

  it('TC3: manbalar yig‘indisi = jami buyurtma va tushum (ko‘p manba «Boshqa manbalar» ga yig‘ilganda ham)', async () => {
    const many = Array.from({ length: 9 }, (_, index) =>
      order(day(-1), { total: 10_000 * (index + 1), utmSource: `manba${index}`, utmCampaign: 'test' }),
    );
    setup({ orders: [...weekOrders(), ...many] });
    renderApp('/');
    await screen.findByText('7 kunlik tushum');
    const sources = block('Reklama manbalari');
    await waitFor(() => expect(within(sources).getByText('Boshqa manbalar')).toBeInTheDocument());

    const rows = within(sources).getAllByRole('listitem');
    expect(rows).toHaveLength(6);
    const ordersSum = rows.reduce(
      (total, row) => total + Number(row.querySelector('.dash-src__nums strong')?.textContent?.replace(/\D/g, '')),
      0,
    );
    const revenue = kpi('7 kunlik tushum');
    const totalOrders = Number(/(\d+) ta buyurtma/.exec(revenue.textContent ?? '')?.[1]);
    expect(totalOrders).toBe(15);
    expect(ordersSum).toBe(totalOrders);

    const revenueSum = rows.reduce(
      (total, row) => total + Number(row.querySelector('.dash-src__nums .dash-muted')?.textContent?.replace(/\D/g, '')),
      0,
    );
    const revenueValue = Number(kpiValue('7 kunlik tushum')?.replace(/\D/g, ''));
    expect(revenueSum).toBe(revenueValue);
    expect(sources).toHaveTextContent(spaces(`Jami ${totalOrders} ta, ${n(revenueValue)} soʻm.`));
  });

  it('TC4: «Javob kutayotgan 3» → «Yangi» filtrli ro‘yxat (son ro‘yxat bilan teng)', async () => {
    setup();
    const { location } = renderApp('/');
    const card = await screen.findByRole('link', { name: /Javob kutayotgan/ });
    await waitFor(() => expect(card.querySelector('.dash-kpi__value')).toHaveTextContent('3'));
    expect(card).toHaveAttribute('href', '/orders?status=NEW');
    expect(listOrders(store, new URLSearchParams('status=NEW')).total).toBe(3);
    fireEvent.click(card);
    await waitFor(() => expect(location()).toBe('/orders?status=NEW'));
  });

  it('TC5: ustunga sichqoncha olib borilsa — kun va son (tooltip); klaviatura bilan ham', async () => {
    const user = userEvent.setup();
    setup();
    renderApp('/');
    await waitForData();
    const chart = block('Buyurtmalar · soʻnggi 7 kun');
    const yesterdayBar = within(chart).getByRole('button', { name: /^Kecha, .*: 2 ta buyurtma$/ });
    await user.hover(yesterdayBar);
    const tip = within(chart).getByRole('tooltip');
    expect(tip).toHaveTextContent(/^Kecha, \d+-[a-z]+2 ta buyurtma/);
    expect(tip).toHaveTextContent('927 000 soʻm');
    await user.unhover(yesterdayBar);
    expect(within(chart).queryByRole('tooltip')).not.toBeInTheDocument();

    // Tab bilan grafikka bitta to'xtash, strelkalar bilan ustundan ustunga
    const todayBar = within(chart).getByRole('button', { name: /^Bugun, .*: 3 ta buyurtma$/ });
    act(() => todayBar.focus());
    expect(within(chart).getByRole('tooltip')).toHaveTextContent(/^Bugun, .*3 ta buyurtma/);
    await user.keyboard('{ArrowLeft}');
    expect(yesterdayBar).toHaveFocus();
    expect(within(chart).getByRole('tooltip')).toHaveTextContent(/^Kecha/);
    expect(
      within(chart)
        .getAllByRole('button')
        .filter((bar) => bar.tabIndex === 0),
    ).toEqual([yesterdayBar]);
  });

  it('TC6: yangi buyurtma → yangilanganda +1 (menyudagi son o‘zgarganda o‘zi, sahifani yangilaganda ham)', async () => {
    setup();
    const { unmount } = renderApp('/');
    await waitForData();
    expect(kpiValue('Bugungi buyurtmalar')).toBe('3');
    const awaiting = screen.getByRole('link', { name: /Javob kutayotgan/ });
    expect(awaiting.querySelector('.dash-kpi__value')).toHaveTextContent('3');

    // Saytdan yangi buyurtma keldi; oyna qaytganda menyudagi son tekshiriladi → dashboard ham yangilanadi
    store.orders.push(order(day(0), { status: 'NEW', total: 120_000, createdAt: new Date().toISOString() }));
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => expect(kpiValue('Bugungi buyurtmalar')).toBe('4'));
    expect(awaiting.querySelector('.dash-kpi__value')).toHaveTextContent('4');
    expect(kpi('7 kunlik tushum')).toHaveTextContent('7 ta buyurtma');
    expect(
      within(block('Buyurtmalar · soʻnggi 7 kun')).getByRole('button', { name: /^Bugun, .*: 4 ta/ }),
    ).toBeVisible();
    expect(within(block('Soʻnggi buyurtmalar')).getAllByRole('row')).toHaveLength(6);

    // Sahifani qayta ochish (F5) — yana bitta
    store.orders.push(order(day(0), { status: 'NEW', createdAt: new Date().toISOString() }));
    unmount();
    renderApp('/');
    await waitFor(() => expect(kpiValue('Bugungi buyurtmalar')).toBe('5'));
  });

  it('C1: buyurtma yo‘q kun → 0 va ingichka ustun; butun davr bo‘sh bo‘lsa ham grafik buzilmaydi', async () => {
    setup({ orders: [order(day(-3), { total: 50_000 })] });
    renderApp('/?period=30d');
    const chart = await waitFor(() => block('Buyurtmalar · soʻnggi 30 kun'));
    const bars = await within(chart).findAllByRole('button');
    expect(bars).toHaveLength(30);
    const zero = bars.filter((bar) => / 0 ta buyurtma$/.test(bar.getAttribute('aria-label') ?? ''));
    expect(zero).toHaveLength(29);
    for (const bar of zero) expect(bar.style.getPropertyValue('--dash-h')).toBe('0');
    expect(
      within(chart)
        .getByRole('button', { name: /: 1 ta buyurtma$/ })
        .style.getPropertyValue('--dash-h'),
    ).toBe('1');

    // Hech qanday buyurtma yo'q
    store.orders = [];
    fireEvent.change(screen.getByRole('combobox', { name: 'Davr' }), { target: { value: '7d' } });
    const empty = await screen.findByRole('heading', { name: 'Buyurtmalar · soʻnggi 7 kun' });
    const emptyChart = empty.closest('section') as HTMLElement;
    await waitFor(() => expect(emptyChart).toHaveTextContent('Bu davrda buyurtma yoʻq'));
    for (const bar of within(emptyChart).getAllByRole('button')) {
      expect(bar.style.getPropertyValue('--dash-h')).toBe('0');
      expect(bar.getAttribute('style')).not.toMatch(/NaN|Infinity/);
    }
    expect(within(block('Reklama manbalari')).getByText('Bu davrda buyurtma yoʻq.')).toBeInTheDocument();
    expect(kpiValue('Mahsulot koʻrishlari')).toBe('100');
  });

  it('C2: katta tushum 1 250 000 000 — to‘liq, bo‘linmasdan (shrift kartaga sig‘diriladi)', async () => {
    setup({ orders: [order(day(0), { total: 1_250_000_000 })] });
    renderApp('/');
    await screen.findByText('7 kunlik tushum');
    await waitFor(() => expect(kpiValue('7 kunlik tushum')).toBe(`1${NBSP}250${NBSP}000${NBSP}000${NBSP}soʻm`));
    expect(block('Reklama manbalari')).toHaveTextContent('Jami 1 ta, 1 250 000 000 soʻm.');
  });

  it('C3: dashboard API xatosi → shu bloklarda xato, «Javob kutayotgan» va qolgani ishlaydi; qayta yuklash', async () => {
    setup({ dashboardStatus: 500 });
    renderApp('/');
    const awaiting = await screen.findByRole('link', { name: /Javob kutayotgan/ });
    await waitFor(() => expect(awaiting.querySelector('.dash-kpi__value')).toHaveTextContent('3'));
    const chart = block('Buyurtmalar · soʻnggi 7 kun');
    await within(chart).findByText('Maʼlumotni yuklab boʻlmadi');
    expect(chart).toHaveTextContent('Kutilmagan xato (test)');
    expect(kpi('Bugungi buyurtmalar')).toHaveTextContent('Yuklab boʻlmadi');
    // Menyu va boshqa sahifalar ishlaydi
    expect(screen.getByRole('link', { name: /^Mahsulotlar/ })).toBeInTheDocument();

    store.dashboardStatus = null;
    fireEvent.click(within(chart).getByRole('button', { name: 'Qayta yuklash: Buyurtmalar · soʻnggi 7 kun' }));
    await waitForData();
    expect(within(block('Buyurtmalar · soʻnggi 7 kun')).queryByText('Maʼlumotni yuklab boʻlmadi')).toBeNull();
  });

  it('C3: «Javob kutayotgan» xatosi faqat o‘z kartasida', async () => {
    setup({ awaitingStatus: 500 });
    renderApp('/');
    await waitForData();
    const card = kpi('Javob kutayotgan');
    await waitFor(() => expect(card).toHaveTextContent('Yuklab boʻlmadi'));
    expect(kpiValue('Bugungi buyurtmalar')).toBe('3');
    expect(block('Reklama manbalari')).not.toHaveTextContent('Maʼlumotni yuklab boʻlmadi');

    store.awaitingStatus = null;
    fireEvent.click(within(card).getByRole('button', { name: 'Qayta yuklash: Javob kutayotgan' }));
    expect(await screen.findByRole('link', { name: /Javob kutayotgan/ })).toHaveAttribute('href', '/orders?status=NEW');
  });

  it('C3: javobning bir qismi noto‘g‘ri → faqat o‘sha blok xato', async () => {
    setup({ patch: (body) => ({ ...body, sources: { items: null } }) });
    renderApp('/');
    await waitForData();
    expect(block('Reklama manbalari')).toHaveTextContent('Bu blok maʼlumotini koʻrsatib boʻlmadi');
    expect(block('Buyurtmalar · soʻnggi 7 kun')).not.toHaveTextContent('Maʼlumotni yuklab boʻlmadi');
    expect(kpiValue('7 kunlik tushum')).toContain('soʻm');
  });

  it('boshqa davr yuklanmasa — davrga bog‘liq bloklarda xato, bugungi raqamlar qoladi', async () => {
    const user = userEvent.setup();
    setup();
    renderApp('/');
    await waitForData();
    store.dashboardStatus = 503;
    await user.selectOptions(screen.getByRole('combobox', { name: 'Davr' }), '30d');
    await waitFor(() => expect(kpi('30 kunlik tushum')).toHaveTextContent('Yuklab boʻlmadi'));
    expect(kpiValue('Bugungi buyurtmalar')).toBe('3');
    expect(block('Soʻnggi buyurtmalar').querySelectorAll('tbody tr')).toHaveLength(5);
    expect(block('Buyurtmalar · soʻnggi 30 kun')).toHaveTextContent('Maʼlumotni yuklab boʻlmadi');
  });

  it('so‘nggi buyurtmalar: raqam buyurtma sahifasiga, holat va vaqt', async () => {
    setup();
    renderApp('/');
    await waitForData();
    const table = block('Soʻnggi buyurtmalar');
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(5);
    const first = store.orders[0];
    expect(within(table).getByRole('link', { name: `#${first?.id}` })).toHaveAttribute('href', `/orders/${first?.id}`);
    expect(table).toHaveTextContent('Dilnoza R.');
    expect(within(table).getAllByText('Yangi')[0]).toHaveClass('dash-status--NEW');
    expect(within(table).getByRole('link', { name: 'Barcha buyurtmalar' })).toHaveAttribute('href', '/orders');
  });

  it('menejer: «Batafsil» (reklama havolalari — faqat admin) ko‘rinmaydi', async () => {
    setup({}, MANAGER);
    renderApp('/');
    await waitForData();
    expect(within(block('Reklama manbalari')).queryByRole('link', { name: /batafsil/i })).toBeNull();
  });

  it('admin: «Batafsil» reklama havolalariga', async () => {
    setup();
    renderApp('/');
    await waitForData();
    expect(within(block('Reklama manbalari')).getByRole('link', { name: /batafsil/i })).toHaveAttribute(
      'href',
      '/ad-links',
    );
  });
});

describe('dashboard (telefon, 390 px)', { timeout: 20_000 }, () => {
  beforeEach(() => setViewportWidth(390));

  it('S: kutayotgan buyurtmalar tugmasi birinchi, kartalar 2×2, eng eskisining vaqti', async () => {
    setup();
    renderApp('/');
    const banner = await screen.findByRole('link', { name: /Javob kutayotgan 3 ta buyurtma/ });
    expect(banner).toHaveAttribute('href', '/orders?status=NEW');
    await waitFor(() => expect(banner).toHaveTextContent('Eng eskisi — kecha 10:15 dan beri'));

    // Sarlavhadan keyingi birinchi blok — shu tugma (birinchi ekranda)
    const main = screen.getByRole('main');
    const firstBlock = [...main.children].find(
      (element) => !element.matches('.adm-page-header, .adm-connection-alert, .adm-session-alert, [role="alert"]'),
    );
    expect(firstBlock).toBe(banner);

    const grid = main.querySelector('.dash-kpis--mobile');
    expect(grid?.children).toHaveLength(4);
    expect([...(grid?.querySelectorAll('.dash-kpi__label') ?? [])].map((label) => label.textContent)).toEqual([
      'Bugungi buyurtmalar',
      'Tushum · 7 kun',
      'Koʻrishlar · 7 kun',
      'Konversiya · 7 kun',
    ]);
    expect(kpiValue('Konversiya · 7 kun')).toBe('6%');
    // telefonda so'nggi buyurtmalar jadvali yo'q (maket), «Mahsulot qo'shish» — suzuvchi tugma
    expect(screen.queryByRole('heading', { name: 'Soʻnggi buyurtmalar' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Mahsulot qoʻshish' })).toHaveAttribute('href', '/products/new');
  });

  it('TC5 (telefon): ustunni bosish → tepadagi qatorda o‘sha kun va son', async () => {
    const user = userEvent.setup();
    setup();
    renderApp('/');
    await screen.findByText('Tushum · 7 kun');
    const chart = await waitFor(() => block('Buyurtmalar · soʻnggi 7 kun'));
    const selected = await within(chart).findByText(/ta buyurtma$/, { selector: '.dash-chart__selected strong' });
    expect(selected.parentElement).toHaveTextContent(/^Bugun, .*: 3 ta buyurtma$/);
    const yesterday = within(chart).getByRole('button', { name: /^Kecha/ });
    await user.click(yesterday);
    expect(yesterday).toHaveAttribute('aria-pressed', 'true');
    expect(selected.parentElement).toHaveTextContent(/^Kecha, .*: 2 ta buyurtma$/);
    expect(chart).toHaveTextContent('jami 6 ta');
  });

  it('kutayotgan buyurtma yo‘q — tugma baribir bor, «Hammasiga javob berilgan»', async () => {
    setup({ orders: [order(day(0), { status: 'DELIVERED' })] });
    renderApp('/');
    const banner = await screen.findByRole('link', { name: /Javob kutayotgan buyurtma yoʻq/ });
    expect(banner).toHaveTextContent('Hammasiga javob berilgan');
  });
});
