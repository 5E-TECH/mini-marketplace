import { NextRequest } from 'next/server';
import { config, proxy } from './proxy';

function run(path: string, cookie?: string) {
  const request = new NextRequest(new URL(path, 'http://localhost:3000'), {
    headers: cookie ? { cookie } : undefined,
  });
  return proxy(request);
}

describe('til yo‘naltirish (proxy)', () => {
  it('/ → /uz', () => {
    const response = run('/');
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe('http://localhost:3000/uz');
  });

  it('tilsiz yo‘l va so‘rov parametrlari saqlanadi', () => {
    expect(run('/catalog/kiyim?sort=new').headers.get('location')).toBe(
      'http://localhost:3000/uz/catalog/kiyim?sort=new',
    );
  });

  it('META-05 TC6: tilsiz reklama havolasi — utm, Meta e’lon nomi va fbclid o‘zgarmasdan', () => {
    const query =
      '?utm_source=instagram&utm_medium=paid_social&utm_campaign=kuzgi_aksiya&utm_content=Reels%203%20%E2%80%94%20Kuz&fbclid=IwAR2_aem_x';
    expect(run(`/order/paxta-futbolka${query}`, 'NEXT_LOCALE=ru').headers.get('location')).toBe(
      `http://localhost:3000/ru/order/paxta-futbolka${query}`,
    );
  });

  it('eslab qolingan til (cookie) bo‘yicha', () => {
    expect(run('/', 'NEXT_LOCALE=ru').headers.get('location')).toBe('http://localhost:3000/ru');
    expect(run('/', 'NEXT_LOCALE=en').headers.get('location')).toBe('http://localhost:3000/uz');
  });

  it("C: noto'g'ri til (/en) → /uz/en (u yerda 404)", () => {
    expect(run('/en').headers.get('location')).toBe('http://localhost:3000/uz/en');
  });

  it('/uz va /ru o‘zgarishsiz o‘tadi', () => {
    for (const path of ['/uz', '/ru/catalog', '/uz/product/x']) {
      const response = run(path);
      expect(response.headers.get('location')).toBeNull();
      expect(response.headers.get('x-middleware-next')).toBe('1');
    }
  });

  it("tilli so'rovga til sarlavhasi qo'yiladi (global 404 uchun)", () => {
    expect(run('/ru/yoq-sahifa').headers.get('x-middleware-request-x-nafis-locale')).toBe('ru');
    expect(run('/uz').headers.get('x-middleware-request-x-nafis-locale')).toBe('uz');
  });

  it("Next fayllari, feed va statik fayllar proxy'dan o'tmaydi", () => {
    const pattern = new RegExp(`^${config.matcher[0]?.replace('/((?!', '/(?!').replace(').*)', ').*')}$`);
    expect(pattern.test('/_next/static/chunk.js')).toBe(false);
    expect(pattern.test('/feeds/meta.xml')).toBe(false);
    expect(pattern.test('/favicon.ico')).toBe(false);
    expect(pattern.test('/robots.txt')).toBe(false);
    expect(pattern.test('/healthz')).toBe(false);
    expect(pattern.test('/healthzz')).toBe(true);
    expect(pattern.test('/catalog/kiyim')).toBe(true);
    expect(pattern.test('/')).toBe(true);
  });
});
