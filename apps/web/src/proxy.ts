import { NextResponse, type NextRequest } from 'next/server';
import { DEFAULT_LOCALE, isLocale, LOCALE_COOKIE, LOCALE_HEADER } from '@/i18n/config';

/**
 * Har bir sahifa manzili til bilan boshlanadi: /uz/… yoki /ru/….
 * Tilsiz manzil (/, /catalog/kiyim) — eslab qolingan tilga, bo'lmasa o'zbekchaga yo'naltiriladi.
 * Noma'lum til (/en) ham /uz/en ga o'tadi va u yerda 404 chiqadi.
 * Tilli so'rovga `x-nafis-locale` sarlavhasi qo'yiladi — global 404 sahifasi shu tilda chiqadi.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const first = pathname.split('/')[1];
  if (isLocale(first)) {
    const headers = new Headers(request.headers);
    headers.set(LOCALE_HEADER, first);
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
