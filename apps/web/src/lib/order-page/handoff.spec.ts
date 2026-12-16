import type { OrderPageData } from '@/lib/api/types';
import {
  clearOrderPageHandoffs,
  fetchOrderPage,
  HANDOFF_TTL_MS,
  handOffOrderPage,
  matchOrderPage,
  takeOrderPage,
} from './handoff';

const data = { status: 'AVAILABLE', product: { slug: 'kurtka' } } as OrderPageData;
const fetchMock = vi.fn<typeof fetch>();
const json = (status: number, body: unknown = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

beforeEach(() => {
  clearOrderPageHandoffs();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  // jsdom muhitida `window` bor — manzil NEXT_PUBLIC_API_URL dan
  vi.stubEnv('API_URL', 'http://api.test');
  vi.stubEnv('NEXT_PUBLIC_API_URL', 'http://api.test');
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('matchOrderPage', () => {
  it('aynan /{til}/order/<slug>; boshqasi — null', () => {
    expect(matchOrderPage('/uz/order/kuzgi-kurtka')).toEqual({ locale: 'uz', slug: 'kuzgi-kurtka' });
    expect(matchOrderPage('/ru/order/nope.php')).toEqual({ locale: 'ru', slug: 'nope.php' });
    for (const path of ['/uz/order/kurtka/success', '/uz/order', '/uz/product/kurtka', '/en/order/kurtka']) {
      expect(matchOrderPage(path), path).toBeNull();
    }
  });

  it('werr-new-01: boshqaruv belgisi (%00 — NUL, %0A) yoki ochib bo‘lmaydigan slug — «yo‘q», API ga so‘ralmaydi', () => {
    for (const path of ['/uz/order/abc%00', '/ru/order/%00', '/uz/order/a%0Ab', '/uz/order/abc%']) {
      expect(matchOrderPage(path), path).toBe('missing');
    }
  });
});

describe('fetchOrderPage', () => {
  it('bor — ma’lumot; 404 va 400 — yo‘q; 5xx, 429, tarmoq — API ishlamadi', async () => {
    fetchMock.mockResolvedValueOnce(json(200, data));
    expect(await fetchOrderPage('uz', 'kurtka', { 'X-Forwarded-For': '1.2.3.4' })).toEqual({ kind: 'found', data });
    const [input, init] = fetchMock.mock.calls[0] ?? [];
    expect(String(input)).toBe('http://api.test/catalog/order-page/kurtka?lang=uz');
    expect(init).toMatchObject({ cache: 'no-store', headers: { 'X-Forwarded-For': '1.2.3.4' } });

    for (const status of [404, 400]) {
      fetchMock.mockResolvedValueOnce(json(status, { statusCode: status, code: 'NOT_FOUND', message: 'x' }));
      expect(await fetchOrderPage('ru', 'yoq', undefined)).toEqual({ kind: 'missing' });
    }
    for (const status of [500, 503, 429]) {
      fetchMock.mockResolvedValueOnce(json(status, { statusCode: status, code: 'X', message: 'x' }));
      expect((await fetchOrderPage('uz', 'kurtka', undefined)).kind).toBe('failed');
    }
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));
    expect((await fetchOrderPage('uz', 'kurtka', undefined)).kind).toBe('failed');
  });
});

describe('Proxy → sahifa', () => {
  it('sahifa proxy olgan javobni bir marta oladi; boshqa slug yoki til — olmaydi', () => {
    const header = handOffOrderPage('uz', 'kurtka', { kind: 'found', data });
    expect(header).toMatch(/^found:[0-9a-f-]{36}$/);
    expect(takeOrderPage(header, 'ru', 'kurtka')).toBeUndefined();
    const again = handOffOrderPage('uz', 'kurtka', { kind: 'found', data });
    expect(takeOrderPage(again, 'uz', 'boshqa')).toBeUndefined();
    const third = handOffOrderPage('uz', 'kurtka', { kind: 'found', data });
    expect(takeOrderPage(third, 'uz', 'kurtka')).toEqual({ kind: 'found', data });
    expect(takeOrderPage(third, 'uz', 'kurtka')).toBeUndefined();
  });

  it('API ishlamadi: javob topilmasa ham sahifa xato ko‘rinishini chizadi (proxy 503 qo‘ygan) — API ni qayta so‘ramaydi', () => {
    const error = new Error('API 500');
    const header = handOffOrderPage('uz', 'kurtka', { kind: 'failed', error });
    expect(header).toMatch(/^failed:/);
    expect(takeOrderPage(header, 'uz', 'kurtka')).toEqual({ kind: 'failed', error });
    // Javob olib bo'lingan (yoki boshqa jarayon) — baribir xato, `found` esa sahifaning o'z so'roviga
    expect(takeOrderPage(header, 'uz', 'kurtka')?.kind).toBe('failed');
    expect(takeOrderPage('found:00000000-0000-4000-8000-000000000000', 'uz', 'kurtka')).toBeUndefined();
  });

  it('sarlavhasiz yoki noto‘g‘ri sarlavha — sahifa o‘zi so‘raydi', () => {
    for (const header of [null, '', 'found', 'yes:abc', 'found:']) {
      expect(takeOrderPage(header, 'uz', 'kurtka'), String(header)).toBeUndefined();
    }
  });

  it('olinmagan javob 30 s dan keyin o‘chadi, ko‘pi bilan 500 ta turadi', () => {
    const now = Date.now();
    const stale = handOffOrderPage('uz', 'eski', { kind: 'found', data }, now - HANDOFF_TTL_MS - 1);
    expect(takeOrderPage(stale, 'uz', 'eski')).toBeUndefined();

    const first = handOffOrderPage('uz', 'a', { kind: 'found', data }, now);
    for (let i = 0; i < 600; i++) handOffOrderPage('uz', `s${i}`, { kind: 'found', data }, now);
    expect(takeOrderPage(first, 'uz', 'a')).toBeUndefined();
    const last = handOffOrderPage('uz', 'oxirgi', { kind: 'found', data }, now);
    expect(takeOrderPage(last, 'uz', 'oxirgi')).toEqual({ kind: 'found', data });
  });
});
