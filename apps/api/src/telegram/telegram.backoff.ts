import type { MinimalJob } from 'bullmq';
import { TelegramError } from './telegram.errors.js';

/** Navbat vazifasining `backoff.type` qiymati — ishchi `telegramBackoff` bilan hisoblaydi */
export const TELEGRAM_BACKOFF = 'telegram';
const DEFAULT_DELAY_MS = 2_000;
/** Oraliq bundan oshmaydi: Telegram qaytganda xabar uzoq kutib qolmasin */
export const MAX_BACKOFF_MS = 10 * 60_000;

/**
 * Qayta urinish oralig'i: ikki barobardan oshib boradi, lekin 10 daqiqadan oshmaydi.
 * Telegram 429 qaytarsa — u aytgan vaqtdan (+1 soniya) oldin emas. Faqat u aytgan vaqtni kutish urinishlarni
 * bir necha daqiqada tugatib qo'yardi (retry_after 3 → 30 urinish ~2 daqiqada) — 429 ham boshqa vaqtinchalik
 * xatolar kabi siyraklashadi va xabar ~4 soat davomida qayta uriniladi (orders.constants.ts).
 */
export function telegramBackoff(attemptsMade: number, _type?: string, error?: Error, job?: MinimalJob): number {
  const backoff = job?.opts.backoff;
  const base = typeof backoff === 'object' && backoff.delay ? backoff.delay : DEFAULT_DELAY_MS;
  const delay = Math.min(base * 2 ** Math.max(attemptsMade - 1, 0), MAX_BACKOFF_MS);
  if (error instanceof TelegramError && error.retryAfterSeconds) return Math.max(delay, (error.retryAfterSeconds + 1) * 1_000);
  return delay;
}
