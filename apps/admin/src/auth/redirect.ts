import type { Location } from 'react-router';
import type { SessionLoss } from './session';

export const LOGIN_PATH = '/login';

/** Kirish sahifasi manzili: kirgandan keyin qaytiladigan sahifa (`next`) va sabab (`reason`) bilan */
export function loginPath(location: Pick<Location, 'pathname' | 'search' | 'hash'>, reason?: SessionLoss): string {
  const params = new URLSearchParams();
  const next = `${location.pathname}${location.search}${location.hash}`;
  if (next !== '/' && location.pathname !== LOGIN_PATH) params.set('next', next);
  if (reason) params.set('reason', reason);
  const query = params.toString();
  return query ? `${LOGIN_PATH}?${query}` : LOGIN_PATH;
}

/**
 * `next` faqat shu ilova ichidagi yo'l bo'lsa qabul qilinadi (begona saytga yo'naltirish bo'lmasin):
 * `/orders?status=NEW` — ha; `//evil.uz`, `https://...`, `/\evil`, `/<tab>/evil` — yo'q.
 * Brauzer qanday o'qisa, shunday tekshiriladi: URL sifatida ochilib, manzil (origin) solishtiriladi.
 */
export function safeNextPath(value: string | null): string {
  if (!value?.startsWith('/')) return '/';
  let url: URL;
  try {
    url = new URL(value, window.location.origin);
  } catch {
    return '/';
  }
  // `/.//evil.uz` → `//evil.uz`: shu manzilda bo'lsa ham, keyingi o'tishda boshqa saytga olib ketadigan yo'l
  if (url.origin !== window.location.origin || url.pathname.startsWith('//')) return '/';
  if (url.pathname === LOGIN_PATH || url.pathname.startsWith(`${LOGIN_PATH}/`)) return '/';
  return `${url.pathname}${url.search}${url.hash}`;
}

export function parseLoss(value: string | null): SessionLoss | undefined {
  return value === 'expired' || value === 'signed-out' ? value : undefined;
}
