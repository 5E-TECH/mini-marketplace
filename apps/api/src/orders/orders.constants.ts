import type { JobsOptions } from 'bullmq';
import { TELEGRAM_BACKOFF } from '../telegram/telegram.backoff.js';

export const ORDERS_QUEUE = 'orders';
export const OrderJob = { NotifyNew: 'notify-new-order' } as const;

/**
 * Yangi buyurtma xabari: Telegram vaqtincha ishlamasa ~4 soat davomida qayta uriniladi (oraliq 5 soniyadan boshlab
 * oshadi, 10 daqiqadan oshmaydi; 429 bo'lsa ham — Telegram aytgan vaqtdan oldin emas, telegram.backoff.ts).
 * Urinishlar tugasa ham xabar yo'qolmaydi: Telegram qaytganda tiklanishni tekshirish uni o'zi yuboradi (undelivered.service.ts).
 */
export function notifyNewOrderJob(orderId: number, jobId = `order-${orderId}`): { name: string; data: { orderId: number }; opts: JobsOptions } {
  return {
    name: OrderJob.NotifyNew,
    data: { orderId },
    opts: { jobId, attempts: 30, backoff: { type: TELEGRAM_BACKOFF, delay: 5_000 }, removeOnComplete: true, removeOnFail: { age: 7 * 24 * 3600 } },
  };
}
