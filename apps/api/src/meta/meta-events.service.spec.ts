import type { ConfigService } from '@nestjs/config';
import type { Queue } from 'bullmq';
import type { Redis } from 'ioredis';
import type { Env } from '../config/env.js';
import type { SettingsService } from '../settings/settings.service.js';
import { META_CAPI_STATUS_KEY, MetaJob, type MetaJobData } from './meta.constants.js';
import { MetaEventsService } from './meta-events.service.js';

/** Redis va navbatdagi holatni eski versiya yozgan — matn oddiy apostrof bilan boʻlishi mumkin */
function service(stored: Record<string, unknown> | null, failedReasons: string[]) {
  const redis = { get: (key: string) => Promise.resolve(key === META_CAPI_STATUS_KEY && stored ? JSON.stringify(stored) : null) } as unknown as Redis;
  const jobs = failedReasons.map((failedReason, n) => ({
    id: `purchase-${n}`,
    name: MetaJob.Purchase,
    data: { orderId: n + 1 },
    attemptsMade: 6,
    timestamp: Date.parse('2026-12-10T09:00:00.000Z'),
    finishedOn: Date.parse('2026-12-10T09:05:00.000Z'),
    failedReason,
  }));
  const queue = { getJobCounts: () => Promise.resolve({ failed: jobs.length }), getJobs: () => Promise.resolve(jobs) } as unknown as Queue<MetaJobData>;
  const settings = { metaCapi: () => Promise.resolve(null) } as unknown as SettingsService;
  const env: Record<string, unknown> = { META_RETRY_DELAY_MS: 1_000, SITE_URL: 'http://localhost:3000' };
  const config = { get: (key: string) => env[key] } as unknown as ConfigService<Env, true>;
  return new MetaEventsService(queue, redis, settings, config);
}

describe('Sozlamalar › Meta: eski versiya saqlagan xato matni', () => {
  it('holat va xato roʻyxati ʻ / ʼ bilan; Metaʼning inglizcha matni oʻzgarmaydi', async () => {
    const overview = await service({ state: 'FAILING', kind: 'TEMPORARY', message: "Meta'ga ulanib bo'lmadi: fetch failed", since: '2026-12-10T09:00:00.000Z', lastSuccessAt: null }, [
      "Meta'ga ulanib bo'lmadi: fetch failed",
      "Meta 400 (kod 100): The parameter isn't valid",
    ]).overview();
    expect(overview.status).toMatchObject({ state: 'FAILING', kind: 'TEMPORARY', message: 'Metaʼga ulanib boʻlmadi: fetch failed' });
    expect(overview.failed.map((job) => job.error)).toEqual(['Metaʼga ulanib boʻlmadi: fetch failed', "Meta 400 (kod 100): The parameter isn't valid"]);
  });

  it('holat yoʻq — OK, xatosiz', async () => {
    expect(await service(null, []).status()).toMatchObject({ state: 'OK', message: null });
  });
});
