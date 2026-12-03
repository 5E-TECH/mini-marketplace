import { InjectQueue, OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, OnModuleInit } from '@nestjs/common';
import type { Job, Queue } from 'bullmq';
import { MediaCleanupService } from './media-cleanup.service.js';
import { MEDIA_QUEUE, MediaJob } from './media.constants.js';
import { MediaService } from './media.service.js';

/**
 * Rasm siqish navbati. Bitta rasm yiqilsa — qayta uriniladi (4 marta), oxirida FAILED; boshqa rasmlar
 * kutib qolmaydi (navbat to'xtamaydi). Bir vaqtda bitta rasm — AVIF og'ir, sayt sekinlashmasin.
 */
@Processor(MEDIA_QUEUE, { concurrency: 1 })
export class MediaProcessor extends WorkerHost implements OnModuleInit {
  private readonly logger = new Logger('Media');
  private lastError = '';

  constructor(
    private readonly media: MediaService,
    private readonly cleanup: MediaCleanupService,
    @InjectQueue(MEDIA_QUEUE) private readonly queue: Queue,
  ) {
    super();
  }

  /** Kunlik tozalash: har kuni 03:30 (Toshkent) */
  async onModuleInit() {
    await this.queue
      .upsertJobScheduler('media-sweep', { pattern: '0 30 3 * * *', tz: 'Asia/Tashkent' }, { name: MediaJob.Sweep, opts: { removeOnComplete: true, removeOnFail: 50 } })
      .catch((error: Error) => this.logger.warn(`Kunlik tozalash rejalashtirilmadi: ${error.message}`));
  }

  async process(job: Job<{ mediaId: number }>) {
    if (job.name === MediaJob.Process) return this.media.process(job.data.mediaId);
    if (job.name === MediaJob.Sweep) return this.cleanup.sweep();
    throw new Error(`Noma'lum vazifa: ${job.name}`);
  }

  @OnWorkerEvent('failed')
  async onFailed(job: Job<{ mediaId: number }> | undefined, error: Error) {
    if (!job || job.name !== MediaJob.Process) return;
    const last = job.attemptsMade >= (job.opts.attempts ?? 1);
    this.logger.warn(`#${job.data.mediaId} rasm siqilmadi (${job.attemptsMade}-urinish${last ? ', oxirgi' : ''}): ${error.message}`);
    if (last) await this.media.markFailed(job.data.mediaId, error.message).catch(() => undefined);
  }

  @OnWorkerEvent('error')
  onError(error: Error) {
    if (error.message === this.lastError) return;
    this.lastError = error.message;
    this.logger.error(`Navbat ishchisi: ${error.message}`);
  }
}
