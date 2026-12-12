import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetApiStateForTests } from '@/api/client';
import { ADMIN, holdNextRequest, TEST_PASSWORD } from '@/test/fake-api';
import { countCalls, installFakeAuthApi } from '@/test/fake-auth-api';
import { renderApp } from '@/test/render-app';
import { passSeconds, relaxAsyncTimeout } from '@/test/timers';

const LOGIN = '/admin/auth/login';

const loginField = () => screen.findByLabelText('Login');
const passwordField = () => screen.getByLabelText('Parol');
/** Ant Design yuklanish ikonkasi (yo'qolish animatsiyasi jsdom da tugamaydi) nomga «loading» qo'shadi */
const submit = () => screen.getByRole('button', { name: /^(loading )?Kirish$/ });

async function typeCredentials(user: ReturnType<typeof userEvent.setup>, login: string, password: string) {
  await user.type(await loginField(), login);
  await user.type(passwordField(), password);
}

relaxAsyncTimeout();

beforeEach(() => {
  resetApiStateForTests();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('kirish sahifasi (ADM-02)', { timeout: 30_000 }, () => {
  it('maketdagi ko‘rinish: sarlavha, maydonlar, «Eslab qolish» belgilangan, tiklash havolasi, blok haqida izoh', async () => {
    installFakeAuthApi({ me: null });
    renderApp('/login');
    expect(await screen.findByRole('heading', { name: 'Kirish', level: 1 })).toBeInTheDocument();
    expect(screen.getByText('Doʻkoningizni bir joydan boshqaring')).toBeInTheDocument();
    expect(await loginField()).toHaveAttribute('autocomplete', 'username');
    expect(passwordField()).toHaveAttribute('type', 'password');
    expect(screen.getByRole('checkbox', { name: 'Eslab qolish' })).toBeChecked();
    expect(screen.getByRole('link', { name: 'Parolni unutdingizmi?' })).toHaveAttribute('href', '/login/reset');
    expect(screen.getByText(/5 marta notoʻgʻri urinishdan keyin/)).toBeInTheDocument();
  });

  it('yashil panelda «Tarvuz market» logotipi va «© yil Tarvuz market»; tab nomi «Kirish · Tarvuz market admin»', async () => {
    installFakeAuthApi({ me: null });
    renderApp('/login');
    await screen.findByRole('heading', { name: 'Kirish', level: 1 });
    const brand = screen.getByRole('banner');
    expect(within(brand).getByRole('img', { name: 'Tarvuz market' })).toBeInTheDocument();
    expect(brand).toHaveTextContent(`© ${new Date().getFullYear()} Tarvuz market`);
    await waitFor(() => expect(document.title).toBe('Kirish · Tarvuz market admin'));
  });

  it('TC1: to‘g‘ri login → dashboard', async () => {
    const user = userEvent.setup({ delay: null });
    const fake = installFakeAuthApi({ me: null });
    const { location } = renderApp('/login');
    await typeCredentials(user, 'admin', TEST_PASSWORD);
    await user.click(submit());
    expect(await screen.findByRole('heading', { name: 'Dashboard', level: 1 })).toBeInTheDocument();
    expect(location()).toBe('/');
    expect(countCalls(fake, LOGIN)).toBe(1);
  });

  it('TC2: xato parol → «Login yoki parol xato», login qoladi, parol tozalanib fokusda, qolgan urinishlar', async () => {
    const user = userEvent.setup({ delay: null });
    installFakeAuthApi({ me: null });
    renderApp('/login');
    await typeCredentials(user, 'admin', 'xato-parol');
    await user.click(submit());

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Login yoki parol xato');
    expect(alert).toHaveTextContent('Yana 4 ta urinish qoldi');
    expect(screen.getByLabelText('Login')).toHaveValue('admin');
    expect(passwordField()).toHaveValue('');
    expect(passwordField()).toHaveFocus();
  });

  it('TC3: 5 xato → blok xabari va qolgan vaqt (har soniya kamayadi), tugagach yana kirish mumkin', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ delay: null, advanceTimers: vi.advanceTimersByTime });
    const fake = installFakeAuthApi({ me: null });
    renderApp('/login');
    await user.type(await loginField(), 'admin');
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      await user.type(passwordField(), `xato-${attempt}`);
      await user.click(submit());
      expect(await screen.findByText(`Yana ${5 - attempt} ta urinish qoldi`, { exact: false })).toBeInTheDocument();
    }
    await user.type(passwordField(), 'xato-5');
    await user.click(submit());

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Kirish vaqtincha bloklandi');
    expect(screen.getByRole('timer')).toHaveTextContent('15:00');
    expect(submit()).toBeDisabled();

    passSeconds(61);
    expect(screen.getByRole('timer')).toHaveTextContent('13:59');

    // Blok shu login uchun: boshqa login bilan kirish mumkin
    await user.clear(screen.getByLabelText('Login'));
    await user.type(screen.getByLabelText('Login'), 'menejer');
    expect(submit()).toBeEnabled();
    // Blok xabari ham faqat o'sha login uchun: boshqasida «15 daqiqa kuting» chiqmaydi
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    expect(screen.queryByText('Kirish vaqtincha bloklandi')).not.toBeInTheDocument();
    await user.clear(screen.getByLabelText('Login'));
    await user.type(screen.getByLabelText('Login'), ' ADMIN ');
    expect(submit()).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent('Kirish vaqtincha bloklandi');
    expect(screen.getByRole('timer')).toHaveTextContent('13:59');

    // Enter ham so'rov yubormaydi
    await user.type(passwordField(), `${TEST_PASSWORD}{Enter}`);
    expect(countCalls(fake, LOGIN)).toBe(5);

    passSeconds(14 * 60);
    await waitFor(() => expect(screen.queryByRole('timer')).not.toBeInTheDocument());
    expect(screen.getByRole('alert')).toHaveTextContent('Blok vaqti tugadi');
    expect(submit()).toBeEnabled();
  });

  it('TC7: «Eslab qolish» API ga yuboriladi (belgilangan — true, olib tashlansa — false)', async () => {
    const user = userEvent.setup({ delay: null });
    const fake = installFakeAuthApi({ me: null });
    renderApp('/login');
    await typeCredentials(user, 'admin', 'xato-parol');
    await user.click(submit());
    await screen.findByRole('alert');
    expect(fake.bodies.at(-1)?.body).toMatchObject({ login: 'admin', remember: true });

    await user.click(screen.getByRole('checkbox', { name: 'Eslab qolish' }));
    await user.type(passwordField(), TEST_PASSWORD);
    await user.click(submit());
    await screen.findByRole('heading', { name: 'Dashboard', level: 1 });
    expect(fake.bodies.at(-1)?.body).toMatchObject({ login: 'admin', remember: false });
  });

  it('bo‘sh maydon bilan yuborilsa — xato va fokus o‘sha maydonga', async () => {
    const user = userEvent.setup({ delay: null });
    const fake = installFakeAuthApi({ me: null });
    renderApp('/login');
    await user.type(await loginField(), 'admin');
    await user.click(submit());
    expect(await screen.findByText('Parolni kiriting')).toBeInTheDocument();
    await waitFor(() => expect(passwordField()).toHaveFocus());
    expect(passwordField()).toHaveAttribute('aria-invalid', 'true');
    expect(countCalls(fake, LOGIN)).toBe(0);
  });

  it('C: Enter bilan yuboriladi', async () => {
    const user = userEvent.setup({ delay: null });
    const fake = installFakeAuthApi({ me: null });
    renderApp('/login');
    await typeCredentials(user, 'admin', `${TEST_PASSWORD}{Enter}`);
    expect(await screen.findByRole('heading', { name: 'Dashboard', level: 1 })).toBeInTheDocument();
    expect(countCalls(fake, LOGIN)).toBe(1);
  });

  it('C: tugmani 3 marta bosish → bitta so‘rov', async () => {
    const user = userEvent.setup({ delay: null });
    const fake = installFakeAuthApi({ me: null });
    renderApp('/login');
    await typeCredentials(user, 'admin', TEST_PASSWORD);
    const held = holdNextRequest((url) => url.pathname === LOGIN);
    await user.tripleClick(submit());
    await user.click(submit());
    await waitFor(() => expect(held.isHeld()).toBe(true));
    await act(async () => {
      await held.release();
    });
    expect(await screen.findByRole('heading', { name: 'Dashboard', level: 1 })).toBeInTheDocument();
    expect(countCalls(fake, LOGIN)).toBe(1);
  });

  it('C: kirgan odam /login ochsa → dashboard', async () => {
    installFakeAuthApi({ me: ADMIN });
    const { location } = renderApp('/login');
    expect(await screen.findByRole('heading', { name: 'Dashboard', level: 1 })).toBeInTheDocument();
    expect(location()).toBe('/');
  });

  it('parol ko‘rsatish tugmasi: bosilganda matn, yana bosilganda yashirin', async () => {
    const user = userEvent.setup({ delay: null });
    installFakeAuthApi({ me: null });
    renderApp('/login');
    await user.type(await loginField(), 'admin');
    await user.type(passwordField(), 'abc');
    const toggle = screen.getByRole('button', { name: 'Parolni koʻrsatish' });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await user.click(toggle);
    expect(passwordField()).toHaveAttribute('type', 'text');
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await user.click(toggle);
    expect(passwordField()).toHaveAttribute('type', 'password');
  });

  it('parol ko‘rsatish tugmasi klaviaturadan: fokus tugmada qoladi, Space parolga yozilmaydi', async () => {
    const user = userEvent.setup({ delay: null });
    installFakeAuthApi({ me: null });
    renderApp('/login');
    await user.type(await loginField(), 'admin');
    await user.type(passwordField(), 'abc');
    const toggle = screen.getByRole('button', { name: 'Parolni koʻrsatish' });
    await user.tab();
    expect(toggle).toHaveFocus();
    await user.keyboard(' ');
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(toggle).toHaveFocus();
    await user.keyboard(' ');
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    expect(passwordField()).toHaveValue('abc');
    await user.keyboard('{Enter}');
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(toggle).toHaveFocus();
  });

  it('«Parolni unutdingizmi?» — yozilgan login va `next` tiklash sahifasiga o‘tadi', async () => {
    const user = userEvent.setup({ delay: null });
    installFakeAuthApi({ me: null });
    const { location } = renderApp('/login?next=%2Forders');
    await user.type(await loginField(), 'admin');
    await user.click(screen.getByRole('link', { name: 'Parolni unutdingizmi?' }));
    expect(await screen.findByRole('heading', { name: 'Parolni tiklash', level: 1 })).toBeInTheDocument();
    expect(location()).toBe('/login/reset?next=%2Forders');
    expect(screen.getByLabelText('Login')).toHaveValue('admin');
  });

  it('IP bo‘yicha cheklov (429 TOO_MANY_REQUESTS) → xabar va qolgan vaqt, hamma login uchun', async () => {
    const user = userEvent.setup({ delay: null });
    const fake = installFakeAuthApi({ me: null });
    fake.failNext = {
      path: LOGIN,
      status: 429,
      body: {
        statusCode: 429,
        code: 'TOO_MANY_REQUESTS',
        message: "So'rovlar juda ko'p, birozdan keyin urinib ko'ring",
        details: { retryAfterSeconds: 125 },
      },
    };
    renderApp('/login');
    await typeCredentials(user, 'admin', TEST_PASSWORD);
    await user.click(submit());
    expect(await screen.findByRole('alert')).toHaveTextContent("So'rovlar juda ko'p");
    expect(screen.getByRole('timer')).toHaveTextContent('2:05');
    await user.clear(screen.getByLabelText('Login'));
    await user.type(screen.getByLabelText('Login'), 'menejer');
    expect(submit()).toBeDisabled();
  });

  it('QA a1-02: bloklangan hisob (403 ACCOUNT_BLOCKED) → «Hisobingiz bloklangan», urinishlar soni va blok vaqti yo‘q', async () => {
    const user = userEvent.setup({ delay: null });
    const fake = installFakeAuthApi({ me: null });
    fake.failNext = {
      path: LOGIN,
      status: 403,
      body: {
        statusCode: 403,
        code: 'ACCOUNT_BLOCKED',
        message: 'Hisobingiz bloklangan — Administratorga murojaat qiling',
      },
    };
    const { location } = renderApp('/login');
    await typeCredentials(user, 'menejer', TEST_PASSWORD);
    await user.click(submit());

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Hisobingiz bloklangan');
    expect(alert).toHaveTextContent('Kirish uchun Administratorga murojaat qiling.');
    expect(alert).not.toHaveTextContent('Login yoki parol xato');
    expect(alert).not.toHaveTextContent(/urinish qoldi/);
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Login')).toHaveValue('menejer');
    expect(submit()).toBeEnabled();
    expect(location()).toBe('/login');
  });

  it('server ishlamasa → tushunarli xabar, forma joyida', async () => {
    const user = userEvent.setup({ delay: null });
    const fake = installFakeAuthApi({ me: null });
    fake.failNext = { path: LOGIN, status: 503 };
    renderApp('/login');
    await typeCredentials(user, 'admin', TEST_PASSWORD);
    await user.click(submit());
    expect(await screen.findByRole('alert')).toHaveTextContent('Server ishlamayapti');
    expect(screen.getByLabelText('Login')).toHaveValue('admin');
    expect(submit()).toBeEnabled();
  });
});
