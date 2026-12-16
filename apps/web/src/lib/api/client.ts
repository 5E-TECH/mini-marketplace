import type { Locale } from '@/i18n/config';
import type { ApiErrorBody } from './types';

/** API bilan aloqa bo'lmaganda (o'chgan, tarmoq xatosi, vaqt tugadi) shu kod beriladi. */
export const API_UNAVAILABLE = 'API_UNAVAILABLE';

/** API xatosi: status, kod va (bo'lsa) maydon xatolari bilan. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields: ApiErrorBody['fields'];
  readonly details: ApiErrorBody['details'];

  constructor(body: ApiErrorBody) {
    super(body.message);
    this.name = 'ApiError';
    this.status = body.statusCode;
    this.code = body.code;
    this.fields = body.fields;
    this.details = body.details;
  }

  get isNotFound(): boolean {
    return this.status === 404;
  }

  get isUnavailable(): boolean {
    return this.code === API_UNAVAILABLE || this.status >= 500;
  }
}

/**
 * Manzildagi slug yoki token bo'yicha so'rov javobi «bunday sahifa yo'q»mi: topilmadi (404) yoki API bunday ko'rinishni
 * qabul qilmaydi (400 — 200 belgidan uzun slug, noto'g'ri token). Ikkalasi ham manzil xatosi — sahifa 404 beradi;
 * «Sayt vaqtincha javob bermayapti» (xato sahifasi) faqat API ishlamaganda (5xx, tarmoq, vaqt tugadi).
 */
export function isMissingError(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 404 || error.status === 400);
}

export type QueryValue = string | number | boolean | null | undefined | readonly (string | number)[];

export interface ApiRequestOptions extends Omit<RequestInit, 'body'> {
  /** `?lang=` sifatida qo'shiladi — API matnlarni shu tilda qaytaradi */
  locale?: Locale;
  query?: Record<string, QueryValue>;
  /** JSON qilib yuboriladi */
  body?: unknown;
  /** Next.js kesh sozlamalari (faqat serverda): `{ revalidate: 60 }` */
  next?: { revalidate?: number | false; tags?: string[] };
  /** So'rov uchun ko'pi bilan kutish, ms (standart: 8000) */
  timeoutMs?: number;
}

/** Serverda ichki manzil (API_URL), brauzerda ochiq manzil (NEXT_PUBLIC_API_URL). */
export function apiBaseUrl(): string {
  const url =
    typeof window === 'undefined'
      ? (process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL)
      : process.env.NEXT_PUBLIC_API_URL;
  return (url ?? 'http://localhost:4000').replace(/\/+$/, '');
}

export function buildApiUrl(path: string, query?: Record<string, QueryValue>, locale?: Locale): string {
  const url = new URL(`${apiBaseUrl()}${path.startsWith('/') ? path : `/${path}`}`);
  if (locale) url.searchParams.set('lang', locale);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === undefined || value === null || value === '') continue;
    if (Array.isArray(value)) value.forEach((item) => url.searchParams.append(key, String(item)));
    else url.searchParams.set(key, String(value));
  }
  return url.toString();
}

function isErrorBody(value: unknown): value is ApiErrorBody {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as ApiErrorBody).statusCode === 'number' &&
    typeof (value as ApiErrorBody).code === 'string'
  );
}

/**
 * API ga so'rov. Muvaffaqiyatli bo'lsa JSON qaytaradi, aks holda `ApiError` tashlaydi.
 * API o'chgan yoki javob bermasa — `ApiError` (`code: API_UNAVAILABLE`, `status: 503`).
 */
export async function apiFetch<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const { locale, query, body, timeoutMs = 8000, headers, signal, ...init } = options;
  const url = buildApiUrl(path, query, locale);
  const timeout = AbortSignal.timeout(timeoutMs);

  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch (error) {
    // Foydalanuvchi o'zi bekor qilgan so'rov — xato sifatida qayta tashlanadi
    if (signal?.aborted) throw error;
    throw new ApiError({
      statusCode: 503,
      code: API_UNAVAILABLE,
      message: error instanceof Error ? error.message : 'API ga ulanib bo‘lmadi',
    });
  }

  if (response.status === 204) return undefined as T;

  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(
      isErrorBody(data)
        ? data
        : {
            statusCode: response.status,
            code: response.status >= 500 ? API_UNAVAILABLE : 'HTTP_ERROR',
            message: response.statusText,
          },
    );
  }
  return data as T;
}
