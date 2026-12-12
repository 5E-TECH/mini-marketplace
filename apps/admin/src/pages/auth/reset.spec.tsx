import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetApiStateForTests } from '@/api/client';
import { ADMIN, holdNextRequest, TEST_PASSWORD } from '@/test/fake-api';
import { countCalls, installFakeAuthApi, TEST_RESET_CODE } from '@/test/fake-auth-api';
import { renderApp } from '@/test/render-app';
import { passSeconds, relaxAsyncTimeout } from '@/test/timers';

const REQUEST = '/admin/auth/password-reset/request';
const VERIFY = '/admin/auth/password-reset/verify';
const CONFIRM = '/admin/auth/password-reset/confirm';
const NEW_PASSWORD = 'nafis2026kuz';

type User = ReturnType<typeof userEvent.setup>;

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const boxes = () => screen.getAllByRole('textbox', { name: /^Kod, \d-raqam$/ });
const codeValue = () =>
  boxes()
    .map((box) => (box as HTMLInputElement).value)
    .join('');
const currentStep = () =>
  within(screen.getByRole('list', { name: 'Bosqichlar' }))
    .getAllByRole('listitem')
    .find((item) => item.getAttribute('aria-current') === 'step')?.textContent;

/** Uzun matn — bir hodisa bilan (tezroq); harfma-harf yozish kerak bo'lgan joyda `user.type` */
async function fill(user: User, field: HTMLElement, text: string) {
  await user.click(field);
  await user.paste(text);
}

async function requestCode(user: User, login = 'admin') {
  const field = await screen.findByLabelText('Login');
  await user.clear(field);
  await fill(user, field, login);
  await user.click(button(/Kod yuborish$/));
  await screen.findByRole('heading', { name: 'Kodni kiriting', level: 1 });
}

async function typeCode(user: User, code: string) {
  await user.click(boxes()[0]!);
  await user.keyboard(code);
}

async function enterValidCode(user: User) {
  await typeCode(user, TEST_RESET_CODE);
  await user.click(button(/Davom etish$/));
  await screen.findByRole('heading', { name: 'Yangi parol', level: 1 });
}

const newPasswordField = () => screen.getByLabelText('Yangi parol');
const repeatField = () => screen.getByLabelText('Takrorlang');
const saveButton = () => button(/Parolni saqlash$/);
const rule = (label: string) =>
  within(screen.getByRole('list', { name: 'Parol talablari' }))
    .getByText(label)
    .closest('li');

relaxAsyncTimeout();

beforeEach(() => {
  resetApiStateForTests();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('parolni tiklash (ADM-02)', { timeout: 30_000 }, () => {
  it('TC4: login → Telegram kod → yangi parol → muvaffaqiyat → yangi parol bilan kirish', async () => {
    const user = userEvent.setup({ delay: null });
    const fake = installFakeAuthApi({ me: null });
    const { location } = renderApp('/login');

    await user.click(await screen.findByRole('link', { name: 'Parolni unutdingizmi?' }));
    expect(await screen.findByRole('heading', { name: 'Parolni tiklash', level: 1 })).toBeInTheDocument();
    expect(currentStep()).toBe('1. Login');

    await requestCode(user, 'admin');
    expect(currentStep()).toBe('2. Kod');
    expect(fake.bodies.at(-1)).toEqual({ path: REQUEST, body: { login: 'admin' } });

    await enterValidCode(user);
    expect(currentStep()).toBe('3. Yangi parol');
    expect(fake.bodies.at(-1)).toEqual({ path: VERIFY, body: { login: 'admin', code: TEST_RESET_CODE } });

    await fill(user, newPasswordField(), NEW_PASSWORD);
    await fill(user, repeatField(), NEW_PASSWORD);
    await user.click(saveButton());

    expect(await screen.findByRole('heading', { name: 'Parol yangilandi', level: 1 })).toHaveFocus();
    expect(screen.getByText(/Boshqa qurilmalardagi seanslar yopildi/)).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Bosqichlar' })).not.toBeInTheDocument();
    expect(fake.bodies.at(-1)?.body).toMatchObject({ newPassword: NEW_PASSWORD, logoutOtherDevices: true });

    await user.click(button(/^Kirish$/));
    expect(await screen.findByRole('heading', { name: 'Kirish', level: 1 })).toBeInTheDocument();
    expect(location()).toBe('/login');
    expect(screen.getByRole('alert')).toHaveTextContent('Parol yangilandi. Endi yangi parol bilan kiring.');
    expect(screen.getByLabelText('Login')).toHaveValue('admin');

    // Eski parol endi ishlamaydi, yangisi bilan — dashboard
    await fill(user, screen.getByLabelText('Parol'), TEST_PASSWORD);
    await user.click(button(/^(loading )?Kirish$/));
    expect(await screen.findByText('Login yoki parol xato')).toBeInTheDocument();
    await fill(user, screen.getByLabelText('Parol'), NEW_PASSWORD);
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('heading', { name: 'Dashboard', level: 1 })).toBeInTheDocument();
  });

  it('TC5: xato kod → xabar va qizil kataklar, qayta kiritish ishlaydi', async () => {
    const user = userEvent.setup({ delay: null });
    installFakeAuthApi({ me: null });
    renderApp('/login/reset');
    await requestCode(user);

    await typeCode(user, '481200');
    await user.click(button(/Davom etish$/));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Kod notoʻgʻri. Yana 4 ta urinish qoldi — keyin yangi kod soʻraladi.');
    expect(screen.getByRole('group', { name: 'Tasdiqlash kodi' })).toHaveClass('adm-code--invalid');
    expect(boxes()[0]).toHaveAttribute('aria-invalid', 'true');
    // Qayta kiritish birinchi katakdan: yozilgani almashadi
    expect(boxes()[0]).toHaveFocus();

    await user.keyboard(TEST_RESET_CODE);
    expect(codeValue()).toBe(TEST_RESET_CODE);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('heading', { name: 'Yangi parol', level: 1 })).toBeInTheDocument();
  });

  it('TC5: urinishlar tugasa — kataklar yopiladi, yangi kod so‘raladi', async () => {
    const user = userEvent.setup({ delay: null });
    const fake = installFakeAuthApi({ me: null });
    renderApp('/login/reset');
    await requestCode(user);
    fake.codes.set('admin', { attempts: 1 });

    await typeCode(user, '000000');
    await user.click(button(/Davom etish$/));
    expect(await screen.findByRole('alert')).toHaveTextContent('Yangi kod soʻrang');
    expect(boxes()[0]).toBeDisabled();
    expect(button(/Davom etish$/)).toBeDisabled();
  });

  it('C: xato koddan keyin yana bosish yoki Enter — o‘sha kod qayta yuborilmaydi (urinishlar yeyilmaydi)', async () => {
    const user = userEvent.setup({ delay: null });
    const fake = installFakeAuthApi({ me: null });
    renderApp('/login/reset');
    await requestCode(user);

    await typeCode(user, '111111');
    await user.tripleClick(button(/Davom etish$/));
    expect(await screen.findByRole('alert')).toHaveTextContent('Yana 4 ta urinish qoldi');
    await user.click(button(/Davom etish$/));
    await user.keyboard('{Enter}');
    expect(countCalls(fake, VERIFY)).toBe(1);
    expect(button(/Davom etish$/)).toBeDisabled();

    // O'sha raqamlar qayta yozilsa ham — rad etilgan kod, xabar joyida
    await typeCode(user, '111111');
    expect(button(/Davom etish$/)).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent('Yana 4 ta urinish qoldi');
    // Raqam o'zgardi — yuborish mumkin
    await typeCode(user, TEST_RESET_CODE);
    expect(button(/Davom etish$/)).toBeEnabled();
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('heading', { name: 'Yangi parol', level: 1 })).toBeInTheDocument();
    expect(countCalls(fake, VERIFY)).toBe(2);
  });

  it('rad etilgan kod tahrirdan keyin yana yozilsa — xabari qaytadi, so‘rov ketmaydi', async () => {
    const user = userEvent.setup({ delay: null });
    const fake = installFakeAuthApi({ me: null });
    renderApp('/login/reset');
    await requestCode(user);
    await typeCode(user, '111111');
    await user.click(button(/Davom etish$/));
    expect(await screen.findByRole('alert')).toHaveTextContent('Kod notoʻgʻri. Yana 4 ta urinish qoldi');

    // Bitta raqam almashtirilib, keyin qaytarildi
    await user.click(boxes()[1]!);
    await user.keyboard('2');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.click(boxes()[1]!);
    await user.keyboard('1');
    expect(codeValue()).toBe('111111');
    expect(screen.getByRole('alert')).toHaveTextContent('Kod notoʻgʻri. Yana 4 ta urinish qoldi');
    expect(button(/Davom etish$/)).toBeDisabled();

    // Oxirgi raqam o'chirildi, Enter («6 ta raqamni kiriting»), keyin o'sha raqam qayta yozildi — eskirgan xabar qolmaydi
    await user.click(boxes()[5]!);
    await user.keyboard('{Backspace}');
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('Kodning 6 ta raqamini kiriting.');
    await user.keyboard('1');
    expect(codeValue()).toBe('111111');
    expect(screen.getByRole('alert')).toHaveTextContent('Kod notoʻgʻri. Yana 4 ta urinish qoldi');
    expect(screen.getByRole('alert')).not.toHaveTextContent('6 ta raqamini');
    expect(button(/Davom etish$/)).toBeDisabled();
    expect(countCalls(fake, VERIFY)).toBe(1);
  });

  it('qayta yuklangandan keyin «Kodni qayta yuborish» — xabarda yangi kodning muddati (serverdan)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ delay: null, advanceTimers: vi.advanceTimersByTime });
    const fake = installFakeAuthApi({ me: null });
    const first = renderApp('/login/reset');
    await requestCode(user, 'admin');
    // 7 daqiqadan keyin qayta yuklandi: eski kodga 3 daqiqa qolgan
    passSeconds(7 * 60);
    first.unmount();
    resetApiStateForTests();
    renderApp('/login/reset');
    expect(await screen.findByText(/Kod 3 daqiqa amal qiladi/)).toBeInTheDocument();

    fake.cooldown.clear();
    await user.click(button('Kodni qayta yuborish'));
    expect(await screen.findByText('Yangi kod yuborildi. U 10 daqiqa amal qiladi.')).toBeInTheDocument();
    expect(screen.getByText(/Kod 10 daqiqa amal qiladi/)).toBeInTheDocument();
  });

  it('kod tekshirilayotganda qayta yuborib bo‘lmaydi, qayta yuborilayotganda — tekshirib', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ delay: null, advanceTimers: vi.advanceTimersByTime });
    const fake = installFakeAuthApi({ me: null });
    renderApp('/login/reset');
    await requestCode(user);
    passSeconds(45);
    fake.cooldown.clear();

    await typeCode(user, '111111');
    const verifying = holdNextRequest((url) => url.pathname === VERIFY);
    await user.click(button(/Davom etish$/));
    await waitFor(() => expect(verifying.isHeld()).toBe(true));
    expect(button('Kodni qayta yuborish')).toBeDisabled();
    await act(async () => {
      await verifying.release();
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('Kod notoʻgʻri');

    const resending = holdNextRequest((url) => url.pathname === REQUEST);
    await user.click(button('Kodni qayta yuborish'));
    await waitFor(() => expect(resending.isHeld()).toBe(true));
    // Eski kod kataklardan olib tashlandi, «Davom etish» javobgacha yopiq
    expect(codeValue()).toBe('');
    expect(button(/Davom etish$/)).toBeDisabled();
    await act(async () => {
      await resending.release();
    });
    expect(await screen.findByText('Yangi kod yuborildi. U 10 daqiqa amal qiladi.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(boxes()[0]).toHaveFocus();
  });

  it('kod eskirgan, «Kodni qayta yuborish» 429 — sababi ko‘rinadi, kataklar yopiqligicha qoladi', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ delay: null, advanceTimers: vi.advanceTimersByTime });
    const fake = installFakeAuthApi({ me: null });
    renderApp('/login/reset');
    await requestCode(user);
    fake.codes.set('admin', { attempts: 1 });
    await typeCode(user, '000000');
    await user.click(button(/Davom etish$/));
    expect(await screen.findByRole('alert')).toHaveTextContent('Bu kod endi ishlamaydi');
    passSeconds(45);

    // IP bo'yicha cheklov (fake: login hali «yaqinda so'ralgan») — 429
    await user.click(button('Kodni qayta yuborish'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Juda koʻp soʻrov boʻldi');
    expect(screen.getByRole('alert')).toHaveTextContent('Bu kod endi ishlamaydi');
    expect(button(/Qayta yuborish/)).toHaveTextContent('0:30');
    expect(boxes()[0]).toBeDisabled();
    expect(button(/Davom etish$/)).toBeDisabled();

    // Vaqt tugagach yangi kod — kataklar ochiladi
    passSeconds(30);
    fake.cooldown.clear();
    await user.click(button('Kodni qayta yuborish'));
    expect(await screen.findByText('Yangi kod yuborildi. U 10 daqiqa amal qiladi.')).toBeInTheDocument();
    expect(boxes()[0]).toBeEnabled();
    expect(boxes()[0]).toHaveFocus();
  });

  it('TC5: «Qayta yuborish» 0:45 dan keyin faol, bosilsa yangi kod va sanoq qaytadan', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ delay: null, advanceTimers: vi.advanceTimersByTime });
    const fake = installFakeAuthApi({ me: null });
    renderApp('/login/reset');
    await requestCode(user);

    expect(button(/Qayta yuborish/)).toBeDisabled();
    expect(button(/Qayta yuborish/)).toHaveTextContent('Qayta yuborish 0:45');
    passSeconds(44);
    expect(button(/Qayta yuborish/)).toBeDisabled();
    expect(button(/Qayta yuborish/)).toHaveTextContent('0:01');
    passSeconds(1);
    expect(button('Kodni qayta yuborish')).toBeEnabled();

    await typeCode(user, '12');
    fake.cooldown.clear();
    await user.click(button('Kodni qayta yuborish'));
    expect(await screen.findByText('Yangi kod yuborildi. U 10 daqiqa amal qiladi.')).toBeInTheDocument();
    expect(countCalls(fake, REQUEST)).toBe(2);
    expect(codeValue()).toBe('');
    expect(button(/Qayta yuborish/)).toHaveTextContent('Qayta yuborish 0:45');
    expect(button(/Qayta yuborish/)).toBeDisabled();
  });

  it('TC6: parol 7 belgi yoki raqamsiz → talab belgilanmaydi, tugma faol emas', async () => {
    const user = userEvent.setup({ delay: null });
    const fake = installFakeAuthApi({ me: null });
    renderApp('/login/reset');
    await requestCode(user);
    await enterValidCode(user);

    expect(saveButton()).toBeDisabled();
    expect(rule('Kamida 8 belgi')).not.toHaveClass('adm-rules__item--met');

    await user.type(newPasswordField(), 'nafis26');
    await user.type(repeatField(), 'nafis26');
    expect(rule('Kamida 8 belgi')).not.toHaveClass('adm-rules__item--met');
    expect(rule('Kamida 8 belgi')).toHaveTextContent('bajarilmagan');
    expect(rule('Harf va raqam bor')).toHaveClass('adm-rules__item--met');
    expect(rule('Ikkala parol bir xil')).toHaveClass('adm-rules__item--met');
    expect(saveButton()).toBeDisabled();

    await user.clear(newPasswordField());
    await user.clear(repeatField());
    await user.type(newPasswordField(), 'nafiskuzgi');
    await user.type(repeatField(), 'nafiskuzgi');
    expect(rule('Kamida 8 belgi')).toHaveClass('adm-rules__item--met');
    expect(rule('Harf va raqam bor')).not.toHaveClass('adm-rules__item--met');
    expect(saveButton()).toBeDisabled();
    // Enter ham yubormaydi
    await user.type(repeatField(), '{Enter}');
    expect(countCalls(fake, CONFIRM)).toBe(0);

    await user.clear(newPasswordField());
    await user.clear(repeatField());
    await fill(user, newPasswordField(), NEW_PASSWORD);
    await fill(user, repeatField(), NEW_PASSWORD);
    expect(rule('Kamida 8 belgi')).toHaveTextContent('bajarildi');
    expect(saveButton()).toBeEnabled();
  });

  it('C: ikki parol mos emas → xabar', async () => {
    const user = userEvent.setup({ delay: null });
    installFakeAuthApi({ me: null });
    renderApp('/login/reset');
    await requestCode(user);
    await enterValidCode(user);

    await fill(user, newPasswordField(), NEW_PASSWORD);
    // Hali yozilmoqda — xabar yo'q
    await user.type(repeatField(), 'nafis');
    expect(screen.queryByText('Parollar mos emas')).not.toBeInTheDocument();
    await user.type(repeatField(), '2027');
    // Ekran o'quvchi eshitadi, maydon xato, talablar tavsifda qoladi
    expect(await screen.findByRole('alert')).toHaveTextContent('Parollar mos emas');
    expect(repeatField()).toHaveAttribute('aria-invalid', 'true');
    const rulesId = screen.getByRole('list', { name: 'Parol talablari' }).id;
    expect(repeatField().getAttribute('aria-describedby')?.split(' ')).toContain(rulesId);
    expect(rule('Ikkala parol bir xil')).not.toHaveClass('adm-rules__item--met');
    expect(saveButton()).toBeDisabled();
  });

  it('S: kodni nusxadan qo‘yish — hammasi birdan (botning butun xabari ham), Backspace orqaga qaytadi', async () => {
    const user = userEvent.setup({ delay: null });
    installFakeAuthApi({ me: null });
    renderApp('/login/reset');
    await requestCode(user);

    await user.click(boxes()[2]!);
    await user.paste('Tarvuz market admin: parolni tiklash kodi — 482 120\nKod 10 daqiqa amal qiladi.');
    expect(codeValue()).toBe(TEST_RESET_CODE);
    expect(boxes()[5]).toHaveFocus();

    await user.keyboard('{Backspace}');
    expect(codeValue()).toBe('48212');
    await user.keyboard('{Backspace}');
    expect(codeValue()).toBe('4821');
    expect(boxes()[4]).toHaveFocus();
    await user.keyboard('77');
    expect(codeValue()).toBe('482177');
  });

  it('S: telefon klaviaturasi nusxani `input` hodisasi bilan bersa ham (maxLength yo‘q) — hammasi joyida', async () => {
    const user = userEvent.setup({ delay: null });
    installFakeAuthApi({ me: null });
    renderApp('/login/reset');
    await requestCode(user);

    fireEvent.input(boxes()[0]!, { target: { value: TEST_RESET_CODE } });
    expect(codeValue()).toBe(TEST_RESET_CODE);
    expect(boxes()[5]).toHaveFocus();

    // Katakda raqam bor, belgilanmagan holda (kursor oxirida) yana bittasi yozildi — yangisi qoladi
    const third = boxes()[2] as HTMLInputElement;
    third.focus();
    third.setSelectionRange(1, 1);
    fireEvent.input(third, { target: { value: '29' } });
    expect(codeValue()).toBe('489120');
    expect(boxes()[3]).toHaveFocus();

    // Katakdagi raqam bilan bir xil raqam yozilsa ham keyingisiga o'tadi
    fireEvent.input(boxes()[3]!, { target: { value: '1' } });
    expect(boxes()[4]).toHaveFocus();
  });

  it('S: katakda eski raqam turganda klaviaturadan butun kod qo‘yilsa — eski raqam kodga qo‘shilmaydi', async () => {
    const user = userEvent.setup({ delay: null });
    installFakeAuthApi({ me: null });
    renderApp('/login/reset');
    await requestCode(user);
    const first = () => boxes()[0] as HTMLInputElement;
    await typeCode(user, '4');

    // Xatodan keyin: 1-katakda «4», kursor uning ortida (belgilanmagan) — Android klaviaturasidan nusxa
    first().focus();
    first().setSelectionRange(1, 1);
    fireEvent.input(first(), { target: { value: `4${TEST_RESET_CODE}` } });
    expect(codeValue()).toBe(TEST_RESET_CODE);
    expect(boxes()[5]).toHaveFocus();

    // Kursor eski raqam oldida: qo'yilgani undan oldin turadi
    first().value = '1357904';
    first().setSelectionRange(6, 6);
    fireEvent.input(first());
    expect(codeValue()).toBe('135790');

    // Eski raqam belgilangan edi va nusxa bilan almashdi — nusxaning o'zi to'liq kod
    first().value = '246802';
    first().setSelectionRange(6, 6);
    fireEvent.input(first());
    expect(codeValue()).toBe('246802');
  });

  it('kod to‘liq bo‘lmasa — xabar, so‘rov ketmaydi', async () => {
    const user = userEvent.setup({ delay: null });
    const fake = installFakeAuthApi({ me: null });
    renderApp('/login/reset');
    await requestCode(user);
    await typeCode(user, '482');
    await user.click(button(/Davom etish$/));
    expect(await screen.findByRole('alert')).toHaveTextContent('Kodning 6 ta raqamini kiriting.');
    expect(boxes()[3]).toHaveFocus();
    expect(countCalls(fake, VERIFY)).toBe(0);
  });

  it('C: Enter bilan yuborish va tugmani 3 marta bosish → bitta so‘rov', async () => {
    const user = userEvent.setup({ delay: null });
    const fake = installFakeAuthApi({ me: null });
    renderApp('/login/reset');
    await user.type(await screen.findByLabelText('Login'), 'admin');
    const held = holdNextRequest((url) => url.pathname === REQUEST);
    await user.keyboard('{Enter}');
    await user.tripleClick(button(/Kod yuborish$/));
    await waitFor(() => expect(held.isHeld()).toBe(true));
    await act(async () => {
      await held.release();
    });
    await screen.findByRole('heading', { name: 'Kodni kiriting', level: 1 });
    expect(countCalls(fake, REQUEST)).toBe(1);

    await typeCode(user, TEST_RESET_CODE);
    await user.tripleClick(button(/Davom etish$/));
    await screen.findByRole('heading', { name: 'Yangi parol', level: 1 });
    expect(countCalls(fake, VERIFY)).toBe(1);

    await fill(user, newPasswordField(), NEW_PASSWORD);
    await fill(user, repeatField(), NEW_PASSWORD);
    // Talablar bajarilgach tugma faollashadi — Enter yuboradi
    await waitFor(() => expect(saveButton()).toBeEnabled());
    await user.keyboard('{Enter}');
    await screen.findByRole('heading', { name: 'Parol yangilandi', level: 1 });
    expect(countCalls(fake, CONFIRM)).toBe(1);
  });

  it('kod tekshirilayotganda «Loginni oʻzgartirish» bosilmaydi — kechikkan javob qadamni sakratmaydi', async () => {
    const user = userEvent.setup({ delay: null });
    installFakeAuthApi({ me: null });
    renderApp('/login/reset');
    await requestCode(user);
    await typeCode(user, TEST_RESET_CODE);
    const held = holdNextRequest((url) => url.pathname === VERIFY);
    await user.click(button(/Davom etish$/));
    await waitFor(() => expect(held.isHeld()).toBe(true));
    expect(button('Loginni oʻzgartirish')).toBeDisabled();
    await act(async () => {
      await held.release();
    });
    expect(await screen.findByRole('heading', { name: 'Yangi parol', level: 1 })).toBeInTheDocument();
  });

  it('sahifa qayta yuklansa (Telegram’dan qaytganda) — o‘sha login uchun kod kiritishdan davom etadi, yangi kod so‘ralmaydi', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ delay: null, advanceTimers: vi.advanceTimersByTime });
    const fake = installFakeAuthApi({ me: null });
    const first = renderApp('/login/reset');
    await requestCode(user, 'Admin');
    passSeconds(10);
    // Telefon brauzeri varaqni yopib qayta yukladi (45 s ichida)
    first.unmount();
    resetApiStateForTests();
    const second = renderApp('/login/reset');
    expect(await screen.findByRole('heading', { name: 'Kodni kiriting', level: 1 })).toBeInTheDocument();
    expect(currentStep()).toBe('2. Kod');
    expect(boxes()[0]).toHaveFocus();
    // Qayta yuborish sanog'i davom etadi
    expect(button(/Qayta yuborish/)).toHaveTextContent('0:35');

    // 45 s dan keyin qayta yuklansa ham — kod kiritish, «Qayta yuborish» darhol faol, yangi so'rov ketmagan
    passSeconds(60);
    second.unmount();
    resetApiStateForTests();
    renderApp('/login/reset');
    expect(await screen.findByRole('heading', { name: 'Kodni kiriting', level: 1 })).toBeInTheDocument();
    expect(button('Kodni qayta yuborish')).toBeEnabled();
    expect(screen.getByText(/Kod 9 daqiqa amal qiladi/)).toBeInTheDocument();
    expect(countCalls(fake, REQUEST)).toBe(1);

    // Telegram'dagi kod ishlaydi; ishlatilgach yozuv o'chadi
    await enterValidCode(user);
    expect(sessionStorage.length).toBe(0);
  });

  it('sahifa qayta yuklansa, lekin kirish sahifasidan boshqa login bilan kelinsa — 1-qadamdan', async () => {
    const user = userEvent.setup({ delay: null });
    installFakeAuthApi({ me: null });
    const first = renderApp('/login/reset');
    await requestCode(user, 'admin');
    first.unmount();
    resetApiStateForTests();
    renderApp('/login');
    await user.type(await screen.findByLabelText('Login'), 'menejer');
    await user.click(screen.getByRole('link', { name: 'Parolni unutdingizmi?' }));
    expect(await screen.findByRole('heading', { name: 'Parolni tiklash', level: 1 })).toBeInTheDocument();
    expect(screen.getByLabelText('Login')).toHaveValue('menejer');
  });

  it('kod endi ishlamasa (urinishlar tugadi) — 1-qadamda 429 unga qaytarmaydi, kutish xabari chiqadi', async () => {
    const user = userEvent.setup({ delay: null });
    const fake = installFakeAuthApi({ me: null });
    renderApp('/login/reset');
    await requestCode(user, 'admin');
    fake.codes.set('admin', { attempts: 1 });
    await typeCode(user, '000000');
    await user.click(button(/Davom etish$/));
    expect(await screen.findByRole('alert')).toHaveTextContent('Bu kod endi ishlamaydi');
    expect(sessionStorage.length).toBe(0);

    await user.click(button('Loginni oʻzgartirish'));
    await user.click(await screen.findByRole('button', { name: /Kod yuborish$/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Kodni qayta soʻrash uchun biroz kuting.');
    expect(screen.getByRole('heading', { name: 'Parolni tiklash', level: 1 })).toBeInTheDocument();
  });

  it('kod qayerdan so‘ralgani noma’lum (429) — «Kod kelgan boʻlsa, kiriting» bilan 2-qadamga', async () => {
    const user = userEvent.setup({ delay: null });
    const fake = installFakeAuthApi({ me: null });
    fake.cooldown.add('menejer');
    renderApp('/login/reset');
    await user.type(await screen.findByLabelText('Login'), 'menejer');
    await user.click(button(/Kod yuborish$/));
    expect(await screen.findByRole('alert')).toHaveTextContent('Kodni qayta soʻrash uchun biroz kuting.');
    await user.click(button('Kod kelgan boʻlsa, kiriting'));
    expect(await screen.findByRole('heading', { name: 'Kodni kiriting', level: 1 })).toBeInTheDocument();
    expect(button(/Qayta yuborish/)).toHaveTextContent('0:30');
    expect(boxes()[0]).toHaveFocus();
  });

  it('«Loginni oʻzgartirish» → 1-qadam, o‘sha login bilan qaytsa — kod allaqachon yuborilgan, sanoq davom etadi', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ delay: null, advanceTimers: vi.advanceTimersByTime });
    const fake = installFakeAuthApi({ me: null });
    renderApp('/login/reset');
    await requestCode(user, 'admin');
    passSeconds(10);

    await user.click(button('Loginni oʻzgartirish'));
    expect(await screen.findByLabelText('Login')).toHaveValue('admin');
    await user.click(button(/Kod yuborish$/));
    expect(await screen.findByRole('heading', { name: 'Kodni kiriting', level: 1 })).toBeInTheDocument();
    expect(button(/Qayta yuborish/)).toHaveTextContent('0:30');
    expect(countCalls(fake, REQUEST)).toBe(2);
  });

  it('boshqa login yaqinda so‘ralgan bo‘lsa (429) — 1-qadamda kutish vaqti, tugma faol emas', async () => {
    const user = userEvent.setup({ delay: null });
    const fake = installFakeAuthApi({ me: null });
    fake.cooldown.add('menejer');
    renderApp('/login/reset');
    await user.type(await screen.findByLabelText('Login'), 'menejer');
    await user.click(button(/Kod yuborish$/));
    expect(await screen.findByRole('alert')).toHaveTextContent('Kodni qayta soʻrash uchun biroz kuting.');
    expect(screen.getByRole('timer')).toHaveTextContent('0:30');
    expect(button(/Kod yuborish$/)).toBeDisabled();
    await user.clear(screen.getByLabelText('Login'));
    await user.type(screen.getByLabelText('Login'), 'admin');
    expect(button(/Kod yuborish$/)).toBeEnabled();
    // Kutish xabari ham faqat o'sha login uchun
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.clear(screen.getByLabelText('Login'));
    await user.type(screen.getByLabelText('Login'), 'menejer');
    expect(screen.getByRole('alert')).toHaveTextContent('Kodni qayta soʻrash uchun biroz kuting.');
  });

  it('1-qadamdagi kutish vaqti tugasa — xabar yo‘qoladi, tugma faol', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ delay: null, advanceTimers: vi.advanceTimersByTime });
    const fake = installFakeAuthApi({ me: null });
    fake.cooldown.add('menejer');
    renderApp('/login/reset');
    await user.type(await screen.findByLabelText('Login'), 'menejer');
    await user.click(button(/Kod yuborish$/));
    expect(await screen.findByRole('alert')).toHaveTextContent('Kodni qayta soʻrash uchun biroz kuting.');
    passSeconds(30);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(button(/Kod yuborish$/)).toBeEnabled();
  });

  it('token eskirgan bo‘lsa — xabar va «Qaytadan boshlash»', async () => {
    const user = userEvent.setup({ delay: null });
    const fake = installFakeAuthApi({ me: null });
    renderApp('/login/reset');
    await requestCode(user);
    await enterValidCode(user);
    fake.failNext = {
      path: CONFIRM,
      status: 400,
      body: { statusCode: 400, code: 'INVALID_RESET_TOKEN', message: 'Tiklash muddati tugagan' },
    };
    await fill(user, newPasswordField(), NEW_PASSWORD);
    await fill(user, repeatField(), NEW_PASSWORD);
    await user.click(saveButton());
    expect(await screen.findByRole('alert')).toHaveTextContent('Qaytadan boshlang');
    expect(saveButton()).toBeDisabled();
    await user.click(button('Qaytadan boshlash'));
    expect(await screen.findByRole('heading', { name: 'Parolni tiklash', level: 1 })).toBeInTheDocument();
    expect(screen.getByLabelText('Login')).toHaveValue('admin');
  });

  it('yangi parol eskisi bilan bir xil → maydon ostida API xabari', async () => {
    const user = userEvent.setup({ delay: null });
    const fake = installFakeAuthApi({ me: null });
    renderApp('/login/reset');
    await requestCode(user);
    await enterValidCode(user);
    await fill(user, newPasswordField(), TEST_PASSWORD);
    await fill(user, repeatField(), TEST_PASSWORD);
    await user.click(saveButton());
    // Ekran o'quvchi eshitadi, maydon xato deb belgilanadi va fokus unga qaytadi; talablar tavsifda qoladi
    expect(await screen.findByRole('alert')).toHaveTextContent('Yangi parol eskisidan farq qilishi kerak');
    const item = newPasswordField().closest('.ant-form-item');
    expect(item).toHaveClass('ant-form-item-has-error');
    expect(newPasswordField()).toHaveAttribute('aria-invalid', 'true');
    expect(newPasswordField()).toHaveFocus();
    const rulesId = screen.getByRole('list', { name: 'Parol talablari' }).id;
    expect(newPasswordField().getAttribute('aria-describedby')?.split(' ')).toContain(rulesId);
    // Rad etilgan parol o'zgarmaguncha qayta yuborilmaydi
    expect(saveButton()).toBeDisabled();
    await user.click(saveButton());
    expect(countCalls(fake, CONFIRM)).toBe(1);
    await user.type(newPasswordField(), 'x');
    expect(item).not.toHaveClass('ant-form-item-has-error');
    expect(newPasswordField()).not.toHaveAttribute('aria-invalid');
  });

  it('C: takror yozib bo‘lingach yangi parol o‘zgartirilsa yoki takror qisqa qolsa — «Parollar mos emas»', async () => {
    const user = userEvent.setup({ delay: null });
    installFakeAuthApi({ me: null });
    renderApp('/login/reset');
    await requestCode(user);
    await enterValidCode(user);
    const repeatItem = () => repeatField().closest('.ant-form-item');

    await fill(user, newPasswordField(), NEW_PASSWORD);
    await fill(user, repeatField(), NEW_PASSWORD);
    await waitFor(() => expect(saveButton()).toBeEnabled());
    // Ikkalasi bir xil edi, keyin yangi parolga belgi qo'shildi — takror endi uning boshi, lekin yozib bo'lingan
    await user.type(newPasswordField(), '!');
    expect(await screen.findByText('Parollar mos emas')).toBeInTheDocument();
    expect(repeatItem()).toHaveClass('ant-form-item-has-error');
    expect(saveButton()).toBeDisabled();

    // Takror qayta yozilmoqda: hali boshi — xabar yo'q
    await user.clear(repeatField());
    await fill(user, repeatField(), NEW_PASSWORD);
    expect(repeatItem()).not.toHaveClass('ant-form-item-has-error');
    // Bir belgi qisqa qoldi va maydondan chiqildi — xabar
    await user.tab();
    expect(repeatItem()).toHaveClass('ant-form-item-has-error');
    await user.type(repeatField(), '!');
    expect(repeatItem()).not.toHaveClass('ant-form-item-has-error');
    await waitFor(() => expect(saveButton()).toBeEnabled());
  });

  it('«Boshqa qurilmalardan chiqarish» olib tashlansa — API ga false, muvaffaqiyat matni shunga mos', async () => {
    const user = userEvent.setup({ delay: null });
    const fake = installFakeAuthApi({ me: null });
    renderApp('/login/reset');
    await requestCode(user);
    await enterValidCode(user);
    await fill(user, newPasswordField(), NEW_PASSWORD);
    await fill(user, repeatField(), NEW_PASSWORD);
    await user.click(screen.getByRole('checkbox', { name: 'Boshqa qurilmalardan chiqarish' }));
    await user.click(saveButton());
    await screen.findByRole('heading', { name: 'Parol yangilandi', level: 1 });
    expect(fake.bodies.at(-1)?.body).toMatchObject({ logoutOtherDevices: false });
    expect(screen.queryByText(/seanslar yopildi/)).not.toBeInTheDocument();
  });

  it('C: kirgan odam /login/reset ochsa → dashboard', async () => {
    installFakeAuthApi({ me: ADMIN });
    const { location } = renderApp('/login/reset');
    expect(await screen.findByRole('heading', { name: 'Dashboard', level: 1 })).toBeInTheDocument();
    expect(location()).toBe('/');
  });

  it('«Kirishga qaytish» — kirish sahifasi, yozilgan login va `next` bilan', async () => {
    const user = userEvent.setup({ delay: null });
    installFakeAuthApi({ me: null });
    const { location } = renderApp('/login/reset?next=%2Forders');
    await user.type(await screen.findByLabelText('Login'), 'admin');
    await requestCode(user, 'admin');
    await user.click(screen.getByRole('link', { name: 'Kirishga qaytish' }));
    expect(await screen.findByRole('heading', { name: 'Kirish', level: 1 })).toBeInTheDocument();
    expect(location()).toBe('/login?next=%2Forders');
    expect(screen.getByLabelText('Login')).toHaveValue('admin');
    expect(screen.getByLabelText('Parol')).toHaveFocus();
  });
});
