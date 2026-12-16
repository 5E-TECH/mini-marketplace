import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import CartPage, { generateMetadata } from '@/app/[locale]/(site)/cart/page';
import ThankYouPage, { generateMetadata as thankYouMetadata } from '@/app/[locale]/(site)/cart/thank-you/[token]/page';
import { FLOATING_HIDDEN } from '@/components/product/FloatingContactGuard';
import { getMessages } from '@/i18n';
import type { Locale } from '@/i18n/config';
import { I18nProvider } from '@/i18n/provider';
import type { CartProblem, CartQuote, CreateOrderBody, PriceChange, QuoteRequest, ThankYou } from '@/lib/api/orders';
import type { DeliveryPrices, SiteConfig } from '@/lib/api/types';
import { captureAttribution, resetAttributionMemory } from '@/lib/analytics/attribution';
import { clearCheckout } from '@/lib/cart/checkout';
import { addToCart, CART_STORAGE_KEY, clearCart, getCart } from '@/lib/cart/store';
import { resetMetaSentMemory } from '@/lib/meta/checkout';
import { markHistoryEntry, resetSiteHistory } from '@/lib/navigation/site-history';
import { pendingRetries, retryAll } from '@/lib/network/retry';
import { CartView, normalizeComment, validateCheckout, type CartViewProps } from './CartView';

const navigation = vi.hoisted(() => ({ replace: vi.fn(), back: vi.fn(), push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => navigation,
  usePathname: () => '/uz/cart',
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

const request = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock('next/headers', () => ({ headers: async () => request.headers }));

/* ---------- Soxta API (BE-09 shartnomasi: orders.service / order-pricing) ---------- */

interface FakeProduct {
  id: number;
  slug: string;
  sku: string;
  name: string;
  base: number;
  price: number;
  stock: number;
  hidden?: boolean;
}

const SHIRT: FakeProduct = {
  id: 1,
  slug: 'paxta-futbolka',
  sku: 'NF-1',
  name: 'Paxta futbolka, oversize',
  base: 239_000,
  price: 189_000,
  stock: 10,
};
const BAG: FakeProduct = {
  id: 2,
  slug: 'charm-sumka',
  sku: 'NF-2',
  name: 'Charm sumka, qora',
  base: 329_000,
  price: 279_000,
  stock: 10,
};

const delivery: DeliveryPrices = {
  tashkentCity: 30_000,
  tashkentRegion: 45_000,
  otherRegions: null,
  freeFrom: 500_000,
  pickupAddress: 'Toshkent, Chilonzor tumani, Bunyodkor koʻchasi 1',
};
const shop: CartViewProps['shop'] = { address: null, workingHours: 'Har kuni 9:00–21:00', telegram: 'nafis_uz' };

const TOKEN = '0b8e3d6c-2f1a-4c5e-9d7b-1a2b3c4d5e6f';

const api = {
  products: new Map<number, FakeProduct>(),
  /** Buyurtma javobi o'rniga (xatolar, kechikish) */
  order: null as null | ((body: CreateOrderBody) => Promise<Response> | Response),
  receipts: new Map<string, unknown>(),
  thankYou: null as ThankYou | number | null,
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const apiError = (status: number, code: string, details?: Record<string, unknown>, fields?: unknown[]) =>
  json(status, {
    statusCode: status,
    code,
    message: code,
    ...(details ? { details } : {}),
    ...(fields ? { fields } : {}),
  });

function zoneFee(body: Pick<QuoteRequest, 'deliveryMethod' | 'deliveryZone'>, subtotal: number): number | null {
  if (!body.deliveryMethod) return null;
  if (body.deliveryMethod === 'PICKUP') return 0;
  if (delivery.freeFrom !== null && subtotal >= delivery.freeFrom) return 0;
  const zone = body.deliveryZone ?? 'TASHKENT_CITY';
  return zone === 'TASHKENT_CITY'
    ? delivery.tashkentCity
    : zone === 'TASHKENT_REGION'
      ? delivery.tashkentRegion
      : delivery.otherRegions;
}

function fakeQuote(body: QuoteRequest): CartQuote {
  const items: CartQuote['items'] = [];
  const problems: CartProblem[] = [];
  const priceChanges: PriceChange[] = [];
  for (const item of body.items) {
    const product = api.products.get(item.productId);
    if (!product || product.hidden) {
      problems.push({ productId: item.productId, code: 'UNAVAILABLE', message: 'Sotuvda yoʻq' });
      continue;
    }
    if (product.stock < item.quantity) {
      problems.push({
        productId: product.id,
        code: 'INSUFFICIENT_STOCK',
        message: 'Yetmaydi',
        available: product.stock,
      });
      continue;
    }
    if (item.price !== undefined && item.price !== product.price) {
      priceChanges.push({ productId: product.id, name: product.name, was: item.price, now: product.price });
    }
    items.push({
      productId: product.id,
      slug: product.slug,
      sku: product.sku,
      name: body.lang === 'ru' ? `${product.name} (ru)` : product.name,
      quantity: item.quantity,
      basePrice: product.base,
      unitPrice: product.price,
      lineTotal: product.price * item.quantity,
      discount: (product.base - product.price) * item.quantity,
      promotionId: null,
      maxQuantity: Math.min(product.stock, 99),
    });
  }
  const itemsTotal = items.reduce((sum, line) => sum + line.basePrice * line.quantity, 0);
  const subtotal = items.reduce((sum, line) => sum + line.lineTotal, 0);
  const fee = zoneFee(body, subtotal);
  return {
    items,
    problems,
    priceChanges,
    itemsTotal,
    discount: itemsTotal - subtotal,
    subtotal,
    deliveryFee: fee,
    deliveryNote: null,
    total: subtotal + (fee ?? 0),
  };
}

function placeOrder(body: CreateOrderBody, key: string): Response {
  const replay = api.receipts.get(key);
  if (replay) return json(200, replay);
  const quote = fakeQuote({ ...body, deliveryMethod: body.deliveryMethod ?? null });
  if (quote.problems.length) return apiError(409, 'CART_PROBLEMS', { problems: quote.problems });
  if (body.onPriceChange === 'ask' && quote.priceChanges.length) {
    return apiError(409, 'PRICE_CHANGED', { priceChanges: quote.priceChanges, total: quote.total });
  }
  const receipt = {
    number: 1048,
    publicToken: TOKEN,
    status: 'NEW',
    createdAt: '2026-12-08T10:00:00.000Z',
    items: quote.items.map(({ productId, sku, name, quantity, basePrice, unitPrice, lineTotal }) => ({
      productId,
      sku,
      name,
      quantity,
      basePrice,
      unitPrice,
      lineTotal,
    })),
    itemsTotal: quote.itemsTotal,
    discount: quote.discount,
    subtotal: quote.subtotal,
    deliveryFee: quote.deliveryFee,
    total: quote.total,
    priceChanges: [],
    tracking: {
      eventId: 'evt-1048-abcdef',
      value: quote.total,
      currency: 'UZS',
      contentIds: quote.items.map((line) => String(line.productId)),
      numItems: quote.items.reduce((sum, line) => sum + line.quantity, 0),
    },
  };
  api.receipts.set(key, receipt);
  return json(201, receipt);
}

const config: SiteConfig = {
  shop: {
    name: 'Tarvuz market',
    phone: '+998901234567',
    telegram: 'nafis_uz',
    instagram: null,
    facebook: null,
    youtube: null,
    tiktok: null,
    address: 'Toshkent, Chilonzor',
    workingHours: 'Har kuni 9:00–21:00',
  },
  announcement: null,
  footerPages: [],
  languages: { default: 'uz', available: ['uz', 'ru'] },
  delivery,
  meta: { pixelId: null, domainVerification: null },
};

const fetchMock = vi.fn<typeof fetch>();
const calls = (pathname: string) =>
  fetchMock.mock.calls
    .map(([input, init]) => ({ url: new URL(String(input)), init }))
    .filter(({ url }) => url.pathname === pathname);
const bodies = <T,>(pathname: string) => calls(pathname).map(({ init }) => JSON.parse(String(init?.body)) as T);
const idempotencyKey = (init: RequestInit | undefined) =>
  (init?.headers as Record<string, string> | undefined)?.['Idempotency-Key'];
const orderKeys = () => calls('/orders').map(({ init }) => idempotencyKey(init));
const metaEvents = (event: string) =>
  bodies<{ event: string; value?: number; numItems?: number; contentIds?: string[] }>('/track/meta').filter(
    (body) => body.event === event,
  );

beforeEach(() => {
  api.products = new Map([
    [SHIRT.id, { ...SHIRT }],
    [BAG.id, { ...BAG }],
  ]);
  api.order = null;
  api.receipts = new Map();
  api.thankYou = null;
  clearCart();
  clearCheckout();
  resetAttributionMemory();
  resetMetaSentMemory();
  window.localStorage.clear();
  window.sessionStorage.clear();
  navigation.replace.mockClear();
  request.headers = new Headers();
  navigation.back.mockClear();
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    const body = init?.body ? (JSON.parse(String(init.body)) as unknown) : undefined;
    if (url.pathname === '/cart/quote') return json(200, fakeQuote(body as QuoteRequest));
    if (url.pathname === '/orders') {
      if (api.order) return api.order(body as CreateOrderBody);
      return placeOrder(body as CreateOrderBody, idempotencyKey(init) ?? '');
    }
    if (url.pathname.startsWith('/orders/thank-you/')) {
      const value = api.thankYou;
      return typeof value === 'number' || value === null ? apiError(value ?? 404, 'NOT_FOUND') : json(200, value);
    }
    if (url.pathname === '/site/config') return json(200, config);
    if (url.pathname === '/track/meta') return new Response(null, { status: 202 });
    return apiError(404, 'NOT_FOUND');
  });
  vi.stubEnv('NEXT_PUBLIC_API_URL', 'http://api.test');
  vi.stubGlobal('fetch', fetchMock);
  window.fbq = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  delete window.fbq;
});

/* ---------- Yordamchilar ---------- */

const plain = (value: string | null | undefined) => (value ?? '').replace(/[\u00a0\u202f]/g, ' ').trim();

function seed(...products: FakeProduct[]) {
  for (const product of products.length ? products : [SHIRT, BAG]) {
    addToCart(product.id, 1, product.price, { name: product.name, slug: product.slug, basePrice: product.base });
  }
}

function renderCart(locale: Locale = 'uz', props: Partial<CartViewProps> = {}) {
  return render(
    <I18nProvider locale={locale} messages={getMessages(locale)}>
      <CartView delivery={delivery} shop={shop} offerPath="/page/ommaviy-oferta" {...props} />
    </I18nProvider>,
  );
}

/** Server javobi kelib, sahifaga yozilguncha (artikul faqat javobda bor) */
async function quoted(count = 2) {
  await waitFor(() => expect(screen.getAllByText(/^(Artikul|Артикул): NF-/)).toHaveLength(count));
}

/** O'ng ustundagi (desktop) summa: «Mahsulotlar (2 dona)» → «568 000 soʻm» */
function summary(): Record<string, string> {
  const aside = screen.getByRole('complementary');
  const rows: Record<string, string> = {};
  for (const term of aside.querySelectorAll('dt'))
    rows[plain(term.textContent)] = plain(term.nextElementSibling?.textContent);
  return rows;
}

const submitButton = () => screen.getByRole('button', { name: /^(Buyurtma berish|Оформить заказ)/ });
const nameInput = () => screen.getByLabelText('Ismingiz');
const phoneInput = () => screen.getByLabelText('Telefon raqam') as HTMLInputElement;
const addressInput = () => screen.queryByLabelText('Manzil');
const commentInput = () => screen.getByLabelText(/^Izoh/);

function fill({ name = 'FE10 Test', phone = '900001001', address = 'Chilonzor tumani, 1-uy' } = {}) {
  fireEvent.change(nameInput(), { target: { value: name } });
  fireEvent.change(phoneInput(), { target: { value: phone } });
  const field = addressInput();
  if (field) fireEvent.change(field, { target: { value: address } });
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

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

/* ---------- Savat ---------- */

describe('Savat: mahsulotlar va summa', () => {
  it('TC1: 2 ta mahsulot → 568 000, chegirma −100 000, jami 468 000 (olib ketish)', async () => {
    seed();
    renderCart();
    await quoted();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Savat (2)');

    fireEvent.click(screen.getByRole('radio', { name: /^Oʻzim olib ketaman/ }));
    await waitFor(() =>
      expect(summary()).toEqual({
        'Mahsulotlar (2 dona)': '568 000 soʻm',
        Chegirma: '−100 000 soʻm',
        'Yetkazib berish': 'Bepul',
        Jami: '468 000 soʻm',
      }),
    );
    // Server ham shu usul bilan hisoblagan
    await waitFor(() => expect(bodies<QuoteRequest>('/cart/quote').at(-1)).toMatchObject({ deliveryMethod: 'PICKUP' }));
  });

  it('TC1: kuryer — hudud narxi jamiga qo‘shiladi, narxi yo‘q hudud — «Menejer bilan kelishiladi»', async () => {
    seed();
    renderCart();
    await quoted();
    await waitFor(() => expect(summary()).toMatchObject({ 'Yetkazib berish': '30 000 soʻm', Jami: '498 000 soʻm' }));

    fireEvent.change(screen.getByLabelText('Hudud'), { target: { value: 'OTHER' } });
    await waitFor(() =>
      expect(summary()).toMatchObject({ 'Yetkazib berish': 'Menejer bilan kelishiladi', Jami: '468 000 soʻm' }),
    );
    await waitFor(() =>
      expect(bodies<QuoteRequest>('/cart/quote').at(-1)).toMatchObject({
        deliveryMethod: 'COURIER',
        deliveryZone: 'OTHER',
      }),
    );
  });

  it("TC2: miqdor +/− va o'chirish summani darhol yangilaydi (server javobini kutmasdan)", async () => {
    seed();
    renderCart();
    await quoted();
    const shirt = screen.getByRole('group', { name: 'Miqdor: Paxta futbolka, oversize' });

    fireEvent.click(within(shirt).getByRole('button', { name: 'Koʻpaytirish' }));
    // 657 000 ≥ 500 000 — kuryer bepul
    expect(summary()).toMatchObject({ 'Mahsulotlar (3 dona)': '807 000 soʻm', Jami: '657 000 soʻm' });
    expect(within(shirt).getByText('2')).toBeInTheDocument();
    expect(getCart().find((item) => item.productId === SHIRT.id)?.quantity).toBe(2);

    const decrease = within(shirt).getByRole('button', { name: 'Kamaytirish' });
    decrease.focus();
    fireEvent.click(decrease);
    expect(summary()).toMatchObject({ 'Mahsulotlar (2 dona)': '568 000 soʻm', Jami: '498 000 soʻm' });
    // 1 dona — tugma o'chadi, lekin fokus unda qoladi (`<body>` ga tushmaydi) va bosish hech narsa qilmaydi
    expect(decrease).toHaveAttribute('aria-disabled', 'true');
    expect(decrease).toHaveFocus();
    fireEvent.click(decrease);
    expect(getCart().find((item) => item.productId === SHIRT.id)?.quantity).toBe(1);

    fireEvent.click(screen.getAllByRole('button', { name: 'Savatdan olib tashlash: Charm sumka, qora' })[0]!);
    expect(summary()).toMatchObject({ 'Mahsulotlar (1 dona)': '239 000 soʻm', Jami: '219 000 soʻm' });
    expect(screen.queryByText('Charm sumka, qora')).not.toBeInTheDocument();
    expect(screen.getByText('«Charm sumka, qora» savatdan olib tashlandi')).toBeInTheDocument();
    // Server ham yangi miqdor bilan so'raladi (300 ms kutib)
    await waitFor(() => expect(bodies<QuoteRequest>('/cart/quote').at(-1)?.items).toHaveLength(1));
  });

  it("o'chirilganda fokus qo'shni qatorga (sahifa sakramaydi), oxirgisi o'chsa — sarlavhaga", async () => {
    // jsdom elementlarni «ko'rinmaydigan» deb hisoblaydi — mobil/desktop nusxalardan ko'rinib turgani tanlanadi
    const rects = vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
    try {
      seed();
      renderCart();
      await quoted();
      fireEvent.click(screen.getAllByRole('button', { name: 'Savatdan olib tashlash: Paxta futbolka, oversize' })[0]!);
      await waitFor(() => expect(screen.getByRole('link', { name: 'Charm sumka, qora' })).toHaveFocus());
      const status = screen.getByText('«Paxta futbolka, oversize» savatdan olib tashlandi');
      expect(status).toHaveAttribute('role', 'status');
      fireEvent.click(screen.getAllByRole('button', { name: 'Savatdan olib tashlash: Charm sumka, qora' })[0]!);
      await waitFor(() => expect(document.getElementById('cart-title')).toHaveFocus());
      // Oxirgisi: savat bo'sh holatga o'tdi, e'lon hududi esa o'sha (oldindan bor) — e'lon eshitiladi
      expect(screen.getByRole('heading', { name: 'Savatingiz hozircha boʻsh' })).toBeVisible();
      expect(status).toBeInTheDocument();
      expect(status).toHaveTextContent('«Charm sumka, qora» savatdan olib tashlandi. Savatingiz hozircha boʻsh');
    } finally {
      rects.mockRestore();
    }
  });

  it('TC3: sahifa yopilib qayta ochilsa — savat va forma joyida', async () => {
    seed();
    const view = renderCart();
    await quoted();
    fill({ name: 'Dilnoza' });
    view.unmount();

    expect(window.localStorage.getItem(CART_STORAGE_KEY)).toContain('"productId":1');
    renderCart();
    await quoted();
    expect(screen.getByText('Paxta futbolka, oversize')).toBeInTheDocument();
    expect(nameInput()).toHaveValue('Dilnoza');
    expect(phoneInput()).toHaveValue('90 000 10 01');
  });

  it("TC7: admin narxni o'zgartirgan — ochilganda yangi narx va xabar, savatdagi narx yangilanadi", async () => {
    seed();
    api.products.get(SHIRT.id)!.price = 199_000;
    renderCart();
    // Xabar oldindan sahifada turgan (bo'sh) status hududiga tushadi — ekran o'quvchi uni o'qiydi
    const regions = screen.getAllByRole('status');
    await quoted();
    expect(await screen.findByText('Narx oʻzgardi')).toBeInTheDocument();
    expect(regions.some((region) => region.contains(screen.getByText('Narx oʻzgardi')))).toBe(true);
    expect(plain(screen.getByText(/^«Paxta futbolka, oversize»: /).textContent)).toBe(
      '«Paxta futbolka, oversize»: 189 000 soʻm → 199 000 soʻm',
    );
    expect(getCart().find((item) => item.productId === SHIRT.id)?.price).toBe(199_000);
    expect(summary()).toMatchObject({ Jami: '508 000 soʻm' });
  });

  it("C: bo'sh savat — bo'sh holat, aksiyalar va katalogga havola", () => {
    renderCart();
    expect(screen.getByText('Savatingiz hozircha boʻsh')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Aksiyalarni koʻrish' })).toHaveAttribute('href', '/uz/promotions');
    expect(screen.getByRole('link', { name: 'Katalogga oʻtish' })).toHaveAttribute('href', '/uz/catalog');
    expect(screen.queryByRole('button', { name: /^Buyurtma berish/ })).not.toBeInTheDocument();
    expect(calls('/cart/quote')).toHaveLength(0);
  });

  it('C: tugagan mahsulot belgilanadi, buyurtma qolganlari bilan ketadi, tugagani savatda qoladi', async () => {
    api.products.get(BAG.id)!.stock = 0;
    seed();
    renderCart();
    await quoted(1);
    expect(screen.getByText('Tugagan')).toBeInTheDocument();
    expect(screen.getByText('Buyurtmaga kirmaydi')).toBeInTheDocument();
    expect(screen.getByText(/1 ta mahsulot sotuvda yoʻq/)).toBeInTheDocument();
    expect(summary()).toMatchObject({ 'Mahsulotlar (1 dona)': '239 000 soʻm' });

    fill();
    fireEvent.click(submitButton());
    await waitFor(() => expect(navigation.replace).toHaveBeenCalled());
    expect(bodies<CreateOrderBody>('/orders')[0]?.items).toEqual([{ productId: 1, quantity: 1, price: 189_000 }]);
    expect(getCart().map((item) => item.productId)).toEqual([BAG.id]);
  });

  it('qoldiq yetmasa — miqdor qoldiqqa tushiriladi va xabar chiqadi', async () => {
    api.products.get(SHIRT.id)!.stock = 2;
    addToCart(SHIRT.id, 5, SHIRT.price, { name: SHIRT.name });
    renderCart();
    expect(
      await screen.findByText('«Paxta futbolka, oversize»: omborda 2 dona qoldi — miqdor kamaytirildi.'),
    ).toBeVisible();
    await waitFor(() => expect(getCart()[0]?.quantity).toBe(2));
    await quoted(1);
    const increase = screen.getByRole('button', { name: 'Koʻpaytirish' });
    expect(increase).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(increase);
    expect(getCart()[0]?.quantity).toBe(2);
    // Bitta kamaytirilsa — yana qo'shish mumkin
    fireEvent.click(screen.getByRole('button', { name: 'Kamaytirish' }));
    expect(increase).toHaveAttribute('aria-disabled', 'false');
  });

  it('narxni olib bo‘lmasa — xabar va «Qayta urinish», summa saqlangan narxlardan', async () => {
    seed();
    let fail = true;
    const base = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input, init) =>
      fail && new URL(String(input)).pathname === '/cart/quote'
        ? Promise.reject(new TypeError('offline'))
        : base(input, init),
    );
    renderCart();
    expect(await screen.findByText(/Narxlarni yangilab boʻlmadi/)).toBeInTheDocument();
    expect(summary()).toMatchObject({ 'Mahsulotlar (2 dona)': '568 000 soʻm', Jami: '498 000 soʻm' });
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Qayta urinish' }));
    await quoted();
    expect(screen.queryByText(/Narxlarni yangilab boʻlmadi/)).not.toBeInTheDocument();
  });

  it('TC3: internet qaytganda narx o‘zi qayta so‘raladi, kiritilgan ism joyida qoladi', async () => {
    seed();
    let fail = true;
    const base = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input, init) =>
      fail && new URL(String(input)).pathname === '/cart/quote'
        ? Promise.reject(new TypeError('offline'))
        : base(input, init),
    );
    renderCart();
    expect(await screen.findByText(/Narxlarni yangilab boʻlmadi/)).toBeInTheDocument();
    const name = nameInput();
    fireEvent.change(name, { target: { value: 'Test Mijoz' } });
    expect(pendingRetries()).toBe(1);
    fail = false;
    act(() => {
      retryAll();
    });
    await quoted();
    expect(screen.queryByText(/Narxlarni yangilab boʻlmadi/)).not.toBeInTheDocument();
    expect(name).toHaveValue('Test Mijoz');
    // Ro'yxatdan o'chirish — effekt tozalanishida (DOM yangilangandan keyin): yuklangan mashinada bir lahza kechikadi
    await waitFor(() => expect(pendingRetries()).toBe(0));
  });
});

/* ---------- Forma ---------- */

describe('Savat: buyurtma formasi', () => {
  it('TC4: kuryer — manzil majburiy; olib ketish — manzil o‘rniga do‘kon manzili', async () => {
    seed();
    renderCart();
    await quoted();
    expect(addressInput()).toBeInTheDocument();
    fireEvent.change(nameInput(), { target: { value: 'FE10 Test' } });
    fireEvent.change(phoneInput(), { target: { value: '900001002' } });
    fireEvent.click(submitButton());
    expect(screen.getByText('Kuryer uchun manzilni kiriting')).toBeInTheDocument();
    expect(addressInput()).toHaveFocus();
    expect(calls('/orders')).toHaveLength(0);

    fireEvent.click(screen.getByRole('radio', { name: /^Oʻzim olib ketaman/ }));
    expect(addressInput()).not.toBeInTheDocument();
    expect(screen.queryByText('Kuryer uchun manzilni kiriting')).not.toBeInTheDocument();
    expect(screen.getByText('Toshkent, Chilonzor tumani, Bunyodkor koʻchasi 1')).toBeInTheDocument();
    expect(screen.getByText(/Har kuni 9:00–21:00/)).toBeInTheDocument();
  });

  it("TC5: bo'sh yuborilsa — har maydon ostida xato va tepada umumiy xabar, fokus birinchi xatoga", async () => {
    seed();
    renderCart();
    await quoted();
    fireEvent.click(submitButton());

    expect(plain(screen.getByRole('alert').textContent)).toBe(
      '3 ta maydonni toʻldiring: ism, telefon raqam va manzil.',
    );
    expect(screen.getByText('Ismingizni kiriting')).toBeInTheDocument();
    expect(screen.getByText('Telefon raqamni toʻliq kiriting')).toBeInTheDocument();
    expect(screen.getByText('Kuryer uchun manzilni kiriting')).toBeInTheDocument();
    expect(nameInput()).toHaveAttribute('aria-invalid', 'true');
    expect(nameInput()).toHaveFocus();
    expect(calls('/orders')).toHaveLength(0);

    // Tuzatilgan maydon xatosi yo'qoladi, umumiy xabar qisqaradi
    fireEvent.change(nameInput(), { target: { value: 'FE10 Test' } });
    expect(screen.queryByText('Ismingizni kiriting')).not.toBeInTheDocument();
    expect(plain(screen.getByRole('alert').textContent)).toBe('2 ta maydonni toʻldiring: telefon raqam va manzil.');
  });

  it("S: telefon — raqam klaviaturasi, +998 o'zgarmaydi", async () => {
    seed();
    renderCart();
    await quoted();
    expect(phoneInput()).toHaveAttribute('type', 'tel');
    expect(phoneInput()).toHaveAttribute('inputmode', 'numeric');
    expect(phoneInput()).toBeRequired();
    expect(phoneInput().parentElement).toHaveTextContent('+998');
    fireEvent.change(phoneInput(), { target: { value: '+998 90 000 10 03' } });
    expect(phoneInput()).toHaveValue('90 000 10 03');
  });

  it('QA s3-01: raqam 998 bilan tugmama-tugma yozilsa — o‘sha raqam yuboriladi (+998998901234 emas)', async () => {
    seed();
    renderCart();
    await quoted();
    fill({ phone: '' });
    await typeKeys(phoneInput(), '+998901234567');
    expect(phoneInput()).toHaveValue('90 123 45 67');
    fireEvent.click(submitButton());
    await waitFor(() => expect(navigation.replace).toHaveBeenCalled());
    expect(bodies<CreateOrderBody>('/orders')[0]?.phone).toBe('+998901234567');
  });

  it("bunday raqam bo'lmaydi (oldiga 0 qo'shilgan «09 012 34 56») — maydon ostida xato, yuborilmaydi", async () => {
    seed();
    renderCart();
    await quoted();
    fill({ phone: '' });
    await typeKeys(phoneInput(), '0901234567');
    fireEvent.click(submitButton());
    expect(phoneInput()).toHaveAccessibleDescription('Telefon raqam notoʻgʻri. Masalan: 90 123 45 67');
    // QA s34-new-01: tepadagi xabar ham «notoʻgʻri» deydi — to'ldirilgan maydonni «toʻldiring» demaydi
    expect(plain(screen.getByRole('alert').textContent)).toBe('1 ta maydonni tekshiring: telefon raqam.');
    expect(phoneInput()).toHaveFocus();
    expect(calls('/orders')).toHaveLength(0);
  });

  it('QA s34-new-01: bo‘sh va noto‘g‘ri maydon birga — tepada ikkalasi alohida («toʻldiring» va «tekshiring»)', async () => {
    seed();
    renderCart();
    await quoted();
    fill({ name: '', phone: '', address: '' });
    await typeKeys(phoneInput(), '890123456');
    fireEvent.click(submitButton());
    expect(plain(screen.getByRole('alert').textContent)).toBe(
      '2 ta maydonni toʻldiring: ism va manzil. 1 ta maydonni tekshiring: telefon raqam.',
    );
    expect(screen.getByRole('alert').querySelectorAll('b')).toHaveLength(2);
    expect(nameInput()).toHaveFocus();

    // Bo'shlari to'ldirildi — faqat noto'g'risi qoladi
    fireEvent.change(nameInput(), { target: { value: 'FE10 Test' } });
    fireEvent.change(addressInput()!, { target: { value: 'Chilonzor tumani, 1-uy' } });
    expect(plain(screen.getByRole('alert').textContent)).toBe('1 ta maydonni tekshiring: telefon raqam.');

    // Raqam qisqa (chala) — endi «toʻldiring», maydon ostidagi «toʻliq kiriting» bilan bir xil
    fireEvent.change(phoneInput(), { target: { value: '90123' } });
    fireEvent.click(submitButton());
    expect(phoneInput()).toHaveAccessibleDescription('Telefon raqamni toʻliq kiriting');
    expect(plain(screen.getByRole('alert').textContent)).toBe('1 ta maydonni toʻldiring: telefon raqam.');
    expect(calls('/orders')).toHaveLength(0);
  });

  it('eski «8» bilan yozilib bitta raqam tushib qolgan («89 012 34 56») — maydon ostida xato, yuborilmaydi', async () => {
    seed();
    renderCart();
    await quoted();
    fill({ phone: '' });
    await typeKeys(phoneInput(), '890123456');
    expect(phoneInput()).toHaveValue('89 012 34 56');
    fireEvent.click(submitButton());
    expect(phoneInput()).toHaveAccessibleDescription('Telefon raqam notoʻgʻri. Masalan: 90 123 45 67');
    expect(phoneInput()).toHaveFocus();
    expect(calls('/orders')).toHaveLength(0);
    // Tushib qolgan raqam yozilsa — «8» olib tashlanadi, to'g'ri raqam yuboriladi
    await typeKeys(phoneInput(), '7');
    expect(phoneInput()).toHaveValue('90 123 45 67');
    fireEvent.click(submitButton());
    await waitFor(() => expect(navigation.replace).toHaveBeenCalled());
    expect(bodies<CreateOrderBody>('/orders')[0]?.phone).toBe('+998901234567');
  });

  it("TC6: to'g'ri yuborilsa — rahmat sahifasiga, savat bo'shaydi, buyurtma tanasi to'liq", async () => {
    captureAttribution(
      'https://nafis.uz/uz/product/paxta-futbolka?utm_source=facebook&utm_campaign=kuz&fbclid=abc123',
      'https://l.facebook.com/',
    );
    seed();
    renderCart();
    await quoted();
    fill({ name: '  FE10 Test  ' });
    fireEvent.change(commentInput(), { target: { value: 'Qo‘ng‘iroqdan oldin\nyozing' } });
    fireEvent.click(submitButton());

    await waitFor(() =>
      expect(navigation.replace).toHaveBeenCalledWith(`/uz/cart/thank-you/${TOKEN}?delivery=courier`),
    );
    const [body] = bodies<CreateOrderBody>('/orders');
    expect(body).toEqual({
      source: 'CART',
      lang: 'uz',
      customerName: 'FE10 Test',
      phone: '+998900001001',
      deliveryMethod: 'COURIER',
      deliveryZone: 'TASHKENT_CITY',
      address: 'Chilonzor tumani, 1-uy',
      comment: 'Qo‘ng‘iroqdan oldin yozing',
      items: [
        { productId: 1, quantity: 1, price: 189_000 },
        { productId: 2, quantity: 1, price: 279_000 },
      ],
      utm: { source: 'facebook', campaign: 'kuz' },
      fbclid: 'abc123',
      landingPath: '/uz/product/paxta-futbolka',
      referrer: 'https://l.facebook.com/',
      meta: { pageUrl: window.location.href },
      onPriceChange: 'ask',
    });
    expect(orderKeys()[0]).toMatch(/^[A-Za-z0-9_-]{8,100}$/);
    expect(getCart()).toEqual([]);
    expect(window.sessionStorage.getItem('nafis:checkout:v1')).toBeNull();
    // Rahmat sahifasi ochilguncha bo'sh savat ko'rinmaydi
    expect(screen.queryByText('Savatingiz hozircha boʻsh')).not.toBeInTheDocument();
    expect(screen.getByText('Buyurtmangiz qabul qilindi')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Buyurtmani koʻrish' })).toHaveAttribute(
      'href',
      `/uz/cart/thank-you/${TOKEN}?delivery=courier`,
    );
  });

  it("ismda «Enter» (telefon klaviaturasida «keyingi») — telefonga o'tadi, forma yuborilmaydi", async () => {
    seed();
    renderCart();
    await quoted();
    fireEvent.change(nameInput(), { target: { value: 'Dilnoza' } });
    expect(nameInput()).toHaveAttribute('enterkeyhint', 'next');
    // false — `preventDefault()` chaqirildi (brauzer formani yubormaydi)
    expect(fireEvent.keyDown(nameInput(), { key: 'Enter' })).toBe(false);
    expect(phoneInput()).toHaveFocus();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(calls('/orders')).toHaveLength(0);
  });

  it('TC8: oferta havolasi yangi oynada ochiladi, savat va forma yo‘qolmaydi', async () => {
    seed();
    renderCart();
    await quoted();
    fill({ name: 'Dilnoza' });
    const offer = screen.getByRole('link', { name: /ommaviy oferta/ });
    expect(plain(offer.parentElement?.textContent)).toBe(
      'Tugmani bosib, ommaviy oferta (yangi oynada ochiladi) shartlariga rozilik bildirasiz',
    );
    expect(offer).toHaveAttribute('href', '/uz/page/ommaviy-oferta');
    expect(offer).toHaveAttribute('target', '_blank');
    expect(offer.getAttribute('rel')).toContain('noopener');
    fireEvent.click(offer);
    expect(getCart()).toHaveLength(2);
    expect(window.sessionStorage.getItem('nafis:checkout:v1')).toContain('Dilnoza');
  });

  it('C: 3 marta tez bosish — bitta buyurtma', async () => {
    seed();
    renderCart();
    await quoted();
    fill();
    const pending = deferred<Response>();
    api.order = () => pending.promise;

    const button = submitButton();
    fireEvent.click(button);
    fireEvent.click(button);
    fireEvent.click(button);
    expect(calls('/orders')).toHaveLength(1);
    // Fokus tugmada qoladi (disabled emas), takror yuborishni urinish holati to'xtatadi
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveTextContent('Yuborilmoqda…');

    const key = orderKeys()[0]!;
    await act(async () => {
      pending.resolve(placeOrder(bodies<CreateOrderBody>('/orders')[0]!, key));
      await pending.promise;
    });
    await waitFor(() => expect(navigation.replace).toHaveBeenCalledTimes(1));
    expect(calls('/orders')).toHaveLength(1);
  });

  it("C: internet uzilsa — forma tozalanmaydi, qayta yuborish o'sha kalit bilan", async () => {
    seed();
    renderCart();
    await quoted();
    fill();
    fireEvent.change(commentInput(), { target: { value: 'Kechqurun' } });
    api.order = () => Promise.reject(new TypeError('Failed to fetch'));

    fireEvent.click(submitButton());
    expect(await screen.findByText(/Internet aloqasi yoʻq yoki server javob bermadi/)).toBeInTheDocument();
    expect(nameInput()).toHaveValue('FE10 Test');
    expect(phoneInput()).toHaveValue('90 000 10 01');
    expect(addressInput()).toHaveValue('Chilonzor tumani, 1-uy');
    expect(commentInput()).toHaveValue('Kechqurun');
    expect(getCart()).toHaveLength(2);

    api.order = null;
    fireEvent.click(screen.getByRole('button', { name: 'Qayta urinish' }));
    await waitFor(() => expect(navigation.replace).toHaveBeenCalled());
    const keys = orderKeys();
    expect(keys).toHaveLength(2);
    expect(keys[1]).toBe(keys[0]);
  });

  it("javob yo'qolib, savat o'zgartirilsa — yangi kalit: eski buyurtma yangisining o'rniga «qabul qilinmaydi»", async () => {
    seed(SHIRT);
    renderCart();
    await quoted(1);
    fill();
    // Server buyurtmani yozdi, javob esa mijozga yetmadi
    api.order = (body) => {
      placeOrder(body, orderKeys().at(-1)!);
      return Promise.reject(new TypeError('Failed to fetch'));
    };
    fireEvent.click(submitButton());
    expect(await screen.findByText(/Internet aloqasi yoʻq yoki server javob bermadi/)).toBeInTheDocument();

    api.order = null;
    fireEvent.click(screen.getByRole('button', { name: 'Koʻpaytirish' }));
    fireEvent.click(submitButton());
    await waitFor(() => expect(navigation.replace).toHaveBeenCalled());
    const keys = orderKeys();
    expect(keys).toHaveLength(2);
    expect(keys[1]).not.toBe(keys[0]);
    expect(bodies<CreateOrderBody>('/orders')[1]?.items).toEqual([{ productId: 1, quantity: 2, price: 189_000 }]);
  });

  it("«Yoʻq» va «Qayta urinish» bosilganda fokus yuborish tugmasiga o'tadi (yo'qolmaydi)", async () => {
    seed();
    renderCart();
    await quoted();
    fill();
    const button = submitButton();
    api.order = () => apiError(409, 'DUPLICATE_ORDER', { secondsAgo: 20 });
    fireEvent.click(button);
    const no = await screen.findByRole('button', { name: 'Yoʻq' });
    act(() => no.focus());
    fireEvent.click(no);
    expect(screen.queryByRole('button', { name: 'Yoʻq' })).not.toBeInTheDocument();
    expect(button).toHaveFocus();

    api.order = () => Promise.reject(new TypeError('Failed to fetch'));
    fireEvent.click(button);
    const retry = await screen.findByRole('button', { name: 'Qayta urinish' });
    act(() => retry.focus());
    fireEvent.click(retry);
    expect(button).toHaveFocus();
    expect(await screen.findByText(/Internet aloqasi yoʻq/)).toBeInTheDocument();
    expect(button).toHaveFocus();
  });

  it('C: 1000 belgili emojili izoh saqlanadi va to‘liq yuboriladi', async () => {
    const comment = `Eshik oldida 😀 ${'a'.repeat(1000)}`.slice(0, 1000);
    expect(comment).toHaveLength(1000);
    seed();
    const view = renderCart();
    await quoted();
    fill();
    fireEvent.change(commentInput(), { target: { value: comment } });
    expect(commentInput()).toHaveAttribute('maxlength', '1000');
    expect(screen.getByText('1000 / 1000')).toBeInTheDocument();
    view.unmount();

    renderCart();
    await quoted();
    expect(commentInput()).toHaveValue(comment);
    fireEvent.click(submitButton());
    await waitFor(() => expect(navigation.replace).toHaveBeenCalled());
    expect(bodies<CreateOrderBody>('/orders')[0]?.comment).toBe(comment);
  });

  it('409 DUPLICATE_ORDER — so‘raladi, «Ha» bosilsa confirmDuplicate bilan qayta', async () => {
    seed();
    renderCart();
    await quoted();
    fill();
    api.order = () => apiError(409, 'DUPLICATE_ORDER', { secondsAgo: 20 });
    fireEvent.click(submitButton());
    expect(await screen.findByText(/Bu raqamdan hozirgina buyurtma qabul qilingan/)).toBeInTheDocument();
    expect(screen.getByText(/Bu raqamdan hozirgina/).closest('[tabindex]')).toHaveFocus();

    api.order = null;
    fireEvent.click(screen.getByRole('button', { name: 'Ha, yana buyurtma berish' }));
    await waitFor(() => expect(navigation.replace).toHaveBeenCalled());
    expect(bodies<CreateOrderBody>('/orders')[1]).toMatchObject({ confirmDuplicate: true });
  });

  it('409 PRICE_CHANGED — yangi narx ko‘rsatiladi, qayta yuborilganda yangi narx bilan', async () => {
    seed();
    renderCart();
    await quoted();
    fill();
    api.products.get(SHIRT.id)!.price = 199_000;
    fireEvent.click(submitButton());
    expect(await screen.findByText('Narx oʻzgardi — yangi narxni tekshirib, qayta yuboring.')).toBeInTheDocument();
    expect(screen.getByText(/189 000 soʻm → 199 000 soʻm/)).toBeInTheDocument();
    await waitFor(() => expect(summary()).toMatchObject({ Jami: '508 000 soʻm' }));
    expect(navigation.replace).not.toHaveBeenCalled();

    fireEvent.click(submitButton());
    await waitFor(() => expect(navigation.replace).toHaveBeenCalled());
    expect(bodies<CreateOrderBody>('/orders')[1]?.items[0]).toEqual({ productId: 1, quantity: 1, price: 199_000 });
  });

  it('409 PRICE_CHANGED — jami va keyingi yuborish darhol yangi narxda (qayta so‘rovni kutmasdan)', async () => {
    seed();
    renderCart();
    await quoted();
    fill();
    api.products.get(SHIRT.id)!.price = 199_000;
    // Sekin internet: savat qayta so'rovi hali kelmagan
    const hold = deferred<void>();
    const base = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input, init) => {
      if (new URL(String(input)).pathname === '/cart/quote') await hold.promise;
      return base(input, init);
    });
    fireEvent.click(submitButton());
    expect(await screen.findByText('Narx oʻzgardi — yangi narxni tekshirib, qayta yuboring.')).toBeInTheDocument();
    expect(summary()).toMatchObject({ Jami: '508 000 soʻm' });
    expect(plain(submitButton().textContent)).toBe('Buyurtma berish · 508 000 soʻm');

    fireEvent.click(submitButton());
    await waitFor(() => expect(navigation.replace).toHaveBeenCalled());
    expect(calls('/orders')).toHaveLength(2);
    expect(bodies<CreateOrderBody>('/orders')[1]?.items[0]).toEqual({ productId: 1, quantity: 1, price: 199_000 });
    await act(async () => hold.resolve());
  });

  it('409 CART_PROBLEMS — mahsulot belgilanadi, qolganlari bilan qayta yuboriladi', async () => {
    seed();
    renderCart();
    await quoted();
    fill();
    api.products.get(BAG.id)!.hidden = true;
    fireEvent.click(submitButton());
    expect(await screen.findByText(/Savatdagi baʼzi mahsulotlar oʻzgardi/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('Sotuvda yoʻq')).toBeInTheDocument());

    fireEvent.click(submitButton());
    await waitFor(() => expect(navigation.replace).toHaveBeenCalled());
    expect(bodies<CreateOrderBody>('/orders')[1]?.items).toEqual([{ productId: 1, quantity: 1, price: 189_000 }]);
    expect(getCart().map((item) => item.productId)).toEqual([BAG.id]);
  });

  it('429 — necha soniyadan keyin urinish kerakligi aytiladi', async () => {
    seed();
    renderCart();
    await quoted();
    fill();
    api.order = () => apiError(429, 'TOO_MANY_REQUESTS', { retryAfterSeconds: 42 });
    fireEvent.click(submitButton());
    expect(
      await screen.findByText('Buyurtmalar juda koʻp. 42 soniyadan keyin qayta urinib koʻring.'),
    ).toBeInTheDocument();
    expect(nameInput()).toHaveValue('FE10 Test');
  });

  it('400 maydon xatosi — tegishli maydon ostida', async () => {
    seed();
    renderCart();
    await quoted();
    fill();
    api.order = () => apiError(400, 'VALIDATION_ERROR', undefined, [{ field: 'phone', message: 'Telefon notoʻgʻri' }]);
    fireEvent.click(submitButton());
    expect(await screen.findByText('Telefon raqam notoʻgʻri. Masalan: 90 123 45 67')).toBeInTheDocument();
    expect(phoneInput()).toHaveFocus();
    // Server rad etgan raqam to'ldirilgan — tepada «tekshiring» (s34-new-01)
    expect(plain(screen.getByRole('alert').textContent)).toBe('1 ta maydonni tekshiring: telefon raqam.');
  });

  it('Q: InitiateCheckout — forma ochilganda bir marta (fokus, keyingi maydonlar, yuborish — takrorlanmaydi)', async () => {
    seed();
    renderCart();
    await quoted();
    expect(metaEvents('InitiateCheckout')).toHaveLength(0);
    act(() => nameInput().focus());
    act(() => phoneInput().focus());
    expect(metaEvents('InitiateCheckout')).toEqual([
      expect.objectContaining({ contentIds: ['1', '2'], value: 468_000, numItems: 2 }),
    ]);
    expect(window.fbq).toHaveBeenCalledWith(
      'track',
      'InitiateCheckout',
      expect.objectContaining({ value: 468_000, currency: 'UZS', num_items: 2 }),
      expect.objectContaining({ eventID: expect.any(String) }),
    );
    fill();
    fireEvent.click(submitButton());
    await waitFor(() => expect(navigation.replace).toHaveBeenCalled());
    expect(metaEvents('InitiateCheckout')).toHaveLength(1);
  });

  it('nusxalangan tab: boshqa tabda buyurtma qabul qilingach — InitiateCheckout yangi urinish uchun yana bir marta', async () => {
    seed();
    renderCart();
    await quoted();
    act(() => nameInput().focus());
    expect(metaEvents('InitiateCheckout')).toHaveLength(1);
    // Shu sessiyaning nusxasi (boshqa tab) buyurtma berdi: urinish yakunlandi, bu tabda sessiya o'sha holicha
    const copy = window.sessionStorage.getItem('nafis:checkout:v1')!;
    clearCheckout();
    window.sessionStorage.setItem('nafis:checkout:v1', copy);
    act(() => phoneInput().focus());
    expect(metaEvents('InitiateCheckout')).toHaveLength(2);
    act(() => nameInput().focus());
    expect(metaEvents('InitiateCheckout')).toHaveLength(2);
  });

  it('ru: sarlavha, summa va xatolar ruscha', async () => {
    seed();
    renderCart('ru');
    await quoted();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Корзина (2)');
    expect(screen.getByText('Paxta futbolka, oversize (ru)')).toBeInTheDocument();
    expect(summary()).toMatchObject({ 'Товары (2 шт.)': '568 000 сум' });
    fireEvent.click(submitButton());
    expect(plain(screen.getByRole('alert').textContent)).toBe('Заполните 3 поля: имя, номер телефона и адрес.');
    // QA s34-new-01: невозможный номер — «Проверьте», а не «Заполните»; оба вида вместе — два предложения
    fireEvent.change(screen.getByLabelText('Номер телефона'), { target: { value: '890123456' } });
    fireEvent.click(submitButton());
    expect(screen.getByText('Неверный номер телефона. Например: 90 123 45 67')).toBeInTheDocument();
    expect(plain(screen.getByRole('alert').textContent)).toBe(
      'Заполните 2 поля: имя и адрес. Проверьте 1 поле: номер телефона.',
    );
    fireEvent.change(screen.getByLabelText('Ваше имя'), { target: { value: 'FE10 Test' } });
    fireEvent.change(screen.getByLabelText('Адрес'), { target: { value: 'Чиланзар, 1' } });
    expect(plain(screen.getByRole('alert').textContent)).toBe('Проверьте 1 поле: номер телефона.');
    const offer = screen.getByRole('link', { name: /публичной оферты/ });
    expect(offer).toHaveAttribute('href', '/ru/page/ommaviy-oferta');
    // Bo'sh qism o'zbekchaga qaytib ketmaydi (oldin «… shartlariga rozilik bildirasiz» qo'shilardi)
    expect(plain(offer.parentElement?.textContent)).toBe(
      'Нажимая кнопку, вы соглашаетесь с условиями публичной оферты (откроется в новом окне)',
    );
  });
});

describe('Savat: «←» va suzuvchi tugma (mobil)', () => {
  const backLink = () => screen.getByRole('link', { name: 'Orqaga' });

  afterEach(() => {
    resetSiteHistory();
    window.history.replaceState(null, '', '/');
  });

  /** Next klient o'tishi (yangi yozuv Next holati bilan), keyin `SiteHistory` effekti */
  const clientNavigate = (path: string) => {
    window.history.pushState({ __NA: true }, '', path);
    markHistoryEntry();
  };

  it('QA s3-02: mahsulotdan (ichki o‘tish, referrer bo‘sh) kelgan — «←» o‘sha sahifaga qaytaradi', async () => {
    // Reklamadan mahsulotga tushdi (hujjatning birinchi yozuvi), keyin sarlavhadagi savatga o'tdi (Next klient o'tishi)
    resetSiteHistory();
    window.history.replaceState({ __NA: true }, '', '/uz/product/paxta-futbolka?utm_source=instagram');
    markHistoryEntry();
    clientNavigate('/uz/cart');
    expect(document.referrer).toBe('');
    seed();
    renderCart();
    await quoted();
    const allowed = fireEvent.click(backLink());
    expect(allowed).toBe(false);
    expect(navigation.back).toHaveBeenCalledTimes(1);
  });

  it('savat to‘g‘ridan-to‘g‘ri ochilgan (tarixda saytning oldingi sahifasi yo‘q) — «←» bosh sahifaga (havola)', async () => {
    resetSiteHistory();
    window.history.replaceState({ __NA: true }, '', '/uz/cart');
    markHistoryEntry();
    seed();
    renderCart();
    await quoted();
    expect(backLink()).toHaveAttribute('href', '/uz');
    backLink().addEventListener('click', (event) => event.preventDefault(), { once: true });
    fireEvent.click(backLink());
    expect(navigation.back).not.toHaveBeenCalled();
  });

  it('savatda til almashtirilgan (FE-02 TC4) — «←» eski tildagi savatga emas, kelingan mahsulotga joriy tilda', async () => {
    navigation.push.mockClear();
    resetSiteHistory();
    window.history.replaceState({ __NA: true }, '', '/uz/product/paxta-futbolka');
    markHistoryEntry();
    clientNavigate('/uz/cart');
    // Til almashtirgich: /uz/cart → /ru/cart — Next klient o'tishi, tarixda yangi yozuv
    clientNavigate('/ru/cart');
    seed();
    renderCart('ru');
    await quoted();
    const back = screen.getByRole('link', { name: 'Назад' });
    expect(back).toHaveAttribute('href', '/ru');
    const allowed = fireEvent.click(back);
    expect(allowed).toBe(false);
    // `router.back()` /uz/cart ni (o'zbekcha savatni) ochardi
    expect(navigation.back).not.toHaveBeenCalled();
    expect(navigation.push).toHaveBeenCalledExactlyOnceWith('/ru/product/paxta-futbolka');
  });

  it('QA s1-07: suzuvchi Telegram tugmasi savat formasi ekranda turganda yashiriladi — maydonlarni yopmaydi', async () => {
    type Notify = (entries: Partial<IntersectionObserverEntry>[]) => void;
    const observers: { notify: Notify; element: Element }[] = [];
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        callback: Notify;
        constructor(callback: Notify) {
          this.callback = callback;
        }
        observe(element: Element) {
          observers.push({ notify: this.callback, element });
        }
        disconnect() {}
      },
    );
    seed();
    const view = renderCart();
    await quoted();
    // Suzuvchi tugma qo'riqchisi kuzatadigan blok — butun forma: mahsulotlar («+»), ism, telefon, manzil, izoh va
    // «Buyurtma berish» (oldin faqat tugmalar bloki — tugma maydonlarning o'ng chetini yopardi)
    const guard = observers.find(({ element }) => element.contains(submitButton()));
    for (const control of [nameInput(), phoneInput(), addressInput()!, commentInput()])
      expect(guard?.element.contains(control)).toBe(true);
    expect(guard?.element.contains(screen.getAllByRole('button', { name: 'Koʻpaytirish' })[0]!)).toBe(true);
    const offset = () => document.documentElement.style.getPropertyValue('--floating-offset');
    const notify: Notify = (entries) => guard?.notify(entries);
    act(() => notify([{ isIntersecting: true }]));
    expect(offset()).toBe(FLOATING_HIDDEN);
    // Savat ostidagi footer — tugma qaytadi
    act(() => notify([{ isIntersecting: false }]));
    expect(offset()).toBe('0px');
    view.unmount();
    expect(offset()).toBe('');
  });
});

describe('Savat sahifasi (server)', () => {
  it('sozlamalar serverdan, sahifa indekslanmaydi', async () => {
    const metadata = await generateMetadata({ params: Promise.resolve({ locale: 'uz' }) });
    expect(metadata).toMatchObject({ title: 'Savat', robots: { index: false } });
    seed();
    render(
      <I18nProvider locale="uz" messages={getMessages('uz')}>
        {await CartPage({ params: Promise.resolve({ locale: 'uz' }) })}
      </I18nProvider>,
    );
    expect(screen.getByRole('main')).toBeInTheDocument();
    await quoted();
    fireEvent.click(screen.getByRole('radio', { name: /^Oʻzim olib ketaman/ }));
    expect(screen.getByText('Toshkent, Chilonzor tumani, Bunyodkor koʻchasi 1')).toBeInTheDocument();
  });
});

/* ---------- Rahmat sahifasi ---------- */

const thankYou = (alreadySent: boolean): ThankYou => ({
  number: 1048,
  status: 'NEW',
  source: 'CART',
  createdAt: '2026-12-08T10:00:00.000Z',
  items: [
    { productId: 1, name: SHIRT.name, quantity: 1, unitPrice: 189_000, lineTotal: 189_000 },
    { productId: 2, name: BAG.name, quantity: 1, unitPrice: 279_000, lineTotal: 279_000 },
  ],
  subtotal: 468_000,
  deliveryFee: 30_000,
  total: 498_000,
  purchase: {
    alreadySent,
    eventId: 'evt-1048-abcdef',
    value: 498_000,
    currency: 'UZS',
    contentIds: ['1', '2'],
    numItems: 2,
  },
});

async function renderThankYou(token = TOKEN, delivery = 'courier', locale: Locale = 'uz') {
  const page = await ThankYouPage({
    params: Promise.resolve({ locale, token }),
    searchParams: Promise.resolve({ delivery }),
  });
  return render(
    <I18nProvider locale={locale} messages={getMessages(locale)}>
      {page}
    </I18nProvider>,
  );
}

const purchases = () => vi.mocked(window.fbq!).mock.calls.filter(([, event]) => event === 'Purchase');

describe('Buyurtma qabul qilindi', () => {
  it('Q: raqam, xulosa va keyingi qadamlar; Purchase — bir marta, buyurtma eventId si bilan', async () => {
    api.thankYou = thankYou(false);
    const view = await renderThankYou();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Buyurtmangiz qabul qilindi');
    expect(screen.getByText('Buyurtma raqami: #1048')).toBeInTheDocument();
    expect(plain(screen.getByText(/dona mahsulot/).textContent)).toBe('2 dona mahsulot · 498 000 soʻm · Kuryer orqali');
    expect(within(screen.getByRole('list')).getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByText('Menejer qoʻngʻiroq qiladi')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Xaridni davom ettirish' })).toHaveAttribute('href', '/uz');
    expect(screen.getByRole('link', { name: 'Telegramda yozish' })).toHaveAttribute('href', 'https://t.me/nafis_uz');

    expect(purchases()).toEqual([
      [
        'track',
        'Purchase',
        {
          value: 498_000,
          currency: 'UZS',
          content_ids: ['1', '2'],
          content_type: 'product',
          num_items: 2,
          order_id: '1048',
        },
        { eventID: 'evt-1048-abcdef' },
      ],
    ]);

    // Sahifa yangilansa (server: alreadySent) — yuborilmaydi; server yana false desa ham brauzer belgisi to'xtatadi
    view.unmount();
    api.thankYou = thankYou(true);
    await renderThankYou();
    cleanup();
    api.thankYou = thankYou(false);
    await renderThankYou();
    expect(purchases()).toHaveLength(1);
  });

  it('Pixel kech yuklansa — kutiladi (5 s gacha), hodisa yo‘qolmaydi', async () => {
    delete window.fbq;
    api.thankYou = thankYou(false);
    await renderThankYou();
    window.fbq = vi.fn();
    await waitFor(() => expect(purchases()).toHaveLength(1), { timeout: 2000 });
  });

  it("mijoz IP'si API ga uzatiladi (proksi qo'shgan oxirgi qiymat), buzilgani — yo'q", async () => {
    api.thankYou = thankYou(true);
    request.headers = new Headers({ 'x-forwarded-for': '10.0.0.1, 203.0.113.7' });
    await renderThankYou();
    expect(calls(`/orders/thank-you/${TOKEN}`)[0]?.init?.headers).toMatchObject({ 'X-Forwarded-For': '203.0.113.7' });
    cleanup();
    request.headers = new Headers({ 'x-forwarded-for': '<script>' });
    await renderThankYou();
    expect(calls(`/orders/thank-you/${TOKEN}`)[1]?.init?.headers).not.toHaveProperty('X-Forwarded-For');
  });

  it('olib ketish va ruscha', async () => {
    api.thankYou = thankYou(true);
    await renderThankYou(TOKEN, 'pickup', 'ru');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Ваш заказ принят');
    expect(plain(screen.getByText(/шт\./).textContent)).toBe('2 шт. · 498 000 сум · Самовывоз из магазина');
    expect(purchases()).toHaveLength(0);
  });

  it("noto'g'ri yoki topilmagan token — 404, API ga noto'g'ri token yuborilmaydi", async () => {
    await expect(renderThankYou('1048')).rejects.toThrow('NEXT_NOT_FOUND');
    expect(calls('/orders/thank-you/1048')).toHaveLength(0);
    api.thankYou = 404;
    await expect(renderThankYou()).rejects.toThrow('NEXT_NOT_FOUND');
    api.thankYou = 500;
    await expect(renderThankYou()).rejects.toThrow();
  });

  it("sarlavha: buyurtma bor — «qabul qilindi», token noto'g'ri yoki topilmagan — 404 sarlavhasi", async () => {
    const meta = (token: string, locale: Locale = 'uz') =>
      thankYouMetadata({ params: Promise.resolve({ locale, token }) });
    api.thankYou = thankYou(true);
    // Kanonik/hreflang yo'q — bosh sahifaniki meros qolmaydi (FE-14: `alternates: {}`)
    expect(await meta(TOKEN)).toEqual({
      title: 'Buyurtmangiz qabul qilindi',
      robots: { index: false, follow: false },
      alternates: {},
    });
    expect((await meta(TOKEN, 'ru')).title).toBe('Ваш заказ принят');

    expect(await meta('not-a-token')).toEqual({
      title: 'Bu sahifa topilmadi',
      robots: { index: false, follow: false },
      alternates: {},
    });
    expect(calls('/orders/thank-you/not-a-token')).toHaveLength(0);
    api.thankYou = 404;
    expect((await meta(TOKEN, 'ru')).title).toBe('Страница не найдена');
    // API ishlamasa sahifa xato ko'rsatadi — sarlavha ham xato sahifasiniki (brand-01), saytning umumiysi emas
    api.thankYou = 500;
    expect(await meta(TOKEN)).toEqual({
      title: 'Sahifani ochib boʻlmadi',
      robots: { index: false, follow: false },
      alternates: {},
    });
  });
});

/* ---------- Yordamchi funksiyalar ---------- */

describe('validateCheckout va normalizeComment', () => {
  const t = (key: string) => key;
  const draft = {
    name: 'Ali',
    phone: '901234567',
    method: 'COURIER' as const,
    zone: 'TASHKENT_CITY' as const,
    address: '',
    comment: '',
  };

  it('kuryerda manzil majburiy, olib ketishda — yo‘q; ism ≥ 2 belgi, telefon 9 raqam', () => {
    expect(validateCheckout(draft, t as never)).toEqual({
      address: { message: 'cart.errors.address', kind: 'missing' },
    });
    expect(validateCheckout({ ...draft, method: 'PICKUP' }, t as never)).toEqual({});
    // Bo'sh yoki chala — «missing» (tepada «toʻldiring»)
    expect(validateCheckout({ ...draft, name: ' A ', phone: '90123', address: 'x' }, t as never)).toEqual({
      name: { message: 'form.nameRequired', kind: 'missing' },
      phone: { message: 'form.phoneIncomplete', kind: 'missing' },
    });
    // 9 raqam, lekin bunday kod yo'q (0 bilan) — «noto'g'ri» (tepada «tekshiring», s34-new-01)
    expect(validateCheckout({ ...draft, phone: '090123456', address: 'x' }, t as never)).toEqual({
      phone: { message: 'cart.errors.phoneInvalid', kind: 'invalid' },
    });
    // 8 bilan faqat 88 kodi bor: «89 012 34 56» (eski «8» bilan yozilib bitta raqam tushgan) — «noto'g'ri»
    expect(validateCheckout({ ...draft, phone: '890123456', address: 'x' }, t as never)).toEqual({
      phone: { message: 'cart.errors.phoneInvalid', kind: 'invalid' },
    });
    expect(validateCheckout({ ...draft, phone: '881234567', address: 'x' }, t as never)).toEqual({});
    // 1000 belgidan uzun izoh — to'ldirilgan, lekin noto'g'ri
    expect(validateCheckout({ ...draft, address: 'x', comment: 'a'.repeat(1001) }, t as never)).toEqual({
      comment: { message: 'cart.errors.comment', kind: 'invalid' },
    });
  });

  it('qator ko‘chishi bo‘shliqqa almashadi, emoji qoladi', () => {
    expect(normalizeComment('  Salom\r\n\n  dunyo 😀 \u0007 ')).toBe('Salom dunyo 😀');
    expect(normalizeComment('\n\n')).toBe('');
  });
});
