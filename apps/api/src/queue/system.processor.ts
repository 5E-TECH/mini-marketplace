import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { PingJobData, PingJobResult, SYSTEM_QUEUE, SystemJob } from './queue.constants.js';

@Processor(SYSTEM_QUEUE)
export class SystemProcessor extends WorkerHost {
  private readonly logger = new Logger(SystemProcessor.name);
  private lastError = '';

  async process(job: Job): Promise<PingJobResult> {
    switch (job.name) {
      case SystemJob.Ping:
        return this.ping(job as Job<PingJobData>);
      default:
        throw new Error(`Noma'lum vazifa: ${job.name}`);
    }
  }

  private async ping(job: Job<PingJobData>): Promise<PingJobResult> {
    const attempt = job.attemptsMade + 1;
    if (attempt <= job.data.failTimes) {
      throw new Error(`Sinov xatosi (${attempt}-urinish)`);
    }
    return { message: job.data.message, attempt, processedAt: new Date().toISOString() };
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job | undefined, error: Error) {
    if (!job) return;
    const left = (job.opts.attempts ?? 1) - job.attemptsMade;
    this.logger.warn(`«${job.name}» #${job.id} yiqildi: ${error.message}. Qolgan urinishlar: ${Math.max(left, 0)}`);
  }

  /** Redis o'chsa worker xato beradi — logga bir marta yoziladi, ilova yiqilmaydi. */
  @OnWorkerEvent('error')
  onError(error: Error) {
    if (error.message === this.lastError) return;
    this.lastError = error.message;
    this.logger.error(`Navbat ishchisi: ${error.message}`);
  }
}
