import { api } from './client';

/**
 * Admin panel tepasidagi ogohlantirish (`GET /admin/alerts`, apps/api/src/notifications/alerts.controller.ts).
 * Ikkala rol ham oladi: Telegram xabarlari yuborilmasa buyurtmalar bilan ishlaydigan Menejer ham bilishi kerak.
 */
export interface AdminAlert {
  /** TELEGRAM_BOT_REMOVED, TELEGRAM_NOT_CONFIGURED, META_CAPI_FAILED, META_FEED_FAILED, … */
  code: string;
  level: 'error' | 'warning';
  title: string;
  message: string;
  /** Muammo qachondan beri (vaqtinchalik holatlarda `null`) */
  since: string | null;
  /** Qayerda tuzatiladi: `settings.telegram`, `settings.meta`, `feeds.meta` */
  section: string;
}

export function fetchAlerts(signal?: AbortSignal): Promise<AdminAlert[]> {
  return api.get<AdminAlert[]>('/admin/alerts', { signal });
}
