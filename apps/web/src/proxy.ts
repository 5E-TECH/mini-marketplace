import { NextResponse, type NextRequest } from 'next/server';
import { DEFAULT_LOCALE, isLocale, LOCALE_COOKIE } from '@/i18n/config';

/**
 * Har bir sahifa manzili til bilan boshlanadi: /uz/… yoki /ru/….
 * Tilsiz manzil (/, /catalog/kiyim) — eslab qolingan tilga, bo'lmasa o'zbekchaga yo'naltiriladi.
 * Noma'lum til (/en) ham /uz/en ga o'tadi va u yerda 404 chiqadi.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (isLocale(pathname.split('/')[1])) return NextResponse.next();

  const saved = request.cookies.get(LOCALE_COOKIE)?.value;
  const locale = isLocale(saved) ? saved : DEFAULT_LOCALE;
  const url = request.nextUrl.clone();
  url.pathname = `/${locale}${pathname === '/' ? '' : pathname}`;
  return NextResponse.redirect(url);
}

export const config = {
  // Next ichki fayllari, API proksi, Meta feed, /healthz va nuqtali fayllar (favicon.ico, robots.txt) — tegilmaydi
  matcher: ['/((?!_next/|api/|feeds/|healthz|.*\\.[a-zA-Z0-9]+$).*)'],
};
