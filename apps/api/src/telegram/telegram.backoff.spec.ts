import type { MinimalJob } from 'bullmq';
import { MAX_BACKOFF_MS, telegramBackoff } from './telegram.backoff.js';
import { TelegramError, TelegramErrorKind, telegramError } from './telegram.errors.js';

const job = (delay?: number) => ({ opts: { backoff: { type: 'telegram', delay } } }) as unknown as MinimalJob;

describe('Telegram qayta urinish oralig‘i', () => {
  it('429 — Telegram aytgan vaqt + 1 soniya', () => {
    const error = telegramError(429, { parameters: { retry_after: 7 } });
    expect(telegramBackoff(1, 'telegram', error, job(5_000))).toBe(8_000);
    expect(telegramBackoff(9, 'telegram', error, job(5_000))).toBe(8_000);
  });

  it('boshqa xatolarda ikki barobar oshadi (vazifadagi boshlang‘ich oraliqdan)', () => {
    const network = new TelegramError(TelegramErrorKind.Network, "aloqa yo'q");
    expect([1, 2, 3, 4].map((attempt) => telegramBackoff(attempt, 'telegram', network, job(5_000)))).toEqual([5_000, 10_000, 20_000, 40_000]);
    expect(telegramBackoff(1, 'telegram', new Error('boshqa'), job())).toBe(2_000);
  });

  it('10 daqiqadan oshmaydi — Telegram qaytganda xabar uzoq kutib qolmaydi', () => {
    expect(telegramBackoff(30, 'telegram', new Error('x'), job(5_000))).toBe(MAX_BACKOFF_MS);
  });
});
