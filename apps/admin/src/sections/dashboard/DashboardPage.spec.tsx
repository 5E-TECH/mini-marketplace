import { act, configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetApiStateForTests } from '@/api/client';
import { ADMIN, installFakeApi, MANAGER, type FakeApiState } from '@/test/fake-api';
import { renderApp } from '@/test/render-app';
import { setViewportWidth } from '@/test/viewport';
import { at, fakeToday, installFakeDashboard, listOrders, order, type FakeDashboardState } from './dashboard.fake';
import { addDays, dayMonth, formatNumber } from './format';

const NBSP = ' ';
const n = (value: number) => formatNumber(value);
/** `toHaveTextContent` bo'shliqlarni (NBSP ham) oddiy bo'shliqqa keltiradi */
const spaces = (text: string) => text.replace(/\u00A0/g, ' ');
const today = fakeToday();
const day = (offset: number) => addDays(today, offset);

/**
 * Bir hafta: bugun 4 ta (bittasi bekor, bittasi tasdiqlangan), kecha 2 ta, 5 kun oldin 1 ta; 3 tasi «Yangi»
 * (bugungi son va «Javob kutayotgan» ataylab har xil — biri o'rniga ikkinchisi chiqsa testlar yiqiladi); 3 xil manba.
 */
function weekOrders() {
  return [
    order(day(0), { status: 'NEW', total: 468_000, utmSource: 'instagram', utmCampaign: 'kuzgi_aksiya' }),
    order(day(0), { status: 'NEW', total: 299_000, utmSource: 'facebook', utmCampaign: 'kuzgi_aksiya' }),
    order(day(0), { status: 'CANCELLED', total: 1_000_000, utmSource: 'instagram', utmCampaign: 'kuzgi_aksiya' }),
    order(day(0), { status: 'CONFIRMED', total: 100_000 }),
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
/** Dashboard javobi keldi (bugungi buyurtmalar — 4 ta) */
const waitForData = () => waitFor(() => expect(kpiValue('Bugungi buyurtmalar')).toBe('4'));
/** Karta havolasidagi filtr bilan soxta ro'yxat (ADM-09 shu parametrlarni API'ga uzatadi) */
const listFor = (href: string | null) => listOrders(store, new URL(href ?? '', 'http://admin.test').searchParams);

// Sahifa bo'lagi (lazy) birinchi marta yuklanadi va bir nechta so'rov ketadi — sekin mashinada 1 s yetmaydi
configure({ asyncUtilTimeout: 5_000 });

beforeEach(() => {
  resetApiStateForTests();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('dashboard (desktop)', { timeout: 20_000 }, () => {
  it('TC1: bugungi buyurtmalar soni = ro‘yxatning shu kun filtri; karta o‘sha ro‘yxatga olib boradi', async () => {
    setup();
    const { location } = renderApp('/');
    await waitForData();
    const card = kpi('Bugungi buyurtmalar');
    expect(kpiValue('Bugungi buyurtmalar')).toBe('4');
    expect(card).toHaveTextContent('Kecha: 2');
    expect(card).toHaveAttribute('href', `/orders?from=${today}&to=${today}`);

    // Ro'yxat xuddi shu filtr bilan ochilsa — son bir xil (bekor qilingani ham sanaladi)
    expect(kpiValue('Bugungi buyurtmalar')).toBe(String(listFor(card.getAttribute('href')).total));
    // «Yangi» lar soni boshqa (3) — karta uni ko'rsatmaydi
    expect(listOrders(store, new URLSearchParams('status=NEW')).total).toBe(3);

    fireEvent.click(card);
    await waitFor(() => expect(location()).toBe(`/orders?from=${today}&to=${today}`));
  });

  it('TC2: davr «30 kun» → grafik, manbalar va tushum yangilanadi, davr manzilda saqlanadi', async () => {
    const user = userEvent.setup();
    setup();
    const { location } = renderApp('/');
    await waitForData();
    // 7 kun: tushum bekor qilinmaganlar (468 000 + 299 000 + 100 000 + 189 000 + 738 000 + 175 000)
    expect(kpiValue('7 kunlik tushum')).toBe(`1${NBSP}969${NBSP}000${NBSP}soʻm`);
    // Q1: karta davr ro'yxatiga olib boradi, son va tushum o'sha ro'yxat bilan teng
    const week = kpi('7 kunlik tushum');
    expect(week).toHaveAttribute('href', `/orders?from=${day(-6)}&to=${today}`);
    expect(week).toHaveTextContent(`${listFor(week.getAttribute('href')).total} ta buyurtma · 1 ta bekor`);
    expect(kpiValue('7 kunlik tushum')).toBe(`${n(listFor(week.getAttribute('href')).revenue)}${NBSP}soʻm`);
    expect(within(block('Buyurtmalar · soʻnggi 7 kun')).getAllByRole('button')).toHaveLength(7);
    expect(within(block('Reklama manbalari')).queryByText('telegram')).not.toBeInTheDocument();

    await user.selectOptions(screen.getByRole('combobox', { name: 'Davr' }), '30d');

    expect(await screen.findByText('30 kunlik tushum')).toBeInTheDocument();
    expect(kpiValue('30 kunlik tushum')).toBe(`3${NBSP}969${NBSP}000${NBSP}soʻm`);
    const month = kpi('30 kunlik tushum');
    expect(month).toHaveAttribute('href', `/orders?from=${day(-29)}&to=${today}`);
    expect(month).toHaveTextContent(`${listFor(month.getAttribute('href')).total} ta buyurtma`);
    expect(kpiValue('30 kunlik tushum')).toBe(`${n(listFor(month.getAttribute('href')).revenue)}${NBSP}soʻm`);
    const chart = block('Buyurtmalar · soʻnggi 30 kun');
    expect(within(chart).getAllByRole('button')).toHaveLength(30);
    expect(within(block('Reklama manbalari')).getByText('telegram')).toBeInTheDocument();
    expect(location()).toBe('/?period=30d');
    expect(api.calls).toContain('GET /admin/dashboard?period=30d');

    await user.selectOptions(screen.getByRole('combobox', { name: 'Davr' }), 'today');
    expect(await screen.findByText('Buyurtmalar · bugun, soatlar boʻyicha')).toBeInTheDocument();
    expect(within(block('Buyurtmalar · bugun, soatlar boʻyicha')).getAllByRole('button')).toHaveLength(24);
    expect(kpi('Bugungi tushum')).toHaveTextContent('867 000 soʻm');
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
    expect(totalOrders).toBe(16);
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
    const yesterdayBar = within(chart).getByRole('button', { name: /^Kecha, .*: 2 ta buyurtma, 927\s000\ssoʻm$/ });
    await user.hover(yesterdayBar);
    const tip = within(chart).getByRole('tooltip');
    expect(tip).toHaveTextContent(/^Kecha, \d+-[a-z]+2 ta buyurtma/);
    expect(tip).toHaveTextContent('927 000 soʻm');
    await user.unhover(yesterdayBar);
    expect(within(chart).queryByRole('tooltip')).not.toBeInTheDocument();

    // Tab bilan grafikka bitta to'xtash, strelkalar bilan ustundan ustunga
    const todayBar = within(chart).getByRole('button', { name: /^Bugun, .*: 4 ta buyurtma/ });
    act(() => todayBar.focus());
    expect(within(chart).getByRole('tooltip')).toHaveTextContent(/^Bugun, .*4 ta buyurtma/);
    await user.keyboard('{ArrowLeft}');
    expect(yesterdayBar).toHaveFocus();
    expect(within(chart).getByRole('tooltip')).toHaveTextContent(/^Kecha/);
    // Escape — tooltip yopiladi, fokus joyida
    await user.keyboard('{Escape}');
    expect(within(chart).queryByRole('tooltip')).not.toBeInTheDocument();
    expect(yesterdayBar).toHaveFocus();
    expect(
      within(chart)
        .getAllByRole('button')
        .filter((bar) => bar.tabIndex === 0),
    ).toEqual([yesterdayBar]);

    // Sichqoncha bilan ochilgan tooltip: fokus boshqa joyda bo'lsa ham Escape yopadi (WCAG 1.4.13)
    act(() => yesterdayBar.blur());
    await user.hover(todayBar);
    expect(within(chart).getByRole('tooltip')).toHaveTextContent(/^Bugun/);
    await user.keyboard('{Escape}');
    expect(within(chart).queryByRole('tooltip')).not.toBeInTheDocument();
    // Tooltip ustiga o'tish mumkin (qo'shni ustunga almashmaydi), grafikdan chiqilsa yopiladi
    await user.hover(yesterdayBar);
    const hoverable = within(chart).getByRole('tooltip');
    // Brauzerda `mouseout` qayerga o'tilganini (`relatedTarget`) aytadi — user-event aytmaydi, shuning uchun qo'lda
    fireEvent.mouseLeave(yesterdayBar, { relatedTarget: hoverable });
    fireEvent.mouseOver(hoverable);
    expect(within(chart).getByRole('tooltip')).toHaveTextContent(/^Kecha/);
    fireEvent.mouseOver(screen.getByRole('heading', { name: 'Buyurtmalar · soʻnggi 7 kun' }));
    expect(within(chart).queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('TC5 (30 kun): tooltip qo‘shni ustunlarni yopsa ham — uning ustida sichqoncha qaysi ustun ustida bo‘lsa, o‘sha', async () => {
    setup();
    renderApp('/?period=30d');
    const chart = await waitFor(() => block('Buyurtmalar · soʻnggi 30 kun'));
    const bars = await within(chart).findAllByRole('button');
    expect(bars).toHaveLength(30);
    const plot = within(chart).getByRole('group', { name: /^Buyurtmalar grafigi/ });
    // 900 px kenglik — har ustun 30 px
    vi.spyOn(plot, 'getBoundingClientRect').mockReturnValue({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 900,
      bottom: 200,
      width: 900,
      height: 200,
      toJSON: () => ({}),
    });
    const titleOf = (index: number) => bars[index]?.getAttribute('aria-label')?.split(':')[0] ?? '';
    const tip = () => within(chart).getByRole('tooltip');

    fireEvent.mouseEnter(bars[10]!);
    expect(tip()).toHaveTextContent(titleOf(10));
    // Ustundan tepaga — tooltip ustiga: o'sha ustun qoladi (WCAG 1.4.13)
    fireEvent.mouseLeave(bars[10]!, { relatedTarget: tip() });
    fireEvent.mouseMove(tip(), { clientX: 10 * 30 + 15 });
    expect(tip()).toHaveTextContent(titleOf(10));
    // Tooltip ustida yonga — qo'shni ustunlar (tooltip ostida qolganlari ham)
    fireEvent.mouseMove(tip(), { clientX: 11 * 30 + 5 });
    expect(tip()).toHaveTextContent(titleOf(11));
    fireEvent.mouseMove(tip(), { clientX: 13 * 30 + 29 });
    expect(tip()).toHaveTextContent(titleOf(13));
    expect(bars[13]).toHaveClass('dash-bar--active');
    // Tooltip ustida bosish — ostidagi ustun tanlanadi (klaviatura shu ustundan davom etadi)
    fireEvent.click(tip(), { clientX: 13 * 30 + 29 });
    expect(bars[13]).toHaveAttribute('tabindex', '0');
  });

  it('oynaga qaytganda bitta so‘rov — menyudagi son o‘zgarsa ham, internet bir vaqtda tiklansa ham', async () => {
    setup();
    renderApp('/');
    await waitForData();
    await waitFor(() => expect(kpi('Javob kutayotgan')).toHaveAttribute('href'));
    const calls = (prefix: string) => api.calls.filter((call) => call.startsWith(prefix)).length;
    let dashboardBefore = calls('GET /admin/dashboard');
    const newBefore = calls('GET /admin/orders?status=NEW');
    const start = Date.now();
    const now = vi.spyOn(Date, 'now');

    store.orders.push(order(day(0), { status: 'NEW', createdAt: new Date().toISOString() }));
    // 30 s dan keyin oynaga qaytildi — raqamlar eski; menyudagi son ham qayta so'raladi va o'zgaradi
    now.mockReturnValue(start + 31_000);
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => expect(kpiValue('Bugungi buyurtmalar')).toBe('5'));
    await waitFor(() => expect(kpi('Javob kutayotgan').querySelector('.dash-kpi__value')).toHaveTextContent('4'));
    expect(calls('GET /admin/dashboard') - dashboardBefore).toBe(1);
    // menyudagi son — 1, «Javob kutayotgan» — 1
    expect(calls('GET /admin/orders?status=NEW') - newBefore).toBe(2);

    // Yana 30 s: oynaga qaytish va internet tiklanishi birga keladi — ikkinchisi ketayotgan so'rovga qo'shiladi
    dashboardBefore = calls('GET /admin/dashboard');
    now.mockReturnValue(start + 62_000);
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('online'));
    });
    await waitFor(() => expect(calls('GET /admin/dashboard') - dashboardBefore).toBe(1));
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(calls('GET /admin/dashboard') - dashboardBefore).toBe(1);
    expect(kpiValue('Bugungi buyurtmalar')).toBe('5');
  });

  it('TC6: oynaga qaytgandan keyin darrov kelgan buyurtma — menyudagi son bilan dashboard ham yangilanadi', async () => {
    setup();
    renderApp('/');
    await waitForData();
    await waitFor(() => expect(kpi('Javob kutayotgan')).toHaveAttribute('href'));
    const calls = () => api.calls.filter((call) => call.startsWith('GET /admin/dashboard')).length;
    const start = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(start + 31_000);
    // 30 s dan keyin oynaga qaytildi — dashboard va menyu birga so'raldi (yangi buyurtma yo'q)
    const before = calls();
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => expect(calls()).toBe(before + 1));
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));

    // Bir necha soniyadan keyin buyurtma keldi, menyu (30 s'lik tekshiruv) uni ko'rdi — dashboard ham
    store.orders.push(order(day(0), { status: 'NEW', createdAt: new Date().toISOString() }));
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => expect(kpiValue('Bugungi buyurtmalar')).toBe('5'));
    await waitFor(() => expect(kpi('Javob kutayotgan').querySelector('.dash-kpi__value')).toHaveTextContent('4'));
    expect(calls()).toBe(before + 2);
  });

  it('internet qaytganda dashboard so‘rovi xato bersa — menyudagi son o‘zgargani uchun yana so‘raladi', async () => {
    setup();
    renderApp('/');
    await waitForData();
    await waitFor(() => expect(kpi('Javob kutayotgan')).toHaveAttribute('href'));
    const calls = () => api.calls.filter((call) => call.startsWith('GET /admin/dashboard')).length;
    const before = calls();
    // Internet qaytgandagi birinchi dashboard so'rovi yiqiladi, keyingilari ishlaydi
    Object.defineProperty(store, 'dashboardStatus', {
      configurable: true,
      get: () => (calls() === before + 1 ? 503 : null),
      set: () => {},
    });
    store.orders.push(order(day(0), { status: 'NEW', createdAt: new Date().toISOString() }));
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    await waitFor(() => expect(kpiValue('Bugungi buyurtmalar')).toBe('5'));
    expect(kpi('Javob kutayotgan').querySelector('.dash-kpi__value')).toHaveTextContent('4');
    expect(calls()).toBe(before + 2);
  });

  it('internet qaytganda: son o‘zgarganda dashboard so‘rovi hali ketayotgan bo‘lsa — unga qo‘shiladi, u yiqilsa yana bir marta', async () => {
    setup();
    renderApp('/');
    await waitForData();
    await waitFor(() => expect(kpi('Javob kutayotgan')).toHaveAttribute('href'));
    const calls = () => api.calls.filter((call) => call.startsWith('GET /admin/dashboard')).length;
    const before = calls();
    Object.defineProperty(store, 'dashboardStatus', {
      configurable: true,
      get: () => (calls() === before + 1 ? 503 : null),
      set: () => {},
    });
    // Internet qaytgandagi dashboard so'rovi sekin: menyudagi son undan oldin o'zgaradi
    let release = () => {};
    const slow = new Promise<void>((resolve) => {
      release = resolve;
    });
    const fakeFetch = globalThis.fetch;
    let held = false;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      if (!held && String(input).includes('/admin/dashboard')) {
        held = true;
        await slow;
      }
      return fakeFetch(input, init);
    });

    store.orders.push(order(day(0), { status: 'NEW', createdAt: new Date().toISOString() }));
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    await waitFor(() => expect(kpi('Javob kutayotgan').querySelector('.dash-kpi__value')).toHaveTextContent('4'));
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(calls()).toBe(before);
    // Sekin so'rov yiqildi — son o'zgarganda unga qo'shilgan yangilanish yana bir marta so'raydi
    act(() => release());
    await waitFor(() => expect(kpiValue('Bugungi buyurtmalar')).toBe('5'));
    expect(calls()).toBe(before + 2);
  });

  it('son o‘zgarganda dashboard so‘rovi yiqilsa — son eski qiymatiga qaytganda ham yana so‘raladi (eski raqamlar qolmaydi)', async () => {
    setup();
    renderApp('/');
    await waitForData();
    await waitFor(() => expect(kpi('Javob kutayotgan')).toHaveAttribute('href'));
    const calls = () => api.calls.filter((call) => call.startsWith('GET /admin/dashboard')).length;
    const before = calls();

    // 3 → 4: yangi buyurtma, menyu ko'rdi, dashboard so'rovi 502 — eski raqamlar qoladi
    store.dashboardStatus = 502;
    store.orders.push(order(day(0), { status: 'NEW', createdAt: new Date().toISOString() }));
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => expect(calls()).toBe(before + 1));
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(kpiValue('Bugungi buyurtmalar')).toBe('4');

    // 4 → 3: boshqa admin kechagi buyurtmani tasdiqladi (son yana dashboard ko'rgan 3 ga teng), server tiklandi
    store.dashboardStatus = null;
    const confirmed = store.orders.find((item) => item.status === 'NEW' && item.total === 189_000);
    if (!confirmed) throw new Error('kechagi yangi buyurtma yo‘q');
    confirmed.status = 'CONFIRMED';
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => expect(kpiValue('Bugungi buyurtmalar')).toBe('5'));
    expect(calls()).toBe(before + 2);
  });

  it('son o‘zgarganda «Javob kutayotgan» so‘rovi yiqilsa — son eski qiymatiga qaytganda ham yana so‘raladi', async () => {
    setup();
    renderApp('/');
    await waitForData();
    const card = await waitFor(() => {
      expect(kpi('Javob kutayotgan')).toHaveAttribute('href');
      return kpi('Javob kutayotgan');
    });
    const newCalls = () => api.calls.filter((call) => call.startsWith('GET /admin/orders?status=NEW')).length;
    const before = newCalls();
    // Menyu so'rovi (1-chi) o'tadi, undan keyingi «Javob kutayotgan» so'rovi (2-chi) yiqiladi
    Object.defineProperty(store, 'awaitingStatus', {
      configurable: true,
      get: () => (newCalls() === before + 2 ? 502 : null),
      set: () => {},
    });

    store.orders.push(order(day(0), { status: 'NEW', createdAt: new Date().toISOString() }));
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => expect(newCalls()).toBe(before + 2));
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(card.querySelector('.dash-kpi__value')).toHaveTextContent('3');

    const confirmed = store.orders.find((item) => item.status === 'NEW' && item.total === 189_000);
    if (!confirmed) throw new Error('kechagi yangi buyurtma yo‘q');
    confirmed.status = 'CONFIRMED';
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    // menyu — 3-chi, «Javob kutayotgan» — 4-chi (son 3 ga qaytdi, lekin oxirgi so'rov yiqilgan edi)
    await waitFor(() => expect(newCalls()).toBe(before + 4));
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(newCalls()).toBe(before + 4);
    expect(kpi('Javob kutayotgan').querySelector('.dash-kpi__value')).toHaveTextContent('3');
  });

  it('son o‘zgarishidan oldin yuborilgan so‘rovga qo‘shilsa va u yangi sonni ko‘rmagan bo‘lsa — yana bir marta', async () => {
    setup();
    renderApp('/');
    await waitForData();
    await waitFor(() => expect(kpi('Javob kutayotgan')).toHaveAttribute('href'));
    const calls = () => api.calls.filter((call) => call.startsWith('GET /admin/dashboard')).length;
    const before = calls();
    const start = Date.now();
    const now = vi.spyOn(Date, 'now').mockReturnValue(start + 31_000);
    // Oynaga qaytildi: dashboard javobi serverda hisoblandi, lekin sekin yetib keladi
    let release = () => {};
    const slow = new Promise<void>((resolve) => {
      release = resolve;
    });
    const fakeFetch = globalThis.fetch;
    let held = false;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const response = await fakeFetch(input, init);
      if (!held && String(input).includes('/admin/dashboard')) {
        held = true;
        await slow;
      }
      return response;
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => expect(calls()).toBe(before + 1));

    // Shu orada buyurtma keldi, 0,5 s dan keyin menyu uni ko'rdi — dashboard ketayotgan so'rovga qo'shiladi
    store.orders.push(order(day(0), { status: 'NEW', createdAt: new Date().toISOString() }));
    now.mockReturnValue(start + 31_500);
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => expect(kpi('Javob kutayotgan').querySelector('.dash-kpi__value')).toHaveTextContent('4'));
    expect(calls()).toBe(before + 1);

    // Sekin javob keldi — unda yangi buyurtma yo'q (son 3): yana bir marta so'raladi
    act(() => release());
    await waitFor(() => expect(kpiValue('Bugungi buyurtmalar')).toBe('5'));
    expect(calls()).toBe(before + 2);
  });

  it('TC6: yangi buyurtma → yangilanganda +1 (menyudagi son o‘zgarganda o‘zi, sahifani yangilaganda ham)', async () => {
    setup();
    const { unmount } = renderApp('/');
    await waitForData();
    const awaiting = screen.getByRole('link', { name: /Javob kutayotgan/ });
    expect(awaiting.querySelector('.dash-kpi__value')).toHaveTextContent('3');

    // Saytdan yangi buyurtma keldi; oyna qaytganda menyudagi son tekshiriladi → dashboard ham yangilanadi
    store.orders.push(order(day(0), { status: 'NEW', total: 120_000, createdAt: new Date().toISOString() }));
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => expect(kpiValue('Bugungi buyurtmalar')).toBe('5'));
    expect(awaiting.querySelector('.dash-kpi__value')).toHaveTextContent('4');
    expect(kpi('7 kunlik tushum')).toHaveTextContent('8 ta buyurtma');
    expect(
      within(block('Buyurtmalar · soʻnggi 7 kun')).getByRole('button', { name: /^Bugun, .*: 5 ta/ }),
    ).toBeVisible();
    expect(within(block('Soʻnggi buyurtmalar')).getAllByRole('row')).toHaveLength(6);

    // Sahifani qayta ochish (F5) — yana bitta
    store.orders.push(order(day(0), { status: 'NEW', createdAt: new Date().toISOString() }));
    unmount();
    renderApp('/');
    await waitFor(() => expect(kpiValue('Bugungi buyurtmalar')).toBe('6'));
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
        .getByRole('button', { name: /: 1 ta buyurtma, 50\s000\ssoʻm$/ })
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

    // Yana xato — fokus yangi «Qayta yuklash» da, xato sababi bilan o'qiladi
    const calls = () => api.calls.filter((call) => call.startsWith('GET /admin/dashboard')).length;
    const before = calls();
    fireEvent.click(screen.getByRole('button', { name: 'Qayta yuklash: Bugungi buyurtmalar' }));
    await waitFor(() => expect(calls()).toBe(before + 1));
    const again = await waitFor(() => {
      const button = screen.getByRole('button', { name: 'Qayta yuklash: Bugungi buyurtmalar' });
      expect(button).toHaveFocus();
      return button;
    });
    expect(again).toHaveAccessibleDescription(/Kutilmagan xato \(test\)/);

    // Tiklandi — fokus o'sha blok sarlavhasida (ekran o'quvchi blok nomini o'qiydi), sahifa surilmaydi
    store.dashboardStatus = null;
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    fireEvent.click(within(chart).getByRole('button', { name: 'Qayta yuklash: Buyurtmalar · soʻnggi 7 kun' }));
    await waitForData();
    expect(within(block('Buyurtmalar · soʻnggi 7 kun')).queryByText('Maʼlumotni yuklab boʻlmadi')).toBeNull();
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Buyurtmalar · soʻnggi 7 kun', level: 2 })).toHaveFocus(),
    );
    expect(focus).toHaveBeenLastCalledWith({ preventScroll: true });
  });

  it('C3: «Qayta yuklash» dan keyin boshqa joyga o‘tilgan yoki davr almashgan bo‘lsa — fokus tortib olinmaydi', async () => {
    setup({ dashboardStatus: 500 });
    renderApp('/');
    const chartTitle = 'Buyurtmalar · soʻnggi 7 kun';
    const retry = () => within(block(chartTitle)).findByRole('button', { name: `Qayta yuklash: ${chartTitle}` });
    const select = await screen.findByRole('combobox', { name: 'Davr' });
    const calls = () => api.calls.filter((call) => call.startsWith('GET /admin/dashboard')).length;

    // Bosildi, javob kelguncha Tab bilan davr tanloviga o'tildi (yana xato) — fokus tanlovda qoladi
    const first = await retry();
    const before = calls();
    fireEvent.click(first);
    act(() => select.focus());
    await waitFor(() => expect(calls()).toBe(before + 1));
    expect(await retry()).not.toBe(first);
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(select).toHaveFocus();

    // Bosildi va davr almashtirildi (fokus ko'chmagan) — yangi davr yuklanganda fokus sarlavhaga sakramaydi
    act(() => select.blur());
    store.dashboardStatus = null;
    fireEvent.click(await retry());
    fireEvent.change(select, { target: { value: '30d' } });
    const heading = await screen.findByRole('heading', { name: 'Buyurtmalar · soʻnggi 30 kun', level: 2 });
    await waitFor(() => expect(within(block('Buyurtmalar · soʻnggi 30 kun')).getAllByRole('button')).toHaveLength(30));
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(heading).not.toHaveFocus();
    expect(document.body).toHaveFocus();
  });

  it('C3: «Javob kutayotgan» xatosi faqat o‘z kartasida', async () => {
    setup({ awaitingStatus: 500 });
    renderApp('/');
    await waitForData();
    const card = kpi('Javob kutayotgan');
    await waitFor(() => expect(card).toHaveTextContent('Yuklab boʻlmadi'));
    expect(kpiValue('Bugungi buyurtmalar')).toBe('4');
    expect(block('Reklama manbalari')).not.toHaveTextContent('Maʼlumotni yuklab boʻlmadi');

    store.awaitingStatus = null;
    fireEvent.click(within(card).getByRole('button', { name: 'Qayta yuklash: Javob kutayotgan' }));
    const link = await screen.findByRole('link', { name: /Javob kutayotgan/ });
    expect(link).toHaveAttribute('href', '/orders?status=NEW');
    // fokus tiklangan kartada
    await waitFor(() => expect(link).toHaveFocus());
  });

  it('C3: javobning bir qismi noto‘g‘ri → faqat o‘sha blok xato', async () => {
    setup({ patch: (body) => ({ ...body, sources: { items: null } }) });
    renderApp('/');
    await waitForData();
    expect(block('Reklama manbalari')).toHaveTextContent('Bu blok maʼlumotini koʻrsatib boʻlmadi');
    expect(block('Buyurtmalar · soʻnggi 7 kun')).not.toHaveTextContent('Maʼlumotni yuklab boʻlmadi');
    expect(kpiValue('7 kunlik tushum')).toContain('soʻm');

    // Qayta yuklash: javob kelguncha «yuklanmoqda», yana buzilgan — fokus yangi tugmada
    const calls = () => api.calls.filter((call) => call.startsWith('GET /admin/dashboard')).length;
    const before = calls();
    fireEvent.click(
      within(block('Reklama manbalari')).getByRole('button', { name: 'Qayta yuklash: Reklama manbalari' }),
    );
    expect(block('Reklama manbalari')).toHaveAttribute('aria-busy', 'true');
    await waitFor(() =>
      expect(
        within(block('Reklama manbalari')).getByRole('button', { name: 'Qayta yuklash: Reklama manbalari' }),
      ).toHaveFocus(),
    );
    expect(calls()).toBe(before + 1);
  });

  it('boshqa davr yuklanmasa — davrga bog‘liq bloklarda xato, bugungi raqamlar qoladi', async () => {
    const user = userEvent.setup();
    setup();
    renderApp('/');
    await waitForData();
    store.dashboardStatus = 503;
    await user.selectOptions(screen.getByRole('combobox', { name: 'Davr' }), '30d');
    await waitFor(() => expect(kpi('30 kunlik tushum')).toHaveTextContent('Yuklab boʻlmadi'));
    expect(kpiValue('Bugungi buyurtmalar')).toBe('4');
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
    // ko'rinadigan matn nomda ham bor (ovoz bilan boshqarish: «Barchasi»)
    expect(within(table).getByRole('link', { name: 'Barchasi: buyurtmalar roʻyxati' })).toHaveAttribute(
      'href',
      '/orders',
    );
  });

  it.each([
    ['admin', ADMIN],
    ['menejer', MANAGER],
  ])('Q3 (%s): har karta va mahsulot qatori o‘z sahifasiga', async (_, me) => {
    setup({}, me);
    renderApp('/');
    await waitForData();
    await waitFor(() => expect(kpi('Javob kutayotgan')).toHaveAttribute('href'));
    const hrefs = Object.fromEntries(
      [...document.querySelectorAll('.dash-kpis .dash-kpi')].map((card) => [
        card.querySelector('.dash-kpi__label')?.textContent,
        card.getAttribute('href'),
      ]),
    );
    expect(hrefs).toEqual({
      'Bugungi buyurtmalar': `/orders?from=${today}&to=${today}`,
      '7 kunlik tushum': `/orders?from=${day(-6)}&to=${today}`,
      'Javob kutayotgan': '/orders?status=NEW',
      'Mahsulot koʻrishlari': '/products',
    });
    expect(
      within(block('Eng koʻp koʻrilgan mahsulotlar')).getByRole('link', { name: /Paxta futbolka/ }),
    ).toHaveAttribute('href', '/products/12');
  });

  it('yarim tunda (Toshkent) o‘zi yangi kunga o‘tadi — kechagi raqamlar «Bugun» bo‘lib qolmaydi', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], shouldAdvanceTime: true });
    try {
      vi.setSystemTime(new Date(`${today}T23:59:00+05:00`));
      const tomorrow = day(1);
      setup({ orders: [order(today), order(today), order(tomorrow, { createdAt: at(tomorrow, '00:00') })] });
      renderApp('/');
      await waitFor(() => expect(kpiValue('Bugungi buyurtmalar')).toBe('2'));
      expect(screen.getByRole('main')).toHaveTextContent(`Bugun, ${dayMonth(today)}`);

      // 00:00 (+30 s zaxira) — hech narsa bosilmasa ham yangi kun so'raladi; bu so'rov xato bersa —
      // kun almashmaguncha 1 daqiqadan keyin yana
      const calls = () => api.calls.filter((call) => call.startsWith('GET /admin/dashboard')).length;
      const before = calls();
      store.dashboardStatus = 503;
      await act(() => vi.advanceTimersByTimeAsync(91_000));
      await waitFor(() => expect(calls()).toBe(before + 1));
      expect(kpiValue('Bugungi buyurtmalar')).toBe('2');
      store.dashboardStatus = null;
      await act(() => vi.advanceTimersByTimeAsync(61_000));
      await waitFor(() => expect(kpiValue('Bugungi buyurtmalar')).toBe('1'));
      expect(calls()).toBe(before + 2);
      expect(kpi('Bugungi buyurtmalar')).toHaveTextContent('Kecha: 2');
      expect(kpi('Bugungi buyurtmalar')).toHaveAttribute('href', `/orders?from=${tomorrow}&to=${tomorrow}`);
      expect(screen.getByRole('main')).toHaveTextContent(`Bugun, ${dayMonth(tomorrow)}`);
    } finally {
      vi.useRealTimers();
    }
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

  it('admin: «Batafsil» — shu davr bilan (havolalar jadvali dashboard bilan bir xil davrda)', async () => {
    setup();
    renderApp('/?period=30d');
    await waitForData();
    expect(within(block('Reklama manbalari')).getByRole('link', { name: /batafsil/i })).toHaveAttribute(
      'href',
      '/ad-links?period=30d',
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
    expect(kpiValue('Konversiya · 7 kun')).toBe('7%');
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
    expect(selected.parentElement).toHaveTextContent(/^Bugun, .*: 4 ta buyurtma$/);
    const yesterday = within(chart).getByRole('button', { name: /^Kecha/ });
    await user.click(yesterday);
    expect(yesterday).toHaveAttribute('aria-pressed', 'true');
    expect(selected.parentElement).toHaveTextContent(/^Kecha, .*: 2 ta buyurtma$/);
    expect(chart).toHaveTextContent('jami 7 ta');
  });

  it('TC5 (telefon): grafik ustidan sahifani aylantirish tanlovni o‘zgartirmaydi, chapga-o‘ngga surish — o‘zgartiradi', async () => {
    setup();
    renderApp('/');
    await waitForData();
    const chart = block('Buyurtmalar · soʻnggi 7 kun');
    const line = await within(chart).findByText(/ta buyurtma$/, { selector: '.dash-chart__selected strong' });
    const bars = within(chart).getAllByRole('button');
    const first = bars[0] as HTMLElement;
    vi.spyOn(first.parentElement as HTMLElement, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 700, 150));
    expect(bars[6]).toHaveAttribute('aria-pressed', 'true');

    // Barmoq birinchi ustunga tegib, pastga suriladi — brauzer sahifani aylantiradi (pointercancel)
    fireEvent.pointerDown(first, { pointerType: 'touch', clientX: 50, clientY: 100 });
    fireEvent.pointerMove(first, { pointerType: 'touch', clientX: 53, clientY: 60 });
    fireEvent.pointerCancel(first, { pointerType: 'touch' });
    expect(bars[6]).toHaveAttribute('aria-pressed', 'true');
    expect(line.parentElement).toHaveTextContent(/^Bugun, .*: 4 ta buyurtma$/);

    // Chapga-o'ngga surish: 7 ustun 700 px da, x = 150 → ikkinchi ustun (5 kun oldin, 1 ta)
    fireEvent.pointerDown(first, { pointerType: 'touch', clientX: 50, clientY: 100 });
    fireEvent.pointerMove(first, { pointerType: 'touch', clientX: 150, clientY: 104 });
    fireEvent.pointerUp(first, { pointerType: 'touch' });
    fireEvent.click(first);
    expect(bars[1]).toHaveAttribute('aria-pressed', 'true');
    expect(line.parentElement).toHaveTextContent(/: 1 ta buyurtma$/);
    // Tab bilan kelinsa — tanlangan ustunga
    expect(bars[1]).toHaveAttribute('tabindex', '0');
  });

  it('TC5 (telefon, klaviatura): strelka bilan ustun tanlanadi, tepadagi qator (aria-live) o‘zgaradi', async () => {
    const user = userEvent.setup();
    setup();
    renderApp('/');
    await waitForData();
    const chart = block('Buyurtmalar · soʻnggi 7 kun');
    const line = await within(chart).findByText(/ta buyurtma$/, { selector: '.dash-chart__selected strong' });
    const bars = within(chart).getAllByRole('button');
    act(() => bars[6]?.focus());
    await user.keyboard('{ArrowLeft}');
    expect(bars[5]).toHaveFocus();
    expect(bars[5]).toHaveAttribute('aria-pressed', 'true');
    expect(bars[6]).toHaveAttribute('aria-pressed', 'false');
    expect(line.parentElement).toHaveAttribute('aria-live', 'polite');
    expect(line.parentElement).toHaveTextContent(/^Kecha, .*: 2 ta buyurtma$/);
    await user.keyboard('{Home}');
    expect(bars[0]).toHaveAttribute('aria-pressed', 'true');
    expect(line.parentElement).toHaveTextContent(/: 0 ta buyurtma$/);
  });

  it('TC3 (telefon): manbalar qatorlari yig‘indisi = jami buyurtma va tushum', async () => {
    const many = Array.from({ length: 9 }, (_, index) =>
      order(day(-1), { total: 10_000 * (index + 1), utmSource: `manba${index}`, utmCampaign: 'test' }),
    );
    setup({ orders: [...weekOrders(), ...many] });
    renderApp('/');
    await waitForData();
    const sources = block('Reklama manbalari');
    await waitFor(() => expect(within(sources).getByText('Boshqa manbalar')).toBeInTheDocument());
    const rows = within(sources).getAllByRole('listitem');
    expect(rows).toHaveLength(6);
    const digits = (text: string | null | undefined) => Number(text?.replace(/\D/g, ''));
    // «8 ta» va «1 243 000 soʻm · 28%»
    const orders = rows.reduce(
      (total, row) => total + digits(row.querySelector('strong.dash-src__nums')?.textContent),
      0,
    );
    const revenue = rows.reduce(
      (total, row) => total + digits(row.querySelector('.dash-src__money')?.textContent?.split('·')[0]),
      0,
    );
    expect(orders).toBe(16);
    expect(kpi('Tushum · 7 kun')).toHaveTextContent(`soʻm · ${orders} ta buyurtma`);
    expect(digits(kpiValue('Tushum · 7 kun'))).toBe(revenue);
    expect(sources).toHaveTextContent(spaces(`Jami ${orders} ta, ${n(revenue)} soʻm.`));
  });

  it.each([
    ['admin', ADMIN, '/ad-links'],
    ['menejer', MANAGER, null],
  ])('Q3 (telefon, %s): kartalar o‘z sahifasiga', async (_, me, conversion) => {
    setup({}, me);
    renderApp('/');
    await waitForData();
    expect(kpi('Bugungi buyurtmalar')).toHaveAttribute('href', `/orders?from=${today}&to=${today}`);
    expect(kpi('Tushum · 7 kun')).toHaveAttribute('href', `/orders?from=${day(-6)}&to=${today}`);
    // a1-01: telefonda ham bekor qilinganlar — ochilgan ro'yxatdagi jami summa nimaga katta ekani ko'rinadi
    const week = listFor(kpi('Tushum · 7 kun').getAttribute('href'));
    expect(kpi('Tushum · 7 kun')).toHaveTextContent(`soʻm · ${week.total} ta buyurtma · 1 ta bekor`);
    expect(Number(kpiValue('Tushum · 7 kun')?.replace(/\D/g, ''))).toBe(week.revenue);
    expect(kpi('Koʻrishlar · 7 kun')).toHaveAttribute('href', '/products');
    // Konversiya — reklama havolalari (faqat admin); menejerda oddiy karta
    if (conversion) expect(kpi('Konversiya · 7 kun')).toHaveAttribute('href', conversion);
    else expect(kpi('Konversiya · 7 kun').tagName).toBe('DIV');
    expect(within(block('Eng koʻp koʻrilgan')).getByRole('link', { name: /Paxta futbolka/ })).toHaveAttribute(
      'href',
      '/products/12',
    );
  });

  it('kutayotgan buyurtma yo‘q — tugma baribir bor, «Hammasiga javob berilgan»', async () => {
    setup({ orders: [order(day(0), { status: 'DELIVERED' })] });
    renderApp('/');
    const banner = await screen.findByRole('link', { name: /Javob kutayotgan buyurtma yoʻq/ });
    expect(banner).toHaveTextContent('Hammasiga javob berilgan');
  });
});
