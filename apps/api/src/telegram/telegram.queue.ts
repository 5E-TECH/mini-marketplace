import { InjectQueue, OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { type Job, type Queue, UnrecoverableError } from 'bullmq';
import { TELEGRAM_BACKOFF, telegramBackoff } from './telegram.backoff.js';
import { TelegramError, TelegramErrorKind } from './telegram.errors.js';
import { TelegramService } from './telegram.service.js';

export const TELEGRAM_QUEUE = 'telegram';
export const TelegramJob = { Message: 'message' } as const;

export interface TelegramMessageJob {
  /** Shaxsiy chat (masalan, parol tiklash kodi). Berilmasa — do'kon guruhi (yuborish paytidagi sozlama) */
  chatId?: string;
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
      backoff: { type: TELEGRAM_BACKOFF, delay: 2_000 },
      removeOnComplete: options.removeOnComplete ?? { age: 24 * 3600, count: 1_000 },
      removeOnFail: { age: 7 * 24 * 3600 },
    });
  }
}

@Processor(TELEGRAM_QUEUE, { settings: { backoffStrategy: telegramBackoff } })
export class TelegramProcessor extends WorkerHost {
  private readonly logger = new Logger('Telegram');
  private lastError = '';

  constructor(private readonly telegram: TelegramService) {
    super();
  }

  async process(job: Job<TelegramMessageJob>): Promise<void> {
    try {
      if (job.data.chatId) await this.telegram.sendMessage(job.data.chatId, job.data.text);
      else await this.telegram.sendToGroup(job.data.text);
    } catch (error) {
      // Telegram aynan shu xabarni rad etdi — qayta yuborilsa ham o'sha javob (tiklanishda ham qayta yuborilmaydi)
      if (error instanceof TelegramError && error.kind === TelegramErrorKind.MessageRejected) {
        this.logger.error(`«${job.data.purpose}» xabarini Telegram rad etdi (#${job.id}): ${error.message}`);
        return;
      }
      // Token noto'g'ri, bot chiqarilgan va h.k. — admin tuzatmaguncha qayta urinishdan foyda yo'q
      if (error instanceof TelegramError && !error.temporary) throw new UnrecoverableError(error.message);
      throw error;
    }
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
