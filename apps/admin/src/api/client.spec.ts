import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  api,
  ApiError,
  apiEvents,
  buildUrl,
  isReachable,
  isUnavailable,
  NetworkError,
  request,
  resetApiStateForTests,
} from './client';

const json = (status: number, body?: unknown, headers: Record<string, string> = {}) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  resetApiStateForTests();
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('buildUrl', () => {
  it("API manzili + yo'l; bo'sh qiymatlar tashlanadi, ro'yxat takrorlanadi", () => {
    expect(buildUrl('/admin/orders', { status: 'NEW', q: '', page: undefined, x: null, ids: [1, 2], ok: true })).toBe(
      'http://api.test/admin/orders?status=NEW&ids=1&ids=2&ok=true',
    );
    expect(buildUrl('admin/auth/me')).toBe('http://api.test/admin/auth/me');
  });
});

describe('request', () => {
  it('cookie bilan (credentials: include), JSON tanasi va javobi', async () => {
    fetchMock.mockResolvedValue(json(200, { ok: 1 }));
    await expect(api.post('/admin/x', { a: 1 })).resolves.toEqual({ ok: 1 });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://api.test/admin/x');
    expect(init.credentials).toBe('include');
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{"a":1}');
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json');
  });

  it("FormData o'zicha yuboriladi (Content-Type brauzer qo'yadi)", async () => {
    fetchMock.mockResolvedValue(json(200, {}));
    const form = new FormData();
    form.append('file', new Blob(['x']), 'a.png');
    await api.post('/admin/media', form);
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(init.body).toBe(form);
    expect((init.headers as Record<string, string>)['Content-Type']).toBeUndefined();
  });

  it('204 → undefined; blob javob', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await expect(api.post('/admin/auth/logout')).resolves.toBeUndefined();
    fetchMock.mockResolvedValueOnce(new Response('xlsx', { status: 200 }));
    const blob = await request<Blob>('/admin/orders/export', { responseType: 'blob' });
    expect(await blob.text()).toBe('xlsx');
  });

  it('API xatosi → ApiError (kod, xabar, maydonlar, details)', async () => {
    fetchMock.mockResolvedValue(
      json(400, {
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: "Ma'lumotlar noto'g'ri to'ldirilgan",
        fields: [{ field: 'password', message: 'Parolni kiriting' }],
        requestId: 'r1',
      }),
    );
    const error = await api.post('/admin/auth/login', {}).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 400, code: 'VALIDATION_ERROR', requestId: 'r1' });
    expect((error as ApiError).fieldError('password')).toBe('Parolni kiriting');
  });

  it('401 → «sessiya tugadi» hodisasi; ignoreUnauthorized bo‘lsa yo‘q', async () => {
    const listener = vi.fn();
    const unsubscribe = apiEvents.unauthorized.subscribe(listener);
    fetchMock.mockImplementation(() =>
      Promise.resolve(json(401, { code: 'SESSION_EXPIRED', message: 'Sessiya tugagan' })),
    );

    await expect(api.get('/admin/orders')).rejects.toMatchObject({ status: 401, code: 'SESSION_EXPIRED' });
    expect(listener).toHaveBeenCalledTimes(1);
    await expect(api.get('/admin/auth/me', { ignoreUnauthorized: true })).rejects.toBeInstanceOf(ApiError);
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it('server ishlamasa → NetworkError va «aloqa yo‘q», keyin «aloqa bor» (faqat o‘zgarganda)', async () => {
    const reachability = vi.fn();
    const unsubscribe = apiEvents.reachability.subscribe(reachability);
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const error = await api.get('/admin/auth/me').catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(NetworkError);
    expect(isUnavailable(error)).toBe(true);
    expect((error as NetworkError).message).toMatch(/aloqa yoʻq/);

    fetchMock.mockImplementation(() => Promise.resolve(json(200, {})));
    await api.get('/admin/auth/me');
    await api.get('/admin/auth/me');
    expect(reachability.mock.calls).toEqual([[false], [true]]);
    unsubscribe();
  });

  it('nginx 502 (HTML) → ApiError SERVICE_UNAVAILABLE, isUnavailable', async () => {
    fetchMock.mockResolvedValue(new Response('<html>Bad Gateway</html>', { status: 502 }));
    const error = await api.get('/admin/orders').catch((caught: unknown) => caught);
    expect(error).toMatchObject({ status: 502, code: 'SERVICE_UNAVAILABLE' });
    expect((error as ApiError).message).toMatch(/vaqtincha ishlamayapti/);
    expect(isUnavailable(error)).toBe(true);
  });

  it('API o‘zi bergan 502 (tashqi xizmat, masalan Telegram) — «aloqa yo‘q» bannerisiz', async () => {
    const reachability = vi.fn();
    const unsubscribe = apiEvents.reachability.subscribe(reachability);
    fetchMock.mockResolvedValueOnce(
      json(502, { statusCode: 502, code: 'TELEGRAM_UNAVAILABLE', message: 'Telegram bilan aloqa yoʻq' }),
    );
    await expect(api.post('/admin/settings/telegram/test', {})).rejects.toMatchObject({
      status: 502,
      code: 'TELEGRAM_UNAVAILABLE',
    });
    expect(reachability).not.toHaveBeenCalled();
    // API'ning umumiy 503 kodi va kodsiz javob (nginx) — server ishlamayapti
    fetchMock.mockResolvedValueOnce(json(503, { statusCode: 503, code: 'SERVICE_UNAVAILABLE', message: 'x' }));
    await expect(api.get('/admin/orders')).rejects.toBeInstanceOf(ApiError);
    expect(reachability.mock.calls).toEqual([[false]]);
    unsubscribe();
  });

  it('chaqiruvchi bekor qilsa — AbortError (NetworkError emas)', async () => {
    fetchMock.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        }),
    );
    const controller = new AbortController();
    const pending = api.get('/admin/orders', { signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('javob kelmasa — vaqt chegarasi, NetworkError(timedOut)', async () => {
    fetchMock.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        }),
    );
    const error = await request('/admin/orders', { timeoutMs: 10 }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(NetworkError);
    expect((error as NetworkError).timedOut).toBe(true);
  });

  describe('fayl yuklash va yuklab olish', () => {
    const hangUntilAbort = (_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('oddiy so‘rov 30 s da to‘xtaydi va «aloqa yo‘q» deydi', async () => {
      vi.useFakeTimers();
      fetchMock.mockImplementation(hangUntilAbort);
      const pending = api.get('/admin/orders').catch((caught: unknown) => caught);
      await vi.advanceTimersByTimeAsync(30_000);
      expect(await pending).toMatchObject({ name: 'NetworkError', timedOut: true });
      expect(isReachable()).toBe(false);
    });

    it('FormData va blob so‘rovi 30 s da to‘xtamaydi (yuklash vaqti ham kiradi), 10 daqiqada to‘xtaydi', async () => {
      vi.useFakeTimers();
      fetchMock.mockImplementation(hangUntilAbort);
      const form = new FormData();
      form.append('file', new Blob(['x']), 'a.png');
      let upload: unknown = 'kutilmoqda';
      void api.post('/admin/media', form).catch((caught: unknown) => (upload = caught));
      let exported: unknown = 'kutilmoqda';
      void api.get('/admin/orders/export', { responseType: 'blob' }).catch((caught: unknown) => (exported = caught));

      await vi.advanceTimersByTimeAsync(60_000);
      expect(upload).toBe('kutilmoqda');
      expect(exported).toBe('kutilmoqda');

      await vi.advanceTimersByTimeAsync(10 * 60_000);
      expect(upload).toMatchObject({ name: 'NetworkError', timedOut: true });
      expect(exported).toMatchObject({ name: 'NetworkError', timedOut: true });
      // Fayl so'rovi vaqti tugashi server o'chiqligini bildirmaydi
      expect(isReachable()).toBe(true);
    });

    it('fayl yuklashda internet uzilsa — «aloqa yo‘q»', async () => {
      fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
      await api.post('/admin/media', new FormData()).catch(() => undefined);
      expect(isReachable()).toBe(false);
    });
  });

  it('403 FORBIDDEN → «ruxsat yo‘q» hodisasi (rolni qayta o‘qish uchun); CSRF_ORIGIN — yo‘q', async () => {
    const listener = vi.fn();
    const unsubscribe = apiEvents.forbidden.subscribe(listener);
    fetchMock.mockResolvedValueOnce(json(403, { code: 'FORBIDDEN', message: "Bu bo'lim uchun ruxsat yo'q" }));
    await expect(api.get('/admin/banners')).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
    expect(listener).toHaveBeenCalledTimes(1);

    fetchMock.mockResolvedValueOnce(json(403, { code: 'CSRF_ORIGIN', message: 'Ruxsat etilmagan manzil' }));
    await expect(api.post('/admin/banners', {})).rejects.toMatchObject({ status: 403, code: 'CSRF_ORIGIN' });
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });
});
