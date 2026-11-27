import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { PrismaService } from '../prisma/prisma.service.js';
import { REDIS } from '../redis/redis.module.js';
import { StorageService } from '../storage/storage.service.js';

export type CheckStatus = 'ok' | 'error';

export interface HealthReport {
  status: CheckStatus;
  checks: { database: CheckStatus; redis: CheckStatus; storage: CheckStatus };
  uptimeSeconds: number;
  timestamp: string;
}

const TIMEOUT_MS = 2_000;

function withTimeout(promise: Promise<unknown>, ms: number): Promise<unknown> {
  let timer: NodeJS.Timeout;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${ms} ms ichida javob kelmadi`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly storage: StorageService,
  ) {}

  async check(): Promise<HealthReport> {
    const [database, redis, storage] = await Promise.all([
      this.run('database', () => this.prisma.ping()),
      this.run('redis', () => this.redis.ping()),
      this.run('storage', () => this.storage.ping()),
    ]);
    const checks = { database, redis, storage };
    return {
      status: Object.values(checks).every((value) => value === 'ok') ? 'ok' : 'error',
      checks,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  }

  private async run(name: string, probe: () => Promise<unknown>): Promise<CheckStatus> {
    try {
      await withTimeout(probe(), TIMEOUT_MS);
      return 'ok';
    } catch (error) {
      const e = error as { message?: string; code?: string; name?: string };
      this.logger.warn(`${name} tekshiruvi o'tmadi: ${e?.message || e?.code || e?.name || String(error)}`);
      return 'error';
    }
  }
}
