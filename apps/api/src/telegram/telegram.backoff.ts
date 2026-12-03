import type { MinimalJob } from 'bullmq';
import { TelegramError } from './telegram.errors.js';

/** Navbat vazifasining `backoff.type` qiymati — ishchi `telegramBackoff` bilan hisoblaydi */
export const TELEGRAM_BACKOFF = 'telegram';
const DEFAULT_DELAY_MS = 2_000;
/** Oraliq bundan oshmaydi: Telegram qaytganda xabar uzoq kutib qolmasin */
export const MAX_BACKOFF_MS = 10 * 60_000;

/**
 * Qayta urinish oralig'i. Telegram 429 qaytarsa — u aytgan vaqtni kutadi (+1 soniya);
 * boshqa vaqtinchalik xatolarda oraliq ikki barobardan oshib boradi, lekin 10 daqiqadan oshmaydi.
 */
export function telegramBackoff(attemptsMade: number, _type?: string, error?: Error, job?: MinimalJob): number {
  if (error instanceof TelegramError && error.retryAfterSeconds) return (error.retryAfterSeconds + 1) * 1_000;
  const backoff = job?.opts.backoff;
  const base = typeof backoff === 'object' && backoff.delay ? backoff.delay : DEFAULT_DELAY_MS;
  return Math.min(base * 2 ** Math.max(attemptsMade - 1, 0), MAX_BACKOFF_MS);
}
