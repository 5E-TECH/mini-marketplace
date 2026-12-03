import { InjectQueue, OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Job, Queue } from 'bullmq';
import type { Env } from '../config/env.js';
import { PromotionEngine } from './promotion-engine.js';

export const PROMOTIONS_QUEUE = 'promotions';
const TICK_SCHEDULER = 'promotions-tick';

/**
 * Aksiyalar o'z vaqtida yoqiladi va o'chadi: har `PROMOTION_TICK_SECONDS` (standart 30) soniyada tekshiriladi.
 * Server ishga tushganda darhol bir marta tekshiriladi — o'chib yongan bo'lsa ham holat to'g'ri tiklanadi.
 */
@Injectable()
export class PromotionScheduler implements OnApplicationBootstrap {
  private readonly logger = new Logger('Aksiyalar');

  constructor(
    @InjectQueue(PROMOTIONS_QUEUE) private readonly queue: Queue,
    private readonly engine: PromotionEngine,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async onApplicationBootstrap() {
    const seconds = this.config.get('PROMOTION_TICK_SECONDS', { infer: true });
    try {
      // Ishga tushganda: o'tib ketgan vaqtlar bo'yicha holat va narxlar tiklanadi
      await this.engine.tick();
      if (seconds > 0) {
        await this.queue.upsertJobScheduler(TICK_SCHEDULER, { every: seconds * 1_000 }, { name: 'tick', opts: { removeOnComplete: true, removeOnFail: 100 } });
      } else {
        await this.queue.removeJobScheduler(TICK_SCHEDULER);
      }
    } catch (error) {
      this.logger.warn(`Aksiyalar jadvalini ishga tushirib bo'lmadi, keyingi tekshiruvda uriniladi: ${(error as Error).message}`);
    }
  }
}

@Processor(PROMOTIONS_QUEUE, { concurrency: 1 })
export class PromotionsProcessor extends WorkerHost {
  private readonly logger = new Logger('Aksiyalar');
  private lastError = '';

  constructor(private readonly engine: PromotionEngine) {
    super();
  }

  async process(job: Job) {
    if (job.name === 'tick') return this.engine.tick();
    if (job.name === 'recalculate') return this.engine.recalculate();
    throw new Error(`Noma'lum vazifa: ${job.name}`);
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job | undefined, error: Error) {
    this.logger.warn(`«${job?.name}» bajarilmadi: ${error.message}`);
  }

  @OnWorkerEvent('error')
  onError(error: Error) {
    if (error.message === this.lastError) return;
    this.lastError = error.message;
    this.logger.error(`Navbat ishchisi: ${error.message}`);
  }
}
