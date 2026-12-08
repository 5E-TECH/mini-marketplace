import { API_UNAVAILABLE, ApiError } from './client';
import { createOrder, getThankYou, isThankYouToken, orderFailure, quoteCart, type CreateOrderBody } from './orders';

const fetchMock = vi.fn<typeof fetch>();
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const error = (statusCode: number, code: string, extra: Record<string, unknown> = {}) =>
  new ApiError({ statusCode, code, message: code, ...extra });

const body: CreateOrderBody = {
  source: 'CART',
  lang: 'uz',
  customerName: 'FE10 Test',
  phone: '+998900001001',
  deliveryMethod: 'PICKUP',
  items: [{ productId: 1, quantity: 1, price: 189_000 }],
};
const TOKEN = '0b8e3d6c-2f1a-4c5e-9d7b-1a2b3c4d5e6f';

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(json(201, { number: 1 }));
  vi.stubEnv('NEXT_PUBLIC_API_URL', 'http://api.test');
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('buyurtma API klienti', () => {
  it('createOrder — POST /orders, tana JSON, Idempotency-Key sarlavhada', async () => {
    await createOrder(body, 'attempt-key-123');
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe('http://api.test/orders');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual(body);
    expect(init?.headers).toMatchObject({ 'Idempotency-Key': 'attempt-key-123', 'Content-Type': 'application/json' });
  });

  it("createOrder — noto'g'ri kalit API ga yuborilmaydi", () => {
    expect(() => createOrder(body, 'qisqa')).toThrow(/Idempotency-Key/);
    expect(() => createOrder(body, 'bo‘sh joy bor kalit')).toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('quoteCart — POST /cart/quote', async () => {
    fetchMock.mockResolvedValue(json(200, { items: [] }));
    await quoteCart({
      lang: 'ru',
      items: [{ productId: 1, quantity: 2 }],
      deliveryMethod: 'COURIER',
      deliveryZone: 'OTHER',
    });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe('http://api.test/cart/quote');
    expect(JSON.parse(String(init?.body))).toEqual({
      lang: 'ru',
      items: [{ productId: 1, quantity: 2 }],
      deliveryMethod: 'COURIER',
      deliveryZone: 'OTHER',
    });
  });

  it("getThankYou — faqat UUID token so'raladi", async () => {
    expect(isThankYouToken(TOKEN)).toBe(true);
    expect(isThankYouToken('1048')).toBe(false);
    expect(isThankYouToken('../orders')).toBe(false);
    await expect(getThankYou('1048')).rejects.toMatchObject({ status: 404 });
    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock.mockResolvedValue(json(200, { number: 1048 }));
    await expect(getThankYou(TOKEN)).resolves.toEqual({ number: 1048 });
    expect(String(fetchMock.mock.calls[0]![0])).toBe(`http://api.test/orders/thank-you/${TOKEN}`);
  });
});

describe('orderFailure — xato turlari', () => {
  it('tarmoq, 5xx va vaqt tugashi — unavailable (qayta yuborish xavfsiz)', () => {
    expect(orderFailure(error(503, API_UNAVAILABLE))).toEqual({ kind: 'unavailable' });
    expect(orderFailure(error(500, 'INTERNAL'))).toEqual({ kind: 'unavailable' });
    expect(orderFailure(error(408, 'TIMEOUT'))).toEqual({ kind: 'unavailable' });
  });

  it('429 — necha soniya kutish', () => {
    expect(orderFailure(error(429, 'TOO_MANY_REQUESTS', { details: { retryAfterSeconds: 42 } }))).toEqual({
      kind: 'rateLimited',
      retryAfterSeconds: 42,
    });
    expect(orderFailure(error(429, 'TOO_MANY_REQUESTS'))).toEqual({ kind: 'rateLimited', retryAfterSeconds: null });
  });

  it('409 — CART_PROBLEMS, DUPLICATE_ORDER, PRICE_CHANGED', () => {
    const problems = [{ productId: 2, code: 'UNAVAILABLE', message: 'x' }];
    expect(orderFailure(error(409, 'CART_PROBLEMS', { details: { problems } }))).toEqual({
      kind: 'cartProblems',
      problems,
    });
    expect(orderFailure(error(409, 'DUPLICATE_ORDER', { details: { secondsAgo: 20 } }))).toEqual({
      kind: 'duplicate',
      secondsAgo: 20,
    });
    const priceChanges = [{ productId: 1, name: 'A', was: 1, now: 2 }];
    expect(orderFailure(error(409, 'PRICE_CHANGED', { details: { priceChanges, total: 2 } }))).toEqual({
      kind: 'priceChanged',
      priceChanges,
      total: 2,
    });
    // Buzilgan details — bo'sh ro'yxat
    expect(orderFailure(error(409, 'CART_PROBLEMS', { details: { problems: 'x' } }))).toEqual({
      kind: 'cartProblems',
      problems: [],
    });
  });

  it('400 — maydonlar (ichki yo‘l birinchi bo‘lakka), boshqasi — unknown', () => {
    const fields = [
      { field: 'phone', message: 'Telefon notoʻgʻri' },
      { field: 'items.0.quantity', message: 'Miqdor' },
      { field: 'items.1.productId', message: 'Ikkinchisi' },
    ];
    expect(orderFailure(error(400, 'VALIDATION_ERROR', { fields }))).toEqual({
      kind: 'fields',
      fields: { phone: 'Telefon notoʻgʻri', items: 'Miqdor' },
    });
    expect(orderFailure(error(400, 'BAD_REQUEST'))).toEqual({ kind: 'unknown', message: 'BAD_REQUEST' });
    expect(orderFailure(new Error('boom'))).toEqual({ kind: 'unknown', message: 'boom' });
  });
});
