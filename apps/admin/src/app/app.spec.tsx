import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { request, resetApiStateForTests } from '@/api/client';
import { ADMIN, holdNextRequest, installFakeApi, MANAGER, meResponse, TEST_PASSWORD } from '@/test/fake-api';
import { renderApp } from '@/test/render-app';
import { setReducedMotion, setViewportWidth } from '@/test/viewport';

const ADMIN_MENU = [
  'Dashboard',
  'Mahsulotlar',
  'Kategoriyalar',
  'Aksiyalar',
  'Buyurtmalar',
  'Bannerlar',
  'Sahifalar',
  'Reklama havolalari',
  'Sozlamalar',
];

const sidebar = () => screen.getByRole('navigation', { name: 'Admin menyusi' });
const menuLinks = () => within(sidebar()).getAllByRole('link');
/** Menyu bandi nomi (yangi buyurtmalar soni va ekran o'quvchi matnisiz) */
const linkTitle = (link: HTMLElement) =>
  link.querySelector('.adm-nav__label, .adm-tabbar__link > span:not(.adm-count)')?.textContent;

const isMe = (url: URL) => url.pathname === '/admin/auth/me';
const meCalls = (api: { calls: string[] }) => api.calls.filter((call) => call === 'GET /admin/auth/me').length;

/** API xato javobi (apps/api shaklida) */
const apiError = (status: number, code: string, message: string) =>
  new Response(JSON.stringify({ statusCode: status, code, message }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

/** Boshqa oynadan kirish/chiqish xabari */
function broadcastFromOtherTab(type: 'login' | 'logout') {
  const otherTab = new BroadcastChannel('nafis-admin-auth');
  otherTab.postMessage({ type, from: 'boshqa-oyna' });
  otherTab.close();
}

function fireOnline() {
  act(() => {
    window.dispatchEvent(new Event('online'));
  });
}

/** Osilib turgan so'rovni tugatib, javobi qo'llanguncha kutish */
async function settle(finish: () => unknown) {
  await act(async () => {
    await finish();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function login(user: ReturnType<typeof userEvent.setup>, loginName: string, password = TEST_PASSWORD) {
  await user.type(await screen.findByLabelText('Login'), loginName);
  await user.type(screen.getByLabelText('Parol'), password);
  await user.click(screen.getByRole('button', { name: 'Kirish' }));
}

beforeEach(() => {
  resetApiStateForTests();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('kirish (TC1)', () => {
  it('kirmasdan /orders → kirish sahifasi, kirgandan keyin /orders ga qaytadi', async () => {
    const user = userEvent.setup();
    installFakeApi({ me: null });
    const { location } = renderApp('/orders');

    expect(await screen.findByRole('heading', { name: 'Kirish' })).toBeInTheDocument();
    expect(location()).toBe('/login?next=%2Forders');

    await login(user, 'admin');

    expect(await screen.findByRole('heading', { name: 'Buyurtmalar', level: 1 })).toBeInTheDocument();
    expect(location()).toBe('/orders');
  });

  it('ochilganda sessiya muddati tugagan (SESSION_EXPIRED) → kirish sahifasida «Sessiya tugagan»', async () => {
    installFakeApi({ me: null, expired: true });
    const { location } = renderApp('/orders');
    expect(await screen.findByRole('heading', { name: 'Kirish' })).toBeInTheDocument();
    expect(location()).toBe('/login?next=%2Forders&reason=expired');
    expect(screen.getByText('Sessiya tugagan. Davom etish uchun qaytadan kiring.')).toBeInTheDocument();
  });

  it('xato parol → «Login yoki parol xato», login maydoni tozalanmaydi', async () => {
    const user = userEvent.setup();
    installFakeApi({ me: null });
    renderApp('/login');

    await login(user, 'admin', 'xato-parol');

    expect(await screen.findByRole('alert')).toHaveTextContent('Login yoki parol xato');
    expect(screen.getByLabelText('Login')).toHaveValue('admin');
  });

  it('kirgan admin /login ochsa — dashboard', async () => {
    installFakeApi({ me: ADMIN });
    const { location } = renderApp('/login');
    expect(await screen.findByRole('heading', { name: 'Dashboard', level: 1 })).toBeInTheDocument();
    expect(location()).toBe('/');
  });

  it("begona saytga yo'naltirilmaydi (next=//evil.uz)", async () => {
    const user = userEvent.setup();
    installFakeApi({ me: null });
    const { location } = renderApp('/login?next=%2F%2Fevil.uz');
    await login(user, 'admin');
    await screen.findByRole('heading', { name: 'Dashboard', level: 1 });
    expect(location()).toBe('/');
  });
});

describe('menyu va rollar', () => {
  it("TC2: Administrator — 9 bo'lim", async () => {
    installFakeApi({ me: ADMIN });
    renderApp('/');
    await screen.findByRole('heading', { name: 'Dashboard', level: 1 });
    expect(menuLinks().map(linkTitle)).toEqual(ADMIN_MENU);
  });

  it('TC2: Menejer — faqat dashboard, mahsulot, aksiya, buyurtma', async () => {
    installFakeApi({ me: MANAGER });
    renderApp('/');
    await screen.findByRole('heading', { name: 'Dashboard', level: 1 });
    expect(menuLinks().map(linkTitle)).toEqual(['Dashboard', 'Mahsulotlar', 'Aksiyalar', 'Buyurtmalar']);
  });

  it("TC3: Menejer /settings ni qo'lda yozsa → «Ruxsat yoʻq», menyu joyida", async () => {
    installFakeApi({ me: MANAGER });
    renderApp('/settings');
    expect(await screen.findByRole('heading', { name: 'Ruxsat yoʻq' })).toBeInTheDocument();
    expect(sidebar()).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Sozlamalar' })).not.toBeInTheDocument();
  });

  it('TC3: Menejer jurnal va boshqa yopiq bo‘limlarni ham ko‘ra olmaydi', async () => {
    installFakeApi({ me: MANAGER });
    renderApp('/settings/log');
    expect(await screen.findByRole('heading', { name: 'Ruxsat yoʻq' })).toBeInTheDocument();
  });

  it("TC5: har menyu bandi → o'z sahifasi, faol band ajralgan", async () => {
    const user = userEvent.setup();
    installFakeApi({ me: ADMIN });
    renderApp('/');
    await screen.findByRole('heading', { name: 'Dashboard', level: 1 });

    for (const title of ADMIN_MENU) {
      const link = menuLinks().find((item) => linkTitle(item) === title);
      if (!link) throw new Error(`${title} menyuda yo'q`);
      await user.click(link);
      expect(await screen.findByRole('heading', { name: title, level: 1 })).toBeInTheDocument();
      const current = within(sidebar())
        .getAllByRole('link')
        .filter((item) => item.getAttribute('aria-current'));
      expect(current.map(linkTitle)).toEqual([title]);
      // Sarlavha effektda qo'yiladi — sahifa chizilgandan keyin
      await waitFor(() => expect(document.title).toBe(`${title} · Tarvuz market admin`));
    }
  });

  it('logotip: yon menyuda «Tarvuz market» (havola — Dashboard), telefonda tepadagi qatorda ham', async () => {
    installFakeApi({ me: ADMIN });
    const desktop = renderApp('/');
    await screen.findByRole('heading', { name: 'Dashboard', level: 1 });
    const home = screen.getByRole('link', { name: 'Tarvuz market admin — Dashboard' });
    expect(home).toHaveAttribute('href', '/');
    expect(home.closest('aside')).toHaveClass('adm-sidebar');
    expect(within(home).getByRole('img', { name: 'Tarvuz market' })).toBeInTheDocument();
    expect(home).toHaveTextContent(/^admin$/);
    desktop.unmount();

    setViewportWidth(390);
    renderApp('/');
    await screen.findByRole('heading', { name: 'Dashboard', level: 1 });
    const mobile = screen.getByRole('link', { name: 'Tarvuz market admin — Dashboard' });
    expect(mobile.closest('header')).toHaveClass('adm-mheader');
    expect(within(mobile).getByRole('img', { name: 'Tarvuz market' })).toBeInTheDocument();
  });

  it('TC5: yangilanganda (shu manzil bilan ochilganda) faol band saqlanadi', async () => {
    installFakeApi({ me: ADMIN });
    renderApp('/promotions');
    await screen.findByRole('heading', { name: 'Aksiyalar', level: 1 });
    const active = menuLinks().filter((item) => item.getAttribute('aria-current') === 'page');
    expect(active.map(linkTitle)).toEqual(['Aksiyalar']);
  });

  it('jurnal sahifasida «Sozlamalar» bandi faol', async () => {
    installFakeApi({ me: ADMIN });
    renderApp('/settings/log');
    await screen.findByRole('heading', { name: 'Harakatlar jurnali', level: 1 });
    const active = menuLinks().filter((item) => item.classList.contains('active'));
    expect(active.map(linkTitle)).toEqual(['Sozlamalar']);
  });

  it('desktopda jurnalga «Sozlamalar» sahifasidan o‘tiladi', async () => {
    const user = userEvent.setup();
    installFakeApi({ me: ADMIN });
    renderApp('/settings');
    await user.click(await screen.findByRole('link', { name: 'Harakatlar jurnali' }));
    expect(await screen.findByRole('heading', { name: 'Harakatlar jurnali', level: 1 })).toBeInTheDocument();
  });

  it('sahifa almashganda fokus asosiy qismga o‘tadi; «Asosiy qismga oʻtish» tarixga yozilmaydi', async () => {
    const user = userEvent.setup();
    installFakeApi({ me: ADMIN });
    const { router } = renderApp('/');
    await screen.findByRole('heading', { name: 'Dashboard', level: 1 });
    const main = screen.getByRole('main');

    await user.click(within(sidebar()).getByRole('link', { name: 'Aksiyalar' }));
    await screen.findByRole('heading', { name: 'Aksiyalar', level: 1 });
    expect(document.activeElement).toBe(main);

    const historyLength = window.history.length;
    screen.getByRole('link', { name: 'Asosiy qismga oʻtish' }).focus();
    await user.click(screen.getByRole('link', { name: 'Asosiy qismga oʻtish' }));
    expect(document.activeElement).toBe(main);
    expect(window.history.length).toBe(historyLength);
    expect(window.location.hash).toBe('');
    expect(router.state.location.pathname).toBe('/promotions');
  });

  it('saqlanmagan forma oynasi: «Qolish» — fokus havolaga qaytadi; «Chiqish» — yangi sahifada qoladi', async () => {
    const user = userEvent.setup();
    // jsdom'da animatsiya tugamaydi — oyna yopilishi (va fokus qaytishi) animatsiyasiz tekshiriladi
    setReducedMotion(true);
    installFakeApi({ me: ADMIN });
    renderApp('/ui-kit');
    await user.type(await screen.findByLabelText('Nomi'), 'Sinov');
    const link = within(sidebar()).getByRole('link', { name: 'Aksiyalar' });

    await user.click(link);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Qolish' })).toHaveFocus());
    await user.click(screen.getByRole('button', { name: 'Qolish' }));
    await waitFor(() => expect(link).toHaveFocus());

    await user.click(link);
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Chiqish' }));
    expect(await screen.findByRole('heading', { name: 'Aksiyalar', level: 1 })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(document.activeElement).toBe(screen.getByRole('main'));
  });

  it('API 403 → rol qayta o‘qiladi: Menejer qilingan admin — menyu qisqaradi, sahifa «Ruxsat yoʻq»', async () => {
    const api = installFakeApi({ me: ADMIN });
    renderApp('/banners');
    await screen.findByRole('heading', { name: 'Bannerlar', level: 1 });
    expect(menuLinks()).toHaveLength(9);
    const forbidden = async () => {
      const held = holdNextRequest((url) => url.pathname === '/admin/banners');
      const pending = request('/admin/banners').catch((error: unknown) => error);
      await waitFor(() => expect(held.isHeld()).toBe(true));
      held.respond(apiError(403, 'FORBIDDEN', "Bu bo'lim uchun ruxsat yo'q"));
      return pending;
    };

    // Boshqa oynada Administrator bu adminni Menejer qildi (sessiya yopilmaydi)
    api.me = { ...ADMIN, role: 'MANAGER' };
    // Rol hozirgina o'qilgan — darhol kelgan 403 qayta so'ramaydi
    const before = meCalls(api);
    await act(async () => {
      expect(await forbidden()).toMatchObject({ status: 403 });
    });
    expect(meCalls(api)).toBe(before);

    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 60_000);
    await act(async () => {
      await forbidden();
    });
    expect(await screen.findByRole('heading', { name: 'Ruxsat yoʻq' })).toBeInTheDocument();
    expect(meCalls(api)).toBe(before + 1);
    expect(menuLinks().map(linkTitle)).toEqual(['Dashboard', 'Mahsulotlar', 'Aksiyalar', 'Buyurtmalar']);
  });
});

describe('yangi buyurtmalar soni (TC4)', () => {
  it('menyuda ko‘rinadi va yangi buyurtma kelganda yangilanadi', async () => {
    const api = installFakeApi({ me: ADMIN, newOrders: 3 });
    renderApp('/');
    const ordersLink = await screen.findByRole('link', { name: /Buyurtmalar/ });
    await waitFor(() => expect(ordersLink).toHaveTextContent('Buyurtmalar3'));
    expect(ordersLink).toHaveAccessibleName('Buyurtmalar, 3 ta yangi buyurtma');

    // Yangi buyurtma keldi; oyna qaytganda (yoki 30 s da) son yangilanadi
    api.newOrders = 4;
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => expect(ordersLink).toHaveTextContent('Buyurtmalar4'));
  });

  it('har 30 soniyada so‘raladi', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const api = installFakeApi({ me: ADMIN, newOrders: 0 });
      renderApp('/');
      const ordersLink = await screen.findByRole('link', { name: /Buyurtmalar/ });
      await waitFor(() => expect(api.calls).toContain('GET /admin/orders?status=NEW&pageSize=1'));
      expect(ordersLink.querySelector('.adm-count')).toBeNull();

      api.newOrders = 2;
      await act(async () => {
        await vi.advanceTimersByTimeAsync(30_000);
      });
      await waitFor(() => expect(ordersLink).toHaveTextContent('Buyurtmalar2'));
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('sessiya (TC6)', () => {
  it('boshqa oynada chiqilsa → xabar, keyingi o‘tishda kirish so‘raladi', async () => {
    const user = userEvent.setup();
    const api = installFakeApi({ me: ADMIN });
    const { location } = renderApp('/products');
    await screen.findByRole('heading', { name: 'Mahsulotlar', level: 1 });

    // Boshqa oyna: chiqish (bir cookie — sessiya hamma oynada yopiladi)
    api.me = null;
    const otherTab = new BroadcastChannel('nafis-admin-auth');
    otherTab.postMessage({ type: 'logout', from: 'boshqa-oyna' });
    otherTab.close();

    expect(await screen.findByText('Siz tizimdan chiqdingiz')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Mahsulotlar', level: 1 })).toBeInTheDocument();

    // Oynani yopib, menyudan boshqa bo'limga o'tish → kirish sahifasi
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByText('Yopish', { selector: 'button > span' }));
    // Eslatma tepada qoladi (sahifa ochiq — saqlanmagan matnni nusxalab olish mumkin)
    expect(await screen.findByText('Siz tizimdan chiqdingiz', { selector: '.ant-alert *' })).toBeInTheDocument();
    await user.click(within(sidebar()).getByRole('link', { name: /Buyurtmalar/ }));
    expect(await screen.findByRole('heading', { name: 'Kirish' })).toBeInTheDocument();
    expect(location()).toBe('/login?next=%2Forders&reason=signed-out');
    expect(screen.getByText(/boshqa oynada tizimdan chiqdingiz/)).toBeInTheDocument();

    // Qayta kirgach — o'sha bo'lim
    await login(user, 'admin');
    expect(await screen.findByRole('heading', { name: 'Buyurtmalar', level: 1 })).toBeInTheDocument();
  });

  it('so‘rov 401 qaytarsa → «Sessiya tugadi» va «Qaytadan kirish»', async () => {
    const user = userEvent.setup();
    const api = installFakeApi({ me: ADMIN, newOrders: 1 });
    const { location } = renderApp('/promotions');
    await screen.findByRole('heading', { name: 'Aksiyalar', level: 1 });

    api.me = null;
    api.expired = true;
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    expect(await screen.findByText('Sessiya tugadi')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Qaytadan kirish' }));
    expect(await screen.findByRole('heading', { name: 'Kirish' })).toBeInTheDocument();
    expect(location()).toBe('/login?next=%2Fpromotions&reason=expired');
    expect(screen.getByText('Sessiya tugagan. Davom etish uchun qaytadan kiring.')).toBeInTheDocument();
  });

  it('boshqa oynada qayta kirilsa — sahifa o‘zi tiklanadi', async () => {
    const api = installFakeApi({ me: ADMIN });
    renderApp('/products');
    await screen.findByRole('heading', { name: 'Mahsulotlar', level: 1 });

    api.me = null;
    const otherTab = new BroadcastChannel('nafis-admin-auth');
    otherTab.postMessage({ type: 'logout', from: 'boshqa-oyna' });
    expect(await screen.findByText('Siz tizimdan chiqdingiz')).toBeInTheDocument();

    api.me = ADMIN;
    otherTab.postMessage({ type: 'login', from: 'boshqa-oyna' });
    otherTab.close();
    await waitFor(() => expect(screen.queryByText('Siz tizimdan chiqdingiz')).not.toBeInTheDocument());
    expect(screen.getByRole('heading', { name: 'Mahsulotlar', level: 1 })).toBeInTheDocument();
  });

  it('boshqa admin kirsa — avvalgi adminning sahifasi uning nomidan «tiklanmaydi»', async () => {
    const user = userEvent.setup();
    const api = installFakeApi({ me: ADMIN });
    const { location } = renderApp('/products');
    await screen.findByRole('heading', { name: 'Mahsulotlar', level: 1 });

    api.me = null;
    broadcastFromOtherTab('logout');
    expect(await screen.findByText('Siz tizimdan chiqdingiz')).toBeInTheDocument();

    // Shu brauzerda boshqa odam (Menejer) kirdi
    api.me = MANAGER;
    const before = meCalls(api);
    broadcastFromOtherTab('login');
    await waitFor(() => expect(meCalls(api)).toBe(before + 1));
    await settle(() => undefined);
    expect(screen.getByText('Siz tizimdan chiqdingiz')).toBeInTheDocument();

    await user.click(within(sidebar()).getByRole('link', { name: 'Aksiyalar' }));
    expect(await screen.findByRole('heading', { name: 'Kirish' })).toBeInTheDocument();
    expect(location()).toBe('/login?next=%2Fpromotions&reason=signed-out');
  });

  it('ochiq sahifada sessiya boshqa adminniki bo‘lib qolsa — «Siz tizimdan chiqdingiz»', async () => {
    const api = installFakeApi({ me: ADMIN });
    renderApp('/products');
    await screen.findByRole('heading', { name: 'Mahsulotlar', level: 1 });

    api.me = MANAGER;
    broadcastFromOtherTab('login');
    expect(await screen.findByText('Siz tizimdan chiqdingiz')).toBeInTheDocument();
    // Menyu avvalgi adminniki qoladi (sahifa ham) — Menejerning ruxsatlari bilan aralashmaydi
    expect(menuLinks()).toHaveLength(9);
  });

  it('«Chiqish» → kirish sahifasi (next siz), API logout chaqiriladi', async () => {
    const user = userEvent.setup();
    const api = installFakeApi({ me: ADMIN });
    const { location } = renderApp('/orders');
    await screen.findByRole('heading', { name: 'Buyurtmalar', level: 1 });

    await user.click(screen.getByRole('button', { name: 'Chiqish' }));
    expect(await screen.findByRole('heading', { name: 'Kirish' })).toBeInTheDocument();
    expect(location()).toBe('/login');
    expect(api.calls).toContain('POST /admin/auth/logout');
  });

  it('chiqishdan oldin yuborilgan tekshiruv javobi sessiyani «qaytarib» qo‘ymaydi', async () => {
    const user = userEvent.setup();
    installFakeApi({ me: ADMIN });
    const { location } = renderApp('/orders');
    await screen.findByRole('heading', { name: 'Buyurtmalar', level: 1 });

    // Boshqa oynada kirildi → bu oyna sessiyani tekshiradi, server sekin javob beradi
    const hung = holdNextRequest(isMe);
    broadcastFromOtherTab('login');
    await waitFor(() => expect(hung.isHeld()).toBe(true));

    await user.click(screen.getByRole('button', { name: 'Chiqish' }));
    expect(await screen.findByRole('heading', { name: 'Kirish' })).toBeInTheDocument();

    // Eski so'rov chiqishdan oldingi «kirgan» javobi bilan keladi
    await settle(() => hung.respond(meResponse(ADMIN)));
    expect(screen.getByRole('heading', { name: 'Kirish' })).toBeInTheDocument();
    expect(location()).toBe('/login');
  });

  it('ochilish tekshiruvi paytida boshqa oynada chiqilsa — spinnerda qolib ketmaydi', async () => {
    const api = installFakeApi({ me: ADMIN });
    const hung = holdNextRequest(isMe);
    renderApp('/orders');
    await waitFor(() => expect(hung.isHeld()).toBe(true));

    api.me = null;
    broadcastFromOtherTab('logout');
    expect(await screen.findByRole('heading', { name: 'Kirish' })).toBeInTheDocument();

    // Eski ochilish so'rovi chiqishdan oldingi «kirgan» javobi bilan keladi — qo'llanmaydi
    await settle(() => hung.respond(meResponse(ADMIN)));
    expect(screen.getByRole('heading', { name: 'Kirish' })).toBeInTheDocument();
  });

  it('sessiya yo‘qolganda saqlanmagan forma shu sahifa ichidagi o‘tishda yopilmaydi', async () => {
    const user = userEvent.setup();
    const api = installFakeApi({ me: ADMIN });
    const { router, location } = renderApp('/ui-kit');
    await user.type(await screen.findByLabelText('Nomi'), 'Sinov');

    api.me = null;
    broadcastFromOtherTab('logout');
    expect((await screen.findAllByText('Siz tizimdan chiqdingiz')).length).toBeGreaterThan(0);

    // `?tab=` o'zgarishi ogohlantirish oynasini chiqarmaydi — sahifa ham yopilmasligi kerak
    await act(() => router.navigate('/ui-kit?tab=ru'));
    expect(location()).toBe('/ui-kit?tab=ru');
    expect(screen.getByLabelText('Nomi')).toHaveValue('Sinov');
  });
});

describe('chekka holatlar', () => {
  it("mavjud bo'lmagan manzil → 404, menyu bilan", async () => {
    installFakeApi({ me: ADMIN });
    renderApp('/yoq-sahifa');
    expect(await screen.findByRole('heading', { name: 'Sahifa topilmadi' })).toBeInTheDocument();
    expect(sidebar()).toBeInTheDocument();
  });

  it("bo'lim ichidagi noma'lum sahifa ham 404", async () => {
    installFakeApi({ me: ADMIN });
    renderApp('/orders/yoq/yoq');
    expect(await screen.findByRole('heading', { name: 'Sahifa topilmadi' })).toBeInTheDocument();
  });

  it('API ishlamasa → xabar (oq ekran emas), qayta urinish ishlaydi', async () => {
    const user = userEvent.setup();
    const api = installFakeApi({ me: 'down' });
    renderApp('/orders');

    expect(await screen.findByRole('heading', { name: 'Server bilan aloqa yoʻq' })).toBeInTheDocument();
    api.me = ADMIN;
    await user.click(screen.getByRole('button', { name: 'Qayta urinish' }));
    expect(await screen.findByRole('heading', { name: 'Buyurtmalar', level: 1 })).toBeInTheDocument();
  });

  it('osilib qolgan eski tekshiruv javobi ochilgan qobiqni yopmaydi («Qayta urinish»)', async () => {
    const user = userEvent.setup();
    const api = installFakeApi({ me: 'down' });
    renderApp('/orders');
    await screen.findByRole('heading', { name: 'Server bilan aloqa yoʻq' });

    // Fondagi qayta urinish (internet qaytdi) — server javob bermay osilib turadi
    const hung = holdNextRequest(isMe);
    fireOnline();
    await waitFor(() => expect(hung.isHeld()).toBe(true));

    api.me = ADMIN;
    await user.click(screen.getByRole('button', { name: 'Qayta urinish' }));
    expect(await screen.findByRole('heading', { name: 'Buyurtmalar', level: 1 })).toBeInTheDocument();

    await settle(() => hung.fail());
    expect(screen.getByRole('heading', { name: 'Buyurtmalar', level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Server bilan aloqa yoʻq' })).not.toBeInTheDocument();
  });

  it('eski tekshiruvning kechikkan 401 javobi boshqa oynada kirilgach ochilgan qobiqni yopmaydi', async () => {
    const api = installFakeApi({ me: 'down' });
    const { location } = renderApp('/orders');
    await screen.findByRole('heading', { name: 'Server bilan aloqa yoʻq' });

    // Fondagi qayta urinish osilib turadi
    const hung = holdNextRequest(isMe);
    fireOnline();
    await waitFor(() => expect(hung.isHeld()).toBe(true));

    // Boshqa oynada kirildi → yangi tekshiruv qobiqni ochadi
    api.me = ADMIN;
    broadcastFromOtherTab('login');
    expect(await screen.findByRole('heading', { name: 'Buyurtmalar', level: 1 })).toBeInTheDocument();

    // Eski so'rov kirishdan oldingi 401 bilan keladi
    await settle(() =>
      hung.respond(new Response(JSON.stringify({ statusCode: 401, code: 'UNAUTHORIZED' }), { status: 401 })),
    );
    expect(screen.getByRole('heading', { name: 'Buyurtmalar', level: 1 })).toBeInTheDocument();
    expect(location()).toBe('/orders');
  });

  it('keyin boshlangan tekshiruv xato bilan tugasa ham ochilgan qobiq yopilmaydi', async () => {
    const api = installFakeApi({ me: 'down' });
    renderApp('/orders');
    await screen.findByRole('heading', { name: 'Server bilan aloqa yoʻq' });
    api.me = ADMIN;

    // Ikki qayta urinish ketma-ket, ikkalasi ham osilgan
    const first = holdNextRequest(isMe);
    fireOnline();
    await waitFor(() => expect(first.isHeld()).toBe(true));
    const second = holdNextRequest(isMe);
    fireOnline();
    await waitFor(() => expect(second.isHeld()).toBe(true));

    await settle(() => first.release());
    expect(await screen.findByRole('heading', { name: 'Buyurtmalar', level: 1 })).toBeInTheDocument();

    await settle(() => second.fail());
    expect(screen.getByRole('heading', { name: 'Buyurtmalar', level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Server bilan aloqa yoʻq' })).not.toBeInTheDocument();
  });

  it('ish paytida server uzilsa → qobiq tepasida xabar', async () => {
    const api = installFakeApi({ me: ADMIN });
    renderApp('/');
    await screen.findByRole('heading', { name: 'Dashboard', level: 1 });

    api.me = 'down';
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(await screen.findByText('Server bilan aloqa yoʻq')).toBeInTheDocument();

    api.me = ADMIN;
    fireEvent.click(screen.getByRole('button', { name: 'Qayta urinish' }));
    await waitFor(() => expect(screen.queryByText('Server bilan aloqa yoʻq')).not.toBeInTheDocument());
  });
});

describe('telefon (390 px)', () => {
  beforeEach(() => setViewportWidth(390));

  it('pastki menyu 4 band, yon menyu yo‘q', async () => {
    installFakeApi({ me: ADMIN, newOrders: 3 });
    renderApp('/');
    await screen.findByRole('heading', { name: 'Dashboard', level: 1 });
    const tabs = within(screen.getByRole('navigation', { name: 'Admin menyusi' })).getAllByRole('link');
    expect(tabs.map(linkTitle)).toEqual(['Dashboard', 'Buyurtmalar', 'Mahsulotlar', 'Yana']);
    expect(document.querySelector('.adm-sidebar')).toBeNull();
    expect(await screen.findByRole('link', { name: 'Yangi buyurtmalar: 3 ta' })).toHaveAttribute(
      'href',
      '/orders?status=NEW',
    );
  });

  it('«Yana» dagi bo‘limga o‘tilganda fokus yo‘qolmaydi (asosiy qismga o‘tadi)', async () => {
    const user = userEvent.setup();
    installFakeApi({ me: ADMIN });
    renderApp('/more');
    await screen.findByRole('heading', { name: 'Yana', level: 1 });
    await user.click(screen.getByRole('link', { name: /Bannerlar/ }));
    await screen.findByRole('heading', { name: 'Bannerlar', level: 1 });
    expect(document.activeElement).toBe(screen.getByRole('main'));
  });

  it('«Yana»: Administrator — qolgan bo‘limlar, jurnal va «Chiqish»', async () => {
    const user = userEvent.setup();
    const api = installFakeApi({ me: ADMIN, activePromotions: 2 });
    renderApp('/');
    await screen.findByRole('heading', { name: 'Dashboard', level: 1 });
    await user.click(screen.getByRole('link', { name: 'Yana' }));

    expect(await screen.findByRole('heading', { name: 'Yana', level: 1 })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Yana' })).toHaveAttribute('aria-current', 'page');
    const more = within(screen.getByRole('navigation', { name: 'Boshqa boʻlimlar' })).getAllByRole('link');
    expect(more.map((link) => link.querySelector('.adm-more__label')?.textContent)).toEqual([
      'Aksiyalar',
      'Kategoriyalar',
      'Bannerlar',
      'Sahifalar',
      'Reklama havolalari',
      'Sozlamalar',
      'Harakatlar jurnali',
    ]);
    expect(await screen.findByText('2 faol')).toBeInTheDocument();
    // Son uchun eng yengil ro'yxat: faol aksiyalar uchun API narx tahlilini hisoblaydi
    expect(api.calls).toContain('GET /admin/promotions?status=DISABLED');
    expect(api.calls).not.toContain('GET /admin/promotions?status=ACTIVE');
    expect(screen.getByRole('button', { name: /Chiqish/ })).toBeInTheDocument();

    // «Yana» ichidagi bo'limda turganda ham «Yana» ajralgan
    await user.click(more[5]!);
    expect(await screen.findByRole('heading', { name: 'Sozlamalar', level: 1 })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Yana' })).toHaveAttribute('aria-current', 'page');
  });

  it('«Yana»: Menejer — faqat aksiyalar', async () => {
    installFakeApi({ me: MANAGER });
    renderApp('/more');
    await screen.findByRole('heading', { name: 'Yana', level: 1 });
    const more = within(screen.getByRole('navigation', { name: 'Boshqa boʻlimlar' })).getAllByRole('link');
    expect(more.map((link) => link.querySelector('.adm-more__label')?.textContent)).toEqual(['Aksiyalar']);
    expect(screen.getByText('Menejer', { selector: '.adm-pill' })).toBeInTheDocument();
  });
});
