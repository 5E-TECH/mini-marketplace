import { cookies, headers } from 'next/headers';
import { DEFAULT_LOCALE, isLocale, LOCALE_COOKIE, LOCALE_HEADER, type Locale } from '@/i18n/config';

/**
 * Parametrsiz server fayllari (404 sahifalari props olmaydi) uchun so'rov tili: proxy qo'ygan sarlavha
 * (/ru/… → ruscha), bo'lmasa eslab qolingan til, bo'lmasa o'zbekcha.
 */
export async function requestLocale(): Promise<Locale> {
  const fromPath = (await headers()).get(LOCALE_HEADER);
  if (isLocale(fromPath)) return fromPath;
  const saved = (await cookies()).get(LOCALE_COOKIE)?.value;
  return isLocale(saved) ? saved : DEFAULT_LOCALE;
}
