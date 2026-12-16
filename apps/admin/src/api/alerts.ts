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
  /**
   * Vaqtinchalik uzilish (Telegram cheklagan; tarmoq yoki Telegram 5xx — 1 soatgacha): tizim o'zi kutib yuboradi,
   * hech kim hech narsa tuzatishi shart emas — Menejerga «Administratorga xabar bering» chiqmaydi
   */
  selfHealing?: boolean;
}

export function fetchAlerts(signal?: AbortSignal): Promise<AdminAlert[]> {
  return api.get<AdminAlert[]>('/admin/alerts', { signal });
}

/**
 * Yangi buyurtma xabari hozir Telegram guruhga boryaptimi (`GET /admin/alerts/telegram`, ikkala rolga):
 * `ON` — boryapti, `OFF` — Sozlamalarda o'chirilgan, `NOT_CONFIGURED` — bot yoki guruh ulanmagan,
 * `FAILING` — yuborilmayapti (tepada Telegram ogohlantirishi bor)
 */
export type NewOrdersDelivery = 'ON' | 'OFF' | 'NOT_CONFIGURED' | 'FAILING';

export function fetchTelegramDelivery(signal?: AbortSignal): Promise<NewOrdersDelivery> {
  return api.get<{ newOrders: NewOrdersDelivery }>('/admin/alerts/telegram', { signal }).then((body) => body.newOrders);
}
