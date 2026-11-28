import { InjectQueue, OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { type Job, type Queue, UnrecoverableError } from 'bullmq';
import { TelegramService } from './telegram.service.js';

export const TELEGRAM_QUEUE = 'telegram';
export const TelegramJob = { Message: 'message' } as const;

export interface TelegramMessageJob {
  chatId: string;
  text: string;
  /** Logda qanday xabar ekani (matnning o'zi logga yozilmaydi — unda kod bo'lishi mumkin) */
  purpose: string;
}

/**
 * Telegram xabarlari navbat orqali yuboriladi: Telegram vaqtincha ishlamasa qayta uriniladi,
 * so'rov esa javobni kutib qolmaydi.
 */
@Injectable()
export class TelegramNotifier {
  constructor(@InjectQueue(TELEGRAM_QUEUE) private readonly queue: Queue<TelegramMessageJob>) {}

  async send(message: TelegramMessageJob, options: { attempts?: number; removeOnComplete?: boolean } = {}) {
    await this.queue.add(TelegramJob.Message, message, {
      attempts: options.attempts ?? 5,
      backoff: { type: 'exponential', delay: 2_000 },
      removeOnComplete: options.removeOnComplete ?? { age: 24 * 3600, count: 1_000 },
      removeOnFail: { age: 7 * 24 * 3600 },
    });
  }
}

@Processor(TELEGRAM_QUEUE)
export class TelegramProcessor extends WorkerHost {
  private readonly logger = new Logger('Telegram');
  private lastError = '';

  constructor(private readonly telegram: TelegramService) {
    super();
  }

  async process(job: Job<TelegramMessageJob>): Promise<void> {
    if (!this.telegram.isConfigured) {
      // Token yo'q — qayta urinishdan foyda yo'q
      throw new UnrecoverableError('Telegram bot tokeni sozlanmagan (TELEGRAM_BOT_TOKEN)');
    }
    await this.telegram.sendMessage(job.data.chatId, job.data.text);
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job<TelegramMessageJob> | undefined, error: Error) {
    if (!job) return;
    this.logger.warn(`«${job.data.purpose}» xabari yuborilmadi (#${job.id}, ${job.attemptsMade}-urinish): ${error.message}`);
  }

  @OnWorkerEvent('error')
  onError(error: Error) {
    if (error.message === this.lastError) return;
    this.lastError = error.message;
    this.logger.error(`Navbat ishchisi: ${error.message}`);
  }
}
