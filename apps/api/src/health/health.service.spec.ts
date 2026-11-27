import { Logger } from '@nestjs/common';
import { vi } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.service.js';
import { HealthService } from './health.service.js';

function create(overrides: { db?: () => Promise<unknown>; redis?: () => Promise<unknown>; storage?: () => Promise<unknown> } = {}) {
  const prisma = { ping: vi.fn(overrides.db ?? (() => Promise.resolve())) } as unknown as PrismaService;
  const redis = { ping: vi.fn(overrides.redis ?? (() => Promise.resolve('PONG'))) };
  const storage = { ping: vi.fn(overrides.storage ?? (() => Promise.resolve())) } as unknown as StorageService;
  return new HealthService(prisma, redis as never, storage);
}

describe('HealthService', () => {
  beforeEach(() => vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined));
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('hammasi ishlasa — ok (TC2)', async () => {
    const report = await create().check();
    expect(report.status).toBe('ok');
    expect(report.checks).toEqual({ database: 'ok', redis: 'ok', storage: 'ok' });
  });

  it("baza o'chsa — database: error, umumiy status: error", async () => {
    const report = await create({ db: () => Promise.reject(new Error('ECONNREFUSED')) }).check();
    expect(report.status).toBe('error');
    expect(report.checks).toEqual({ database: 'error', redis: 'ok', storage: 'ok' });
  });

  it('javob kelmasa 2 soniyada error deb hisoblaydi', async () => {
    vi.useFakeTimers();
    const pending = create({ storage: () => new Promise(() => undefined) }).check();
    await vi.advanceTimersByTimeAsync(2_000);
    const report = await pending;
    expect(report.checks.storage).toBe('error');
    expect(report.checks.database).toBe('ok');
  });
});
