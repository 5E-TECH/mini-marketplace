import { act, configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetApiStateForTests } from '@/api/client';
import { ADMIN, installFakeApi, MANAGER } from '@/test/fake-api';
import { installFakeProducts, makeProduct, type FakeProduct } from '@/test/fake-products';
import { inDays, installFakePromotions, makePromotion, type FakePromotion } from '@/test/fake-promotions';
import { renderApp } from '@/test/render-app';
import { setReducedMotion, setViewportWidth } from '@/test/viewport';
import { newPromotionPath } from './new-promotion-link';

vi.setConfig({ testTimeout: 30_000 });
configure({ asyncUtilTimeout: 4_000 });

/** Toshkent `2026-12-15T14:30` → DatePicker ko'rinishi `15.12.2026, 14:30` */
const display = (local: string) =>
  `${local.slice(8, 10)}.${local.slice(5, 7)}.${local.slice(0, 4)}, ${local.slice(11, 16)}`;
const nbsp = (text: string | null | undefined) => (text ?? '').replace(/\s/g, ' ');

const PRODUCTS = (): FakeProduct[] => [
  makeProduct(1, { nameUz: 'Paxta futbolka', price: 239_000, costPrice: 100_000 }),
  makeProduct(2, { nameUz: 'Kuzgi kurtka, qora', price: 689_000, costPrice: 586_000 }),
  makeProduct(3, { nameUz: 'Jun sviter, bej', price: 300_000, costPrice: 280_000 }),
  ...Array.from({ length: 7 }, (_, index) => makeProduct(index + 4, { price: 100_000 })),
  makeProduct(11, { nameUz: 'Krossovka', price: 459_000, category: { id: 2, name: 'Poyabzal', path: 'Poyabzal' } }),
  makeProduct(12, {
    nameUz: 'Yashirin etik',
    status: 'HIDDEN',
    category: { id: 2, name: 'Poyabzal', path: 'Poyabzal' },
  }),
];

function setup(options: { promotions?: FakePromotion[]; products?: FakeProduct[]; me?: typeof ADMIN } = {}) {
  const api = installFakeApi({ me: options.me ?? ADMIN });
  const products = installFakeProducts(api, options.products ?? PRODUCTS());
  const promotions = installFakePromotions(api, options.promotions ?? [], () => products.products);
  return { api, products, promotions };
}

const nameInput = () => screen.getByRole('textbox', { name: /^Aksiya nomi/ });
const valueInput = (label = 'Chegirma, %') => screen.getByLabelText(label);
const saveButton = () => screen.getByRole('button', { name: 'Aksiyani saqlash' });
const result = () => screen.getByRole('region', { name: 'Natija' });
const posts = (calls: string[]) => calls.filter((call) => call.startsWith('POST /admin/promotions {'));
const bodyOf = (call: string | undefined) =>
  JSON.parse(call?.slice(call.indexOf(' {') + 1) ?? '{}') as Record<string, unknown>;

async function pickDate(user: UserEvent, label: RegExp, local: string) {
  const input = screen.getByLabelText(label, { selector: 'input' });
  await user.click(input);
  await user.clear(input);
  await user.type(input, display(local));
  await user.keyboard('{Enter}');
  await waitFor(() => expect(input).toHaveValue(display(local)));
  await user.keyboard('{Escape}');
}

async function pickProducts(user: UserEvent, names: string[]) {
  await user.click(screen.getByRole('button', { name: 'Mahsulot qoʻshish' }));
  const dialog = await screen.findByRole('dialog', { name: 'Mahsulot qoʻshish' });
  for (const name of names) {
    await user.click(await within(dialog).findByRole('checkbox', { name: new RegExp(`^${name}`) }));
  }
  await user.click(within(dialog).getByRole('button', { name: `Qoʻshish (${names.length})` }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Mahsulot qoʻshish' })).not.toBeInTheDocument());
}

beforeEach(() => {
  resetApiStateForTests();
  setReducedMotion(true);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('yangi aksiya', () => {
  it('TC1: 20%, 10 mahsulot, «Hozirdan» → saqlanadi, faol, ro‘yxatga qaytadi', async () => {
    const user = userEvent.setup();
    const { promotions } = setup();
    // 8 tasi «Chegirma berish»dan (mahsulotlar ro'yxati), 2 tasi tanlash oynasidan
    const { location } = renderApp('/promotions/new?products=2,3,4,5,6,7,8,9');
    expect(await screen.findByRole('heading', { level: 1, name: 'Yangi aksiya' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Foiz', pressed: true })).toBeInTheDocument();

    await user.type(nameInput(), 'Qora juma');
    await user.type(valueInput(), '20');
    await pickProducts(user, ['Paxta futbolka', 'Mahsulot 10']);
    expect(screen.getByRole('button', { name: 'Olib tashlash: Paxta futbolka' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Hozirdan' }));
    const end = inDays(7);
    await pickDate(user, /^Tugashi/, end);

    // Natija saqlashdan oldin: nechta mahsulot, saytdagi narx
    await waitFor(() => expect(result()).toHaveTextContent('10 ta mahsulotga qoʻllanadi'));
    expect(nbsp(result().textContent)).toContain('191 000 soʻm');
    expect(nbsp(result().textContent)).toContain('239 000 soʻm');
    expect(within(result()).getByText('Saytda shunday koʻrinadi')).toBeInTheDocument();

    await user.click(saveButton());
    expect(
      await screen.findByText('«Qora juma» saqlandi — aksiya faol, narxlar saytda yangilandi'),
    ).toBeInTheDocument();
    const body = bodyOf(posts(promotions.calls)[0]);
    expect(body).toMatchObject({ nameUz: 'Qora juma', type: 'PERCENT', value: 20, scope: 'PRODUCTS', endsAt: end });
    expect(body.productIds).toHaveLength(10);
    expect(String(body.startsAt)).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    expect(promotions.promotions[0]?.status).toBe('ACTIVE');
    await waitFor(() => expect(location()).toBe('/promotions'));
  });

  it('a3-05: sana vergulsiz ham yoziladi (banner formasidagidek); tushunilmagani — xato, saqlanmaydi', async () => {
    const user = userEvent.setup();
    const { promotions } = setup();
    renderApp('/promotions/new?products=1');
    await screen.findByRole('heading', { level: 1, name: 'Yangi aksiya' });
    await user.type(nameInput(), 'Yil oxiri');
    await user.type(valueInput(), '10');
    await user.click(screen.getByRole('button', { name: 'Hozirdan' }));

    const end = screen.getByLabelText(/^Tugashi/, { selector: 'input' });
    await user.click(end);
    await user.type(end, '31/12/2099 23:59');
    await user.click(saveButton());
    expect(await screen.findByText('Sana va vaqtni «31.12.2026, 23:59» koʻrinishida kiriting')).toBeInTheDocument();
    expect(end).toHaveValue('31/12/2099 23:59');
    expect(posts(promotions.calls)).toEqual([]);

    await user.clear(end);
    await user.type(end, '31.12.2099 23:59');
    await user.keyboard('{Enter}');
    await waitFor(() => expect(end).toHaveValue('31.12.2099, 23:59'));
    await user.keyboard('{Escape}');
    await waitFor(() =>
      expect(screen.queryByText('Sana va vaqtni «31.12.2026, 23:59» koʻrinishida kiriting')).not.toBeInTheDocument(),
    );
    await user.click(saveButton());
    expect(await screen.findByText(/^«Yil oxiri» saqlandi/)).toBeInTheDocument();
    expect(bodyOf(posts(promotions.calls)[0])).toMatchObject({ endsAt: '2099-12-31T23:59' });
  });

  it('TC2: «Qatʼiy summa» va «Yangi narx» — oldindan ko‘rish serverdagi hisob bilan', async () => {
    const user = userEvent.setup();
    setup();
    renderApp('/promotions/new?products=1,11');
    await screen.findByRole('heading', { level: 1, name: 'Yangi aksiya' });
    await user.type(valueInput(), '20');
    await waitFor(() => expect(result()).toHaveTextContent('2 ta mahsulotga qoʻllanadi'));

    await user.click(screen.getByRole('button', { name: 'Qatʼiy summa' }));
    expect(valueInput('Chegirma, soʻm')).toHaveValue('');
    await user.type(valueInput('Chegirma, soʻm'), '50000');
    expect(valueInput('Chegirma, soʻm')).toHaveValue('50 000');
    await waitFor(() => expect(nbsp(result().textContent)).toContain('189 000 soʻm'));
    expect(nbsp(result().textContent)).toContain('409 000 soʻm'); // Krossovka 459 000 − 50 000
    expect(within(result()).getByText('−50 000 soʻm', { normalizer: nbsp })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Yangi narx' }));
    await user.type(valueInput('Yangi narx, soʻm'), '199000');
    await waitFor(() => expect(nbsp(result().textContent)).toContain('199 000 soʻm'));
    expect(result()).toHaveTextContent('−17%'); // 239 000 → 199 000
    expect(within(result()).getByText('Maxsus narx')).toBeInTheDocument();

    // Foizga qaytsa — avvalgi 20 % tiklanadi
    await user.click(screen.getByRole('button', { name: 'Foiz' }));
    expect(valueInput()).toHaveValue('20');
    await waitFor(() => expect(nbsp(result().textContent)).toContain('191 000 soʻm'));
  });

  it('TC3: kategoriya qamrovi — «N ta mahsulotga qoʻllanadi» (ichki kategoriyalar bilan, yashirinlarsiz)', async () => {
    const user = userEvent.setup();
    setup();
    renderApp('/promotions/new');
    await screen.findByRole('heading', { level: 1, name: 'Yangi aksiya' });
    await user.type(valueInput(), '10');
    await user.click(screen.getByRole('radio', { name: /^Kategoriyalar/ }));
    expect(screen.getByRole('radio', { name: /^Kategoriyalar/ })).toHaveAttribute('aria-checked', 'true');

    await user.click(screen.getByRole('button', { name: 'Kategoriya qoʻshish' }));
    let dialog = await screen.findByRole('dialog', { name: 'Kategoriyalar' });
    await user.click(within(dialog).getByRole('checkbox', { name: /^Kiyim/ }));
    expect(within(dialog).getByRole('checkbox', { name: /^Futbolkalar/ })).toBeDisabled();
    expect(within(dialog).getAllByText('«Kiyim» bilan birga')).toHaveLength(2);
    await user.click(within(dialog).getByRole('button', { name: 'Tanlash' }));
    expect(await screen.findByRole('button', { name: 'Olib tashlash: Kiyim' })).toBeInTheDocument();
    // Kiyim › Futbolkalar: 1–10
    await waitFor(() => expect(result()).toHaveTextContent('10 ta mahsulotga qoʻllanadi'));

    await user.click(screen.getByRole('button', { name: 'Olib tashlash: Kiyim' }));
    await user.click(screen.getByRole('button', { name: 'Kategoriya qoʻshish' }));
    dialog = await screen.findByRole('dialog', { name: 'Kategoriyalar' });
    await user.click(within(dialog).getByRole('checkbox', { name: /^Poyabzal/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Tanlash' }));
    // Poyabzal: Krossovka (yashirin etik hisoblanmaydi)
    await waitFor(() => expect(result()).toHaveTextContent('1 ta mahsulotga qoʻllanadi'));

    await user.click(screen.getByRole('radio', { name: /^Barcha mahsulotlar/ }));
    await waitFor(() => expect(result()).toHaveTextContent('11 ta mahsulotga qoʻllanadi'));
  });

  it('TC4: tannarxdan past 2 mahsulot — ro‘yxati narxlari bilan', async () => {
    const user = userEvent.setup();
    setup();
    renderApp('/promotions/new?products=1,2,3');
    await screen.findByRole('heading', { level: 1, name: 'Yangi aksiya' });
    await user.type(valueInput(), '20');
    const warning = await screen.findByText('2 ta mahsulotda narx tannarxdan past boʻladi:');
    const box = warning.closest('.adm-promo-warn') as HTMLElement;
    expect(nbsp(box.textContent)).toContain('Kuzgi kurtka, qora 551 000 soʻm < tannarx 586 000 soʻm');
    expect(nbsp(box.textContent)).toContain('Jun sviter, bej 240 000 soʻm < tannarx 280 000 soʻm');
    expect(box).not.toHaveTextContent('Paxta futbolka');
  });

  it('a2-01: Menejer — tannarxdan past mahsulotlar roʻyxati bor, tannarx summasi yoʻq', async () => {
    const user = userEvent.setup();
    setup({ me: MANAGER });
    renderApp('/promotions/new?products=1,2,3');
    await screen.findByRole('heading', { level: 1, name: 'Yangi aksiya' });
    await user.type(valueInput(), '20');
    const warning = await screen.findByText('2 ta mahsulotda narx tannarxdan past boʻladi:');
    const box = warning.closest('.adm-promo-warn') as HTMLElement;
    expect(box).toHaveTextContent('Kuzgi kurtka, qora');
    expect(box).toHaveTextContent('Jun sviter, bej');
    expect(box).not.toHaveTextContent('tannarx 586');
    expect(box).not.toHaveTextContent('280 000');
  });

  it('TC5: boshqa aksiyadagi mahsulot — to‘qnashuv xabari', async () => {
    const user = userEvent.setup();
    setup({ promotions: [makePromotion(1, { nameUz: 'Kuzgi aksiya', productIds: [2, 3] })] });
    renderApp('/promotions/new?products=1,2,3');
    await screen.findByRole('heading', { level: 1, name: 'Yangi aksiya' });
    // «Chegirma berish»dan: qamrov — tanlangan mahsulotlar, nomlari chipda
    expect(screen.getByRole('radio', { name: /^Tanlangan mahsulotlar/ })).toHaveAttribute('aria-checked', 'true');
    expect(await screen.findByRole('button', { name: 'Olib tashlash: Kuzgi kurtka, qora' })).toBeInTheDocument();
    await user.type(valueInput(), '15');
    expect(
      await screen.findByText('2 ta mahsulot «Kuzgi aksiya» aksiyasida ham bor — eng katta chegirma qoʻllanadi.'),
    ).toBeInTheDocument();
    // «Boshqa aksiyalar» — tahrirlashga havola
    expect(screen.getByRole('link', { name: /Kuzgi aksiya/ })).toHaveAttribute('href', '/promotions/1');
  });

  it('ADM-04 kelishuvi: newPromotionPath() manzili — shu mahsulotlar, takror va xato qiymatlar tashlanadi', async () => {
    setup();
    renderApp(`${newPromotionPath([3, 1])},3,abc,0`);
    await screen.findByRole('heading', { level: 1, name: 'Yangi aksiya' });
    expect(screen.getByRole('radio', { name: /^Tanlangan mahsulotlar/ })).toHaveAttribute('aria-checked', 'true');
    expect(await screen.findByRole('button', { name: 'Olib tashlash: Jun sviter, bej' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Olib tashlash: Paxta futbolka' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Olib tashlash: / })).toHaveLength(2);
  });

  it('TC9: «Taymer» va «Bosh sahifa bloki» — saytdagi ko‘rinish va so‘rovda; banner → «Bannerlar»', async () => {
    const user = userEvent.setup();
    const { promotions } = setup();
    const { location } = renderApp('/promotions/new?products=1');
    await screen.findByRole('heading', { level: 1, name: 'Yangi aksiya' });
    await user.type(nameInput(), 'Yangi yil');
    await user.type(valueInput(), '25');
    const site = () => screen.getByText('Aksiyalar sahifasida').closest('figure') as HTMLElement;
    expect(site()).toHaveTextContent('Muddat tanlanmagan');
    expect(site()).toHaveTextContent('Taymer: mahsulot sahifasida va kartada');
    expect(site()).toHaveTextContent('Bosh sahifadagi «Aksiyalar» blokida');
    expect(site()).toHaveTextContent('−25%');

    const start = inDays(3);
    const end = inDays(10);
    await pickDate(user, /^Boshlanishi/, start);
    await pickDate(user, /^Tugashi/, end);
    expect(site()).toHaveTextContent('Tez orada');
    expect(within(site()).getByRole('img', { name: /^Taymer: 7 kun/ })).toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: 'Mahsulot sahifasida taymer koʻrsatish' }));
    expect(site()).toHaveTextContent(`${end.slice(11)} gacha`);
    expect(site()).toHaveTextContent('Taymersiz: «… gacha» yozuvi');
    await user.click(screen.getByRole('checkbox', { name: 'Bosh sahifadagi «Aksiyalar» blokiga chiqarish' }));
    expect(site()).toHaveTextContent('Bosh sahifada koʻrinmaydi');
    await user.click(screen.getByRole('checkbox', { name: 'Bosh sahifadagi «Aksiyalar» blokiga chiqarish' }));
    await user.click(screen.getByRole('checkbox', { name: 'Bosh sahifaga banner qoʻshish' }));
    expect(screen.getByText(/«Bannerlar» boʻlimi ochiladi/)).toBeInTheDocument();

    await user.click(saveButton());
    expect(await screen.findByText(/«Yangi yil» saqlandi — .* da oʻzi yoqiladi/)).toBeInTheDocument();
    expect(bodyOf(posts(promotions.calls)[0])).toMatchObject({
      startsAt: start,
      endsAt: end,
      showTimer: false,
      showOnHome: true,
    });
    await waitFor(() => expect(location()).toBe(`/banners?promotion=${promotions.promotions[0]?.id}`));
  });

  it('menejer: «Bosh sahifaga banner qoʻshish» yoʻq (bannerlar — faqat administratorga), saqlagach roʻyxatga qaytadi', async () => {
    const user = userEvent.setup();
    const { promotions } = setup({ me: MANAGER });
    const { location } = renderApp('/promotions/new?products=1');
    await screen.findByRole('heading', { level: 1, name: 'Yangi aksiya' });
    expect(screen.getByRole('checkbox', { name: 'Bosh sahifadagi «Aksiyalar» blokiga chiqarish' })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Bosh sahifaga banner qoʻshish' })).not.toBeInTheDocument();

    await user.type(nameInput(), 'Menejer aksiyasi');
    await user.type(valueInput(), '10');
    await user.click(screen.getByRole('button', { name: 'Hozirdan' }));
    await pickDate(user, /^Tugashi/, inDays(5));
    await user.click(saveButton());
    expect(await screen.findByText(/«Menejer aksiyasi» saqlandi/)).toBeInTheDocument();
    expect(posts(promotions.calls)).toHaveLength(1);
    await waitFor(() => expect(location()).toBe('/promotions'));
  });

  it('C: bo‘sh forma, foiz 0/100, mahsulotsiz — xabarlar, so‘rov ketmaydi', async () => {
    const user = userEvent.setup();
    const { promotions } = setup();
    renderApp('/promotions/new');
    await screen.findByRole('heading', { level: 1, name: 'Yangi aksiya' });
    expect(result()).toHaveTextContent('Chegirmani kiriting va mahsulotlarni tanlang');
    await user.click(saveButton());
    expect(await screen.findByText('Aksiya nomini kiriting')).toBeInTheDocument();
    expect(screen.getByText('Chegirmani kiriting')).toBeInTheDocument();
    expect(screen.getByText('Kamida bitta mahsulot tanlang')).toBeInTheDocument();
    expect(screen.getByText('Boshlanish vaqtini tanlang')).toBeInTheDocument();
    expect(screen.getByText('Tugash vaqtini tanlang')).toBeInTheDocument();

    await user.type(valueInput(), '100');
    expect(await screen.findByText('Foiz 1 dan 99 gacha boʻlishi kerak')).toBeInTheDocument();
    await user.clear(valueInput());
    await user.type(valueInput(), '0');
    expect(await screen.findByText('Foiz 1 dan 99 gacha boʻlishi kerak')).toBeInTheDocument();
    await user.clear(valueInput());
    await user.type(valueInput(), '30');
    await waitFor(() => expect(screen.queryByText('Foiz 1 dan 99 gacha boʻlishi kerak')).not.toBeInTheDocument());
    expect(posts(promotions.calls)).toHaveLength(0);
    // Mahsulot tanlanmaguncha oldindan ko'rish so'ralmaydi
    expect(promotions.calls.some((call) => call.startsWith('POST /admin/promotions/preview'))).toBe(false);
  });

  it('C: summa narxdan katta — Natijada xato, saqlashda server xatosi maydon ostida', async () => {
    const user = userEvent.setup();
    const { promotions } = setup();
    renderApp('/promotions/new?products=1,4');
    await screen.findByRole('heading', { level: 1, name: 'Yangi aksiya' });
    await user.type(nameInput(), 'Katta summa');
    await user.click(screen.getByRole('button', { name: 'Qatʼiy summa' }));
    await user.type(valueInput('Chegirma, soʻm'), '150000');
    expect(await screen.findByText('Chegirma summasi 1 ta mahsulot narxidan katta yoki teng')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Hozirdan' }));
    await pickDate(user, /^Tugashi/, inDays(3));
    await user.click(saveButton());
    expect(
      await screen.findByText(/Chegirma summasi 1 ta mahsulot narxidan katta yoki teng — summani kamaytiring/),
    ).toBeInTheDocument();
    expect(await screen.findByText('Maydonlarni tekshiring')).toBeInTheDocument();
    expect(promotions.promotions).toHaveLength(0);
  });

  it('tanlangan mahsulotni tanlash oynasida olib tashlash; 20 tadan ko‘pi — «yana N ta» bilan ochiladi', async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 25 }, (_, index) => makeProduct(index + 1, { price: 100_000 }));
    setup({ products: many });
    renderApp(`/promotions/new?products=${many.map((product) => product.id).join(',')}`);
    await screen.findByRole('heading', { level: 1, name: 'Yangi aksiya' });
    expect(await screen.findByRole('button', { name: 'Olib tashlash: Mahsulot 20' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Olib tashlash: Mahsulot 21/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Yana 5 tasini koʻrsatish/ }));
    expect(await screen.findByRole('button', { name: 'Olib tashlash: Mahsulot 25' })).toBeInTheDocument();

    // Oynada tanlanganning belgisini olish → formadan olib tashlanadi
    await user.click(screen.getByRole('button', { name: 'Mahsulot qoʻshish' }));
    const dialog = await screen.findByRole('dialog', { name: 'Mahsulot qoʻshish' });
    const box = await within(dialog).findByRole('checkbox', { name: /^Mahsulot 25/ });
    expect(box).toBeChecked();
    await user.click(box);
    expect(within(dialog).getByText(/olib tashlanadi/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Olib tashlash (1)' }));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Olib tashlash: Mahsulot 25' })).not.toBeInTheDocument(),
    );
    expect(screen.getByRole('button', { name: 'Olib tashlash: Mahsulot 24' })).toBeInTheDocument();
  });

  it('tanlash oynasi: keyingi sahifa kelmasa — xabar va o‘sha sahifani qayta so‘rash', async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 30 }, (_, index) => makeProduct(index + 1));
    const { products } = setup({ products: many });
    const real = globalThis.fetch;
    let failed = false;
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      if (!failed && url.pathname === '/admin/products' && url.searchParams.get('page') === '2') {
        failed = true;
        return Promise.resolve(
          new Response(JSON.stringify({ statusCode: 500, code: 'INTERNAL_ERROR', message: 'Serverda xato' }), {
            status: 500,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      return real(input, init);
    });
    renderApp('/promotions/new');
    await screen.findByRole('heading', { level: 1, name: 'Yangi aksiya' });
    await user.click(screen.getByRole('button', { name: 'Mahsulot qoʻshish' }));
    const dialog = await screen.findByRole('dialog', { name: 'Mahsulot qoʻshish' });
    await user.click(await within(dialog).findByRole('button', { name: 'Yana yuklash (10)' }));
    expect(await within(dialog).findByText('Serverda xato')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /Yana yuklash/ })).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Qayta urinish' }));
    await waitFor(() => expect(within(dialog).getAllByRole('checkbox')).toHaveLength(30));
    const pages = products.calls
      .filter((call) => call.startsWith('GET /admin/products?'))
      .map((call) => new URL(call.split(' ')[1]!, 'http://x').searchParams.get('page'));
    expect(pages).not.toContain('3');
  });

  it('saqlanmagan o‘zgarish — chiqishda tasdiq; «Qolish» — forma joyida', async () => {
    const user = userEvent.setup();
    setup();
    const { location } = renderApp('/promotions/new');
    await screen.findByRole('heading', { level: 1, name: 'Yangi aksiya' });
    await user.type(nameInput(), 'Yarim yozilgan');
    await user.click(
      within(screen.getByRole('navigation', { name: 'Joylashuv' })).getByRole('link', { name: 'Aksiyalar' }),
    );
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Saqlanmagan oʻzgarishlar bor');
    await user.click(within(dialog).getByRole('button', { name: 'Qolish' }));
    expect(location()).toBe('/promotions/new');
    expect(nameInput()).toHaveValue('Yarim yozilgan');

    await user.click(
      within(screen.getByRole('navigation', { name: 'Joylashuv' })).getByRole('link', { name: 'Aksiyalar' }),
    );
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Chiqish' }));
    await waitFor(() => expect(location()).toBe('/promotions'));
  });
});

describe('nusxa va tahrirlash', () => {
  const existing = () => [
    makePromotion(1, {
      nameUz: 'Kuzgi aksiya',
      nameRu: 'Осенняя',
      type: 'AMOUNT',
      value: 50_000,
      productIds: [1, 2],
      showTimer: false,
    }),
  ];

  it('TC8: nusxa olish → qoralama, sanalar bo‘sh, qolgani saqlanadi', async () => {
    const user = userEvent.setup();
    const { promotions } = setup({ promotions: existing() });
    const { location } = renderApp('/promotions');
    await user.click(await screen.findByRole('link', { name: 'Nusxa olish: Kuzgi aksiya' }));
    expect(location()).toBe('/promotions/new?copy=1');
    expect(await screen.findByText(/«Kuzgi aksiya» aksiyasidan nusxa — qoralama/)).toBeInTheDocument();
    expect(nameInput()).toHaveValue('Kuzgi aksiya (nusxa)');
    expect(screen.getByRole('button', { name: 'Qatʼiy summa', pressed: true })).toBeInTheDocument();
    expect(valueInput('Chegirma, soʻm')).toHaveValue('50 000');
    expect(await screen.findByRole('button', { name: 'Olib tashlash: Kuzgi kurtka, qora' })).toBeInTheDocument();
    expect(screen.getByLabelText(/^Boshlanishi/, { selector: 'input' })).toHaveValue('');
    expect(screen.getByLabelText(/^Tugashi/, { selector: 'input' })).toHaveValue('');
    expect(screen.getByRole('checkbox', { name: 'Mahsulot sahifasida taymer koʻrsatish' })).not.toBeChecked();
    // Hech narsa saqlanmagan
    expect(promotions.promotions).toHaveLength(1);
  });

  it('C: faol aksiyani tahrirlash — faqat o‘zgargan maydon PATCH, saytda darhol', async () => {
    const user = userEvent.setup();
    const { promotions } = setup({ promotions: existing() });
    const { location } = renderApp('/promotions/1');
    expect(await screen.findByRole('heading', { level: 1, name: 'Kuzgi aksiya' })).toBeInTheDocument();
    expect(
      screen.getByText('Aksiya hozir faol — saqlangach oʻzgarishlar saytda darhol koʻrinadi.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/^Tugashi/, { selector: 'input' })).toHaveValue(
      display(promotions.promotions[0]!.endsAtLocal),
    );
    // O'zi bilan to'qnashmaydi
    await waitFor(() => expect(result()).toHaveTextContent('2 ta mahsulotga qoʻllanadi'));
    expect(result()).not.toHaveTextContent('aksiyasida ham bor');

    await user.clear(valueInput('Chegirma, soʻm'));
    await user.type(valueInput('Chegirma, soʻm'), '60000');
    await user.click(saveButton());
    expect(
      await screen.findByText('«Kuzgi aksiya» saqlandi — aksiya faol, narxlar saytda yangilandi'),
    ).toBeInTheDocument();
    expect(promotions.calls).toContain('PATCH /admin/promotions/1 {"value":60000}');
    expect(promotions.promotions[0]?.value).toBe(60_000);
    await waitFor(() => expect(location()).toBe('/promotions'));
  });

  it('a3-rv-R1: tugash sanasi matni o‘chirilsa (Ctrl+A, Backspace) — maydon bo‘sh, «Tugash vaqtini tanlang», eski sana saqlanmaydi', async () => {
    const user = userEvent.setup();
    const { promotions } = setup({ promotions: existing() });
    renderApp('/promotions/1');
    expect(await screen.findByRole('heading', { level: 1, name: 'Kuzgi aksiya' })).toBeInTheDocument();
    const end = screen.getByLabelText(/^Tugashi/, { selector: 'input' });
    expect(end).toHaveValue(display(promotions.promotions[0]!.endsAtLocal));

    await user.click(end);
    await user.keyboard('{Control>}a{/Control}{Backspace}');
    await user.tab();
    expect(end).toHaveValue('');
    // Forma ham bo'sh — majburiy maydon xatosi (eski sana jimgina qolib, saqlanib ketmaydi)
    expect(await screen.findByText('Tugash vaqtini tanlang')).toBeInTheDocument();
    await user.click(saveButton());
    await waitFor(() => expect(end).toHaveAttribute('aria-invalid', 'true'));
    expect(promotions.calls.filter((call) => call.startsWith('PATCH'))).toEqual([]);
  });

  it('o‘zgarishsiz saqlash — so‘rov yo‘q; topilmagan aksiya — «Aksiya topilmadi»', async () => {
    const user = userEvent.setup();
    const { promotions } = setup({ promotions: existing() });
    const { location } = renderApp('/promotions/1');
    await screen.findByRole('heading', { level: 1, name: 'Kuzgi aksiya' });
    await user.click(saveButton());
    await waitFor(() => expect(location()).toBe('/promotions'));
    expect(promotions.calls.some((call) => call.startsWith('PATCH'))).toBe(false);
  });

  it('o‘chirilgan aksiya — ogohlantirish; yo‘q aksiya — 404', async () => {
    setup({ promotions: [makePromotion(1, { nameUz: 'Toʻxtatilgan', status: 'DISABLED' })] });
    const first = renderApp('/promotions/1');
    expect(await screen.findByText(/«Saytda» oʻchiq — aksiya saytda koʻrinmaydi/)).toBeInTheDocument();
    expect(screen.getByText('Oʻchirilgan — saytda koʻrinmaydi')).toBeInTheDocument();
    first.unmount();
    renderApp('/promotions/999');
    expect(await screen.findByRole('heading', { level: 1, name: 'Aksiya topilmadi' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Aksiyalarga qaytish' })).toHaveAttribute('href', '/promotions');
  });
});

const serverError = () =>
  new Response(JSON.stringify({ statusCode: 500, code: 'INTERNAL_ERROR', message: 'Serverda xato' }), {
    status: 500,
    headers: { 'Content-Type': 'application/json' },
  });

/** `fetch` ni o'rab: `fail(url, method)` true qaytarsa — 500 */
function failWhen(fail: (url: URL, method: string) => boolean) {
  const real = globalThis.fetch;
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) =>
    fail(new URL(String(input)), init?.method ?? 'GET') ? Promise.resolve(serverError()) : real(input, init),
  );
}

describe('xatolar, fokus va ekran o‘quvchi', () => {
  it('chip nomi: 404 — «topilmadi»; vaqtinchalik xato — «topilmadi» deyilmaydi, qayta so‘raladi', async () => {
    setup();
    let failures = 1;
    failWhen((url) => {
      if (url.pathname !== '/admin/products/2' || failures === 0) return false;
      failures -= 1;
      return true;
    });
    renderApp('/promotions/new?products=1,2,99');
    await screen.findByRole('heading', { level: 1, name: 'Yangi aksiya' });
    expect(await screen.findByRole('button', { name: 'Olib tashlash: #99 (topilmadi)' })).toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: 'Olib tashlash: Kuzgi kurtka, qora' }, { timeout: 6_000 }),
    ).toBeInTheDocument();
    expect(failures).toBe(0);
    expect(screen.queryByRole('button', { name: /#2 \(topilmadi\)/ })).not.toBeInTheDocument();
  });

  it('fokus yo‘qolmaydi: chip × → keyingi chip; «yana N ta» → birinchi yangi chip; «Hammasini olib tashlash» → «qoʻshish»', async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 23 }, (_, index) => makeProduct(index + 1, { price: 100_000 }));
    setup({ products: many });
    renderApp(`/promotions/new?products=${many.map((product) => product.id).join(',')}`);
    await screen.findByRole('heading', { level: 1, name: 'Yangi aksiya' });
    const remove = (name: string) => screen.getByRole('button', { name: `Olib tashlash: ${name}` });

    await user.click(await screen.findByRole('button', { name: 'Olib tashlash: Mahsulot 2' }));
    await waitFor(() => expect(remove('Mahsulot 3')).toHaveFocus());
    // 22 ta qoldi: 20 tasi ko'rinadi, «yana 2 ta» → 22-mahsulot (birinchi yangi chip)
    await user.click(screen.getByRole('button', { name: /^Yana 2 tasini koʻrsatish/ }));
    await waitFor(() => expect(remove('Mahsulot 22')).toHaveFocus());
    // Oxirgi chip → oldingisiga
    await user.click(remove('Mahsulot 23'));
    await waitFor(() => expect(remove('Mahsulot 22')).toHaveFocus());
    await user.click(screen.getByRole('button', { name: 'Hammasini olib tashlash' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Mahsulot qoʻshish' })).toHaveFocus());

    // Kategoriyalar: yagona chip olib tashlansa — «Kategoriya qoʻshish»
    await user.click(screen.getByRole('radio', { name: /^Kategoriyalar/ }));
    await user.click(screen.getByRole('button', { name: 'Kategoriya qoʻshish' }));
    const dialog = await screen.findByRole('dialog', { name: 'Kategoriyalar' });
    await user.click(within(dialog).getByRole('checkbox', { name: /^Poyabzal/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Tanlash' }));
    await user.click(await screen.findByRole('button', { name: 'Olib tashlash: Poyabzal' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Kategoriya qoʻshish' })).toHaveFocus());
  });

  it('xato matni ekran o‘quvchiga: «Mahsulot qoʻshish» va sana maydonlari aria-describedby bilan', async () => {
    const user = userEvent.setup();
    setup();
    renderApp('/promotions/new');
    await screen.findByRole('heading', { level: 1, name: 'Yangi aksiya' });
    await user.click(saveButton());
    expect(await screen.findByText('Kamida bitta mahsulot tanlang')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mahsulot qoʻshish' })).toHaveAccessibleDescription(
      'Kamida bitta mahsulot tanlang',
    );
    const start = screen.getByLabelText(/^Boshlanishi/, { selector: 'input' });
    expect(start).toHaveAccessibleDescription(/Boshlanish vaqtini tanlang/);
    // Doimiy izoh ham (Toshkent vaqti) — Form.Item xatosi bilan birga
    expect(start).toHaveAccessibleDescription(/Toshkent vaqti \(UTC\+5\)/);
    expect(start).toHaveAttribute('aria-invalid', 'true');
    const end = screen.getByLabelText(/^Tugashi/, { selector: 'input' });
    expect(end).toHaveAccessibleDescription(/Tugash vaqtini tanlang/);
  });

  it('sana tanlagich: kalendarda tanlangan kun forma taymeri yangilanganda yo‘qolmaydi (OK bosilguncha)', async () => {
    // Faqat setInterval soxta: forma `useNow` (30 s) va karta taymeri (1 s) — qolgani (animatsiya, userEvent) haqiqiy
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      const user = userEvent.setup();
      const start = inDays(20);
      setup({
        promotions: [
          makePromotion(1, {
            nameUz: 'Qishki aksiya',
            status: 'SCHEDULED',
            startsAtLocal: start,
            endsAtLocal: inDays(40),
          }),
        ],
      });
      renderApp('/promotions/1');
      await screen.findByRole('heading', { level: 1, name: 'Qishki aksiya' });
      const input = screen.getByLabelText(/^Boshlanishi/, { selector: 'input' });
      expect(input).toHaveValue(display(start));
      const day = new Date(`${start.slice(0, 10)}T00:00:00Z`);
      day.setUTCDate(day.getUTCDate() + 1);
      const next = day.toISOString().slice(0, 10);

      await user.click(input);
      const cell = await waitFor(() => {
        const found = document.querySelector<HTMLElement>(`.ant-picker-dropdown td[title="${next}"]`);
        expect(found).not.toBeNull();
        return found!;
      });
      await user.click(cell);
      // Forma qayta chiziladi (30 s taymer) — tasdiqlanmagan tanlov saqlanib qolishi kerak
      act(() => vi.advanceTimersByTime(31_000));
      const ok = document.querySelector<HTMLElement>(
        '.ant-picker-dropdown .ant-picker-ok button, .ant-picker-dropdown button.ant-picker-ok',
      );
      expect(ok).not.toBeNull();
      await user.click(ok!);
      await waitFor(() => expect(input).toHaveValue(display(`${next}T${start.slice(11)}`)));
    } finally {
      vi.useRealTimers();
    }
  });

  it('Natija: ekran o‘quvchiga qisqa xulosa — butun blok live region emas', async () => {
    const user = userEvent.setup();
    setup({ promotions: [makePromotion(1, { nameUz: 'Kuzgi aksiya', productIds: [2, 3] })] });
    renderApp('/promotions/new?products=1,2,3');
    await screen.findByRole('heading', { level: 1, name: 'Yangi aksiya' });
    await user.type(valueInput(), '20');
    await waitFor(() =>
      expect(within(result()).getByRole('status')).toHaveTextContent(
        '3 ta mahsulotga qoʻllanadi; 2 tasida narx tannarxdan past; 1 ta aksiya bilan toʻqnashuv',
      ),
    );
    expect(await within(result()).findByText('2 ta mahsulotda narx tannarxdan past boʻladi:')).toBeInTheDocument();
    // Narxlar ro'yxati va ogohlantirishlar o'zi live region emas — faqat xulosa
    expect(result().querySelectorAll('[aria-live], [role="status"], [role="log"]')).toHaveLength(1);
  });

  it('Natija hisoblanmasa — xabar va «Qayta urinish» (telefonda 44 px klassi bilan)', async () => {
    const user = userEvent.setup();
    setup();
    let failures = 1;
    failWhen((url, method) => {
      if (method !== 'POST' || url.pathname !== '/admin/promotions/preview' || failures === 0) return false;
      failures -= 1;
      return true;
    });
    renderApp('/promotions/new?products=1');
    await screen.findByRole('heading', { level: 1, name: 'Yangi aksiya' });
    await user.type(valueInput(), '20');
    expect(await within(result()).findByText(/Natijani hisoblab boʻlmadi: Serverda xato/)).toBeInTheDocument();
    const retry = within(result()).getByRole('button', { name: 'Qayta urinish' });
    expect(retry).toHaveClass('adm-promo-retry');
    await user.click(retry);
    await waitFor(() => expect(result()).toHaveTextContent('1 ta mahsulotga qoʻllanadi'));
  });
});

describe('telefon (390 px)', () => {
  beforeEach(() => setViewportWidth(390));

  it('S: Natija saqlash tugmasidan oldin; sana — telefon g‘ildiragi, 24 soatlik yozuv bilan; tugash < boshlanish → xabar', async () => {
    const user = userEvent.setup();
    const { promotions } = setup();
    renderApp('/promotions/new?products=1');
    await screen.findByRole('heading', { level: 1, name: 'Yangi aksiya' });
    const save = saveButton();
    // Hujjat tartibida: Natija → «Aksiyani saqlash»
    expect(result().compareDocumentPosition(save) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await user.type(nameInput(), 'Telefondan');
    await user.type(valueInput(), '20');
    const start = screen.getByLabelText(/^Boshlanishi/, { selector: 'input' });
    const end = screen.getByLabelText(/^Tugashi/, { selector: 'input' });
    expect(start).toHaveAttribute('type', 'datetime-local');
    // Kelasi yilning marti: sana doim kelajakda (o'tib ketgan muddatni server rad etadi) va yil bilan yoziladi
    const year = Number(inDays(0).slice(0, 4)) + 1;
    fireEvent.change(start, { target: { value: `${year}-03-10T09:00` } });
    fireEvent.change(end, { target: { value: `${year}-03-09T21:00` } });
    expect(await screen.findByText(`10-mart ${year}, 09:00 · Toshkent`)).toBeInTheDocument();
    expect(await screen.findByText(`9-mart ${year}, 21:00 · Toshkent`)).toBeInTheDocument();
    await user.click(save);
    expect(await screen.findByText('Tugash vaqti boshlanishdan keyin boʻlishi kerak')).toBeInTheDocument();
    expect(posts(promotions.calls)).toHaveLength(0);

    fireEvent.change(end, { target: { value: `${year}-03-20T21:00` } });
    await user.click(save);
    expect(
      await screen.findByText(new RegExp(`«Telefondan» saqlandi — 10-mart ${year}, 09:00 da oʻzi yoqiladi`)),
    ).toBeInTheDocument();
    expect(bodyOf(posts(promotions.calls)[0])).toMatchObject({
      startsAt: `${year}-03-10T09:00`,
      endsAt: `${year}-03-20T21:00`,
    });
  });
});
