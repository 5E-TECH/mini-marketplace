/** Tekshiruv uchun kerakli qism (Express `Request` ham shunga mos) */
export interface OriginRequest {
  method: string;
  protocol: string;
  get(name: string): string | undefined;
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function originOf(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    return new URL(value).origin;
  } catch {
    return 'invalid';
  }
}

/**
 * CSRF himoyasi (cookie SameSite=Strict ustidan ikkinchi qatlam): o'zgartiruvchi so'rov
 * brauzerdan kelgan bo'lsa, uning manzili admin panel yoki API'ning o'zi bo'lishi kerak.
 * `Origin` ham, `Referer` ham yo'q bo'lsa — bu brauzer emas (curl, server), cookie'ni o'zi yuboradi.
 */
export function isTrustedRequestOrigin(req: OriginRequest, allowedOrigins: readonly string[]): boolean {
  if (SAFE_METHODS.has(req.method.toUpperCase())) return true;

  const origin = originOf(req.get('origin')) ?? originOf(req.get('referer'));
  if (!origin) return true;

  const host = req.get('host');
  const self = host ? `${req.protocol}://${host}` : undefined;
  return origin === self || allowedOrigins.includes(origin);
}

export const DEV_ADMIN_ORIGINS = ['http://localhost:5173'];

/** Admin panel manzillari: `ADMIN_ORIGINS`, bo'sh bo'lsa ishlab chiqishda Vite (localhost:5173). */
export function resolveAdminOrigins(env: { NODE_ENV: string; ADMIN_ORIGINS: string[] }): string[] {
  if (env.ADMIN_ORIGINS.length) return env.ADMIN_ORIGINS;
  return env.NODE_ENV === 'production' ? [] : DEV_ADMIN_ORIGINS;
}
