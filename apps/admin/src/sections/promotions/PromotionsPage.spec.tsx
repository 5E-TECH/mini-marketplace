import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { configure } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetApiStateForTests } from '@/api/client';
import { ADMIN, installFakeApi, MANAGER } from '@/test/fake-api';
import { installFakeProducts, makeProduct, makeProducts, type FakeProduct } from '@/test/fake-products';
import { inDays, installFakePromotions, makePromotion, type FakePromotion } from '@/test/fake-promotions';
import { renderApp } from '@/test/render-app';
import { setReducedMotion, setViewportWidth } from '@/test/viewport';

vi.setConfig({ testTimeout: 30_000 });
configure({ asyncUtilTimeout: 4_000 });

const rows = () => [...document.querySelectorAll<HTMLElement>('.adm-promo-table tbody tr.ant-table-row')];
const rowOf = (name: string) => rows().find((row) => row.querySelector('.adm-promo-name__link')?.textContent === name);
const waitRows = (count: number) => waitFor(() => expect(rows()).toHaveLength(count), { timeout: 6_000 });
const tab = (name: RegExp) => screen.getByRole('tab', { name });

const PROMOTIONS = () => [
  makePromotion(1, { nameUz: 'Kuzgi aksiya', productIds: [1, 2, 3] }),
  makePromotion(2, {
    nameUz: 'Yangi yil',
    status: 'SCHEDULED',
    scope: 'ALL',
    productIds: [],
    value: 15,
    startsAtLocal: inDays(10),
    endsAtLocal: inDays(20),
  }),
  makePromotion(3, {
    nameUz: 'Yozgi chegirma',
    status: 'ENDED',
    value: 30,
    startsAtLocal: inDays(-120),
    endsAtLocal: inDays(-90),
  }),
  makePromotion(4, {
    nameUz: 'Dam olish kunlari',
    status: 'DISABLED',
    type: 'AMOUNT',
    value: 25_000,
    scope: 'CATEGORIES',
    productIds: [],
    categoryIds: [2],
  }),
];

function setup(options: { promotions?: FakePromotion[]; products?: FakeProduct[]; me?: typeof ADMIN } = {}) {
  const api = installFakeApi({ me: options.me ?? ADMIN });
  const products = installFakeProducts(api, options.products ?? makeProducts(8));
  const promotions = installFakePromotions(api, options.promotions ?? PROMOTIONS(), () => products.products);
  return { api, products, promotions };
}

beforeEach(() => {
  resetApiStateForTests();
  setReducedMotion(true);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('aksiyalar ro‘yxati', () => {
  it('jadval: nom va muddat, chegirma va turi, qamrov, mahsulotlar soni, holat, «Saytda», amallar', async () => {
    const { promotions } = setup();
    renderApp('/promotions');
    expect(await screen.findByRole('heading', { level: 1, name: 'Aksiyalar' })).toBeInTheDocument();
    await waitRows(4);

    const active = rowOf('Kuzgi aksiya')!;
    expect(active).toHaveTextContent('−20%');
    expect(active).toHaveTextContent('Foiz');
    expect(active).toHaveTextContent('Tanlangan mahsulotlar');
    expect(active).toHaveTextContent(/Tugashiga \d+ kun/);
    expect(within(active).getByText('Faol')).toBeInTheDocument();
    await waitFor(() => expect(active.querySelector('.adm-promo-col-count')).toHaveTextContent('3'));
    expect(within(active).getByRole('switch', { name: 'Saytda: Kuzgi aksiya' })).toBeChecked();
    expect(within(active).getByRole('link', { name: 'Tahrirlash: Kuzgi aksiya' })).toHaveAttribute(
      'href',
      '/promotions/1',
    );
    expect(within(active).getByRole('link', { name: 'Nusxa olish: Kuzgi aksiya' })).toHaveAttribute(
      'href',
      '/promotions/new?copy=1',
    );

    const disabled = rowOf('Dam olish kunlari')!;
    expect(disabled.textContent?.replace(/\s/g, ' ')).toContain('−25 000 soʻm');
    expect(disabled).toHaveTextContent('Qatʼiy summa');
    expect(disabled).toHaveTextContent('«Poyabzal» kategoriyasi');
    expect(within(disabled).getByRole('switch', { name: 'Saytda: Dam olish kunlari' })).not.toBeChecked();

    // Rejalashtirilgan «Barcha mahsulotlar»: qo'llansa nechta (GET /admin/promotions/2 tahlili) — 8 ta nashr etilgan
    const scheduled = rowOf('Yangi yil')!;
    await waitFor(() => expect(scheduled.querySelector('.adm-promo-col-count')).toHaveTextContent('8'));
    expect(scheduled).toHaveTextContent(/Boshlanishiga \d+ kun/);
    // «Mahsulotlar» soni har qatorga bitta so'rov bilan (bir javob qolganlarini bekor qilmaydi)
    await waitFor(() => expect(document.querySelectorAll('.adm-promo-count-loading')).toHaveLength(0));
    const details = promotions.calls.filter((call) => /^GET \/admin\/promotions\/\d+$/.test(call));
    expect([...details].sort()).toEqual([1, 2, 3, 4].map((id) => `GET /admin/promotions/${id}`));
    expect(screen.getByText(/eng katta chegirma qoʻllanadi — chegirmalar qoʻshilmaydi/)).toBeInTheDocument();
  });

  it('TC7: holat tablari — sonlar va ro‘yxat server bilan mos, tab manzilda', async () => {
    const user = userEvent.setup();
    const { promotions } = setup();
    const { location } = renderApp('/promotions');
    await waitRows(4);
    expect(tab(/^Hammasi/)).toHaveTextContent('Hammasi 4');
    expect(tab(/^Faol/)).toHaveTextContent('1');
    expect(tab(/^Rejalashtirilgan/)).toHaveTextContent('1');
    expect(tab(/^Tugagan/)).toHaveTextContent('1');
    expect(tab(/^Oʻchirilgan/)).toHaveTextContent('1');

    await user.click(tab(/^Rejalashtirilgan/));
    expect(location()).toBe('/promotions?status=SCHEDULED');
    await waitRows(1);
    expect(rowOf('Yangi yil')).toBeDefined();

    // Klaviatura: o'ng strelka → keyingi tab
    tab(/^Rejalashtirilgan/).focus();
    await user.keyboard('{ArrowRight}');
    expect(location()).toBe('/promotions?status=ENDED');
    await waitRows(1);
    expect(rowOf('Yozgi chegirma')).toBeDefined();
    // Bitta so'rov — sonlar va ro'yxat bir javobdan
    expect(promotions.calls.filter((call) => call === 'GET /admin/promotions')).toHaveLength(1);
  });

  it('TC7: manzil bilan ochilgan tab; bo‘sh tab — «Bu holatda aksiya yoʻq»', async () => {
    setup({ promotions: [makePromotion(1, { nameUz: 'Kuzgi aksiya' })] });
    renderApp('/promotions?status=DISABLED');
    expect(await screen.findByText('Bu holatda aksiya yoʻq')).toBeInTheDocument();
    expect(tab(/^Oʻchirilgan/)).toHaveAttribute('aria-selected', 'true');
  });

  it('TC6: «Saytda» o‘chirilsa → «Oʻchirilgan», narxlar qaytadi; qayta yoqilsa — vaqt bo‘yicha holat', async () => {
    const user = userEvent.setup();
    const { promotions } = setup();
    renderApp('/promotions');
    await waitRows(4);
    await user.click(within(rowOf('Kuzgi aksiya')!).getByRole('switch', { name: 'Saytda: Kuzgi aksiya' }));
    expect(await screen.findByText('«Kuzgi aksiya» oʻchirildi — mahsulotlar eski narxga qaytdi')).toBeInTheDocument();
    expect(promotions.calls).toContain('POST /admin/promotions/1/disable');
    await waitFor(() => expect(within(rowOf('Kuzgi aksiya')!).getByText('Oʻchirilgan')).toBeInTheDocument());
    await waitFor(() => expect(tab(/^Oʻchirilgan/)).toHaveTextContent('2'));
    expect(tab(/^Faol/)).toHaveTextContent('0');

    await user.click(within(rowOf('Kuzgi aksiya')!).getByRole('switch', { name: 'Saytda: Kuzgi aksiya' }));
    expect(await screen.findByText(/«Kuzgi aksiya» saytda yoqildi/)).toBeInTheDocument();
    await waitFor(() => expect(within(rowOf('Kuzgi aksiya')!).getByText('Faol')).toBeInTheDocument());

    // Muddati o'tgan o'chirilgan aksiyani yoqish → «Tugagan» va ogohlantirish
    await user.click(within(rowOf('Yozgi chegirma')!).getByRole('switch', { name: 'Saytda: Yozgi chegirma' }));
    await waitFor(() => expect(within(rowOf('Yozgi chegirma')!).getByText('Oʻchirilgan')).toBeInTheDocument());
    await user.click(within(rowOf('Yozgi chegirma')!).getByRole('switch', { name: 'Saytda: Yozgi chegirma' }));
    expect(await screen.findByText(/«Yozgi chegirma» muddati tugagan — saytda koʻrinmaydi/)).toBeInTheDocument();
  });

  it('o‘chirish tasdiq so‘raydi: «Bekor qilish» — so‘rov yo‘q, «Oʻchirish» — DELETE', async () => {
    const user = userEvent.setup();
    const { promotions } = setup();
    renderApp('/promotions');
    await waitRows(4);
    await user.click(within(rowOf('Kuzgi aksiya')!).getByRole('button', { name: 'Oʻchirish: Kuzgi aksiya' }));
    let dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('«Kuzgi aksiya» oʻchirilsinmi?');
    expect(dialog).toHaveTextContent('darhol eski narxga qaytadi');
    await user.click(within(dialog).getByRole('button', { name: 'Bekor qilish' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(promotions.calls.some((call) => call.startsWith('DELETE'))).toBe(false);

    await user.click(within(rowOf('Kuzgi aksiya')!).getByRole('button', { name: 'Oʻchirish: Kuzgi aksiya' }));
    dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Oʻchirish' }));
    expect(await screen.findByText('«Kuzgi aksiya» oʻchirildi')).toBeInTheDocument();
    expect(promotions.calls).toContain('DELETE /admin/promotions/1');
    await waitRows(3);
    expect(tab(/^Hammasi/)).toHaveTextContent('3');
    // O'chirilgan qator tugmasi yo'q — fokus ro'yxatga (body'ga tushib qolmaydi)
    await waitFor(() => expect(screen.getByRole('tabpanel')).toHaveFocus());
  });

  it('«Saytda»: so‘rov paytida tugma fokusda va bosiladigan (disabled emas); tabdan chiqqan qator — fokus ro‘yxatga', async () => {
    const user = userEvent.setup();
    const { promotions } = setup();
    const real = globalThis.fetch;
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      if (new URL(String(input)).pathname === '/admin/promotions/1/disable') await gate;
      return real(input, init);
    });
    renderApp('/promotions?status=ACTIVE');
    await waitRows(1);
    const toggle = within(rowOf('Kuzgi aksiya')!).getByRole('switch', { name: 'Saytda: Kuzgi aksiya' });
    await user.click(toggle);
    await waitFor(() => expect(toggle).toHaveAttribute('aria-busy', 'true'));
    expect(toggle).toHaveFocus();
    expect(toggle).toBeEnabled();
    // Javob kelguncha qayta bosish — ikkinchi so'rov ketmaydi
    await user.click(toggle);
    release?.();
    expect(await screen.findByText('«Kuzgi aksiya» oʻchirildi — mahsulotlar eski narxga qaytdi')).toBeInTheDocument();
    // «Faol» tabida qator endi yo'q — fokus ro'yxatda
    await waitFor(() => expect(rows()).toHaveLength(0));
    expect(screen.getByRole('tabpanel')).toHaveFocus();
    expect(promotions.calls.filter((call) => call === 'POST /admin/promotions/1/disable')).toHaveLength(1);
  });

  it('sahifa URL’da: 2-sahifadan tahrirlashga o‘tib «Bekor qilish» — yana 2-sahifa; tab almashsa — 1-sahifa', async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 25 }, (_, index) =>
      makePromotion(index + 1, { nameUz: `Aksiya ${index + 1}`, productIds: [1] }),
    );
    setup({ promotions: many });
    const { location } = renderApp('/promotions');
    await waitRows(20);
    await user.click(screen.getByRole('button', { name: 'Sahifa 2' }));
    await waitRows(5);
    expect(location()).toBe('/promotions?page=2');
    const name = rows()[0]!.querySelector('.adm-promo-name__link')!.textContent!;
    await user.click(screen.getByRole('link', { name: `Tahrirlash: ${name}` }));
    expect(await screen.findByRole('heading', { level: 1, name })).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Bekor qilish' }));
    await waitFor(() => expect(location()).toBe('/promotions?page=2'));
    await waitRows(5);
    expect(rowOf(name)).toBeDefined();

    await user.click(tab(/^Faol/));
    expect(location()).toBe('/promotions?status=ACTIVE');
    await waitRows(20);
  });

  it('Q: tannarxdan past narx — faol va rejalashtirilgan aksiya uchun tepadagi ogohlantirish', async () => {
    setup({
      products: [
        makeProduct(1, { nameUz: 'Kuzgi kurtka, qora', price: 689_000, costPrice: 586_000 }),
        makeProduct(2, { nameUz: 'Jun sviter, bej', price: 300_000, costPrice: 280_000 }),
        makeProduct(3, { nameUz: 'Futbolka', price: 100_000, costPrice: 20_000 }),
      ],
      promotions: [
        makePromotion(1, {
          nameUz: 'Yangi yil',
          status: 'SCHEDULED',
          scope: 'ALL',
          startsAtLocal: inDays(10),
          endsAtLocal: inDays(20),
        }),
      ],
    });
    renderApp('/promotions');
    const note = await screen.findByText(/«Yangi yil» boshlansa, 2 ta mahsulot narxi tannarxdan past boʻladi:/);
    const box = note.closest('.adm-promo-note') as HTMLElement;
    expect(box).toHaveTextContent('Kuzgi kurtka, qora · Jun sviter, bej');
    expect(within(box).getByRole('link', { name: 'Koʻrish: Yangi yil' })).toHaveAttribute('href', '/promotions/1');
  });

  it('Menejer ham aksiyalar bilan ishlaydi', async () => {
    setup({ me: MANAGER });
    renderApp('/promotions');
    await waitRows(4);
    expect(screen.getByRole('link', { name: /Yangi aksiya/ })).toHaveAttribute('href', '/promotions/new');
  });

  it('ro‘yxat yuklanmasa — xabar va «Qayta yuklash»', async () => {
    const user = userEvent.setup();
    const { promotions } = setup();
    const real = globalThis.fetch;
    let fail = true;
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
      if (fail && new URL(String(input)).pathname === '/admin/promotions') {
        return Promise.resolve(
          new Response(JSON.stringify({ statusCode: 500, code: 'INTERNAL_ERROR', message: 'Serverda xato' }), {
            status: 500,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      return real(input, init);
    });
    renderApp('/promotions');
    expect(await screen.findByText('Aksiyalar yuklanmadi')).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Qayta yuklash' }));
    await waitRows(4);
    expect(promotions.calls).toContain('GET /admin/promotions');
  });

  // Ro'yxat orqa fonda qayta keladi (oyna fokusi — oxirgi yuklashdan 10 s o'tgan bo'lsa) yoki tab almashadi
  const again = {
    'ro‘yxat qayta kelganda': async () => {
      const now = Date.now;
      vi.spyOn(Date, 'now').mockImplementation(() => now() + 11_000);
      window.dispatchEvent(new Event('focus'));
    },
    'tab almashganda': async () => {
      await userEvent.setup().click(tab(/^Faol/));
      await waitRows(1);
    },
  };

  it.each(Object.keys(again))(
    '«Mahsulotlar» soni: 3 ta xatodan keyin «—»; %s yana so‘raladi va son chiqadi',
    async (when) => {
      const { promotions } = setup();
      const real = globalThis.fetch;
      let fail = true;
      let requests = 0;
      vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
        if (new URL(String(input)).pathname === '/admin/promotions/1' && (init?.method ?? 'GET') === 'GET') {
          requests += 1;
          if (fail) {
            return Promise.resolve(
              new Response(JSON.stringify({ statusCode: 500, code: 'INTERNAL_ERROR', message: 'Serverda xato' }), {
                status: 500,
                headers: { 'Content-Type': 'application/json' },
              }),
            );
          }
        }
        return real(input, init);
      });
      renderApp('/promotions');
      await waitRows(4);
      const count = () => rowOf('Kuzgi aksiya')!.querySelector('.adm-promo-col-count');
      // Boshqa qatorlar soni darhol; xato qatorda — yuklanish, keyin «—» (abadiy «Hisoblanmoqda» emas)
      await waitFor(() => expect(rowOf('Yangi yil')!.querySelector('.adm-promo-col-count')).toHaveTextContent('8'));
      await waitFor(() => expect(count()).toHaveTextContent(/^—$/), { timeout: 8_000 });
      expect(requests).toBe(3);
      expect(count()?.querySelector('.adm-promo-count-loading')).toBeNull();
      const lists = promotions.calls.filter((call) => call === 'GET /admin/promotions').length;

      fail = false;
      await again[when as keyof typeof again]();
      await waitFor(() => expect(count()).toHaveTextContent(/^3$/));
      expect(requests).toBe(4);
      if (when === 'ro‘yxat qayta kelganda') {
        expect(promotions.calls.filter((call) => call === 'GET /admin/promotions')).toHaveLength(lists + 1);
      }
    },
  );
});

describe('telefon (390 px)', () => {
  beforeEach(() => setViewportWidth(390));

  // 44 px o'lchamlarni jsdom o'lchay olmaydi — ular `promotions.css.spec.ts` da (CSS qoidalari) tekshiriladi
  it('S: kartalar — nom, chegirma, muddat, qamrov, holat, «Saytda» va amallar', async () => {
    const user = userEvent.setup();
    const { promotions } = setup();
    renderApp('/promotions');
    const card = await screen.findByRole('article', { name: 'Kuzgi aksiya' });
    expect(rows()).toHaveLength(0);
    expect(card).toHaveTextContent('−20%');
    await waitFor(() => expect(card).toHaveTextContent('Tanlangan mahsulotlar · 3 ta mahsulot'));
    expect(within(card).getByText('Faol')).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'Tahrirlash: Kuzgi aksiya' })).toHaveClass('adm-promo-icon-btn');
    // «Saytda» yozuvini bosish ham ishlaydi
    await user.click(within(card).getByText('Saytda'));
    await waitFor(() => expect(promotions.calls).toContain('POST /admin/promotions/1/disable'));
    expect(screen.getAllByRole('article')).toHaveLength(4);
  });
});
