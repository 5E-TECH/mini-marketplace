import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminAlert } from '@/api/alerts';
import { resetApiStateForTests } from '@/api/client';
import { ADMIN, installFakeApi, MANAGER } from '@/test/fake-api';
import { renderApp } from '@/test/render-app';
import { setViewportWidth } from '@/test/viewport';
import { ALERTS_POLL_MS } from './SystemAlerts';

/** `GET /admin/alerts` javoblari (apps/api/src/notifications/alerts.controller.ts shaklida) */
const TELEGRAM: AdminAlert = {
  code: 'TELEGRAM_BOT_REMOVED',
  level: 'error',
  title: 'Telegram xabarlari yuborilmayapti',
  message:
    "Bot guruhdan chiqarilgan. Botni guruhga qayta qo'shing. Buyurtmalar saqlanmoqda, guruhga yetmagan 1 ta xabar tuzatilgach oʻzi yuboriladi (24 soatdan eskilari yuborilmaydi)",
  since: '2026-12-10T09:15:00.000Z',
  section: 'settings.telegram',
};
/** Telegram 5 daqiqadan ko'p cheklab turibdi (429) — tizim o'zi kutib yuboradi */
const TELEGRAM_429: AdminAlert = {
  code: 'TELEGRAM_RATE_LIMITED',
  level: 'error',
  title: 'Telegram xabarlari yuborilmayapti',
  message:
    'Telegram guruhga yuborishni vaqtincha cheklayapti (juda koʻp soʻrov). Buyurtmalar saqlanmoqda, guruhga yetmagan 1 ta xabar Telegram yana qabul qila boshlagach oʻzi yuboriladi (24 soatdan eskilari yuborilmaydi)',
  since: '2026-12-12T13:26:27.000Z',
  section: 'settings.telegram',
  selfHealing: true,
};
const CAPI: AdminAlert = {
  code: 'META_CAPI_FAILED',
  level: 'error',
  title: 'Meta Conversions API: hodisalar yuborilmayapti',
  message:
    "Conversions API tokeni noto'g'ri yoki muddati o'tgan — Sozlamalar › Meta'da yangi token kiriting. Buyurtmalar qabul qilinmoqda. Xato: Meta 400 (kod 190)",
  since: '2026-12-10T10:00:00.000Z',
  section: 'settings.meta',
};
const FEED: AdminAlert = {
  code: 'META_FEED_FAILED',
  level: 'error',
  title: 'Meta katalog (feed) yangilanmayapti',
  message: "Commerce Manager eski narx va mavjudlikni ko'rsatishi mumkin. Xato: connection terminated",
  since: '2026-12-10T11:00:00.000Z',
  section: 'feeds.meta',
};

const banner = () => screen.queryByRole('region', { name: 'Tizim ogohlantirishlari' });
const findBanner = () => screen.findByRole('region', { name: 'Tizim ogohlantirishlari' }, { timeout: 5_000 });
const alertCalls = (api: { calls: string[] }) => api.calls.filter((call) => call === 'GET /admin/alerts').length;

beforeEach(() => {
  resetApiStateForTests();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('tizim ogohlantirishlari (BE-11 C, META-03 TC7, META-04 C)', () => {
  it('Administrator: har bo‘limda tepada — sarlavha, sabab, qachondan beri va tuzatish joyiga havola', async () => {
    installFakeApi({ me: ADMIN, alerts: [TELEGRAM, CAPI, FEED] });
    renderApp('/');
    const region = await findBanner();
    const alerts = within(region).getAllByRole('alert');
    expect(alerts).toHaveLength(3);
    expect(alerts[0]).toHaveTextContent('Telegram xabarlari yuborilmayapti');
    expect(alerts[0]).toHaveTextContent('Bot guruhdan chiqarilgan');
    expect(alerts[0]).toHaveTextContent('(10.12.2026, 14:15 dan beri)');
    expect(within(alerts[0]!).getByRole('link', { name: 'Telegram sozlamalarini ochish' })).toHaveAttribute(
      'href',
      '/settings#settings-telegram',
    );
    expect(within(alerts[1]!).getByRole('link', { name: 'Meta sozlamalarini ochish' })).toHaveAttribute(
      'href',
      '/settings#settings-meta',
    );
    expect(within(alerts[2]!).getByRole('link', { name: 'Katalog feed holatini ochish' })).toHaveAttribute(
      'href',
      '/settings#settings-meta',
    );
    expect(region).not.toHaveTextContent('Administratorga xabar bering');
  });

  it('Menejer (390 px, Buyurtmalar): ogohlantirish ko‘rinadi, Sozlamalar o‘rniga «Administratorga xabar bering»', async () => {
    const user = userEvent.setup();
    setViewportWidth(390);
    installFakeApi({ me: MANAGER, alerts: [TELEGRAM, CAPI] });
    renderApp('/orders');
    const region = await findBanner();
    await user.click(within(region).getByRole('button', { name: 'Batafsil' }));
    expect(within(region).getAllByRole('alert')).toHaveLength(2);
    expect(region).toHaveTextContent('Telegram xabarlari yuborilmayapti');
    expect(region).toHaveTextContent('Meta Conversions API: hodisalar yuborilmayapti');
    expect(within(region).getAllByText('Administratorga xabar bering')).toHaveLength(2);
    expect(within(region).queryByRole('link')).not.toBeInTheDocument();
  });

  it('m4-rv-01: Menejer, vaqtinchalik uzilish (429) — tizim nima qilayotgani aytiladi, «Administratorga xabar bering» yo‘q (tuzatadigan narsa yo‘q)', async () => {
    installFakeApi({ me: MANAGER, alerts: [TELEGRAM_429, CAPI] });
    renderApp('/orders');
    const region = await findBanner();
    const [telegram, capi] = within(region).getAllByRole('alert') as [HTMLElement, HTMLElement];
    expect(telegram).toHaveTextContent(
      'guruhga yetmagan 1 ta xabar Telegram yana qabul qila boshlagach oʻzi yuboriladi (24 soatdan eskilari yuborilmaydi)',
    );
    expect(telegram).not.toHaveTextContent('soniyadan keyin');
    expect(telegram).not.toHaveTextContent('Administratorga xabar bering');
    // Doimiy muammoda (token, guruh) — Administrator tuzatishi kerak
    expect(capi).toHaveTextContent('Administratorga xabar bering');
  });

  it('Administrator, vaqtinchalik uzilish — holatni ko‘rish uchun Telegram sozlamalariga havola qoladi', async () => {
    installFakeApi({ me: ADMIN, alerts: [TELEGRAM_429] });
    renderApp('/');
    const region = await findBanner();
    expect(within(region).getByRole('link', { name: 'Telegram sozlamalarini ochish' })).toBeInTheDocument();
  });

  it('telefonda (390 px) bitta ixcham qator — to‘liq matn «Batafsil» bilan: «Javob kutayotgan» birinchi ekranda qoladi (ADM-03 S)', async () => {
    const user = userEvent.setup();
    setViewportWidth(390);
    installFakeApi({ me: ADMIN, alerts: [TELEGRAM, CAPI, FEED] });
    renderApp('/');
    const region = await findBanner();
    // Uzilish paytida 2–3 ta to'liq matn ekranning yarmidan ko'pini egallardi — endi bitta qator
    const compact = within(region).getAllByRole('alert');
    expect(compact).toHaveLength(1);
    expect(compact[0]).toHaveTextContent('Telegram xabarlari yuborilmayapti · yana 2 ta');
    expect(region).not.toHaveTextContent('Bot guruhdan chiqarilgan');
    expect(region).not.toHaveTextContent('dan beri');
    expect(within(region).queryByRole('link')).not.toBeInTheDocument();

    const more = within(region).getByRole('button', { name: 'Batafsil' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    expect(more).toHaveAttribute('aria-controls', region.id);
    await user.click(more);
    const alerts = within(region).getAllByRole('alert');
    expect(alerts).toHaveLength(3);
    expect(alerts[0]).toHaveTextContent('Bot guruhdan chiqarilgan');
    expect(alerts[0]).toHaveTextContent('(10.12.2026, 14:15 dan beri)');
    expect(within(alerts[0]!).getByRole('link', { name: 'Telegram sozlamalarini ochish' })).toBeInTheDocument();

    const collapse = within(region).getByRole('button', { name: 'Yigʻish' });
    expect(collapse).toHaveAttribute('aria-expanded', 'true');
    await user.click(collapse);
    expect(within(region).getAllByRole('alert')).toHaveLength(1);
    expect(region).not.toHaveTextContent('Bot guruhdan chiqarilgan');
  });

  it('telefonda bitta ogohlantirish — o‘z sarlavhasi; yopilsa qaytmaydi', async () => {
    const user = userEvent.setup();
    setViewportWidth(390);
    installFakeApi({ me: MANAGER, alerts: [FEED] });
    renderApp('/');
    const region = await findBanner();
    expect(within(region).getByRole('alert')).toHaveTextContent('Meta katalog (feed) yangilanmayapti');
    expect(region).not.toHaveTextContent('yana');
    expect(region).not.toHaveTextContent('connection terminated');
    await user.click(within(region).getByRole('button', { name: 'Ogohlantirishni yopish' }));
    await waitFor(() => expect(banner()).not.toBeInTheDocument());
  });

  it('kompyuterda «Batafsil» yo‘q — to‘liq matn darhol', async () => {
    installFakeApi({ me: MANAGER, alerts: [TELEGRAM, CAPI] });
    renderApp('/');
    const region = await findBanner();
    expect(within(region).getAllByRole('alert')).toHaveLength(2);
    expect(region).toHaveTextContent('Bot guruhdan chiqarilgan');
    expect(within(region).queryByRole('button', { name: 'Batafsil' })).not.toBeInTheDocument();
    expect(within(region).queryByRole('button', { name: 'Yigʻish' })).not.toBeInTheDocument();
  });

  it('har daqiqada, oyna qaytganda va internet ulanganda yangilanadi: muammo chiqsa ko‘rinadi, tuzalsa yo‘qoladi', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const api = installFakeApi({ me: MANAGER });
    renderApp('/');
    await waitFor(() => expect(alertCalls(api)).toBe(1));
    expect(banner()).not.toBeInTheDocument();

    api.alerts = [TELEGRAM];
    await act(async () => {
      vi.advanceTimersByTime(ALERTS_POLL_MS);
    });
    expect(await findBanner()).toHaveTextContent('Telegram xabarlari yuborilmayapti');

    api.alerts = [];
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => expect(banner()).not.toBeInTheDocument());

    api.alerts = [CAPI];
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(await findBanner()).toHaveTextContent('Meta Conversions API');

    // Server javob bermasa — oxirgi ma'lum holat qoladi (yo'qolib-chiqmaydi)
    api.alerts = 'down';
    const before = alertCalls(api);
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => expect(alertCalls(api)).toBe(before + 1));
    expect(banner()).toHaveTextContent('Meta Conversions API');
  });

  it('yopilgani shu oynada qayta chiqmaydi; muammo qaytadan boshlansa (yangi «since») — yana chiqadi', async () => {
    const user = userEvent.setup();
    const api = installFakeApi({ me: ADMIN, alerts: [TELEGRAM] });
    renderApp('/');
    const region = await findBanner();
    await user.click(within(region).getByRole('button', { name: 'Ogohlantirishni yopish' }));
    await waitFor(() => expect(banner()).not.toBeInTheDocument());

    const before = alertCalls(api);
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => expect(alertCalls(api)).toBe(before + 1));
    expect(banner()).not.toBeInTheDocument();

    api.alerts = [{ ...TELEGRAM, since: '2026-12-11T08:00:00.000Z' }];
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(await findBanner()).toHaveTextContent('(11.12.2026, 13:00 dan beri)');
  });

  it('Sozlamalarda takrorlanmaydi (xato o‘z kartasida); chiqilganda darhol qayta tekshiriladi', async () => {
    const user = userEvent.setup();
    const api = installFakeApi({ me: ADMIN, alerts: [CAPI] });
    const { router } = renderApp('/');
    await user.click(within(await findBanner()).getByRole('link', { name: 'Meta sozlamalarini ochish' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/settings'));
    expect(router.state.location.hash).toBe('#settings-meta');
    await waitFor(() => expect(banner()).not.toBeInTheDocument());

    // Sozlamalarda tuzatildi — boshqa bo'limga o'tilganda eski xabar bir daqiqa turmaydi
    api.alerts = [];
    const before = alertCalls(api);
    await act(() => router.navigate('/'));
    await waitFor(() => expect(alertCalls(api)).toBe(before + 1));
    expect(banner()).not.toBeInTheDocument();
  });

  it('Menejer Sozlamalarni ocholmaydi («Ruxsat yoʻq») — ogohlantirish u yerda ham tepada qoladi', async () => {
    installFakeApi({ me: MANAGER, alerts: [TELEGRAM] });
    renderApp('/settings');
    const region = await findBanner();
    expect(region).toHaveTextContent('Telegram xabarlari yuborilmayapti');
    expect(region).toHaveTextContent('Administratorga xabar bering');
  });

  it('kirmagan foydalanuvchi uchun so‘ralmaydi', async () => {
    const api = installFakeApi({ me: null, alerts: [TELEGRAM] });
    renderApp('/login');
    await screen.findByRole('button', { name: 'Kirish' });
    expect(alertCalls(api)).toBe(0);
  });
});
