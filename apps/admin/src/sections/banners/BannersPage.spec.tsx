import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ADMIN, installFakeApi } from '@/test/fake-api';
import {
  apiError,
  designRows,
  installFakeBanners,
  makeRow,
  siteAnnouncement,
  siteHome,
  type FakeBannersState,
} from '@/test/fake-banners';
import { renderApp } from '@/test/render-app';
import { setCoarsePointer, setReducedMotion, setViewportWidth } from '@/test/viewport';

const ROW_TOP = 200;
const ROW_HEIGHT = 100;

function setup(path = '/banners', initial: Parameters<typeof installFakeBanners>[0] = {}) {
  setReducedMotion(true);
  installFakeApi({ me: ADMIN });
  const fake = installFakeBanners(initial);
  const user = userEvent.setup({ delay: null });
  const app = renderApp(path);
  return { fake, user, ...app };
}

const slider = () => screen.getByRole('list', { name: 'Slayder bannerlari, saytdagi tartibda' });
const rowTitles = () =>
  Array.from(slider().querySelectorAll(':scope > li .adm-bnr-row__title')).map((node) => node.textContent);
const rowOf = (title: string) =>
  Array.from(slider().querySelectorAll<HTMLElement>(':scope > li')).find(
    (row) => row.querySelector('.adm-bnr-row__title')?.textContent === title,
  )!;
/** Birinchi ochilishda sahifa va panel lazy yuklanadi — yuklangan mashinada 3 s yetmasligi mumkin */
const FIRST_LOAD = { timeout: 10_000 };
const panel = () => screen.findByRole('region', { name: /^(Tahrirlash · |Yangi banner)/ }, FIRST_LOAD);
const lastCall = (fake: FakeBannersState, prefix: string) =>
  [...fake.calls].reverse().find((call) => call.startsWith(prefix));
const bodyOf = (call: string | undefined) =>
  JSON.parse(call!.slice(call!.indexOf(' {') + 1)) as Record<string, unknown>;

async function openList() {
  await screen.findByRole('heading', { name: 'Bannerlar', level: 1 }, FIRST_LOAD);
  await within(await screen.findByRole('region', { name: 'Bosh sahifa slayderi' })).findByRole('list', {
    name: 'Slayder bannerlari, saytdagi tartibda',
  });
}

/**
 * Maydon ostidagi xato xabari ko'rinadi. antd har tekshiruv boshida xato ro'yxatini bo'shatib qayta chizadi: `findByText`
 * topgan tugun keyingi tekshiruv tugaganda almashib, `toBeInTheDocument` eskisini tekshirib yiqilardi (CI'da beqaror edi).
 * Shuning uchun qidirish va tekshirish bitta `waitFor` ichida.
 */
async function expectMessage(form: HTMLElement, text: string) {
  await waitFor(() => expect(within(form).getByText(text)).toBeInTheDocument());
}

async function pickOption(user: UserEvent, label: string | RegExp, option: string) {
  fireEvent.mouseDown(screen.getByRole('combobox', { name: label }));
  await user.click(await screen.findByTitle(option));
}

/** DatePicker: `01.01.2020, 00:00` (vergulsiz ham bo'ladi) + Enter; maydonda — aksiya formasidagidek vergul bilan */
async function typeDate(user: UserEvent, label: string, typed: string) {
  const input = screen.getByLabelText(new RegExp(`^${label}`), { selector: 'input' });
  await user.click(input);
  await user.clear(input);
  await user.type(input, typed);
  await user.keyboard('{Enter}');
  await waitFor(() => expect(input).toHaveValue(typed.includes(',') ? typed : typed.replace(' ', ', ')));
  await user.keyboard('{Escape}');
}

async function upload(user: UserEvent, kind: 'desktop' | 'mobile', name: string) {
  await user.upload(screen.getByTestId(`${kind}-file`), new File(['rasm'], name, { type: 'image/jpeg' }));
  await screen.findByRole('img', { name: kind === 'desktop' ? 'Desktop rasm' : 'Mobil rasm' });
}

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

/** Qatorlar balandligi (jsdom'da o'lcham yo'q): ro'yxatdagi n-chi qator — ROW_TOP + n × ROW_HEIGHT */
function mockRowRects() {
  return vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const parent = this.parentElement;
    const index = parent?.matches('.adm-bnr-list, .adm-bnr-blocks') ? Array.from(parent.children).indexOf(this) : 0;
    const top = ROW_TOP + index * ROW_HEIGHT;
    return {
      top,
      bottom: top + ROW_HEIGHT,
      height: ROW_HEIGHT,
      left: 0,
      right: 600,
      width: 600,
      x: 0,
      y: top,
      toJSON: () => ({}),
    };
  });
}

/** Pointer hodisasi (jsdom'da PointerEvent yo'q — MouseEvent + pointerId) */
function pointer(
  target: EventTarget,
  type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel',
  clientY: number,
) {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientY, button: 0 });
  Object.defineProperty(event, 'pointerId', { value: 1 });
  act(() => {
    target.dispatchEvent(event);
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Bannerlar sahifasi (maket: AdminBanners)', { timeout: 30_000 }, () => {
  it('ro‘yxat saytdagi tartibda: ko‘rinish, manzil, muddat, tillar, holat; ogohlantirishlar', async () => {
    setup();
    await openList();
    expect(rowTitles()).toEqual(['Tanlangan mahsulotlarga −30% gacha', 'Qora juma: −25%', 'Yangi kolleksiya']);
    const first = rowOf('Tanlangan mahsulotlarga −30% gacha');
    expect(first).toHaveTextContent('→ Aksiya: Kuzgi aksiya');
    expect(first).toHaveTextContent('· UZ, RU');
    expect(within(first).getByText('Faol')).toBeInTheDocument();
    expect(within(rowOf('Qora juma: −25%')).getByText('Rejalashtirilgan')).toBeInTheDocument();
    const third = rowOf('Yangi kolleksiya');
    expect(within(third).getByText('Oʻchirilgan')).toBeInTheDocument();
    expect(third).toHaveTextContent('→ Kategoriya: Kiyim');
    expect(third).toHaveTextContent('Muddatsiz · UZ');
    expect(within(third).getByText("Ruscha sarlavha yo'q — rus tilidagi saytda o'zbekcha chiqadi")).toBeInTheDocument();
    expect(
      within(first).getByRole('img', { name: 'Banner koʻrinishi: Tanlangan mahsulotlarga −30% gacha' }),
    ).toBeInTheDocument();
    expect(within(first).getByRole('link', { name: 'Tahrirlash: Tanlangan mahsulotlarga −30% gacha' })).toHaveAttribute(
      'href',
      '/banners?id=1',
    );
  });

  // Eng og'ir test (butun forma): to'liq to'plamda parallel yuklamada 20 s gacha ketadi
  it('TC1: banner qo‘shish (uz/ru, 2 rasm, havola, muddat) → saytda ikkala tilda', { timeout: 60_000 }, async () => {
    const { fake, user, location } = setup();
    await openList();
    await user.click(screen.getByRole('button', { name: /Banner qoʻshish$/ }));
    const form = await panel();
    expect(location()).toBe('/banners?new=1');
    expect(within(form).getByRole('heading', { name: 'Yangi banner' })).toHaveFocus();

    // Matnlar joylashtiriladi (har harf uchun butun formani qayta chizish shart emas — yozish boshqa testlarda bor)
    const paste = async (label: string | RegExp, text: string) => {
      await user.click(within(form).getByLabelText(label));
      await user.paste(text);
    };
    await paste('Sarlavha (UZ)', 'Qishki kolleksiya');
    await paste(/^Sarlavha \(RU\)/, 'Зимняя коллекция');
    await paste(/^Tugma matni \(UZ\)/, 'Koʻrish');
    await paste(/^Tugma matni \(RU\)/, 'Смотреть');
    await pickOption(user, 'Qayerga olib boradi', 'Boshqa havola');
    await user.type(await within(form).findByLabelText('Havola'), '/catalog/kiyim');
    // Tugma nomi — ko'rinadigan matn (WCAG 2.5.3), Form.Item yorlig'i («Desktop») emas
    expect(within(form).getByRole('button', { name: 'Desktop rasm yuklash' })).toBeInTheDocument();
    await upload(user, 'desktop', 'qish-desktop.jpg');
    expect(within(form).getByRole('button', { name: 'Desktop rasmni almashtirish' })).toBeInTheDocument();
    fake.nextUpload = { width: 750, height: 560 };
    await upload(user, 'mobile', 'qish-mobil.jpg');
    await typeDate(user, 'Boshlanishi', '01.01.2020, 00:00');
    await typeDate(user, 'Tugashi', '31.12.2099 23:59');
    await user.click(within(form).getByRole('radio', { name: 'Terrakota' }));

    await user.click(within(form).getByRole('button', { name: 'Banner qoʻshish' }));
    await waitFor(() => expect(location()).toBe('/banners?id=4'));
    expect(bodyOf(lastCall(fake, 'POST /admin/banners'))).toEqual({
      titleUz: 'Qishki kolleksiya',
      titleRu: 'Зимняя коллекция',
      buttonTextUz: 'Koʻrish',
      buttonTextRu: 'Смотреть',
      targetType: 'URL',
      promotionId: null,
      categoryId: null,
      productId: null,
      url: '/catalog/kiyim',
      desktopImageId: 901,
      mobileImageId: 902,
      backgroundColor: '#C73E15',
      isActive: true,
      startsAt: '2020-01-01T00:00',
      endsAt: '2099-12-31T23:59',
    });
    expect(await screen.findByText('Banner qoʻshildi. Saytda 1 daqiqa ichida koʻrinadi')).toBeInTheDocument();
    expect(rowTitles()).toEqual([
      'Tanlangan mahsulotlarga −30% gacha',
      'Qora juma: −25%',
      'Yangi kolleksiya',
      'Qishki kolleksiya',
    ]);
    // Saytga (GET /site/home) shu banner ikkala tilda boradi
    expect(siteHome(fake, 'uz').banners.at(-1)).toMatchObject({
      title: 'Qishki kolleksiya',
      buttonText: 'Koʻrish',
      path: '/catalog/kiyim',
      backgroundColor: '#C73E15',
      desktopImageId: 901,
      mobileImageId: 902,
    });
    expect(siteHome(fake, 'ru').banners.at(-1)).toMatchObject({ title: 'Зимняя коллекция', buttonText: 'Смотреть' });
    // Saqlangandan keyin panel o'sha bannerni tahrirlaydi, o'zgarish yo'q
    const edit = await screen.findByRole('region', { name: 'Tahrirlash · Qishki kolleksiya' }, FIRST_LOAD);
    expect(within(edit).getByRole('button', { name: 'Saqlash' })).toBeDisabled();
  });

  it('TC2: muddati kelajakda → «Rejalashtirilgan», saytda yo‘q', async () => {
    const { fake, user } = setup('/banners?id=1');
    const form = await panel();
    expect(within(form).getByText('Faol')).toBeInTheDocument();
    expect(siteHome(fake, 'uz').banners.map((banner) => banner.id)).toEqual([1]);

    await typeDate(user, 'Boshlanishi', '01.01.2099 09:00');
    expect(within(form).getByText('Rejalashtirilgan')).toBeInTheDocument();
    expect(
      within(form).getByText('Rejalashtirilgan: saytda 1-yanvar 2099, 09:00 dan chiqadi (Toshkent)'),
    ).toBeInTheDocument();
    await user.click(within(form).getByRole('button', { name: 'Saqlash' }));
    await waitFor(() =>
      expect(lastCall(fake, 'PATCH /admin/banners/1')).toBe('PATCH /admin/banners/1 {"startsAt":"2099-01-01T09:00"}'),
    );
    await waitFor(() =>
      expect(within(rowOf('Tanlangan mahsulotlarga −30% gacha')).getByText('Rejalashtirilgan')).toBeInTheDocument(),
    );
    // Xabar «1 daqiqada koʻrinadi» demaydi — qachon chiqishini aytadi
    expect(await screen.findByText('Banner saqlandi. Saytda 1-yanvar 2099, 09:00 dan chiqadi')).toBeInTheDocument();
    expect(siteHome(fake, 'uz').banners).toEqual([]);
  });

  it('TC2: tugash boshlanishdan oldin bo‘lsa — xato, so‘rov ketmaydi', async () => {
    const { fake, user } = setup('/banners?id=1');
    const form = await panel();
    await typeDate(user, 'Tugashi', '01.10.2026 00:00');
    await user.click(within(form).getByRole('button', { name: 'Saqlash' }));
    await expectMessage(form, 'Tugash vaqti boshlanishdan keyin boʻlishi kerak');
    expect(lastCall(fake, 'PATCH')).toBeUndefined();
  });

  it('a3-05: aksiya formasidagi ko‘rinishda («31.12.2099, 23:59») yozilgan tugash vaqti saqlanadi', async () => {
    const { fake, user } = setup('/banners?id=1');
    const form = await panel();
    const input = within(form).getByLabelText(/^Tugashi/, { selector: 'input' });
    await user.click(input);
    await user.clear(input);
    await user.type(input, '31.12.2099, 23:59');
    // Enter emas — boshqa joy bosiladi (QA holati: maydondan chiqildi)
    await user.click(within(form).getByLabelText(/^Sarlavha \(UZ\)/));
    await waitFor(() => expect(input).toHaveValue('31.12.2099, 23:59'));
    // Tanlagich qiymatni maydondan chiqilgach (keyingi tikda) beradi — ostidagi izoh shundan keyin yangilanadi
    expect(await within(form).findByText('Saytda 31-dekabr 2099, 23:59 gacha')).toBeInTheDocument();
    await user.click(within(form).getByRole('button', { name: 'Saqlash' }));
    await waitFor(() =>
      expect(lastCall(fake, 'PATCH /admin/banners/1')).toBe('PATCH /admin/banners/1 {"endsAt":"2099-12-31T23:59"}'),
    );
  });

  it('a3-05: tushunilmagan sana — maydonda qoladi, xato chiqadi, «Muddatsiz» saqlanmaydi', async () => {
    const { fake, user } = setup('/banners?id=1');
    const form = await panel();
    const input = within(form).getByLabelText(/^Tugashi/, { selector: 'input' });
    await user.click(input);
    await user.clear(input);
    await user.type(input, '31/12/2099 23:59');
    await user.click(within(form).getByRole('button', { name: 'Saqlash' }));
    await expectMessage(form, 'Sana va vaqtni «31.12.2026, 23:59» koʻrinishida kiriting');
    expect(input).toHaveValue('31/12/2099 23:59');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(within(form).getByText('Tugash vaqti tushunilmadi — maydondagi xatoni toʻgʻrilang')).toBeInTheDocument();
    expect(lastCall(fake, 'PATCH')).toBeUndefined();
    // To'g'rilansa — xato yo'qoladi va saqlanadi
    await user.clear(input);
    await user.type(input, '31.12.2099, 23:59');
    await user.keyboard('{Enter}');
    await waitFor(() =>
      expect(within(form).queryByText('Sana va vaqtni «31.12.2026, 23:59» koʻrinishida kiriting')).toBeNull(),
    );
    await user.click(within(form).getByRole('button', { name: 'Saqlash' }));
    await waitFor(() =>
      expect(lastCall(fake, 'PATCH /admin/banners/1')).toBe('PATCH /admin/banners/1 {"endsAt":"2099-12-31T23:59"}'),
    );
  });

  it('a3-rv-R1: sana matni o‘chirilsa (Ctrl+A, Backspace — «×» emas) — muddatsiz: holat yangilanadi, null saqlanadi', async () => {
    const { fake, user } = setup('/banners?id=1');
    const form = await panel();
    const save = within(form).getByRole('button', { name: 'Saqlash' });
    const end = within(form).getByLabelText(/^Tugashi/, { selector: 'input' });
    expect(end).toHaveValue('30.11.2099, 23:59');
    expect(within(form).getByText('Saytda 30-noyabr 2099, 23:59 gacha')).toBeInTheDocument();
    expect(save).toBeDisabled();

    await user.click(end);
    await user.keyboard('{Control>}a{/Control}{Backspace}');
    await user.tab();
    expect(end).toHaveValue('');
    expect(end).toHaveAttribute('placeholder', 'Muddatsiz');
    // Eski sana formada qolib ketmaydi: holat satri «muddatsiz», forma o'zgargan
    expect(await within(form).findByText('Saytda muddatsiz koʻrinadi')).toBeInTheDocument();
    expect(within(form).queryByText('Saytda 30-noyabr 2099, 23:59 gacha')).toBeNull();
    await waitFor(() => expect(save).toBeEnabled());
    await user.click(save);
    await waitFor(() =>
      expect(lastCall(fake, 'PATCH /admin/banners/1')).toBe('PATCH /admin/banners/1 {"endsAt":null}'),
    );
    expect(fake.rows.find((row) => row.id === 1)!.endsAt).toBeNull();
    expect(end).toHaveValue('');
  });

  it('a3-rv-R1: boshlanish sanasi o‘chirilsa — «Darhol»: rejalashtirilgan banner endi faol, startsAt null saqlanadi', async () => {
    const { fake, user } = setup('/banners?id=2');
    const form = await panel();
    const start = within(form).getByLabelText(/^Boshlanishi/, { selector: 'input' });
    expect(start).toHaveValue('27.11.2099, 00:00');
    expect(
      within(form).getByText('Rejalashtirilgan: saytda 27-noyabr 2099, 00:00 dan chiqadi (Toshkent)'),
    ).toBeInTheDocument();

    // Belgilab o'chirib, boshqa maydonni bosish (Tab emas) — natija bir xil
    await user.click(start);
    await user.keyboard('{Control>}a{/Control}{Delete}');
    await user.click(within(form).getByLabelText(/^Sarlavha \(RU\)/));
    expect(start).toHaveValue('');
    expect(start).toHaveAttribute('placeholder', 'Darhol');
    expect(await within(form).findByText('Saytda 30-noyabr 2099, 23:59 gacha')).toBeInTheDocument();
    expect(within(form).getByText('Faol')).toBeInTheDocument();
    await user.click(within(form).getByRole('button', { name: 'Saqlash' }));
    await waitFor(() =>
      expect(lastCall(fake, 'PATCH /admin/banners/2')).toBe('PATCH /admin/banners/2 {"startsAt":null}'),
    );
    expect(await screen.findByText('Banner saqlandi. Saytda 1 daqiqa ichida koʻrinadi')).toBeInTheDocument();
    expect(fake.rows.find((row) => row.id === 2)!.startsAt).toBeNull();
  });

  it('TC3: tartibni sudrash → darhol saqlanadi, saytda shu tartib', async () => {
    const rows = [
      makeRow(1, { titleUz: 'Birinchi', position: 0 }),
      makeRow(2, { titleUz: 'Ikkinchi', position: 1 }),
      makeRow(3, { titleUz: 'Uchinchi', position: 2 }),
    ];
    const { fake } = setup('/banners', { rows });
    await openList();
    mockRowRects();
    const handle = screen.getByRole('button', { name: /^Tartibni oʻzgartirish: Uchinchi/ });
    pointer(handle, 'pointerdown', ROW_TOP + 2 * ROW_HEIGHT + 50);
    expect(rowOf('Uchinchi')).toHaveClass('adm-bnr-row--dragged');
    // Birinchi qatorning yuqori yarmi — uning oldiga
    pointer(window, 'pointermove', ROW_TOP + 20);
    expect(rowOf('Birinchi')).toHaveClass('adm-bnr-row--drop-before');
    pointer(window, 'pointerup', ROW_TOP + 20);

    expect(rowTitles()).toEqual(['Uchinchi', 'Birinchi', 'Ikkinchi']);
    await waitFor(() =>
      expect(lastCall(fake, 'PUT /admin/banners/order')).toBe('PUT /admin/banners/order {"ids":[3,1,2]}'),
    );
    await waitFor(() =>
      expect(siteHome(fake, 'uz').banners.map((banner) => banner.title)).toEqual(['Uchinchi', 'Birinchi', 'Ikkinchi']),
    );
    expect(await screen.findByText('Tartib saqlandi')).toBeInTheDocument();

    // Pastga: Birinchi qatorning pastki yarmi — uning ortiga (chiziq Ikkinchi ustida)
    pointer(screen.getByRole('button', { name: /^Tartibni oʻzgartirish: Uchinchi/ }), 'pointerdown', ROW_TOP + 50);
    pointer(window, 'pointermove', ROW_TOP + ROW_HEIGHT + 70);
    expect(rowOf('Ikkinchi')).toHaveClass('adm-bnr-row--drop-before');
    pointer(window, 'pointerup', ROW_TOP + ROW_HEIGHT + 70);
    expect(rowTitles()).toEqual(['Birinchi', 'Uchinchi', 'Ikkinchi']);
    await waitFor(() =>
      expect(lastCall(fake, 'PUT /admin/banners/order')).toBe('PUT /admin/banners/order {"ids":[1,3,2]}'),
    );
  });

  it('TC3: Esc — sudrash bekor; joyidan siljimasa — so‘rov yo‘q', async () => {
    const { fake, user } = setup('/banners', { rows: [makeRow(1, { position: 0 }), makeRow(2, { position: 1 })] });
    await openList();
    mockRowRects();
    const handle = screen.getByRole('button', { name: /^Tartibni oʻzgartirish: Banner 2/ });
    pointer(handle, 'pointerdown', ROW_TOP + 150);
    pointer(window, 'pointermove', ROW_TOP + 10);
    await user.keyboard('{Escape}');
    pointer(window, 'pointerup', ROW_TOP + 10);
    pointer(handle, 'pointerdown', ROW_TOP + 150);
    pointer(window, 'pointermove', ROW_TOP + 160);
    pointer(window, 'pointerup', ROW_TOP + 160);
    expect(rowTitles()).toEqual(['Banner 1', 'Banner 2']);
    expect(fake.calls.filter((call) => call.startsWith('PUT'))).toEqual([]);
  });

  it('TC3: klaviatura bilan (↑ ↓) — fokus tutqichda qoladi; xato bo‘lsa tartib qaytadi', async () => {
    const rows = [makeRow(1, { titleUz: 'Birinchi', position: 0 }), makeRow(2, { titleUz: 'Ikkinchi', position: 1 })];
    const { fake, user } = setup('/banners', { rows });
    await openList();
    const handle = screen.getByRole('button', { name: /^Tartibni oʻzgartirish: Birinchi/ });
    handle.focus();
    await user.keyboard('{ArrowDown}');
    expect(rowTitles()).toEqual(['Ikkinchi', 'Birinchi']);
    expect(screen.getByRole('button', { name: /^Tartibni oʻzgartirish: Birinchi/ })).toHaveFocus();
    expect(screen.getByText(/«Birinchi» — 2-oʻrin, jami 2 ta/)).toBeInTheDocument();
    await waitFor(() => expect(lastCall(fake, 'PUT')).toBe('PUT /admin/banners/order {"ids":[2,1]}'));
    await waitFor(() => expect(siteHome(fake, 'uz').banners.map((banner) => banner.id)).toEqual([2, 1]));

    fake.failNext = {
      match: (method) => method === 'PUT',
      response: () => apiError(500, 'INTERNAL_ERROR', 'Kutilmagan xato'),
    };
    await user.keyboard('{ArrowUp}');
    expect(await screen.findByText('Tartib saqlanmadi: Kutilmagan xato')).toBeInTheDocument();
    await waitFor(() => expect(rowTitles()).toEqual(['Ikkinchi', 'Birinchi']));
    expect(siteHome(fake, 'uz').banners.map((banner) => banner.id)).toEqual([2, 1]);
  });

  it('TC3: saqlash davomida yana siljitilsa — navbat: oxirgi tartib yuboriladi, ro‘yxat orqaga sakramaydi', async () => {
    const rows = [
      makeRow(1, { titleUz: 'Birinchi', position: 0 }),
      makeRow(2, { titleUz: 'Ikkinchi', position: 1 }),
      makeRow(3, { titleUz: 'Uchinchi', position: 2 }),
    ];
    const { fake, user } = setup('/banners', { rows });
    await openList();
    const first = deferred();
    fake.hold = { match: (method) => method === 'PUT', wait: first.promise };
    screen.getByRole('button', { name: /^Tartibni oʻzgartirish: Birinchi/ }).focus();
    await user.keyboard('{ArrowDown}');
    await waitFor(() => expect(lastCall(fake, 'PUT')).toBe('PUT /admin/banners/order {"ids":[2,1,3]}'));

    // Birinchi so'rov javobsiz — yana uch marta siljitiladi
    await user.keyboard('{ArrowDown}{ArrowUp}{ArrowDown}');
    expect(rowTitles()).toEqual(['Ikkinchi', 'Uchinchi', 'Birinchi']);
    const second = deferred();
    fake.hold = { match: (method) => method === 'PUT', wait: second.promise };
    await act(async () => first.resolve());
    await waitFor(() => expect(fake.calls.filter((call) => call.startsWith('PUT'))).toHaveLength(2));
    expect(lastCall(fake, 'PUT')).toBe('PUT /admin/banners/order {"ids":[2,3,1]}');
    // Birinchi javob (eski tartib) ekranga qo'yilmaydi
    expect(rowTitles()).toEqual(['Ikkinchi', 'Uchinchi', 'Birinchi']);
    expect(screen.queryByText('Tartib saqlandi')).not.toBeInTheDocument();

    await act(async () => second.resolve());
    expect(await screen.findByText('Tartib saqlandi')).toBeInTheDocument();
    expect(rowTitles()).toEqual(['Ikkinchi', 'Uchinchi', 'Birinchi']);
    expect(fake.calls.filter((call) => call.startsWith('PUT'))).toHaveLength(2);
    expect(siteHome(fake, 'uz').banners.map((banner) => banner.id)).toEqual([2, 3, 1]);
  });

  it('TC3: boshqa oynada banner qo‘shilgan bo‘lsa — tushunarli xabar va ro‘yxat yangilanadi', async () => {
    const rows = [makeRow(1, { titleUz: 'Birinchi', position: 0 }), makeRow(2, { titleUz: 'Ikkinchi', position: 1 })];
    const { fake, user } = setup('/banners', { rows });
    await openList();
    // Boshqa oyna: yangi banner (bu sahifa hali bilmaydi)
    fake.rows.push(makeRow(3, { titleUz: 'Boshqa oynadan', position: 2, desktopImageId: 101, mobileImageId: null }));
    screen.getByRole('button', { name: /^Tartibni oʻzgartirish: Birinchi/ }).focus();
    await user.keyboard('{ArrowDown}');
    expect(
      await screen.findByText(
        'Tartib saqlanmadi: roʻyxat boshqa oynada oʻzgargan. Yangilandi — tartibni qayta oʻzgartiring',
      ),
    ).toBeInTheDocument();
    await waitFor(() => expect(rowTitles()).toEqual(['Birinchi', 'Ikkinchi', 'Boshqa oynadan']));
    expect(siteHome(fake, 'uz').banners.map((banner) => banner.id)).toEqual([1, 2, 3]);
  });

  it('TC3: ↑ ↓ tugmalari — bir bosishda bir joy, fokus tugmada; chetda — qarama-qarshisiga; aytiladi', async () => {
    const rows = [
      makeRow(1, { titleUz: 'Birinchi', position: 0 }),
      makeRow(2, { titleUz: 'Ikkinchi', position: 1 }),
      makeRow(3, { titleUz: 'Uchinchi', position: 2 }),
    ];
    const { fake, user } = setup('/banners', { rows });
    await openList();
    const step = (title: string, direction: 'Yuqoriga' | 'Pastga') =>
      within(rowOf(title)).getByRole('button', { name: `${direction}: ${title}` });
    expect(step('Birinchi', 'Yuqoriga')).toBeDisabled();
    expect(step('Uchinchi', 'Pastga')).toBeDisabled();
    expect(
      screen.getByText(/«Yuqoriga» \/ «Pastga» tugmalari, tutqichni sudrash.*Tartib darhol saqlanadi/),
    ).toBeInTheDocument();

    step('Birinchi', 'Pastga').focus();
    await user.keyboard('{Enter}');
    expect(rowTitles()).toEqual(['Ikkinchi', 'Birinchi', 'Uchinchi']);
    expect(step('Birinchi', 'Pastga')).toHaveFocus();
    expect(screen.getByText(/«Birinchi» — 2-oʻrin, jami 3 ta/)).toBeInTheDocument();
    await waitFor(() => expect(lastCall(fake, 'PUT')).toBe('PUT /admin/banners/order {"ids":[2,1,3]}'));
    expect(await screen.findByText('Tartib saqlandi')).toBeInTheDocument();

    // Oxiriga yetdi — «Pastga» o'chadi, fokus «Yuqoriga» ga
    await user.click(step('Birinchi', 'Pastga'));
    expect(rowTitles()).toEqual(['Ikkinchi', 'Uchinchi', 'Birinchi']);
    expect(step('Birinchi', 'Pastga')).toBeDisabled();
    expect(step('Birinchi', 'Yuqoriga')).toHaveFocus();
    await waitFor(() => expect(lastCall(fake, 'PUT')).toBe('PUT /admin/banners/order {"ids":[2,3,1]}'));
    await waitFor(() => expect(siteHome(fake, 'uz').banners.map((banner) => banner.id)).toEqual([2, 3, 1]));
  });

  it('TC3: ↑ ↓ sichqoncha yoki barmoq bilan — sahifa qator bilan suriladi; klaviaturada — surilmaydi', async () => {
    const rows = [
      makeRow(1, { titleUz: 'Birinchi', position: 0 }),
      makeRow(2, { titleUz: 'Ikkinchi', position: 1 }),
      makeRow(3, { titleUz: 'Uchinchi', position: 2 }),
    ];
    const { fake } = setup('/banners', { rows });
    await openList();
    mockRowRects();
    const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => undefined);
    const step = (title: string, direction: 'Yuqoriga' | 'Pastga') =>
      within(rowOf(title)).getByRole('button', { name: `${direction}: ${title}` });

    // Bosish (detail 1): qator 100 px pastga tushdi — sahifa ham, barmoq ostida yana o'sha qator
    fireEvent.click(step('Birinchi', 'Pastga'), { detail: 1 });
    expect(rowTitles()).toEqual(['Ikkinchi', 'Birinchi', 'Uchinchi']);
    expect(scrollBy).toHaveBeenCalledWith({ top: ROW_HEIGHT, behavior: 'instant' });

    // Klaviatura (detail 0): fokus qator bilan ketadi, sahifa o'zi surilmaydi
    scrollBy.mockClear();
    fireEvent.click(step('Birinchi', 'Pastga'), { detail: 0 });
    expect(rowTitles()).toEqual(['Ikkinchi', 'Uchinchi', 'Birinchi']);
    expect(scrollBy).not.toHaveBeenCalled();
    // Navbatdagi oxirgi tartib saqlanadi (javoblar test ichida kutiladi)
    await waitFor(() => expect(lastCall(fake, 'PUT')).toBe('PUT /admin/banners/order {"ids":[2,3,1]}'));
    expect(await screen.findByText('Tartib saqlandi')).toBeInTheDocument();
  });

  it('TC4: bloklar ↑ ↓ tugmalari bilan → «Saqlash» → bosh sahifada', async () => {
    const { fake, user } = setup();
    const card = await screen.findByRole('region', { name: 'Bosh sahifa bloklari' }, FIRST_LOAD);
    await within(card).findByRole('list', { name: 'Bosh sahifa bloklari tartibi' });
    const step = (name: string, direction: 'Yuqoriga' | 'Pastga') =>
      within(card).getByRole('button', { name: `${direction}: ${name}` });
    expect(step('Slayder (bannerlar)', 'Yuqoriga')).toBeDisabled();
    expect(step('Xit mahsulotlar', 'Pastga')).toBeDisabled();
    await user.click(step('Kategoriyalar', 'Yuqoriga'));
    await user.click(step('Kategoriyalar', 'Yuqoriga'));
    expect(step('Kategoriyalar', 'Yuqoriga')).toBeDisabled();
    expect(step('Kategoriyalar', 'Pastga')).toHaveFocus();
    expect(within(card).getByText(/«Kategoriyalar» — 1-oʻrin, jami 5 ta/)).toBeInTheDocument();
    await user.click(within(card).getByRole('button', { name: 'Saqlash' }));
    await waitFor(() =>
      expect(siteHome(fake, 'uz').blocks.map((block) => block.type)).toEqual([
        'CATEGORIES',
        'BANNERS',
        'PROMOTIONS',
        'NEW_PRODUCTS',
        'HIT_PRODUCTS',
      ]),
    );
  });

  it('TC4: bloklar tartibini almashtirish va yashirish → bosh sahifada', async () => {
    const { fake, user } = setup();
    const card = await screen.findByRole('region', { name: 'Bosh sahifa bloklari' }, FIRST_LOAD);
    const list = await within(card).findByRole('list', { name: 'Bosh sahifa bloklari tartibi' });
    const names = () =>
      Array.from(list.querySelectorAll('.adm-bnr-block__name')).map((node) => node.firstChild?.textContent);
    expect(names()).toEqual([
      'Slayder (bannerlar)',
      'Aksiyalar',
      'Kategoriyalar',
      'Yangi mahsulotlar',
      'Xit mahsulotlar',
    ]);
    expect(within(card).getByRole('button', { name: 'Saqlash' })).toBeDisabled();

    // Kategoriyalar eng tepaga (klaviatura), Xit mahsulotlar sudrab ikkinchi o'ringa
    within(card)
      .getByRole('button', { name: /^Tartibni oʻzgartirish: Kategoriyalar/ })
      .focus();
    await user.keyboard('{Home}');
    mockRowRects();
    pointer(
      within(card).getByRole('button', { name: /^Tartibni oʻzgartirish: Xit mahsulotlar/ }),
      'pointerdown',
      ROW_TOP + 450,
    );
    pointer(window, 'pointermove', ROW_TOP + 120);
    pointer(window, 'pointerup', ROW_TOP + 120);
    expect(names()).toEqual([
      'Kategoriyalar',
      'Xit mahsulotlar',
      'Slayder (bannerlar)',
      'Aksiyalar',
      'Yangi mahsulotlar',
    ]);
    await user.click(within(card).getByRole('switch', { name: 'Saytda koʻrsatish: Yangi mahsulotlar' }));
    await user.click(within(card).getByRole('button', { name: 'Sarlavha: Xit mahsulotlar', expanded: false }));
    await user.type(within(card).getByLabelText('Sarlavha (UZ)'), 'Ommabop');

    // Saqlanmagan bloklar bilan boshqa sahifaga o'tishda so'raladi
    await user.click(screen.getAllByRole('link', { name: 'Dashboard' })[0]!);
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Qolish' }));

    await user.click(within(card).getByRole('button', { name: 'Saqlash' }));
    await waitFor(() =>
      expect(bodyOf(lastCall(fake, 'PUT /admin/home-blocks'))).toEqual({
        blocks: [
          { type: 'CATEGORIES', isVisible: true, titleUz: null, titleRu: null },
          { type: 'HIT_PRODUCTS', isVisible: true, titleUz: 'Ommabop', titleRu: null },
          { type: 'BANNERS', isVisible: true, titleUz: null, titleRu: null },
          { type: 'PROMOTIONS', isVisible: true, titleUz: null, titleRu: null },
          { type: 'NEW_PRODUCTS', isVisible: false, titleUz: null, titleRu: null },
        ],
      }),
    );
    expect(siteHome(fake, 'uz').blocks).toEqual([
      { type: 'CATEGORIES', title: null },
      { type: 'HIT_PRODUCTS', title: 'Ommabop' },
      { type: 'BANNERS', title: null },
      { type: 'PROMOTIONS', title: null },
    ]);
    // Ruscha sarlavha yo'q — rus saytida o'zbekchasi
    expect(siteHome(fake, 'ru').blocks[1]).toEqual({ type: 'HIT_PRODUCTS', title: 'Ommabop' });
    await waitFor(() => expect(within(card).getByRole('button', { name: 'Saqlash' })).toBeDisabled());
  });

  it('TC5: fon rangi va tugma matni → saytda; kontrast yetarli', async () => {
    const { fake, user } = setup('/banners?id=1');
    const form = await panel();
    expect(within(form).getByRole('radio', { name: 'Toʻq yashil' })).toBeChecked();
    await user.click(within(form).getByRole('radio', { name: 'Qum rang' }));
    const preview = within(form).getByRole('img', { name: /^Banner koʻrinishi \(UZ\)/ });
    // Och fon — sarlavha to'q, tugma brend rangida oq matn bilan (saytdagidek)
    expect(preview.style.getPropertyValue('--bnr-bg')).toBe('#EDE7DF');
    expect(preview.style.getPropertyValue('--bnr-ink')).toBe('#16181D');
    expect(preview.style.getPropertyValue('--bnr-btn-bg')).toBe('#1F3A2E');
    expect(
      within(form).getByText(/^Kontrast yetarli: sarlavha 1\d,\d:1, tugma 1\d,\d:1 \(och fon — matn toʻq\)$/),
    ).toBeInTheDocument();

    const button = within(form).getByLabelText(/^Tugma matni \(UZ\)/);
    await user.clear(button);
    await user.type(button, 'Sotib olish');
    expect(within(preview).getByText('Sotib olish')).toBeInTheDocument();
    await user.click(within(form).getByRole('button', { name: 'Saqlash' }));
    await waitFor(() =>
      expect(bodyOf(lastCall(fake, 'PATCH /admin/banners/1'))).toEqual({
        buttonTextUz: 'Sotib olish',
        backgroundColor: '#EDE7DF',
      }),
    );
    expect(siteHome(fake, 'uz').banners[0]).toMatchObject({ buttonText: 'Sotib olish', backgroundColor: '#EDE7DF' });
  });

  it('TC5: boshqa rang — kod bilan; noto‘g‘ri kod — xato, so‘rov ketmaydi', async () => {
    const { fake, user } = setup('/banners?id=1');
    const form = await panel();
    const code = within(form).getByLabelText('Rang kodi (#RRGGBB)');
    await user.clear(code);
    await user.type(code, '#12');
    await user.click(within(form).getByRole('button', { name: 'Saqlash' }));
    await expectMessage(form, 'Rang #RRGGBB koʻrinishida, masalan #1F3A2E');
    expect(lastCall(fake, 'PATCH')).toBeUndefined();
    await user.type(code, '3456');
    expect(within(form).getByText(/^Kontrast yetarli: sarlavha \d+,\d:1/)).toBeInTheDocument();
    await user.click(within(form).getByRole('button', { name: 'Saqlash' }));
    await waitFor(() => expect(lastCall(fake, 'PATCH')).toBe('PATCH /admin/banners/1 {"backgroundColor":"#123456"}'));
  });

  it('TC6: e’lon satrini o‘chirish → saytda joyi yopiladi', async () => {
    const { fake, user } = setup();
    const card = await screen.findByRole('region', { name: 'Yuqori eʼlon satri' }, FIRST_LOAD);
    expect(await within(card).findByRole('img', { name: 'Eʼlon satri (UZ): Kuzgi aksiya: −20%' })).toBeInTheDocument();
    expect(siteAnnouncement(fake, 'uz')).toEqual({ text: 'Kuzgi aksiya: −20%', path: '/promotions' });

    await user.click(within(card).getByRole('switch'));
    expect(
      within(card).getByText('Eʼlon satri oʻchirilgan — saytda joyi yopiladi, sarlavha tepadan boshlanadi'),
    ).toBeInTheDocument();
    await user.click(within(card).getByRole('button', { name: 'Saqlash' }));
    await waitFor(() =>
      expect(lastCall(fake, 'PATCH /admin/settings/announcement')).toBe(
        'PATCH /admin/settings/announcement {"enabled":false}',
      ),
    );
    expect(await screen.findByText('Eʼlon satri oʻchirildi. Saytda 1 daqiqa ichida yopiladi')).toBeInTheDocument();
    expect(siteAnnouncement(fake, 'uz')).toBeNull();
    expect(siteAnnouncement(fake, 'ru')).toBeNull();

    // O'chirilgan satrda faqat havola o'zgarsa — «oʻchirildi» demaydi
    const path = within(card).getByLabelText(/^Havola/);
    await user.clear(path);
    await user.type(path, '/catalog');
    await user.click(within(card).getByRole('button', { name: 'Saqlash' }));
    expect(await screen.findByText('Eʼlon satri saqlandi. U oʻchirilgan — saytda koʻrinmaydi')).toBeInTheDocument();
    expect(lastCall(fake, 'PATCH /admin/settings/announcement')).toBe(
      'PATCH /admin/settings/announcement {"path":"/catalog"}',
    );

    // «Bekor qilish» o'zi yo'qoladi — fokus karta sarlavhasiga, <body> ga emas
    await user.type(path, '/x');
    await user.click(within(card).getByRole('button', { name: 'Bekor qilish' }));
    expect(path).toHaveValue('/catalog');
    expect(within(card).getByRole('heading', { name: 'Yuqori eʼlon satri' })).toHaveFocus();
  });

  it('slayder bloki yashirin — bannerlar saytda chiqmasligi aytiladi (sahifada, panelda va xabarda)', async () => {
    const blocks = (['BANNERS', 'PROMOTIONS', 'CATEGORIES', 'NEW_PRODUCTS', 'HIT_PRODUCTS'] as const).map((type) => ({
      type,
      isVisible: type !== 'BANNERS',
      titleUz: null,
      titleRu: null,
    }));
    const { fake, user } = setup('/banners?id=1', { blocks });
    const form = await panel();
    expect(
      await screen.findByText(
        'Slayder bloki bosh sahifada yashirin — bannerlar saytda chiqmaydi. Uni pastdagi «Bosh sahifa bloklari»da yoqing',
      ),
    ).toBeInTheDocument();
    expect(
      await within(form).findByText(/^Slayder bloki bosh sahifada yashirin — banner saytda chiqmaydi/),
    ).toBeInTheDocument();
    await user.type(within(form).getByLabelText('Sarlavha (UZ)'), '!');
    await user.click(within(form).getByRole('button', { name: 'Saqlash' }));
    expect(await screen.findByText('Banner saqlandi. Slayder bloki yashirin — saytda chiqmaydi')).toBeInTheDocument();
    expect(siteHome(fake, 'uz').blocks.map((block) => block.type)).not.toContain('BANNERS');
  });

  it('rasm: yuklashni bekor qilish va olib tashlash — holat aytiladi, fokus yo‘qolmaydi', async () => {
    const { fake, user } = setup('/banners?new=1');
    const form = await panel();
    const held = deferred();
    fake.hold = { match: (method, path) => method === 'POST' && path === '/admin/media', wait: held.promise };
    // Klaviatura: «Mobil rasm yuklash» → fayl tanlanadi (user.upload fokusni yashirin inputga qaytaradi — brauzerda
    // fokus tugmada qoladi, shuning uchun bu yerda change to'g'ridan-to'g'ri)
    // Tugma nomi — ko'rinadigan matn (Form.Item yorlig'i «Mobil» emas)
    const drop = () => within(form).getByRole('button', { name: 'Mobil rasm yuklash' });
    const pickFile = (name: string) =>
      fireEvent.change(screen.getByTestId('mobile-file'), {
        target: { files: [new File(['rasm'], name, { type: 'image/jpeg' })] },
      });
    drop().focus();
    pickFile('sekin.jpg');
    expect(await within(form).findByText('«sekin.jpg» yuklanmoqda…', { selector: 'span' })).toBeInTheDocument();
    const cancel = within(form).getByRole('button', { name: 'Bekor qilish' });
    await waitFor(() => expect(cancel).toHaveFocus());
    await user.keyboard('{Enter}');
    expect(within(form).getByText('Yuklash bekor qilindi')).toHaveAttribute('role', 'status');
    expect(drop()).toHaveFocus();
    await act(async () => held.resolve());
    expect(within(form).queryByRole('img', { name: 'Mobil rasm' })).not.toBeInTheDocument();

    fake.nextUpload = { width: 750, height: 560 };
    pickFile('mobil.jpg');
    expect(await within(form).findByRole('img', { name: 'Mobil rasm' })).toBeInTheDocument();
    expect(within(form).getByText('Mobil rasm yuklandi')).toHaveAttribute('role', 'status');
    within(form).getByRole('button', { name: 'Olib tashlash' }).focus();
    await user.keyboard('{Enter}');
    expect(within(form).getByText('Mobil rasm olib tashlandi')).toHaveAttribute('role', 'status');
    expect(drop()).toHaveFocus();
  });

  it('e’lon satri: matn uz/ru va havola; yoqilganda matnsiz bo‘lmaydi', async () => {
    const { fake, user } = setup('/banners', {
      announcement: { enabled: false, textUz: null, textRu: null, path: null },
    });
    const card = await screen.findByRole('region', { name: 'Yuqori eʼlon satri' }, FIRST_LOAD);
    await user.click(await within(card).findByRole('switch'));
    await user.click(within(card).getByRole('button', { name: 'Saqlash' }));
    await expectMessage(card, 'Eʼlon matnini kiriting');
    expect(lastCall(fake, 'PATCH')).toBeUndefined();

    await user.type(within(card).getByLabelText(/Eʼlon matni \(UZ\)/), 'Qora juma: −25%');
    await user.type(within(card).getByLabelText(/^Havola/), 'javascript:alert(1)');
    await user.click(within(card).getByRole('button', { name: 'Saqlash' }));
    await expectMessage(
      card,
      'Havola https:// yoki / bilan boshlanishi kerak (masalan, /promotions yoki https://t.me/tarvuz_market)',
    );
    expect(lastCall(fake, 'PATCH')).toBeUndefined();

    await user.clear(within(card).getByLabelText(/^Havola/));
    await user.type(within(card).getByLabelText(/^Havola/), 'https://t.me/nafis_uz');
    await user.click(within(card).getByRole('button', { name: 'Saqlash' }));
    await waitFor(() =>
      expect(bodyOf(lastCall(fake, 'PATCH /admin/settings/announcement'))).toEqual({
        enabled: true,
        textUz: 'Qora juma: −25%',
        path: 'https://t.me/nafis_uz',
      }),
    );
    expect(siteAnnouncement(fake, 'uz')).toEqual({ text: 'Qora juma: −25%', path: 'https://t.me/nafis_uz' });
  });

  it('S: telefonda (390 px) bannerni ochish, rasm yuklash va saqlash', async () => {
    setViewportWidth(390);
    setCoarsePointer(true);
    const { fake, user, location } = setup();
    await openList();
    expect(screen.queryByRole('region', { name: /^Tahrirlash/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Tahrirlash: Qora juma: −25%' }));
    const form = await panel();
    expect(location()).toBe('/banners?id=2');
    // Alohida ko'rinish: h1, «Orqaga», ro'yxat yo'q, pastda «Saqlash» paneli
    expect(within(form).getByRole('heading', { level: 1, name: 'Tahrirlash · Qora juma: −25%' })).toHaveFocus();
    expect(screen.queryByRole('list', { name: 'Slayder bannerlari, saytdagi tartibda' })).not.toBeInTheDocument();
    expect(form.querySelector('.adm-bnr-actionbar')).not.toBeNull();
    // Telefonda sana — brauzerning o'z tanlagichi
    expect(within(form).getByLabelText(/^Boshlanishi/)).toHaveAttribute('type', 'datetime-local');
    fireEvent.change(within(form).getByLabelText(/^Boshlanishi/), { target: { value: '2020-01-01T00:00' } });
    expect(within(form).getByText('1-yanvar 2020, 00:00 · Toshkent')).toBeInTheDocument();

    fake.nextUpload = { width: 750, height: 560 };
    await upload(user, 'mobile', 'telefon.jpg');
    await user.click(within(form).getByRole('button', { name: 'Saqlash' }));
    await waitFor(() =>
      expect(bodyOf(lastCall(fake, 'PATCH /admin/banners/2'))).toEqual({
        mobileImageId: 901,
        startsAt: '2020-01-01T00:00',
      }),
    );
    expect(siteHome(fake, 'uz').banners.find((banner) => banner.id === 2)).toMatchObject({ mobileImageId: 901 });

    await user.click(within(form).getByRole('button', { name: 'Orqaga, bannerlar roʻyxatiga' }));
    await openList();
    expect(location()).toBe('/banners');
    await waitFor(() => expect(screen.getByRole('link', { name: 'Tahrirlash: Qora juma: −25%' })).toHaveFocus());
  });

  it('S: telefonda eʼlon satri va bloklardagi saqlanmagan o‘zgarish banner ochib qaytganda yo‘qolmaydi', async () => {
    setViewportWidth(390);
    setCoarsePointer(true);
    const { user } = setup();
    const card = await screen.findByRole('region', { name: 'Yuqori eʼlon satri' }, FIRST_LOAD);
    const text = await within(card).findByLabelText(/^Eʼlon matni \(UZ\)/);
    await user.clear(text);
    await user.type(text, 'Yangi eʼlon');
    const blocks = await screen.findByRole('region', { name: 'Bosh sahifa bloklari' });
    await user.click(await within(blocks).findByRole('switch', { name: 'Saytda koʻrsatish: Aksiyalar' }));

    await user.click(screen.getByRole('link', { name: 'Tahrirlash: Qora juma: −25%' }));
    await panel();
    expect(screen.queryByRole('region', { name: 'Yuqori eʼlon satri' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Orqaga, bannerlar roʻyxatiga' }));

    const back = await screen.findByRole('region', { name: 'Yuqori eʼlon satri' });
    expect(within(back).getByLabelText(/^Eʼlon matni \(UZ\)/)).toHaveValue('Yangi eʼlon');
    expect(
      within(screen.getByRole('region', { name: 'Bosh sahifa bloklari' })).getByRole('switch', {
        name: 'Saytda koʻrsatish: Aksiyalar',
      }),
    ).not.toBeChecked();
  });

  it('C: noto‘g‘ri havola → xabar (formada va serverdan)', async () => {
    const { fake, user } = setup('/banners?id=1');
    const form = await panel();
    await pickOption(user, 'Qayerga olib boradi', 'Boshqa havola');
    const link = await within(form).findByLabelText('Havola');
    await user.type(link, 'http://nafis.uz');
    await user.click(within(form).getByRole('button', { name: 'Saqlash' }));
    await expectMessage(form, 'Havola https:// bilan boshlanishi kerak (http:// xavfsiz emas)');
    await user.clear(link);
    await user.type(link, '//evil.uz');
    await expectMessage(
      form,
      'Havola https:// yoki / bilan boshlanishi kerak (masalan, /promotions yoki https://t.me/tarvuz_market)',
    );
    // Manzil satridan nusxa: sayt tilni o'zi qo'shadi (/uz/uz/… — 404)
    await user.clear(link);
    await user.type(link, 'https:/t.me/nafis_uz');
    await expectMessage(
      form,
      'Havola https:// yoki / bilan boshlanishi kerak (masalan, /promotions yoki https://t.me/tarvuz_market)',
    );
    await user.clear(link);
    await user.type(link, '/uz/catalog/kiyim');
    await expectMessage(form, 'Havolani tilsiz yozing — sayt tilni oʻzi qoʻshadi: /catalog/kiyim');
    await user.click(within(form).getByRole('button', { name: 'Saqlash' }));
    expect(lastCall(fake, 'PATCH')).toBeUndefined();

    // Server rad etsa — xato o'sha maydon ostida
    await user.clear(link);
    await user.type(link, '/aksiya');
    fake.failNext = {
      match: (method) => method === 'PATCH',
      response: () =>
        apiError(400, 'VALIDATION_ERROR', "Ma'lumotlar noto'g'ri", [{ field: 'url', message: 'Bunday sahifa yoʻq' }]),
    };
    await user.click(within(form).getByRole('button', { name: 'Saqlash' }));
    await expectMessage(form, 'Bunday sahifa yoʻq');
  });

  it('C: noto‘g‘ri o‘lchamdagi rasm → ogohlantirish va qirqish ko‘rinishi', async () => {
    const { fake, user } = setup('/banners?new=1');
    const form = await panel();
    fake.nextUpload = { width: 800, height: 800 };
    await upload(user, 'desktop', 'kvadrat.jpg');
    expect(
      within(form).getByText(
        'Rasm 800×800 — tavsiya 1440×560: kichik (xira koʻrinadi) va nisbati boshqa — saytda chetlari qirqiladi',
      ),
    ).toBeInTheDocument();
    // Saytda faqat o'rtadagi qism (596×420 kartochka): tepa va past qirqiladi
    const frame = screen.getByTestId('desktop-crop');
    expect(frame.style.left).toBe('0%');
    expect(frame.style.width).toBe('100%');
    expect(parseFloat(frame.style.top)).toBeCloseTo(14.765, 2);
    expect(parseFloat(frame.style.height)).toBeCloseTo(70.47, 2);
    // Eng tor (900 px) ekrandagi kartochka 406×420 — kvadratdan chap-o'ng ham qirqiladi
    const safe = screen.getByTestId('desktop-crop-safe');
    expect(safe.style.top).toBe('0%');
    expect(safe.style.height).toBe('100%');
    expect(parseFloat(safe.style.width)).toBeCloseTo((406 / 420) * 100, 2);
    expect(parseFloat(safe.style.left)).toBeCloseTo(((1 - 406 / 420) / 2) * 100, 2);
    expect(
      within(form).getByText('Ramka ichi — saytda koʻrinadigan qism, uzuq chiziq ichi — eng tor ekranda ham'),
    ).toBeInTheDocument();
    // Yuklash tugadi — aytiladi, fokus yo'qolgan tugma o'rniga «almashtirish» ga
    expect(within(form).getByText('Desktop rasm yuklandi')).toHaveAttribute('role', 'status');
    expect(within(form).getByRole('button', { name: 'Desktop rasmni almashtirish' })).toHaveFocus();

    // To'g'ri o'lcham — ogohlantirish yo'qoladi
    fake.nextUpload = { width: 1440, height: 560 };
    await user.upload(screen.getByTestId('desktop-file'), new File(['x'], 'togri.jpg', { type: 'image/jpeg' }));
    await waitFor(() => expect(within(form).queryByText(/tavsiya 1440×560/)).not.toBeInTheDocument());
    expect(parseFloat(screen.getByTestId('desktop-crop').style.width)).toBeCloseTo(55.18, 1);

    // Rasm emas yoki juda katta — yuklanmaydi
    fireEvent.change(screen.getByTestId('desktop-file'), {
      target: { files: [new File(['x'.repeat(10)], 'hujjat.pdf', { type: 'application/pdf' })] },
    });
    expect(
      await within(form).findByText('Bu fayl turi qabul qilinmaydi. Rasm: JPG, PNG, WebP, AVIF yoki SVG'),
    ).toBeInTheDocument();
    expect(fake.calls.filter((call) => call.startsWith('POST /admin/media'))).toHaveLength(2);
  });

  it('C: hamma banner o‘chsa → bosh sahifa buzilmaydi (slayder chiqmaydi, bloklar joyida)', async () => {
    const { fake, user } = setup('/banners?id=1');
    const form = await panel();
    await user.click(within(form).getByRole('switch', { name: 'Saytda yoqilgan' }));
    expect(within(form).getByText('Oʻchirilgan — saytda koʻrinmaydi')).toBeInTheDocument();
    await user.click(within(form).getByRole('button', { name: 'Saqlash' }));
    await waitFor(() => expect(lastCall(fake, 'PATCH')).toBe('PATCH /admin/banners/1 {"isActive":false}'));
    expect(await screen.findByText('Banner saqlandi. Oʻchirilgan — saytda koʻrinmaydi')).toBeInTheDocument();

    const notice = 'Hozir saytda faol banner yoʻq — slayder chiqmaydi, bosh sahifa keyingi blokdan boshlanadi';
    expect(await screen.findByText(notice)).toBeInTheDocument();
    expect(
      await screen.findByText(
        'Hozir faol banner yoʻq — slayder saytda chiqmaydi, bosh sahifa keyingi blokdan boshlanadi',
      ),
    ).toBeInTheDocument();
    expect(siteHome(fake, 'uz')).toEqual({
      banners: [],
      blocks: [
        { type: 'BANNERS', title: null },
        { type: 'PROMOTIONS', title: null },
        { type: 'CATEGORIES', title: null },
        { type: 'NEW_PRODUCTS', title: null },
        { type: 'HIT_PRODUCTS', title: null },
      ],
    });
  });

  it('C: banner umuman yo‘q — bo‘sh holat va birinchi bannerni qo‘shish', async () => {
    const { user, location } = setup('/banners', { rows: [] });
    expect(await screen.findByText(/^Hali banner yoʻq/, {}, FIRST_LOAD)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Birinchi bannerni qoʻshish$/ }));
    expect(location()).toBe('/banners?new=1');
    expect(await panel()).toBeInTheDocument();
  });

  it('C: ruscha matnsiz → o‘zbekchasi va ogohlantirish', async () => {
    const { fake, user } = setup('/banners?id=1');
    const form = await panel();
    await user.clear(within(form).getByLabelText(/^Sarlavha \(RU\)/));
    await user.clear(within(form).getByLabelText(/^Tugma matni \(RU\)/));
    expect(
      within(form).getByText('Ruscha sarlavha va tugma matni yoʻq — rus tilidagi saytda oʻzbekchasi chiqadi'),
    ).toBeInTheDocument();
    await user.click(within(form).getByRole('radio', { name: 'RU' }).closest('label')!);
    const preview = within(form).getByRole('img', { name: /^Banner koʻrinishi \(RU\)/ });
    expect(preview).toHaveTextContent('Tanlangan mahsulotlarga −30% gacha');
    expect(preview).toHaveTextContent('Aksiyani koʻrish');
    expect(
      within(form).getByText('Ruscha sarlavha va tugma matni oʻrnida oʻzbekchasi koʻrsatilgan'),
    ).toBeInTheDocument();

    await user.click(within(form).getByRole('button', { name: 'Saqlash' }));
    await waitFor(() =>
      expect(bodyOf(lastCall(fake, 'PATCH /admin/banners/1'))).toEqual({ titleRu: null, buttonTextRu: null }),
    );
    expect(siteHome(fake, 'ru').banners[0]).toMatchObject({
      title: 'Tanlangan mahsulotlarga −30% gacha',
      buttonText: 'Aksiyani koʻrish',
    });
    await waitFor(() =>
      expect(
        within(rowOf('Tanlangan mahsulotlarga −30% gacha')).getByText(
          "Ruscha sarlavha yo'q — rus tilidagi saytda o'zbekcha chiqadi",
        ),
      ).toBeInTheDocument(),
    );
  });

  it('C: e’lon satri ruschasiz → o‘zbekchasi va ogohlantirish', async () => {
    const { fake, user } = setup();
    const card = await screen.findByRole('region', { name: 'Yuqori eʼlon satri' }, FIRST_LOAD);
    await user.clear(await within(card).findByLabelText(/^Eʼlon matni \(RU\)/));
    expect(within(card).getByText('Ruscha matn yoʻq — rus tilidagi saytda oʻzbekchasi chiqadi')).toBeInTheDocument();
    await user.click(within(card).getByRole('radio', { name: 'RU' }).closest('label')!);
    expect(within(card).getByRole('img', { name: 'Eʼlon satri (RU): Kuzgi aksiya: −20%' })).toBeInTheDocument();
    await user.click(within(card).getByRole('button', { name: 'Saqlash' }));
    await waitFor(() => expect(lastCall(fake, 'PATCH')).toBe('PATCH /admin/settings/announcement {"textRu":null}'));
    expect(siteAnnouncement(fake, 'ru')).toEqual({ text: 'Kuzgi aksiya: −20%', path: '/promotions' });
  });

  it('saqlanmagan banner: boshqa bannerga o‘tishda so‘raladi; «Chiqish» — o‘zgarish yo‘qoladi', async () => {
    const { fake, user, location } = setup('/banners?id=1');
    const form = await panel();
    await user.type(within(form).getByLabelText('Sarlavha (UZ)'), '!');
    await user.click(screen.getByRole('link', { name: 'Tahrirlash: Qora juma: −25%' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Saqlanmagan oʻzgarishlar bor');
    await user.click(within(dialog).getByRole('button', { name: 'Qolish' }));
    expect(location()).toBe('/banners?id=1');
    await user.click(screen.getByRole('link', { name: 'Tahrirlash: Qora juma: −25%' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Chiqish' }));
    await waitFor(() => expect(location()).toBe('/banners?id=2'));
    expect(await screen.findByRole('region', { name: 'Tahrirlash · Qora juma: −25%' })).toBeInTheDocument();
    expect(fake.calls.filter((call) => call.startsWith('PATCH'))).toEqual([]);
  });

  it('ADM-08: /banners?promotion=2 — yangi banner shu aksiyaga bog‘langan', async () => {
    const { fake, user } = setup('/banners?promotion=2');
    const form = await panel();
    expect(await within(form).findByTitle('Qora juma · Rejalashtirilgan')).toBeInTheDocument();
    expect(
      within(form).getByText(
        'Aksiya holati: rejalashtirilgan — banner aksiya sahifasiga olib boradi, lekin unda chegirma yoʻq',
      ),
    ).toBeInTheDocument();
    await user.type(within(form).getByLabelText('Sarlavha (UZ)'), 'Qora juma keladi');
    await user.click(within(form).getByRole('button', { name: 'Banner qoʻshish' }));
    expect(await within(form).findByText('Desktop rasmni yuklang')).toBeInTheDocument();
    await upload(user, 'desktop', 'qj.jpg');
    await user.click(within(form).getByRole('button', { name: 'Banner qoʻshish' }));
    await waitFor(() =>
      expect(bodyOf(lastCall(fake, 'POST /admin/banners'))).toMatchObject({ targetType: 'PROMOTION', promotionId: 2 }),
    );
  });

  it('manzil: mahsulot qidiruv bilan; nashr etilmagan mahsulot — ogohlantirish', async () => {
    const { fake, user } = setup('/banners?id=1');
    const form = await panel();
    const preview = within(form).getByRole('img', { name: /^Banner koʻrinishi \(UZ\)/ });
    expect(preview).toHaveTextContent('Aksiyani koʻrish');
    await pickOption(user, 'Qayerga olib boradi', 'Mahsulot');
    const select = await within(form).findByRole('combobox', { name: 'Mahsulot' });
    fireEvent.mouseDown(select);
    await user.type(select, 'kurtka');
    await waitFor(() => expect(fake.calls.some((call) => call.includes('/admin/products?q=kurtka'))).toBe(true));
    await user.click(await screen.findByTitle('Kurtka qishki · NF-1043 · Qoralama'));
    expect(
      within(form).getByText('Mahsulot qoralama — saytda yoʻq, banner hech qayerga olib bormaydi'),
    ).toBeInTheDocument();
    // Saytda yo'l yo'q — ko'rinishda tugma ham yo'q, «butun banner bosiladi» ham demaydi
    expect(preview).not.toHaveTextContent('Aksiyani koʻrish');
    expect(within(form).queryByText(/butun banner bosiladi/)).not.toBeInTheDocument();

    // Qidiruv o'zgarsa ham tanlangan mahsulot nomi va ogohlantirishi saqlanadi (eski manzil nomi emas)
    await user.type(select, 'zzz');
    await waitFor(() => expect(fake.calls.some((call) => call.includes('/admin/products?q=zzz'))).toBe(true));
    await user.keyboard('{Escape}');
    await waitFor(() => expect(within(form).getByTitle('Kurtka qishki · NF-1043 · Qoralama')).toBeInTheDocument());
    expect(
      within(form).getByText('Mahsulot qoralama — saytda yoʻq, banner hech qayerga olib bormaydi'),
    ).toBeInTheDocument();

    await user.click(within(form).getByRole('button', { name: 'Saqlash' }));
    await waitFor(() =>
      expect(bodyOf(lastCall(fake, 'PATCH /admin/banners/1'))).toEqual({
        targetType: 'PRODUCT',
        promotionId: null,
        productId: 43,
      }),
    );
    expect(siteHome(fake, 'uz').banners[0]).toMatchObject({ id: 1, path: null });
  });

  it('a3-rv-R2: yashirin kategoriyaga olib boradigan banner (ikkala tur) — saytda chiqmaydi, ro‘yxatda va formada aytiladi', async () => {
    // «Poyabzal» (id 2) saytda yashirin, «Futbolkalar» — ko'rinadi
    const rows = [
      makeRow(1, { titleUz: 'Kategoriya banneri', targetType: 'CATEGORY', promotionId: null, categoryId: 2 }),
      makeRow(2, {
        titleUz: 'Havola banneri',
        targetType: 'URL',
        promotionId: null,
        url: '/catalog/poyabzal?sort=new',
      }),
      makeRow(3, { titleUz: 'Yoʻq kategoriya', targetType: 'URL', promotionId: null, url: '/catalog/bunday-yoq' }),
      makeRow(4, { titleUz: 'Koʻrinadigan', targetType: 'URL', promotionId: null, url: '/catalog/futbolkalar' }),
    ];
    const { fake, user } = setup('/banners', { rows });
    await openList();
    for (const title of ['Kategoriya banneri', 'Havola banneri']) {
      expect(within(rowOf(title)).getByText('Kategoriya yashirin')).toBeInTheDocument();
      expect(
        within(rowOf(title)).getByText(
          'Kategoriya saytda yashirin — banner saytda chiqmaydi. Kategoriya koʻrsatilsa, banner qaytadi',
        ),
      ).toBeInTheDocument();
    }
    expect(within(rowOf('Yoʻq kategoriya')).getByText('Manzil yoʻq')).toBeInTheDocument();
    expect(within(rowOf('Koʻrinadigan')).queryByRole('list', { name: 'Ogohlantirishlar' })).toBeNull();
    // Sayt (API qoidasi): yashirin yoki yo'q kategoriyaga olib boradigan banner chiqmaydi — xaridor 404 ga tushmaydi
    expect(siteHome(fake, 'uz').banners.map((banner) => banner.id)).toEqual([4]);

    // «Boshqa havola»: formada ham aytiladi, saqlangach xabarda ham
    await user.click(within(rowOf('Havola banneri')).getByRole('link', { name: 'Tahrirlash: Havola banneri' }));
    let form = await panel();
    expect(
      await within(form).findByText(
        'Havoladagi kategoriya saytda yashirin — banner saytda chiqmaydi. Kategoriya koʻrsatilsa, banner qaytadi',
      ),
    ).toBeInTheDocument();
    expect(within(form).getByText('Kategoriya saytda yashirin — banner saytda chiqmaydi')).toBeInTheDocument();
    await user.type(within(form).getByLabelText('Sarlavha (UZ)'), '!');
    await user.click(within(form).getByRole('button', { name: 'Saqlash' }));
    expect(
      await screen.findByText('Banner saqlandi. Kategoriya saytda yashirin — banner saytda chiqmaydi'),
    ).toBeInTheDocument();

    // «Kategoriya»: tanlovdagi izoh va holat ostida
    await user.click(within(rowOf('Kategoriya banneri')).getByRole('link', { name: 'Tahrirlash: Kategoriya banneri' }));
    form = await screen.findByRole('region', { name: 'Tahrirlash · Kategoriya banneri' }, FIRST_LOAD);
    expect(
      await within(form).findByText(
        'Kategoriya saytda yashirin — banner saytda chiqmaydi. Kategoriya koʻrsatilsa, banner qaytadi',
      ),
    ).toBeInTheDocument();
    expect(within(form).getByText('Kategoriya saytda yashirin — banner saytda chiqmaydi')).toBeInTheDocument();

    // Kategoriya qayta ko'rsatildi — bannerlar saytga qaytadi
    fake.categories.find((category) => category.id === 2)!.isVisible = true;
    expect(siteHome(fake, 'uz').banners.map((banner) => banner.id)).toEqual([1, 2, 4]);
  });

  it('a3-rv-R2: faol bannerlar faqat yashirin yoki yo‘q kategoriyaga olib borsa — «faol banner yoʻq», saytdagidek', async () => {
    const rows = [
      makeRow(1, { titleUz: 'Kategoriya banneri', targetType: 'CATEGORY', promotionId: null, categoryId: 2 }),
      makeRow(2, { titleUz: 'Yoʻq kategoriya', targetType: 'URL', promotionId: null, url: '/catalog/bunday-yoq' }),
      makeRow(3, { titleUz: 'Oʻchirilgan', isActive: false }),
    ];
    const { fake, user } = setup('/banners', { rows });
    await openList();
    // Sayt: slayder chiqmaydi — admin ham shuni aytadi (ikkala ogohlantirish)
    expect(siteHome(fake, 'uz').banners).toEqual([]);
    const notices = [
      'Hozir saytda faol banner yoʻq — slayder chiqmaydi, bosh sahifa keyingi blokdan boshlanadi',
      'Hozir faol banner yoʻq — slayder saytda chiqmaydi, bosh sahifa keyingi blokdan boshlanadi',
    ];
    for (const notice of notices) expect(await screen.findByText(notice)).toBeInTheDocument();

    // Formada: holat satri ostida — saytda chiqmaydi, havola ostida — nima qilish kerak
    await user.click(within(rowOf('Yoʻq kategoriya')).getByRole('link', { name: 'Tahrirlash: Yoʻq kategoriya' }));
    const form = await panel();
    expect(within(form).getByText('Saytda muddatsiz koʻrinadi')).toBeInTheDocument();
    expect(within(form).getByText('Kategoriya topilmadi — banner saytda chiqmaydi')).toBeInTheDocument();
    expect(
      within(form).getByText('Havoladagi kategoriya topilmadi — banner saytda chiqmaydi. Havolani toʻgʻrilang'),
    ).toBeInTheDocument();

    // Havola to'g'rilandi — banner saytga chiqadi, ogohlantirishlar yo'qoladi
    const link = within(form).getByLabelText('Havola');
    await user.clear(link);
    await user.type(link, '/catalog/futbolkalar');
    expect(within(form).queryByText('Kategoriya topilmadi — banner saytda chiqmaydi')).toBeNull();
    await user.click(within(form).getByRole('button', { name: 'Saqlash' }));
    expect(await screen.findByText('Banner saqlandi. Saytda 1 daqiqa ichida koʻrinadi')).toBeInTheDocument();
    expect(siteHome(fake, 'uz').banners.map((banner) => banner.id)).toEqual([2]);
    await waitFor(() => {
      for (const notice of notices) expect(screen.queryByText(notice)).toBeNull();
    });
  });

  it('o‘chirish: tasdiqdan keyin ro‘yxatdan va saytdan yo‘qoladi', async () => {
    const { fake, user, location } = setup('/banners?id=1');
    const form = await panel();
    await user.click(within(form).getByRole('button', { name: 'Oʻchirish' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Bannerni oʻchirasizmi?');
    expect(within(dialog).getByRole('button', { name: 'Bekor qilish' })).toHaveFocus();
    await user.click(within(dialog).getByRole('button', { name: 'Oʻchirish' }));
    await waitFor(() => expect(location()).toBe('/banners'));
    expect(fake.calls).toContain('DELETE /admin/banners/1');
    await waitFor(() => expect(rowTitles()).toEqual(['Qora juma: −25%', 'Yangi kolleksiya']));
    // Fokus yo'qolmaydi — «Banner qoʻshish» ga
    await waitFor(() => expect(screen.getByRole('button', { name: /Banner qoʻshish$/ })).toHaveFocus());
    expect(siteHome(fake, 'uz').banners).toEqual([]);
  });

  it('mavjud bo‘lmagan banner — «Banner topilmadi»', async () => {
    const { user, location } = setup('/banners?id=99');
    expect(await screen.findByRole('heading', { name: 'Banner topilmadi' }, FIRST_LOAD)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Roʻyxatga qaytish' }));
    expect(location()).toBe('/banners');
  });

  it('bannerlar yuklanmasa — xato va «Qayta urinish»', async () => {
    setReducedMotion(true);
    installFakeApi({ me: ADMIN });
    const fake = installFakeBanners({ rows: designRows() });
    fake.failNext = {
      match: (method, path) => method === 'GET' && path === '/admin/banners',
      response: () => apiError(500, 'INTERNAL_ERROR', 'Kutilmagan xato'),
    };
    const user = userEvent.setup({ delay: null });
    renderApp('/banners');
    expect(await screen.findByText('Bannerlar yuklanmadi: Kutilmagan xato', {}, FIRST_LOAD)).toBeInTheDocument();
    await user.click(
      within(screen.getByRole('region', { name: 'Bosh sahifa slayderi' })).getByRole('button', {
        name: 'Qayta urinish',
      }),
    );
    await openList();
    expect(rowTitles()).toHaveLength(3);
  });
});
