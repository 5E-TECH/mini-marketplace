import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server';
import { NextRequest } from 'next/server';
import { LOCALES } from '@/i18n/config';
import { clearSlugChecks, SLUG_FOUND_TTL_MS, SLUG_UNKNOWN_TTL_MS } from '@/lib/not-found-route';
import { config, proxy } from './proxy';

type RunInit = { headers?: Record<string, string>; method?: string };

function run(path: string, cookie?: string, init: RunInit = {}) {
  const request = new NextRequest(new URL(path, 'http://localhost:3000'), {
    method: init.method,
    headers: { ...(cookie ? { cookie } : {}), ...init.headers },
  });
  return proxy(request);
}

/** Soxta API: shu slug'lar bor (eski slug — 301), qolgani 404; 200 dan uzun slug — 400 (API dagi `slugParamSchema`) */
const api = vi.hoisted(() => ({
  found: new Set(['/catalog/products/kuzgi-kurtka-qora', '/catalog/categories/kiyim', '/site/pages/biz-haqimizda']),
  moved: new Set(['/catalog/order-page/eski-kurtka']),
  down: false,
}));
const fetchMock = vi.fn<typeof fetch>();
const json = (status: number, body: unknown = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const apiCalls = () => fetchMock.mock.calls.map(([input]) => new URL(String(input)));

beforeEach(() => {
  clearSlugChecks();
  Object.assign(api, { down: false });
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (input) => {
    if (api.down) throw new TypeError('fetch failed');
    const path = decodeURIComponent(new URL(String(input)).pathname);
    if ((path.split('/').at(-1) ?? '').length > 200) return json(400, { statusCode: 400, code: 'VALIDATION_ERROR' });
    if (api.found.has(path)) return json(200, { slug: path.split('/').at(-1) });
    if (api.moved.has(path)) return new Response(null, { status: 301, headers: { Location: '/catalog/order-page/x' } });
    return json(404, { statusCode: 404, code: 'NOT_FOUND' });
  });
  vi.stubGlobal('fetch', fetchMock);
  vi.stubEnv('API_URL', 'http://api.test');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('til yo‘naltirish (proxy)', () => {
  it('/ → /uz', async () => {
    const response = await run('/');
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe('http://localhost:3000/uz');
  });

  it('tilsiz yo‘l va so‘rov parametrlari saqlanadi', async () => {
    expect((await run('/catalog/kiyim?sort=new')).headers.get('location')).toBe(
      'http://localhost:3000/uz/catalog/kiyim?sort=new',
    );
  });

  it('META-05 TC6: tilsiz reklama havolasi — utm, Meta e’lon nomi va fbclid o‘zgarmasdan', async () => {
    const query =
      '?utm_source=instagram&utm_medium=paid_social&utm_campaign=kuzgi_aksiya&utm_content=Reels%203%20%E2%80%94%20Kuz&fbclid=IwAR2_aem_x';
    expect((await run(`/order/paxta-futbolka${query}`, 'NEXT_LOCALE=ru')).headers.get('location')).toBe(
      `http://localhost:3000/ru/order/paxta-futbolka${query}`,
    );
  });

  it('eslab qolingan til (cookie) bo‘yicha', async () => {
    expect((await run('/', 'NEXT_LOCALE=ru')).headers.get('location')).toBe('http://localhost:3000/ru');
    expect((await run('/', 'NEXT_LOCALE=en')).headers.get('location')).toBe('http://localhost:3000/uz');
  });

  it("C: noto'g'ri til (/en) → /uz/en (u yerda 404)", async () => {
    expect((await run('/en')).headers.get('location')).toBe('http://localhost:3000/uz/en');
  });

  it('/uz va /ru o‘zgarishsiz o‘tadi', async () => {
    for (const path of ['/uz', '/ru/catalog', '/uz/product/kuzgi-kurtka-qora']) {
      const response = await run(path);
      expect(response.headers.get('location')).toBeNull();
      expect(response.headers.get('x-middleware-rewrite')).toBeNull();
      expect(response.headers.get('x-middleware-next')).toBe('1');
    }
  });

  it("tilli so'rovga til sarlavhasi qo'yiladi (global 404 uchun)", async () => {
    expect((await run('/ru/yoq-sahifa')).headers.get('x-middleware-request-x-nafis-locale')).toBe('ru');
    expect((await run('/uz')).headers.get('x-middleware-request-x-nafis-locale')).toBe('uz');
  });

  /** Next'ning o'z tekshiruvi bilan (build'dagi kabi `config.matcher` dan): proxy shu manzilda ishlaydimi */
  const matches = (path: string) => unstable_doesMiddlewareMatch({ config, url: `http://localhost:3000${path}` });

  it("Next fayllari, feed va statik fayllar proxy'dan o'tmaydi", () => {
    expect(matches('/_next/static/chunk.js')).toBe(false);
    expect(matches('/feeds/meta.xml')).toBe(false);
    expect(matches('/favicon.ico')).toBe(false);
    expect(matches('/robots.txt')).toBe(false);
    expect(matches('/og-tarvuz-market.png')).toBe(false);
    expect(matches('/uz.png')).toBe(false);
    expect(matches('/healthz')).toBe(false);
    expect(matches('/healthzz')).toBe(true);
    expect(matches('/catalog/kiyim')).toBe(true);
    expect(matches('/')).toBe(true);
  });

  it('brand-03 (sharh): tilli manzil nuqta bilan tugasa ham proxy’dan o‘tadi — buzuq kod va yo‘q slug tekshiriladi', () => {
    for (const path of [
      '/uz/product/%E0%A4%A.html',
      '/uz/page/%E0%A4%A.php',
      '/uz/product/%E0.png',
      '/ru/catalog/%E0%A4%A.jpg',
      '/ru/page/%zz.html',
      '/uz/product/nope.html',
      '/uz/foo.png',
    ]) {
      expect(matches(path), path).toBe(true);
    }
    // Matcher — oddiy satr (Next uni build paytida o'qiydi): undagi tillar `LOCALES` bilan bir xil
    for (const locale of LOCALES) expect(matches(`/${locale}/product/x.html`), locale).toBe(true);
    expect(matches('/en/product/x.html')).toBe(false);
  });
});

/** Global 404 ga (manzil o'zgarmaydi, kod 404 — `global-not-found.tsx`) shu tilda yuborildimi */
function expectNotFound(response: Response, locale: 'uz' | 'ru') {
  expect(response.headers.get('x-middleware-rewrite')).toBe('http://localhost:3000/_not-found');
  expect(response.headers.get('location')).toBeNull();
  expect(response.headers.get('x-middleware-request-x-nafis-locale')).toBe(locale);
}

describe('brand-03: ochib bo‘lmaydigan (buzuq foiz-kodli) manzil — 500 emas, sayt 404 i', () => {
  it.each([
    ['/uz/page/%E0%A4%A', 'uz'],
    ['/ru/page/%E0%A4%A', 'ru'],
    ['/uz/product/%', 'uz'],
    ['/uz/catalog/%E0%A4%A', 'uz'],
    ['/ru/page/%zz', 'ru'],
    ['/uz/page/%C3%28', 'uz'],
    ['/ru/order/abc%', 'ru'],
    ['/uz/%E0%A4%A', 'uz'],
    // Nuqta bilan tugaydigani ham (sharh: matcher ularni o'tkazib yuborardi)
    ['/uz/product/%E0%A4%A.html', 'uz'],
    ['/uz/page/%E0%A4%A.php', 'uz'],
    ['/uz/product/%E0.png', 'uz'],
    ['/uz/page/abc%E0%A4%A.html', 'uz'],
    ['/ru/catalog/%E0%A4%A.jpg', 'ru'],
    ['/ru/page/%zz.html', 'ru'],
  ] as const)('%s → global 404 (%s), API so‘ralmaydi', async (path, locale) => {
    // Sayt ichidagi o'tish (RSC) ham — Next uni ham ocha olmaydi
    const variants: Record<string, string>[] = [{}, { 'sec-fetch-dest': 'empty', rsc: '1' }];
    for (const headers of variants) {
      expectNotFound(await run(path, undefined, { headers }), locale);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('tilsiz buzuq manzil — avval tilga yo‘naltiriladi (u yerda 404); so‘rov satridagi buzuq kod tegilmaydi', async () => {
    expect((await run('/%E0%A4%A', 'NEXT_LOCALE=ru')).headers.get('location')).toBe(
      'http://localhost:3000/ru/%E0%A4%A',
    );
    const search = await run('/uz/search?q=%E0%A4%A');
    expect(search.headers.get('x-middleware-next')).toBe('1');
    expect(search.headers.get('x-middleware-rewrite')).toBeNull();
  });
});

describe('JavaScript‘siz 404: hujjat so‘rovida yo‘q slug — HTML i to‘liq global 404 (sahifaning bo‘sh notFound() i emas)', () => {
  const long = 'x'.repeat(240);

  it.each([
    ['/uz/product/nope-xyz', '/catalog/products/nope-xyz', 'uz'],
    ['/ru/catalog/nope-cat', '/catalog/categories/nope-cat', 'ru'],
    ['/uz/order/nope-xyz', '/catalog/order-page/nope-xyz', 'uz'],
    [`/uz/catalog/${long}`, `/catalog/categories/${long}`, 'uz'],
    [`/ru/product/${long}`, `/catalog/products/${long}`, 'ru'],
    // Nuqtali slug (bot, `.html` bilan tugagan eski havola)
    ['/uz/product/nope.html', '/catalog/products/nope.html', 'uz'],
    ['/ru/order/nope.php', '/catalog/order-page/nope.php', 'ru'],
  ] as const)('%s → API %s 404/400 → global 404', async (path, apiPath, locale) => {
    expectNotFound(await run(path, undefined, { headers: { 'sec-fetch-dest': 'document' } }), locale);
    expect(apiCalls().map((url) => decodeURIComponent(url.pathname))).toEqual([apiPath]);
    expect(apiCalls()[0]?.searchParams.get('lang')).toBe(locale);
  });

  it('statik sahifa: yo‘q — API dan, noto‘g‘ri ko‘rinishdagi slug (sahifa o‘zi 404 qiladi) — so‘rovsiz', async () => {
    expectNotFound(await run('/uz/page/nope'), 'uz');
    expect(apiCalls()).toHaveLength(1);
    expectNotFound(await run(`/ru/page/${long}`), 'ru');
    expectNotFound(await run('/uz/page/Biz_Haqimizda'), 'uz');
    expectNotFound(await run('/uz/page/foo.bar'), 'uz');
    expect(apiCalls()).toHaveLength(1);
  });

  it('rahmat sahifasi: noto‘g‘ri ko‘rinishdagi token — global 404, API ga so‘rovsiz (Purchase belgisi va IP cheklovi)', async () => {
    const token = '0b6f3c1e-6a43-4d1e-9a3c-2f9d8e7b6a51';
    for (const [path, locale] of [
      ['/uz/cart/thank-you/abc', 'uz'],
      ['/ru/cart/thank-you/not-a-token', 'ru'],
      [`/uz/cart/thank-you/${token.slice(0, 20)}`, 'uz'],
      [`/uz/cart/thank-you/${token}x`, 'uz'],
      ['/uz/cart/thank-you/1048', 'uz'],
    ] as const) {
      expectNotFound(await run(path, undefined, { headers: { 'sec-fetch-dest': 'document' } }), locale);
    }
    // To'g'ri ko'rinishdagi token — sahifaning o'zi (API ni faqat sahifa so'raydi, bir marta)
    for (const path of [`/uz/cart/thank-you/${token}`, `/ru/cart/thank-you/${token.toUpperCase()}`]) {
      expect((await run(path)).headers.get('x-middleware-next'), path).toBe('1');
    }
    // Sayt ichidagi o'tishda 404 ni brauzer chizadi
    const rsc = await run('/uz/cart/thank-you/abc', undefined, { headers: { 'sec-fetch-dest': 'empty', rsc: '1' } });
    expect(rsc.headers.get('x-middleware-next')).toBe('1');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('bor sahifa va eski slug (301 — sahifa yangisiga yo‘naltiradi) o‘tadi; «bor» 5 daqiqa eslab qolinadi', async () => {
    vi.useFakeTimers({ now: Date.parse('2026-12-16T10:00:00Z'), toFake: ['Date'] });
    for (const path of [
      '/uz/product/kuzgi-kurtka-qora',
      '/ru/catalog/kiyim',
      '/uz/page/biz-haqimizda',
      '/uz/order/eski-kurtka',
    ]) {
      expect((await run(path)).headers.get('x-middleware-next'), path).toBe('1');
    }
    expect(apiCalls()).toHaveLength(4);
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ redirect: 'manual', cache: 'no-store' });
    // Reklamadan kelgan keyingi mijozlar — API ga so'rovsiz
    await run('/uz/product/kuzgi-kurtka-qora');
    await run('/ru/product/kuzgi-kurtka-qora');
    expect(apiCalls()).toHaveLength(4);
    vi.setSystemTime(Date.now() + SLUG_FOUND_TTL_MS + 1);
    await run('/uz/product/kuzgi-kurtka-qora');
    expect(apiCalls()).toHaveLength(5);
  });

  it('«yo‘q» eslab qolinmaydi — endi nashr qilingan mahsulot darhol ochiladi', async () => {
    expectNotFound(await run('/uz/product/yangi-mahsulot'), 'uz');
    api.found.add('/catalog/products/yangi-mahsulot');
    expect((await run('/uz/product/yangi-mahsulot')).headers.get('x-middleware-next')).toBe('1');
    api.found.delete('/catalog/products/yangi-mahsulot');
  });

  it('API ishlamasa — sahifaning o‘zi hal qiladi (xato sahifasi), 1 daqiqa qayta tekshirilmaydi', async () => {
    vi.useFakeTimers({ now: Date.parse('2026-12-16T10:00:00Z'), toFake: ['Date'] });
    api.down = true;
    expect((await run('/uz/product/nope-xyz')).headers.get('x-middleware-next')).toBe('1');
    expect((await run('/uz/product/nope-xyz')).headers.get('x-middleware-next')).toBe('1');
    expect(apiCalls()).toHaveLength(1);
    api.down = false;
    vi.setSystemTime(Date.now() + SLUG_UNKNOWN_TTL_MS + 1);
    expectNotFound(await run('/uz/product/nope-xyz'), 'uz');
    expect(apiCalls()).toHaveLength(2);
  });

  it('500 va 429 (buyurtma sahifasi cheklovi) — 404 emas, sahifa o‘zi', async () => {
    fetchMock.mockResolvedValueOnce(json(500)).mockResolvedValueOnce(json(429));
    expect((await run('/uz/catalog/a')).headers.get('x-middleware-next')).toBe('1');
    expect((await run('/uz/order/b')).headers.get('x-middleware-next')).toBe('1');
  });

  it('sayt ichidagi o‘tish, prefetch va POST (server action) tekshirilmaydi — 404 ni brauzer chizadi', async () => {
    const variants: RunInit[] = [
      { headers: { 'sec-fetch-dest': 'empty' } },
      { headers: { rsc: '1' } },
      { method: 'POST', headers: { 'sec-fetch-dest': 'document' } },
    ];
    for (const init of variants) {
      expect((await run('/uz/product/nope-xyz', undefined, init)).headers.get('x-middleware-next')).toBe('1');
    }
    expect((await run('/uz/product/nope-xyz?_rsc=abc')).headers.get('x-middleware-next')).toBe('1');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('boshqa sahifalar (katalog, qidiruv, savat, buyurtma muvaffaqiyati) tekshirilmaydi', async () => {
    for (const path of ['/uz/catalog', '/uz/search', '/uz/order/kurtka/success', '/uz/cart', '/uz/promotions']) {
      expect((await run(path)).headers.get('x-middleware-next'), path).toBe('1');
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('buyurtma sahifasi tekshiruvi mijoz IP si bilan (API buyurtma sahifasini IP bo‘yicha cheklaydi)', async () => {
    await run('/uz/order/nope-xyz', undefined, { headers: { 'x-forwarded-for': '1.2.3.4, 10.0.0.7' } });
    expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get('x-forwarded-for')).toBe('10.0.0.7');
  });

  it('bir vaqtda kelgan tashriflar — bitta tekshiruv', async () => {
    await Promise.all([run('/uz/product/kuzgi-kurtka-qora'), run('/uz/product/kuzgi-kurtka-qora')]);
    expect(apiCalls()).toHaveLength(1);
  });
});
