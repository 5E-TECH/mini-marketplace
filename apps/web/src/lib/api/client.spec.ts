import { API_UNAVAILABLE, ApiError, apiFetch, buildApiUrl } from './client';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('API klienti', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('API_URL', 'http://api.test:4000/');
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("manzil: til, so'rov parametrlari, bo'sh qiymatlar tashlanadi", () => {
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'http://api.test:4000');
    const url = new URL(
      buildApiUrl('/catalog/products', { sort: 'new', q: '', page: 2, ids: [1, 2], none: null }, 'ru'),
    );
    expect(url.origin + url.pathname).toBe('http://api.test:4000/catalog/products');
    expect(url.searchParams.get('lang')).toBe('ru');
    expect(url.searchParams.get('sort')).toBe('new');
    expect(url.searchParams.get('page')).toBe('2');
    expect(url.searchParams.getAll('ids')).toEqual(['1', '2']);
    expect(url.searchParams.has('q')).toBe(false);
    expect(url.searchParams.has('none')).toBe(false);
  });

  it('muvaffaqiyatli javob — JSON', async () => {
    fetchMock.mockResolvedValue(json(200, { ok: true }));
    await expect(apiFetch('/health')).resolves.toEqual({ ok: true });
  });

  it('API xatosi yagona formatda — ApiError (kod, maydonlar)', async () => {
    fetchMock.mockResolvedValue(
      json(400, {
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: "Ma'lumot noto'g'ri",
        fields: [{ field: 'phone', message: "Telefon noto'g'ri" }],
        path: '/orders',
        requestId: 'r1',
        timestamp: '2026-12-07T00:00:00.000Z',
      }),
    );
    const error = await apiFetch('/orders', { method: 'POST', body: {} }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 400, code: 'VALIDATION_ERROR', fields: [{ field: 'phone' }] });
  });

  it('404 — isNotFound', async () => {
    fetchMock.mockResolvedValue(json(404, { statusCode: 404, code: 'NOT_FOUND', message: 'Topilmadi' }));
    const error = (await apiFetch('/catalog/products/yoq').catch((e: unknown) => e)) as ApiError;
    expect(error.isNotFound).toBe(true);
    expect(error.isUnavailable).toBe(false);
  });

  it("TC6: API o'chgan (ulanib bo'lmadi) — API_UNAVAILABLE, 503", async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    const error = (await apiFetch('/site/config').catch((e: unknown) => e)) as ApiError;
    expect(error).toBeInstanceOf(ApiError);
    expect(error.code).toBe(API_UNAVAILABLE);
    expect(error.status).toBe(503);
    expect(error.isUnavailable).toBe(true);
  });

  it('JSON bo‘lmagan 502 (nginx sahifasi) — API_UNAVAILABLE', async () => {
    fetchMock.mockResolvedValue(new Response('<html>Bad Gateway</html>', { status: 502 }));
    const error = (await apiFetch('/site/config').catch((e: unknown) => e)) as ApiError;
    expect(error.code).toBe(API_UNAVAILABLE);
    expect(error.status).toBe(502);
  });

  it('JSON tanasi yuboriladi, Content-Type qo‘yiladi', async () => {
    fetchMock.mockResolvedValue(json(201, { id: 1 }));
    await apiFetch('/orders', { method: 'POST', body: { name: 'Dilnoza' } });
    const [, init] = fetchMock.mock.calls[0] ?? [];
    expect(init?.body).toBe('{"name":"Dilnoza"}');
    expect(new Headers(init?.headers).get('Content-Type')).toBe('application/json');
  });
});
