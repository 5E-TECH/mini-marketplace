import { NextResponse, type NextRequest } from 'next/server';
import { DEFAULT_LOCALE, isLocale, LOCALE_COOKIE, LOCALE_HEADER } from '@/i18n/config';
import { isDecodablePath, isMissingSlugPage, NOT_FOUND_ROUTE } from '@/lib/not-found-route';

/**
 * Hujjat so'rovi: birinchi ochilish, yangilash, JavaScript'siz brauzer, bot. Sayt ichidagi o'tish va prefetch —
 * Next routeri `fetch()` bilan so'raydi (`Sec-Fetch-Dest: empty`, `RSC` sarlavhasi).
 */
function isDocumentRequest(request: NextRequest): boolean {
  if (request.method !== 'GET' && request.method !== 'HEAD') return false;
  const dest = request.headers.get('sec-fetch-dest');
  if (dest) return dest === 'document';
  return !request.headers.has('rsc') && !request.nextUrl.searchParams.has('_rsc');
}

/**
 * Har bir sahifa manzili til bilan boshlanadi: /uz/… yoki /ru/….
 * Tilsiz manzil (/, /catalog/kiyim) — eslab qolingan tilga, bo'lmasa o'zbekchaga yo'naltiriladi.
 * Noma'lum til (/en) ham /uz/en ga o'tadi va u yerda 404 chiqadi.
 * Tilli so'rovga `x-nafis-locale` sarlavhasi qo'yiladi — global 404 sahifasi shu tilda chiqadi.
 *
 * Global 404 ga (to'liq server render, HTTP 404, manzil o'zgarmaydi):
 * - ochib bo'lmaydigan manzil (`/uz/page/%E0%A4%A` — kesilgan havola): aks holda Next sayt qobig'isiz xom
 *   «Internal Server Error» (500) beradi;
 * - hujjat so'rovida yo'q slug (`/uz/product/yoq`): sahifaning o'z `notFound()` i JavaScript'siz bo'sh oq sahifa
 *   bo'lardi (`isMissingSlugPage`).
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const first = pathname.split('/')[1];
  if (isLocale(first)) {
    const headers = new Headers(request.headers);
    headers.set(LOCALE_HEADER, first);
    if (
      !isDecodablePath(pathname) ||
      (isDocumentRequest(request) && (await isMissingSlugPage(pathname, request.headers)))
    ) {
      return NextResponse.rewrite(new URL(NOT_FOUND_ROUTE, request.url), { request: { headers } });
    }
    return NextResponse.next({ request: { headers } });
  }

  const saved = request.cookies.get(LOCALE_COOKIE)?.value;
  const locale = isLocale(saved) ? saved : DEFAULT_LOCALE;
  const url = request.nextUrl.clone();
  url.pathname = `/${locale}${pathname === '/' ? '' : pathname}`;
  return NextResponse.redirect(url);
}

export const config = {
  // Next ichki fayllari, API proksi, Meta feed, /healthz (aynan shu) va nuqtali fayllar (favicon.ico, robots.txt) — tegilmaydi
  matcher: ['/((?!_next/|api/|feeds/|healthz$|.*\\.[a-zA-Z0-9]+$).*)'],
};
