import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { StrictMode, useState } from 'react';
import { FeedbackLayer } from '@/components/feedback/FeedbackLayer';
import { resetToasts, showToast } from '@/components/feedback/toast';
import { ProductActions } from '@/components/product/ProductActions';
import { getMessages } from '@/i18n';
import type { Locale } from '@/i18n/config';
import { I18nProvider } from '@/i18n/provider';
import { captureAttribution, resetAttributionMemory } from '@/lib/analytics/attribution';
import { clearCart } from '@/lib/cart/store';
import { resetMetaSentMemory } from '@/lib/meta/checkout';
import { clearQuickAttempt } from '@/lib/quick-order/form';
import { QuickOrder } from './QuickOrder';
import { OPEN_GUARD_MS } from './SheetDialog';

const navigation = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => navigation,
  usePathname: () => '/uz/product/paxta-futbolka',
}));

const PRODUCT = {
  id: 7,
  slug: 'paxta-futbolka',
  name: 'Paxta futbolka, oq',
  sku: 'NF-1001',
  basePrice: 189_000,
  image: null,
};
const TOKEN = '6f1c2d3e-4b5a-4c6d-8e9f-0a1b2c3d4e5f';
const plain = (value: string | null | undefined) => (value ?? '').replace(/[  ]/g, ' ');

/* ---------- API ---------- */

type Reply = (body: Record<string, unknown>, key: string) => Response | Promise<Response>;
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const apiError = (statusCode: number, code: string, extra: Record<string, unknown> = {}) =>
  json(statusCode, { statusCode, code, message: 'Xato', ...extra });
const created: Reply = () =>
  json(201, {
    number: 1042,
    publicToken: TOKEN,
    total: 151_000,
    tracking: { eventId: 'evt-1042', value: 151_000, currency: 'UZS', contentIds: ['7'], numItems: 1 },
  });

const api = { order: created as Reply };
const fetchMock = vi.fn<typeof fetch>();
const orderPosts = () =>
  fetchMock.mock.calls
    .filter(([input, init]) => new URL(String(input)).pathname === '/orders' && init?.method === 'POST')
    .map(([, init]) => ({
      body: JSON.parse(String(init?.body)) as Record<string, unknown>,
      key: (init?.headers as Record<string, string> | undefined)?.['Idempotency-Key'] ?? '',
    }));
const fbq = vi.fn();
const fbqEvents = (name: string) => fbq.mock.calls.filter((call) => call[1] === name);

/* ---------- Brauzer ---------- */

beforeAll(() => {
  // jsdom'da <dialog> modal rejimi yo'q
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.setAttribute('open', '');
    },
  });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value(this: HTMLDialogElement) {
      if (!this.hasAttribute('open')) return;
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    },
  });
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
    configurable: true,
    writable: true,
    value: () => {},
  });
  // Oyna yopilganda sahifa avvalgi joyiga qaytariladi (jsdom'da `scrollTo` yo'q)
  Object.defineProperty(window, 'scrollTo', { configurable: true, writable: true, value: vi.fn() });
});
afterAll(() => {
  delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>).showModal;
  delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>).close;
  delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView;
  Reflect.deleteProperty(window, 'scrollTo');
});

beforeEach(() => {
  api.order = created;
  navigation.refresh.mockReset();
  fbq.mockClear();
  window.fbq = fbq as unknown as typeof window.fbq;
  sessionStorage.clear();
  localStorage.clear();
  resetAttributionMemory();
  resetMetaSentMemory();
  clearQuickAttempt(PRODUCT.id);
  window.history.replaceState(null, '', '/uz/product/paxta-futbolka');
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    if (url.pathname === '/orders' && init?.method === 'POST') {
      const key = (init.headers as Record<string, string>)['Idempotency-Key'] ?? '';
      return api.order(JSON.parse(String(init.body)) as Record<string, unknown>, key);
    }
    return new Response(null, { status: 202 });
  });
  vi.stubEnv('NEXT_PUBLIC_API_URL', 'http://api.test');
  vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://nafis.uz');
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  delete window.fbq;
});

/* ---------- Yordamchilar ---------- */

function renderQuick({
  locale = 'uz',
  unitPrice = 151_000,
  maxQuantity = 15,
  strict = false,
  feedback = false,
}: { locale?: Locale; unitPrice?: number; maxQuantity?: number; strict?: boolean; feedback?: boolean } = {}) {
  const page = (
    <I18nProvider locale={locale} messages={getMessages(locale)}>
      <main>
        <QuickOrder
          product={PRODUCT}
          unitPrice={unitPrice}
          maxQuantity={maxQuantity}
          telegram="https://t.me/nafis_uz"
        />
      </main>
      {feedback && <FeedbackLayer />}
    </I18nProvider>
  );
  return render(strict ? <StrictMode>{page}</StrictMode> : page);
}

const trigger = () => screen.getByRole('button', { name: 'Bir klikda buyurtma' });
const dialogElement = () => document.querySelector('dialog') as HTMLDialogElement;
const sheet = () => within(dialogElement());
const submit = () => dialogElement().querySelector<HTMLButtonElement>('button[type="submit"]')!;
const nameInput = () => sheet().getByLabelText('Ismingiz') as HTMLInputElement;
const phoneInput = () => sheet().getByLabelText('Telefon raqam') as HTMLInputElement;

function openSheet() {
  fireEvent.click(trigger());
  expect(dialogElement()).toHaveAttribute('open');
}

function fill(name = 'FE09 Test', phone = '900000901') {
  fireEvent.change(nameInput(), { target: { value: name } });
  fireEvent.change(phoneInput(), { target: { value: phone } });
}

/** Sahifadagidek: «Miqdor», «Savatga qo'shish» va «Bir klikda buyurtma» bitta blokda (`ProductActions`) */
function renderOnPage({ maxQuantity = 15 }: { maxQuantity?: number } = {}) {
  return render(
    <I18nProvider locale="uz" messages={getMessages('uz')}>
      <main>
        <ProductActions
          product={{
            id: PRODUCT.id,
            slug: PRODUCT.slug,
            name: PRODUCT.name,
            availability: { code: 'IN_STOCK', label: 'Mavjud', canOrder: true, maxQuantity },
          }}
          unitPrice={151_000}
          shop={{ telegram: 'nafis_uz', phone: '+998712000000' }}
          locale="uz"
          quickOrder={
            <QuickOrder
              product={PRODUCT}
              unitPrice={151_000}
              maxQuantity={maxQuantity}
              telegram="https://t.me/nafis_uz"
            />
          }
        />
      </main>
    </I18nProvider>,
  );
}

const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;

/** Telefon maydoniga tugmama-tugma yozish (kursor oxirida, brauzerdagidek `input` hodisasi) */
async function typeKeys(input: HTMLInputElement, text: string) {
  for (const key of text) {
    const raw = `${input.value}${key}`;
    await act(async () => {
      valueSetter?.call(input, raw);
      input.setSelectionRange(raw.length, raw.length);
      input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: key }));
    });
  }
}

async function send() {
  await act(async () => {
    fireEvent.click(submit());
  });
}

/** Sichqoncha: bosildi (`down`), qo'yib yuborildi (`up`), `click` — brauzer uni ikkalasining umumiy otasiga yuboradi */
function press(down: Element, up: Element, click: Element, detail = 1) {
  fireEvent.pointerDown(down);
  fireEvent.pointerUp(up);
  fireEvent.click(click, { detail });
}

const backdropElement = () => dialogElement().querySelector('section')!.parentElement!;
/** Ochilgandan keyin {@link OPEN_GUARD_MS} o'tdi (ikki marta bosishdan himoya tugadi) */
const afterOpenGuard = () => vi.spyOn(Date, 'now').mockReturnValue(Date.now() + OPEN_GUARD_MS);
/** Yopilish asinxron (tarix qadami) — navbatdagi vazifalar tugashini kutish */
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)));

/* ---------- Testlar ---------- */

describe('«Bir klikda buyurtma» oynasi', () => {
  it('server HTML ida forma yo‘q; bosilganda oyna ochiladi, tarixga yozuv qo‘shiladi, InitiateCheckout bir marta', () => {
    renderQuick();
    expect(trigger()).toHaveAttribute('aria-haspopup', 'dialog');
    expect(dialogElement()).not.toHaveAttribute('open');
    expect(dialogElement().querySelector('form')).toBeNull();

    openSheet();
    expect(sheet().getByRole('heading', { name: 'Bir klikda buyurtma' })).toBeInTheDocument();
    expect(dialogElement()).toHaveAccessibleName('Bir klikda buyurtma');
    expect(Object.keys(window.history.state ?? {})).toContain('nafisQuickOrder');
    expect(sheet().getByText('Paxta futbolka, oq')).toBeInTheDocument();
    expect(plain(submit().textContent)).toBe('Buyurtma berish · 151 000 soʻm');
    expect(fbqEvents('InitiateCheckout')).toHaveLength(1);
    expect(fbqEvents('InitiateCheckout')[0]?.[2]).toMatchObject({ value: 151_000, content_ids: ['7'] });
  });

  it('TC3: miqdor o‘zgarsa — tugmadagi jami o‘zgaradi (qoldiqdan ortmaydi)', () => {
    renderQuick({ maxQuantity: 2 });
    openSheet();
    const increase = sheet().getByRole('button', { name: 'Koʻpaytirish' });
    fireEvent.click(increase);
    expect(plain(submit().textContent)).toBe('Buyurtma berish · 302 000 soʻm');
    expect(increase).toBeDisabled();
    fireEvent.click(sheet().getByRole('button', { name: 'Kamaytirish' }));
    expect(plain(submit().textContent)).toBe('Buyurtma berish · 151 000 soʻm');
  });

  it('TC2: telefon noto‘g‘ri — maydon ostida xabar, fokus maydonda, oyna ochiq, so‘rov ketmaydi', async () => {
    renderQuick();
    openSheet();
    fill('FE09 Test', '9012');
    await send();
    expect(phoneInput()).toHaveAttribute('aria-invalid', 'true');
    expect(phoneInput()).toHaveAccessibleDescription('Telefon raqamni toʻliq kiriting');
    expect(document.activeElement).toBe(phoneInput());
    expect(dialogElement()).toHaveAttribute('open');
    expect(orderPosts()).toHaveLength(0);

    fireEvent.change(phoneInput(), { target: { value: '' } });
    fireEvent.change(nameInput(), { target: { value: ' ' } });
    await send();
    expect(nameInput()).toHaveAttribute('aria-invalid', 'true');
    expect(document.activeElement).toBe(nameInput());
  });

  it('QA s3-01: telefon 998 bilan tugmama-tugma yozilsa — «90 123 45 67», buyurtma o‘sha raqamga', async () => {
    renderQuick();
    openSheet();
    fill('QA Test Tel', '');
    await typeKeys(phoneInput(), '998901234567');
    expect(phoneInput().value).toBe('90 123 45 67');
    await send();
    expect(orderPosts()[0]?.body.phone).toBe('+998901234567');
  });

  it("bunday raqam bo'lmaydi («09 012 34 56») — maydon ostida «noto‘g‘ri», so‘rov ketmaydi", async () => {
    renderQuick();
    openSheet();
    fill('QA Test Tel', '090123456');
    await send();
    expect(phoneInput()).toHaveAccessibleDescription('Telefon raqam notoʻgʻri. Masalan: 90 123 45 67');
    expect(document.activeElement).toBe(phoneInput());
    expect(orderPosts()).toHaveLength(0);
  });

  it('META-05 TC5: «Bir klikda» buyurtmasida reklama manbasi — utm, fbclid, tushgan sahifa', async () => {
    // Mijoz reklamadan katalogga tushdi, keyin mahsulot sahifasiga o'tdi (UTMsiz ichki havola)
    captureAttribution(
      'https://nafis.uz/uz/catalog/kiyim?utm_source=facebook&utm_medium=paid_social&utm_campaign=qishki&utm_content=Carousel%201&fbclid=fb.9',
      'https://m.facebook.com/',
    );
    captureAttribution('https://nafis.uz/uz/product/paxta-futbolka', 'https://nafis.uz/uz/catalog/kiyim');
    renderQuick();
    openSheet();
    fill();
    await send();
    expect(orderPosts()[0]?.body).toMatchObject({
      source: 'ONE_CLICK',
      utm: { source: 'facebook', medium: 'paid_social', campaign: 'qishki', content: 'Carousel 1' },
      fbclid: 'fb.9',
      landingPath: '/uz/catalog/kiyim',
      referrer: 'https://m.facebook.com/',
    });
  });

  it('META-05 C: UTMsiz kirish — «Bir klikda» buyurtmasida utm yo‘q («To‘g‘ridan-to‘g‘ri»)', async () => {
    captureAttribution('https://nafis.uz/uz/product/paxta-futbolka', '');
    renderQuick();
    openSheet();
    fill();
    await send();
    const [post] = orderPosts();
    expect(post?.body).not.toHaveProperty('utm');
    expect(post?.body).not.toHaveProperty('fbclid');
    expect(post?.body.landingPath).toBe('/uz/product/paxta-futbolka');
  });

  it('TC1 + C: ikki marta tez bosish — bitta buyurtma; tasdiq va raqam, Purchase bir marta', async () => {
    renderQuick();
    openSheet();
    fill();
    await act(async () => {
      fireEvent.click(submit());
      fireEvent.click(submit());
    });
    await screen.findByRole('heading', { name: 'Buyurtmangiz qabul qilindi' });
    // Tasdiqda yuborish tugmasi yo'q — qayta bosib bo'lmaydi
    expect(dialogElement().querySelector('button[type="submit"]')).toBeNull();

    const posts = orderPosts();
    expect(posts).toHaveLength(1);
    expect(posts[0]?.body).toMatchObject({
      source: 'ONE_CLICK',
      lang: 'uz',
      customerName: 'FE09 Test',
      phone: '+998900000901',
      items: [{ productId: 7, quantity: 1, price: 151_000 }],
      onPriceChange: 'ask',
    });
    expect(posts[0]?.key).toMatch(/^[A-Za-z0-9_-]{8,100}$/);
    expect(sheet().getByText('Buyurtma raqami: #1042')).toBeInTheDocument();
    expect(plain(sheet().getByText(/× 1 —/).textContent)).toContain('Paxta futbolka, oq × 1 — 151 000 soʻm');
    expect(document.activeElement).toBe(sheet().getByRole('heading', { name: 'Buyurtmangiz qabul qilindi' }));
    await waitFor(() => expect(fbqEvents('Purchase')).toHaveLength(1));
    expect(fbqEvents('Purchase')[0]?.[3]).toEqual({ eventID: 'evt-1042' });
    expect(
      sheet()
        .getByRole('link', { name: /Telegramda yozish/ })
        .getAttribute('href'),
    ).toContain('1042');
  });

  it('buyurtmadan keyin yopib qayta ochilsa — yangi forma (ism va telefon saqlanadi), yangi urinish', async () => {
    renderQuick();
    openSheet();
    fill();
    await send();
    await screen.findByRole('heading', { name: 'Buyurtmangiz qabul qilindi' });
    fireEvent.click(sheet().getAllByRole('button', { name: 'Yopish' })[0]!);
    await waitFor(() => expect(dialogElement()).not.toHaveAttribute('open'));
    openSheet();
    expect(nameInput().value).toBe('FE09 Test');
    expect(fbqEvents('InitiateCheckout')).toHaveLength(2);
    await send();
    expect(orderPosts()[1]?.key).not.toBe(orderPosts()[0]?.key);
  });

  it('C: oyna ochiq paytda mahsulot tugadi — tushunarli xabar, qayta yuborilmaydi, yopilgach sahifa yangilanadi', async () => {
    api.order = () =>
      apiError(409, 'CART_PROBLEMS', { details: { problems: [{ productId: 7, code: 'UNAVAILABLE', message: 'x' }] } });
    renderQuick();
    openSheet();
    fill();
    await send();
    const alert = await sheet().findByRole('alert');
    expect(alert).toHaveTextContent('Bu mahsulot hozircha sotuvda yoʻq.');
    const ask = within(alert).getByRole('link', { name: /Telegramda soʻrash/ });
    // Bildirishnoma xabarni ham, «Telegramda soʻrash» ni ham yopmaydi
    expect(alert.closest('[data-toast-avoid]')).not.toBeNull();
    expect(ask).toHaveAttribute('data-toast-avoid');
    expect(submit()).toHaveAttribute('aria-disabled', 'true');
    expect(submit()).toHaveTextContent('Hozircha sotuvda yoʻq');
    await send();
    expect(orderPosts()).toHaveLength(1);
    expect(navigation.refresh).not.toHaveBeenCalled();
    fireEvent.click(sheet().getAllByRole('button', { name: 'Yopish' })[0]!);
    await waitFor(() => expect(navigation.refresh).toHaveBeenCalledTimes(1));
  });

  it('C: tugagani uchun sahifa yangilanib tugma yo‘qolsa — fokus shu blokdagi «Telegramda so‘rash» ga o‘tadi', async () => {
    api.order = () =>
      apiError(409, 'CART_PROBLEMS', { details: { problems: [{ productId: 7, code: 'UNAVAILABLE', message: 'x' }] } });
    function Actions() {
      const [canOrder, setCanOrder] = useState(true);
      // router.refresh() asinxron: yangi sahifa serverdan kelguncha oyna yopilib, fokus tugmaga qaytgan bo'ladi
      navigation.refresh.mockImplementation(() => {
        setTimeout(() => act(() => setCanOrder(false)), 0);
      });
      return (
        <I18nProvider locale="uz" messages={getMessages('uz')}>
          <div>
            <button type="button" disabled>
              Hozircha sotuvda yoʻq
            </button>
            {canOrder ? (
              <QuickOrder product={PRODUCT} unitPrice={151_000} maxQuantity={15} telegram={null} />
            ) : (
              <a href="https://t.me/nafis_uz">Telegramda soʻrash</a>
            )}
          </div>
        </I18nProvider>
      );
    }
    render(<Actions />);
    openSheet();
    fill();
    await send();
    await sheet().findByRole('alert');
    fireEvent.click(sheet().getAllByRole('button', { name: 'Yopish' })[0]!);
    await waitFor(() => expect(navigation.refresh).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Telegramda soʻrash' })));
  });

  it('qoldiq kamaydi — miqdor qoldiqqa tushadi, xabar, qayta yuborsa bo‘ladi', async () => {
    api.order = () =>
      apiError(409, 'CART_PROBLEMS', {
        details: { problems: [{ productId: 7, code: 'INSUFFICIENT_STOCK', message: 'x', available: 1 }] },
      });
    renderQuick();
    openSheet();
    fill();
    fireEvent.click(sheet().getByRole('button', { name: 'Koʻpaytirish' }));
    fireEvent.click(sheet().getByRole('button', { name: 'Koʻpaytirish' }));
    await send();
    expect(await sheet().findByRole('alert')).toHaveTextContent('Hozir faqat 1 dona bor');
    expect(plain(submit().textContent)).toBe('Buyurtma berish · 151 000 soʻm');
    expect(submit()).not.toHaveAttribute('aria-disabled');
    expect(orderPosts()[0]?.body.items).toEqual([{ productId: 7, quantity: 3, price: 151_000 }]);
  });

  it('takroriy buyurtma — savol; tasdiqlansa confirmDuplicate bilan, o‘sha kalit (409 kalitni band qilmaydi)', async () => {
    let calls = 0;
    api.order = (body, key) => {
      calls += 1;
      return calls === 1 ? apiError(409, 'DUPLICATE_ORDER', { details: { secondsAgo: 20 } }) : created(body, key);
    };
    renderQuick();
    openSheet();
    fill();
    await send();
    const question = await sheet().findByRole('alertdialog');
    expect(document.activeElement).toBe(question);
    await act(async () => {
      fireEvent.click(within(question).getByRole('button', { name: 'Ha, yana buyurtma berish' }));
    });
    await screen.findByRole('heading', { name: 'Buyurtmangiz qabul qilindi' });
    const [first, second] = orderPosts();
    expect(second?.body.confirmDuplicate).toBe(true);
    expect(second?.key).toBe(first?.key);
  });

  it('savol ochiq turganda asosiy tugma va Enter qayta yubormaydi — fokus savolga qaytadi', async () => {
    api.order = () => apiError(409, 'DUPLICATE_ORDER', { details: { secondsAgo: 20 } });
    renderQuick();
    openSheet();
    fill();
    await send();
    const question = await sheet().findByRole('alertdialog');
    act(() => phoneInput().focus());
    await send();
    expect(document.activeElement).toBe(question);
    // Telefon maydonida Enter (forma yuboriladi)
    act(() => phoneInput().focus());
    await act(async () => {
      fireEvent.submit(phoneInput().form!);
    });
    expect(document.activeElement).toBe(question);
    expect(sheet().getByRole('alertdialog')).toBe(question);
    expect(orderPosts()).toHaveLength(1);
  });

  it('takror buyurtma tasdig‘i eslab qolinadi: yangi narx va «Qayta urinish» ham shu tasdiq bilan; raqam o‘zgarsa — yo‘q', async () => {
    const replies: Reply[] = [
      () => apiError(409, 'DUPLICATE_ORDER', { details: { secondsAgo: 20 } }),
      () =>
        apiError(409, 'PRICE_CHANGED', {
          details: { priceChanges: [{ productId: 7, name: 'x', was: 151_000, now: 189_000 }], total: 189_000 },
        }),
      () => {
        throw new TypeError('Failed to fetch');
      },
      () => apiError(429, 'RATE_LIMITED', { details: { retryAfterSeconds: 42 } }),
    ];
    api.order = (body, key) => (replies.shift() ?? created)(body, key);
    renderQuick();
    openSheet();
    fill();
    await send();
    await act(async () => {
      fireEvent.click(await sheet().findByRole('button', { name: 'Ha, yana buyurtma berish' }));
    });
    await waitFor(() => expect(plain(sheet().getByRole('alertdialog').textContent)).toContain('189 000'));
    await act(async () => {
      fireEvent.click(within(sheet().getByRole('alertdialog')).getAllByRole('button')[0]!);
    });
    await act(async () => {
      fireEvent.click(await sheet().findByRole('button', { name: 'Qayta urinish' }));
    });
    expect(await sheet().findByText(/42 soniyadan keyin/)).toBeInTheDocument();
    expect(orderPosts().map((post) => post.body.confirmDuplicate)).toEqual([undefined, true, true, true]);
    expect(new Set(orderPosts().map((post) => post.key)).size).toBe(1);

    // Boshqa raqam — boshqa buyurtmachi: tasdiq unutiladi
    fireEvent.change(phoneInput(), { target: { value: '900000902' } });
    await send();
    await screen.findByRole('heading', { name: 'Buyurtmangiz qabul qilindi' });
    expect(orderPosts()[4]?.body.confirmDuplicate).toBeUndefined();
  });

  it('narx o‘zgardi — yangi narx so‘raladi, tasdiqlansa yangi narx bilan', async () => {
    let calls = 0;
    api.order = (body, key) => {
      calls += 1;
      return calls === 1
        ? apiError(409, 'PRICE_CHANGED', {
            details: { priceChanges: [{ productId: 7, name: 'x', was: 151_000, now: 189_000 }], total: 189_000 },
          })
        : created(body, key);
    };
    renderQuick();
    openSheet();
    fill();
    await send();
    const question = await sheet().findByRole('alertdialog');
    expect(plain(question.textContent)).toContain('189 000');
    await act(async () => {
      fireEvent.click(within(question).getAllByRole('button')[0]!);
    });
    await screen.findByRole('heading', { name: 'Buyurtmangiz qabul qilindi' });
    expect(orderPosts()[1]?.body.items).toEqual([{ productId: 7, quantity: 1, price: 189_000 }]);
  });

  it('yangi narx tasdiqlangach internet uzilsa — «Qayta urinish» yangi narx bilan, savol teskari chiqmaydi', async () => {
    let calls = 0;
    api.order = (body, key) => {
      calls += 1;
      if (calls === 1)
        return apiError(409, 'PRICE_CHANGED', {
          details: { priceChanges: [{ productId: 7, name: 'x', was: 151_000, now: 189_000 }], total: 189_000 },
        });
      if (calls === 2) throw new TypeError('Failed to fetch');
      return created(body, key);
    };
    renderQuick();
    openSheet();
    fill();
    await send();
    const question = await sheet().findByRole('alertdialog');
    // Oyna endi server narxi bilan: tugmadagi jami ham yangi
    expect(plain(submit().textContent)).toBe('Buyurtma berish · 189 000 soʻm');
    await act(async () => {
      fireEvent.click(within(question).getAllByRole('button')[0]!);
    });
    await act(async () => {
      fireEvent.click(await sheet().findByRole('button', { name: 'Qayta urinish' }));
    });
    expect(sheet().queryByRole('alertdialog')).toBeNull();
    await screen.findByRole('heading', { name: 'Buyurtmangiz qabul qilindi' });
    expect(orderPosts().map((post) => (post.body.items as { price: number }[])[0]?.price)).toEqual([
      151_000, 189_000, 189_000,
    ]);
  });

  it('buyurtma yuborilayotganda oyna yopildi — buyurtma tugaydi; tasdiqni ko‘rish uchun ochilsa InitiateCheckout qayta ketmaydi', async () => {
    let release: () => void = () => {};
    api.order = (body, key) =>
      new Promise<Response>((resolve) => {
        release = () => resolve(created(body, key) as Response);
      });
    renderQuick();
    openSheet();
    fill();
    await send();
    fireEvent.click(sheet().getAllByRole('button', { name: 'Yopish' })[0]!);
    await waitFor(() => expect(dialogElement()).not.toHaveAttribute('open'));
    await act(async () => release());
    await waitFor(() => expect(fbqEvents('Purchase')).toHaveLength(1));
    openSheet();
    expect(sheet().getByRole('heading', { name: 'Buyurtmangiz qabul qilindi' })).toBeInTheDocument();
    expect(fbqEvents('InitiateCheckout')).toHaveLength(1);
    expect(orderPosts()).toHaveLength(1);
  });

  it('juda ko‘p urinish va internet uzilishi — xabar va «Qayta urinish» (o‘sha kalit bilan)', async () => {
    let calls = 0;
    api.order = (body, key) => {
      calls += 1;
      if (calls === 1) return apiError(429, 'RATE_LIMITED', { details: { retryAfterSeconds: 42 } });
      if (calls === 2) throw new TypeError('Failed to fetch');
      return created(body, key);
    };
    renderQuick();
    openSheet();
    fill();
    await send();
    expect(await sheet().findByRole('alert')).toHaveTextContent('42 soniyadan keyin');
    await act(async () => {
      fireEvent.click(sheet().getByRole('button', { name: 'Qayta urinish' }));
    });
    await waitFor(() => expect(orderPosts()).toHaveLength(2));
    await act(async () => {
      fireEvent.click(await sheet().findByRole('button', { name: 'Qayta urinish' }));
    });
    await screen.findByRole('heading', { name: 'Buyurtmangiz qabul qilindi' });
    expect(new Set(orderPosts().map((post) => post.key)).size).toBe(1);
  });

  it('server telefonni rad etdi — maydon ostida xabar', async () => {
    api.order = () => apiError(400, 'VALIDATION', { fields: [{ field: 'phone', message: 'Telefon notoʻgʻri' }] });
    renderQuick();
    openSheet();
    fill();
    await send();
    await waitFor(() => expect(phoneInput()).toHaveAttribute('aria-invalid', 'true'));
    expect(document.activeElement).toBe(phoneInput());
  });

  it('ruscha: matnlar va narx', () => {
    renderQuick({ locale: 'ru' });
    fireEvent.click(screen.getByRole('button', { name: 'Купить в один клик' }));
    expect(sheet().getByRole('heading', { name: 'Заказ в один клик' })).toBeInTheDocument();
    expect(plain(submit().textContent)).toBe('Оформить заказ · 151 000 сум');
  });
});

describe('Sahifadagi «Miqdor» (QA s3-04)', () => {
  beforeEach(() => clearCart());
  afterEach(() => clearCart());

  const pageStep = (name: 'Koʻpaytirish' | 'Kamaytirish') =>
    within(screen.getByRole('main'))
      .getAllByRole('button', { name })
      .find((button) => !dialogElement().contains(button))!;
  const close = async () => {
    fireEvent.click(sheet().getByRole('button', { name: 'Yopish' }));
    await waitFor(() => expect(dialogElement()).not.toHaveAttribute('open'));
  };

  it('sahifada 3 tanlangan — oyna 3 bilan ochiladi (jami 453 000), buyurtmada ham 3', async () => {
    renderOnPage();
    fireEvent.click(pageStep('Koʻpaytirish'));
    fireEvent.click(pageStep('Koʻpaytirish'));
    openSheet();
    expect(plain(submit().textContent)).toBe('Buyurtma berish · 453 000 soʻm');
    expect(fbqEvents('InitiateCheckout')[0]?.[2]).toMatchObject({ value: 453_000, num_items: 3 });
    fill();
    await send();
    expect(orderPosts()[0]?.body.items).toEqual([{ productId: 7, quantity: 3, price: 151_000 }]);
  });

  it('oynada o‘zgartirilgan miqdor yopib-ochilganda qoladi; sahifada qayta tanlansa — sahifadagisi', async () => {
    renderOnPage();
    fireEvent.click(pageStep('Koʻpaytirish'));
    openSheet();
    expect(plain(submit().textContent)).toBe('Buyurtma berish · 302 000 soʻm');
    fireEvent.click(sheet().getByRole('button', { name: 'Koʻpaytirish' }));
    expect(plain(submit().textContent)).toBe('Buyurtma berish · 453 000 soʻm');
    await close();
    openSheet();
    expect(plain(submit().textContent)).toBe('Buyurtma berish · 453 000 soʻm');
    await close();
    fireEvent.click(pageStep('Kamaytirish'));
    openSheet();
    expect(plain(submit().textContent)).toBe('Buyurtma berish · 151 000 soʻm');
  });

  it('qoldiqdan ko‘p bo‘lmaydi: sahifa miqdori oyna chegarasiga tushiriladi', () => {
    renderOnPage({ maxQuantity: 2 });
    fireEvent.click(pageStep('Koʻpaytirish'));
    expect(pageStep('Koʻpaytirish')).toBeDisabled();
    openSheet();
    expect(plain(submit().textContent)).toBe('Buyurtma berish · 302 000 soʻm');
    expect(sheet().getByRole('button', { name: 'Koʻpaytirish' })).toBeDisabled();
  });
});

describe('Oynani yopish (TC7) va «Orqaga» (S)', () => {
  const closed = async () => {
    // Oynaning yopilishi va tarix qadami — alohida vazifalar: × oynani darhol yopishi mumkin, avvalgi Esc ning `back()`
    // i esa hali navbatda (jsdom uni ikki `setImmediate` da bajaradi). Ikkalasi ham tugashi kutiladi
    await waitFor(() => {
      expect(dialogElement()).not.toHaveAttribute('open');
      expect(Object.keys(window.history.state ?? {})).not.toContain('nafisQuickOrder');
    });
    expect(document.activeElement).toBe(trigger());
  };

  it('Esc — yopiladi, fokus tugmaga qaytadi, tarix yozuvi olib tashlanadi', async () => {
    renderQuick();
    openSheet();
    const cancel = new Event('cancel', { cancelable: true });
    fireEvent(dialogElement(), cancel);
    expect(cancel.defaultPrevented).toBe(true);
    await closed();
  });

  it('× — yopiladi', async () => {
    renderQuick();
    openSheet();
    fireEvent.click(sheet().getByRole('button', { name: 'Yopish' }));
    await closed();
  });

  it('tashqarini bosish — yopiladi; ichini bosish va fon bilan ichkari orasidagi belgilash — yopmaydi', async () => {
    renderQuick();
    openSheet();
    const clock = afterOpenGuard();
    const back = vi.spyOn(window.history, 'back');
    const panel = dialogElement().querySelector('section')!;
    const backdrop = backdropElement();
    press(panel, panel, panel);
    // Brauzer `click` ni bosilgan va qo'yib yuborilgan joylarning umumiy otasiga — fonga yuboradi
    press(nameInput(), backdrop, backdrop);
    press(backdrop, nameInput(), backdrop);
    await settle();
    expect(back).not.toHaveBeenCalled();
    expect(dialogElement()).toHaveAttribute('open');
    press(backdrop, backdrop, backdrop);
    await closed();
    expect(back).toHaveBeenCalledTimes(1);
    back.mockRestore();
    clock.mockRestore();
  });

  it('ochuvchi tugmani ikki marta bosish (tegish) — ikkinchisi fonga tushsa ham oyna ochiq qoladi', async () => {
    renderQuick();
    const back = vi.spyOn(window.history, 'back');
    openSheet();
    // Ikkinchi bosish ochilishdan keyin darhol (sensorli ekranda `detail` 1 bo'lishi ham mumkin)
    press(backdropElement(), backdropElement(), backdropElement(), 2);
    press(backdropElement(), backdropElement(), backdropElement());
    // Sekin ikki marta bosish: himoya vaqti o'tgan, lekin bu ketma-ket bosishning ikkinchisi
    const clock = afterOpenGuard();
    press(backdropElement(), backdropElement(), backdropElement(), 2);
    await settle();
    expect(back).not.toHaveBeenCalled();
    expect(dialogElement()).toHaveAttribute('open');
    // Oddiy bosish — yopiladi
    press(backdropElement(), backdropElement(), backdropElement());
    await closed();
    expect(back).toHaveBeenCalledTimes(1);
    back.mockRestore();
    clock.mockRestore();
  });

  it('oyna ochiq turganda sahifa qayta yuklangan — ortiqcha tarix yozuvidan bir qadam orqaga (StrictMode da ham bir marta)', async () => {
    window.history.pushState({ nafisQuickOrder: 'eski-ochilish' }, '');
    const back = vi.spyOn(window.history, 'back');
    renderQuick({ strict: true });
    await waitFor(() => expect(Object.keys(window.history.state ?? {})).not.toContain('nafisQuickOrder'));
    await settle();
    expect(back).toHaveBeenCalledTimes(1);
    expect(dialogElement()).not.toHaveAttribute('open');
    expect(window.location.pathname).toBe('/uz/product/paxta-futbolka');
    back.mockRestore();
  });

  it('oddiy skrollbarli desktop: skrollbar o‘rniga sahifaga chekinish (oq chiziq qolmaydi), yopilgach tiklanadi', async () => {
    const html = document.documentElement;
    Object.defineProperty(html, 'clientWidth', { configurable: true, value: window.innerWidth - 15 });
    renderQuick();
    openSheet();
    expect(html.style.overflow).toBe('hidden');
    expect(html.style.scrollbarGutter).toBe('');
    expect(document.body.style.paddingRight).toBe('15px');
    fireEvent.click(sheet().getByRole('button', { name: 'Yopish' }));
    await closed();
    expect(html.style.overflow).toBe('');
    expect(document.body.style.paddingRight).toBe('');
    Reflect.deleteProperty(html, 'clientWidth');
  });

  it('Esc va × ketma-ket (tarix qadami tugaguncha) — tarixdan faqat bitta qadam orqaga', async () => {
    renderQuick();
    openSheet();
    const back = vi.spyOn(window.history, 'back');
    fireEvent(dialogElement(), new Event('cancel', { cancelable: true }));
    fireEvent.click(sheet().getByRole('button', { name: 'Yopish' }));
    await closed();
    expect(back).toHaveBeenCalledTimes(1);
    back.mockRestore();
  });

  it('oyna ochiq paytda sahifa yangilansa (Next tarix belgisini o‘chiradi) — × baribir oyna yozuvini olib tashlaydi', async () => {
    renderQuick();
    openSheet();
    // `router.refresh()`: Next yozuvni `replaceState` bilan o'z holati bilan qayta yozadi
    window.history.replaceState({ __NA: true }, '');
    const back = vi.spyOn(window.history, 'back');
    fireEvent.click(sheet().getByRole('button', { name: 'Yopish' }));
    await closed();
    expect(back).toHaveBeenCalledTimes(1);
    expect(window.location.pathname).toBe('/uz/product/paxta-futbolka');
    back.mockRestore();
  });

  it('S: klaviatura ochilsa oyna ko‘rinadigan qismga sig‘adi, faol maydon ko‘rinib turadi; yopilgach tozalanadi', async () => {
    const viewport = Object.assign(new EventTarget(), { offsetTop: 0, height: 800, scale: 1 });
    vi.stubGlobal('visualViewport', viewport);
    renderQuick();
    openSheet();
    const dialog = dialogElement();
    const panel = dialog.querySelector('section')!;
    const field = phoneInput().closest('[data-sheet-field]')!;
    let scrollTop = 0;
    Object.defineProperty(panel, 'scrollTop', {
      configurable: true,
      get: () => scrollTop,
      set: (value: number) => {
        scrollTop = value;
      },
    });
    const box = (top: number, bottom: number) =>
      ({ top, bottom, left: 0, right: 390, width: 390, height: bottom - top, x: 0, y: top }) as DOMRect;
    // Ekran 800 px; klaviatura ochilgach ko'rinadigan qism 460 px, oyna (chekinish bilan) shu qismga sig'gan
    const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this === dialog) return box(0, 800);
      if (this === panel) return box(100, 460);
      if (this === field) return box(600 - scrollTop, 680 - scrollTop);
      return box(0, 0);
    });

    viewport.height = 460;
    act(() => {
      viewport.dispatchEvent(new Event('resize'));
    });
    expect(dialog.style.getPropertyValue('--sheet-inset-bottom')).toBe('340px');
    expect(dialog.style.getPropertyValue('--sheet-inset-top')).toBe('0px');

    act(() => phoneInput().focus());
    fireEvent.focusIn(phoneInput());
    // Maydon (va ostidagi xato) ko'rinadigan qismning pastki chetidan 12 px yuqorida
    expect(scrollTop).toBe(680 + 12 - 460);

    fireEvent.click(sheet().getByRole('button', { name: 'Yopish' }));
    await closed();
    expect(dialog.style.getPropertyValue('--sheet-inset-bottom')).toBe('');
    rect.mockRestore();
  });

  it('telefonning «Orqaga» tugmasi — oyna yopiladi, sahifa joyida', async () => {
    renderQuick();
    openSheet();
    act(() => window.history.back());
    await closed();
    expect(window.location.pathname).toBe('/uz/product/paxta-futbolka');
  });

  it('yopilib qayta ochilsa yozilgan ism va telefon saqlanadi', async () => {
    renderQuick();
    openSheet();
    fill('Dilnoza', '901234567');
    fireEvent.click(sheet().getByRole('button', { name: 'Yopish' }));
    await closed();
    openSheet();
    expect(nameInput().value).toBe('Dilnoza');
    expect(fbqEvents('InitiateCheckout')).toHaveLength(1);
  });
});

describe('Bildirishnomalar oyna ichida (FE-13): tugmalarni yopmaydi', () => {
  const spies: { mockRestore(): void }[] = [];
  afterEach(() => {
    act(() => resetToasts());
    spies.splice(0).forEach((spy) => spy.mockRestore());
  });

  /** jsdom: `open` atributli <dialog> — modal (`:modal`), bildirishnomalar unga ko'chadi */
  function modalDialogs() {
    const matches = Element.prototype.matches;
    spies.push(
      vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector: string) {
        return selector === ':modal' ? this instanceof HTMLDialogElement && this.open : matches.call(this, selector);
      }),
    );
  }

  /** 390×844: bildirishnoma pastdan 16 px, balandligi 60 (768–828); `box` — to'siq o'rni (yo'q bo'lsa — chizilmagan) */
  function layout(box: (element: Element) => [number, number] | undefined) {
    spies.push(
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        const [top, bottom] = box(this) ?? [828, 828];
        return { top, bottom, left: 16, right: 374, width: 358, height: bottom - top, x: 16, y: top } as DOMRect;
      }),
      vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(60),
      vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(844),
    );
  }

  const toastRegion = () => sheet().getByRole('region', { name: 'Bildirishnomalar' });
  const lift = () => toastRegion().style.getPropertyValue('--toast-lift');

  it('oflayn xabari oynada — «Buyurtma berish» va oferta qatori ustiga ko‘tariladi (390 px)', async () => {
    modalDialogs();
    renderQuick({ feedback: true });
    openSheet();
    // Toaster ochiq oynani `open` atributi kuzatuvchisidan (mikrovazifa) biladi
    await act(async () => {
      await Promise.resolve();
    });
    const footer = submit().closest('[data-toast-avoid]')!;
    expect(footer).toContainElement(sheet().getByRole('link', { name: /ommaviy oferta/ }));
    // Pastki panel: tugma (56) + oferta (36) — 716…812
    layout((element) => (element === footer ? [716, 812] : undefined));
    spies.push(vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false));
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(toastRegion()).toHaveTextContent('Internet aloqasi yoʻq');
    expect(lift()).toBe(`${828 - 716 + 12}px`);

    // Boshqa bildirishnoma ham (ikkalasi bir ustunda) — o'sha joydan
    act(() => {
      showToast({ title: 'Savatga qoʻshildi' });
    });
    expect(lift()).toBe(`${828 - 716 + 12}px`);
  });

  it('bildirishnoma ekranda turganda savol paydo bo‘lsa — ko‘tarilish qayta hisoblanadi (yangi tugunlar ham kuzatiladi)', async () => {
    api.order = () => apiError(409, 'DUPLICATE_ORDER', { details: { secondsAgo: 20 } });
    modalDialogs();
    renderQuick({ feedback: true });
    openSheet();
    await act(async () => {
      await Promise.resolve();
    });
    const footer = submit().closest('[data-toast-avoid]')!;
    // Panel pastga tekislangan: savol pastki panel ustida o'sadi (500…704), tugma joyida qoladi, hech narsa surilmaydi
    layout((element) =>
      element === footer ? [716, 812] : element.matches('[role="alertdialog"]') ? [500, 704] : undefined,
    );
    fill();
    act(() => {
      showToast({ kind: 'error', title: 'Savat toʻla' });
    });
    expect(lift()).toBe(`${828 - 716 + 12}px`);
    await send();
    await sheet().findByRole('alertdialog');
    // Savol (matni va tugmalari) bildirishnoma ostida qolmaydi
    await waitFor(() => expect(lift()).toBe(`${828 - 500 + 12}px`));
  });

  it('Esc bildirishnomada — faqat u yopiladi, oyna ochiq (tarix yozuvi joyida); keyingi Esc — oynani yopadi', async () => {
    modalDialogs();
    renderQuick({ feedback: true });
    openSheet();
    await act(async () => {
      await Promise.resolve();
    });
    const phone = phoneInput();
    act(() => phone.focus());
    act(() => {
      showToast({ kind: 'error', title: 'Savat toʻla' });
    });
    const close = within(toastRegion()).getByRole('button', { name: 'Yopish' });
    fireEvent.focusIn(close, { relatedTarget: phone });
    act(() => close.focus());
    // Esc ning standart harakati (oynani yopish) bekor qilinadi
    expect(fireEvent.keyDown(close, { key: 'Escape' })).toBe(false);
    expect(sheet().queryByRole('region', { name: 'Bildirishnomalar' })).toBeNull();
    // Standart harakatni e'tiborsiz qoldiradigan brauzer baribir `cancel` yuborsa ham — oyna yopilmaydi
    const cancel = new Event('cancel', { cancelable: true });
    act(() => {
      dialogElement().dispatchEvent(cancel);
    });
    expect(cancel.defaultPrevented).toBe(true);
    await settle();
    expect(dialogElement()).toHaveAttribute('open');
    expect(Object.keys(window.history.state ?? {})).toContain('nafisQuickOrder');
    expect(phone).toHaveFocus();

    // Keyingi Esc (bildirishnomasiz) — oynaniki: yopiladi, tarix yozuvi olib tashlanadi
    act(() => {
      dialogElement().dispatchEvent(new Event('cancel', { cancelable: true }));
    });
    await waitFor(() => {
      expect(dialogElement()).not.toHaveAttribute('open');
      expect(Object.keys(window.history.state ?? {})).not.toContain('nafisQuickOrder');
    });
  });

  it('oflayn xabarida Esc («Yopish» yo‘q) — FE-13 bo‘yicha odatdagidek oynani yopadi', async () => {
    modalDialogs();
    renderQuick({ feedback: true });
    openSheet();
    await act(async () => {
      await Promise.resolve();
    });
    spies.push(vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false));
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    const retry = within(toastRegion()).getByRole('button', { name: 'Qayta urinish' });
    act(() => retry.focus());
    expect(fireEvent.keyDown(retry, { key: 'Escape' })).toBe(true);
    act(() => {
      dialogElement().dispatchEvent(new Event('cancel', { cancelable: true }));
    });
    await waitFor(() => expect(dialogElement()).not.toHaveAttribute('open'));
  });

  it('savol va xato bloklari (matni bilan) va ularning tugmalari, «Rahmat» ekranidagi tugmalar ham to‘siq', async () => {
    let calls = 0;
    api.order = (body, key) => {
      calls += 1;
      if (calls === 1) return apiError(409, 'DUPLICATE_ORDER', { details: { secondsAgo: 20 } });
      if (calls === 2) throw new TypeError('Failed to fetch');
      return created(body, key);
    };
    renderQuick();
    openSheet();
    fill();
    await send();
    const question = await sheet().findByRole('alertdialog');
    // Savol matni bilan (bildirishnoma uni ham yopmaydi), tugmalar qatori — alohida ham
    expect(question).toHaveAttribute('data-toast-avoid');
    const confirm = within(question).getByRole('button', { name: 'Ha, yana buyurtma berish' });
    const buttons = confirm.closest('[data-toast-avoid]');
    expect(buttons).not.toBe(question);
    expect(buttons).toContainElement(within(question).getByRole('button', { name: 'Yoʻq' }));

    await act(async () => {
      fireEvent.click(confirm);
    });
    const retry = await sheet().findByRole('button', { name: 'Qayta urinish' });
    const alert = retry.closest('[role="alert"]')!;
    expect(alert).toHaveTextContent('Buyurtma yuborilmadi');
    expect(alert.closest('[data-toast-avoid]')).not.toBeNull();
    expect(retry.closest('[data-toast-avoid]')).not.toBe(alert.closest('[data-toast-avoid]'));

    await act(async () => {
      fireEvent.click(retry);
    });
    await sheet().findByRole('heading', { name: 'Buyurtmangiz qabul qilindi' });
    const actions = sheet().getByRole('link', { name: 'Xaridni davom ettirish' }).closest('[data-toast-avoid]');
    expect(actions).toContainElement(sheet().getByRole('link', { name: /Telegram/ }));
  });
});
