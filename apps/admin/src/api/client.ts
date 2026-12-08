import { config } from '@/config';
import { ErrorCode, type ErrorBody, type FieldError } from './types';

/** API xato javob berdi (4xx/5xx). `code` — API kodi (`SESSION_EXPIRED`, `VALIDATION_ERROR`, ...). */
export class ApiError extends Error {
  override readonly name = 'ApiError';
  readonly status: number;
  readonly code: string;
  readonly fields: FieldError[];
  readonly details: Record<string, unknown>;
  readonly requestId?: string;

  constructor(status: number, body: Partial<ErrorBody>) {
    super(body.message || defaultMessage(status));
    this.status = status;
    this.code = body.code || defaultCode(status);
    this.fields = body.fields ?? [];
    this.details = body.details ?? {};
    this.requestId = body.requestId;
  }

  /** Bitta maydon xatosi (forma maydoni ostida ko'rsatish uchun) */
  fieldError(field: string): string | undefined {
    return this.fields.find((item) => item.field === field)?.message;
  }
}

/** API'ga yetib bo'lmadi: internet yo'q, server o'chiq yoki javob bermadi. */
export class NetworkError extends Error {
  override readonly name = 'NetworkError';
  readonly timedOut: boolean;

  constructor(options: { timedOut?: boolean; cause?: unknown } = {}) {
    super(options.timedOut ? SERVER_SLOW : NO_CONNECTION, { cause: options.cause });
    this.timedOut = options.timedOut ?? false;
  }
}

const NO_CONNECTION = 'Server bilan aloqa yoʻq. Internetni tekshirib, qayta urinib koʻring';
const SERVER_SLOW = 'Server javob bermayapti. Birozdan keyin qayta urinib koʻring';
const GATEWAY_STATUSES = new Set([502, 503, 504]);

function defaultCode(status: number): string {
  if (GATEWAY_STATUSES.has(status)) return 'SERVICE_UNAVAILABLE';
  if (status >= 500) return 'INTERNAL_ERROR';
  return `HTTP_${status}`;
}

function defaultMessage(status: number): string {
  if (GATEWAY_STATUSES.has(status)) return 'Server vaqtincha ishlamayapti. Birozdan keyin qayta urinib koʻring';
  if (status >= 500) return 'Kutilmagan xato yuz berdi. Birozdan keyin qayta urinib koʻring';
  if (status === 401) return 'Avval tizimga kiring';
  if (status === 403) return 'Bu amal uchun ruxsat yoʻq';
  if (status === 404) return 'Topilmadi';
  return 'Soʻrov bajarilmadi';
}

/** Server ishlamayapti (tarmoq xatosi yoki 502/503/504) — «qayta urinish» ko'rsatiladigan holat */
export function isUnavailable(error: unknown): boolean {
  return error instanceof NetworkError || (error instanceof ApiError && GATEWAY_STATUSES.has(error.status));
}

/** Foydalanuvchiga ko'rsatiladigan matn (har qanday xato uchun) */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError || error instanceof NetworkError) return error.message;
  return 'Kutilmagan xato yuz berdi. Sahifani yangilab koʻring';
}

export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

// --- hodisalar -----------------------------------------------------------------

type Listener<T> = (value: T) => void;

function createSignal<T>() {
  const listeners = new Set<Listener<T>>();
  return {
    emit(value: T) {
      for (const listener of listeners) listener(value);
    },
    subscribe(listener: Listener<T>): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/**
 * Har bir so'rov natijasidan kelib chiqadigan umumiy hodisalar:
 * - `unauthorized` — sessiya tugagan (401), sessiya qatlami «qayta kiring» oynasini ochadi;
 * - `forbidden` — rolga ruxsat yo'q (403 `FORBIDDEN`): rol o'zgargan bo'lishi mumkin, sessiya qatlami
 *   rolni qayta o'qiydi (menyu va sahifa ruxsatlari yangilanadi). Xato baribir chaqiruvchiga qaytadi;
 * - `reachability` — server bilan aloqa bor/yo'q (faqat o'zgarganda), qobiq tepasida xabar chiqadi.
 */
export const apiEvents = {
  unauthorized: createSignal<ApiError>(),
  forbidden: createSignal<ApiError>(),
  reachability: createSignal<boolean>(),
};

let reachable = true;
function setReachable(value: boolean) {
  if (reachable === value) return;
  reachable = value;
  apiEvents.reachability.emit(value);
}

/** Oxirgi so'rov serverga yetdimi (qobiq qayta chizilganda boshlang'ich holat uchun) */
export function isReachable(): boolean {
  return reachable;
}

/** Testlar uchun: modul holatini tozalash */
export function resetApiStateForTests() {
  reachable = true;
}

// --- so'rov --------------------------------------------------------------------

export type QueryValue = string | number | boolean | null | undefined;
export type Query = Record<string, QueryValue | readonly QueryValue[]>;

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  query?: Query;
  /** Oddiy obyekt — JSON bo'lib ketadi; `FormData`/`Blob` — o'zicha (rasm yuklash) */
  body?: unknown;
  signal?: AbortSignal;
  /** `blob` — fayl (Excel eksport), `text` — matn; standart `json` */
  responseType?: 'json' | 'blob' | 'text';
  /** 401 bo'lsa «sessiya tugadi» oynasi ochilmasin (kirish so'rovlari xatoni o'zi ko'rsatadi) */
  ignoreUnauthorized?: boolean;
  /**
   * So'rov yuborilgandan javob sarlavhalari kelguncha kutish vaqti, ms. Standart 30 s; fayl yuklash
   * (`FormData`/`Blob`) va fayl yuklab olish (`responseType: 'blob'`) uchun 10 daqiqa — vaqtga fayl
   * yuborilishi ham kiradi. Kerak bo'lsa o'zingiz bering.
   */
  timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 30_000;
/** Fayl yuklash/yuklab olish: sekin mobil internetda 50 MB video ham sig'adi */
const TRANSFER_TIMEOUT_MS = 10 * 60_000;

export function buildUrl(path: string, query?: Query): string {
  const url = new URL(`${config.apiUrl}${path.startsWith('/') ? path : `/${path}`}`);
  for (const [key, value] of Object.entries(query ?? {})) {
    const values: readonly QueryValue[] = Array.isArray(value) ? value : [value as QueryValue];
    for (const item of values) {
      if (item === undefined || item === null || item === '') continue;
      url.searchParams.append(key, String(item));
    }
  }
  return url.toString();
}

/**
 * 502/503 ni API'ning o'zi bergan: u ishlayapti, ishlamayotgani tashqi xizmat (masalan `TELEGRAM_UNAVAILABLE` —
 * «Test xabar» da Telegram javob bermadi). Bunda qobiq tepasida «Server bilan aloqa yoʻq» chiqmasligi kerak.
 */
function isUpstreamFailure(body: Partial<ErrorBody>): boolean {
  return typeof body.code === 'string' && body.code !== '' && body.code !== ErrorCode.ServiceUnavailable;
}

async function readErrorBody(response: Response): Promise<Partial<ErrorBody>> {
  try {
    const body: unknown = await response.json();
    return body && typeof body === 'object' ? (body as Partial<ErrorBody>) : {};
  } catch {
    // nginx'ning HTML sahifasi yoki bo'sh javob
    return {};
  }
}

/**
 * API'ga so'rov. Cookie sessiya bilan (`credentials: 'include'`), xato bo'lsa `ApiError` yoki `NetworkError`.
 *
 * @example const { total } = await request<OrderList>('/admin/orders', { query: { status: 'NEW', pageSize: 1 } })
 */
export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', query, body, signal, responseType = 'json', ignoreUnauthorized = false } = options;
  const headers: Record<string, string> = { Accept: 'application/json' };
  let payload: BodyInit | undefined;
  if (body instanceof FormData || body instanceof Blob) {
    payload = body;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  // Fayl yuborilayotgan yoki yuklab olinayotgan so'rov: sekin internetda uzoq davom etishi tabiiy
  const transfer = payload instanceof FormData || payload instanceof Blob || responseType === 'blob';

  // Foydalanuvchi bekor qilishi (signal) va vaqt chegarasi bitta controller orqali
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(
    () => {
      timedOut = true;
      controller.abort();
    },
    options.timeoutMs ?? (transfer ? TRANSFER_TIMEOUT_MS : DEFAULT_TIMEOUT_MS),
  );
  const forwardAbort = () => controller.abort(signal?.reason);
  if (signal?.aborted) forwardAbort();
  else signal?.addEventListener('abort', forwardAbort, { once: true });

  let response: Response;
  try {
    response = await fetch(buildUrl(path, query), {
      method,
      headers,
      body: payload,
      credentials: 'include',
      signal: controller.signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    // Fayl so'rovi vaqti tugashi server o'chiqligini bildirmaydi — umumiy «aloqa yoʻq» xabari chiqmaydi
    if (!(timedOut && transfer)) setReachable(false);
    throw new NetworkError({ timedOut, cause: error });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', forwardAbort);
  }

  if (!response.ok) {
    const body = await readErrorBody(response);
    setReachable(!GATEWAY_STATUSES.has(response.status) || isUpstreamFailure(body));
    const error = new ApiError(response.status, body);
    if (response.status === 401 && !ignoreUnauthorized) apiEvents.unauthorized.emit(error);
    // CSRF_ORIGIN ham 403, lekin u rolga bog'liq emas
    if (response.status === 403 && error.code === ErrorCode.Forbidden) apiEvents.forbidden.emit(error);
    throw error;
  }

  setReachable(true);
  if (response.status === 204) return undefined as T;
  if (responseType === 'blob') return (await response.blob()) as T;
  if (responseType === 'text') return (await response.text()) as T;
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

type WithoutBody = Omit<RequestOptions, 'method' | 'body'>;

/** Qisqa yo'llar: `api.get('/admin/orders', { query })`, `api.patch('/admin/orders/1', body)` */
export const api = {
  get: <T>(path: string, options?: WithoutBody) => request<T>(path, { ...options, method: 'GET' }),
  post: <T>(path: string, body?: unknown, options?: WithoutBody) =>
    request<T>(path, { ...options, method: 'POST', body }),
  put: <T>(path: string, body?: unknown, options?: WithoutBody) =>
    request<T>(path, { ...options, method: 'PUT', body }),
  patch: <T>(path: string, body?: unknown, options?: WithoutBody) =>
    request<T>(path, { ...options, method: 'PATCH', body }),
  delete: <T = void>(path: string, options?: WithoutBody) => request<T>(path, { ...options, method: 'DELETE' }),
};
