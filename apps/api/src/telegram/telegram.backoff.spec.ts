import type { MinimalJob } from 'bullmq';
import { MAX_BACKOFF_MS, telegramBackoff } from './telegram.backoff.js';
import { TelegramError, TelegramErrorKind, telegramError } from './telegram.errors.js';

const job = (delay?: number) => ({ opts: { backoff: { type: 'telegram', delay } } }) as unknown as MinimalJob;

describe('Telegram qayta urinish oralig‘i', () => {
  it('429 — Telegram aytgan vaqt + 1 soniyadan oldin emas', () => {
    const error = telegramError(429, { parameters: { retry_after: 7 } });
    expect(telegramBackoff(1, 'telegram', error, job(5_000))).toBe(8_000);
    expect(telegramBackoff(2, 'telegram', error, job(5_000))).toBe(10_000);
    const long = telegramError(429, { parameters: { retry_after: 1_800 } });
    expect(telegramBackoff(30, 'telegram', long, job(5_000))).toBe(1_801_000);
  });

  it('m4-rv-01: 429 takrorlansa ham oraliq oshadi — buyurtma xabari 30 urinish bilan ~4 soat kutadi, 2 daqiqada taslim boʻlmaydi', () => {
    const error = telegramError(429, { parameters: { retry_after: 3 } });
    const delays = Array.from({ length: 29 }, (_, index) => telegramBackoff(index + 1, 'telegram', error, job(5_000)));
    expect(delays.slice(0, 4)).toEqual([5_000, 10_000, 20_000, 40_000]);
    expect(delays.at(-1)).toBe(MAX_BACKOFF_MS);
    const total = delays.reduce((sum, delay) => sum + delay, 0);
    expect(total).toBeGreaterThan(3.5 * 3600_000);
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
