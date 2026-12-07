import type { HttpServiceInterface } from 'facebook-nodejs-business-sdk';

/** TOKEN — token noto'g'ri yoki muddati o'tgan; TEMPORARY — Meta yoki tarmoq vaqtincha; REQUEST — so'rovning o'zi xato */
export type MetaErrorKind = 'TOKEN' | 'TEMPORARY' | 'REQUEST';

export class MetaGraphError extends Error {
  constructor(
    readonly kind: MetaErrorKind,
    message: string,
    readonly status: number | null = null,
    readonly code: number | null = null,
  ) {
    super(message);
    this.name = 'MetaGraphError';
  }
}

/** Xato matnida token va telefon bo'lmasin (log va admin panelga chiqadi) */
export function safeMessage(message: string): string {
  return message
    .replace(/access_token=[^&\s"]+/gi, 'access_token=***')
    .replace(/\bEAA[A-Za-z0-9]{10,}/g, '***')
    .replace(/\+?998\d{9}\b/g, '+998*********')
    .slice(0, 300);
}

/** Meta xato kodlari: 190 — token yaroqsiz, 102 — sessiya; 1, 2, 4, 17, 341 — vaqtincha yoki limit */
function classify(status: number, code: number | null): MetaErrorKind {
  if (code === 190 || code === 102 || status === 401) return 'TOKEN';
  if (status >= 500 || status === 429 || (code !== null && [1, 2, 4, 17, 341].includes(code))) return 'TEMPORARY';
  return 'REQUEST';
}

/**
 * SDK so'rovni o'zi yasaydi (hodisalar, hash), yuborishni esa shu xizmat qiladi:
 * vaqt chegarasi bilan, xatoni turiga ajratib, token xato matniga tushmaydi.
 * `baseUrl` — faqat test uchun (soxta Graph server); productionda https://graph.facebook.com.
 */
export class GraphHttpService implements HttpServiceInterface {
  constructor(
    private readonly baseUrl: string | undefined,
    private readonly timeoutMs = 10_000,
  ) {}

  async executeRequest(url: string, method: string, headers: Record<string, string>, params: Record<string, unknown>): Promise<unknown> {
    const target = this.baseUrl ? url.replace(/^https:\/\/graph\.facebook\.com/, this.baseUrl.replace(/\/+$/, '')) : url;
    const body = Object.fromEntries(Object.entries(params).filter(([, value]) => value !== null && value !== undefined));
    let response: Response;
    try {
      response = await fetch(target, { method, headers, body: JSON.stringify(body), signal: AbortSignal.timeout(this.timeoutMs) });
    } catch (error) {
      const timeout = (error as Error).name === 'TimeoutError';
      throw new MetaGraphError('TEMPORARY', timeout ? `Meta javob bermadi (${this.timeoutMs / 1000} s)` : `Meta'ga ulanib bo'lmadi: ${safeMessage((error as Error).message)}`);
    }
    const text = await response.text();
    let data: Record<string, unknown> = {};
    try {
      data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      data = {};
    }
    if (!response.ok) {
      const error = (data.error ?? {}) as { message?: string; code?: number; fbtrace_id?: string };
      const code = typeof error.code === 'number' ? error.code : null;
      const message = `Meta ${response.status}${code !== null ? ` (kod ${code})` : ''}: ${error.message ?? (text.slice(0, 200) || 'javob yo‘q')}`;
      throw new MetaGraphError(classify(response.status, code), safeMessage(message), response.status, code);
    }
    return data;
  }
}
