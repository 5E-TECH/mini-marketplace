import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import type { Job, Queue } from 'bullmq';
import { ORDERS_QUEUE, OrderJob } from '../orders/orders.constants.js';
import { TELEGRAM_QUEUE, type TelegramMessageJob } from '../telegram/telegram.queue.js';
import { TelegramService } from '../telegram/telegram.service.js';

/** Bundan eski xabarlar qayta yuborilmaydi — guruh eski xabarlar bilan to'lib ketmasin */
const RESEND_WINDOW_MS = 24 * 3600_000;
const RESEND_LIMIT = 500;

/**
 * Telegram uzoq ishlamay qolganda (bot guruhdan chiqarilgan, token bekor qilingan) guruhga ketmay qolgan xabarlar —
 * yangi buyurtma va «qoldiq kam» — navbatda «yiqilgan» bo'lib turadi. Guruhga yuborish yana ishlay boshlaganda
 * (test xabar yoki navbatdagi xabar) ular qayta yuboriladi: xabar yo'qolmaydi.
 * Faqat haqiqatan yiqilganlari: bildirishnoma o'chiq paytdagi buyurtmalar yuborilmaydi; parol tiklash kodlari ham (eskirgan).
 */
@Injectable()
export class UndeliveredMessagesService implements OnModuleInit {
  private readonly logger = new Logger('Telegram');

  constructor(
    private readonly telegram: TelegramService,
    @InjectQueue(ORDERS_QUEUE) private readonly orders: Queue<{ orderId: number }>,
    @InjectQueue(TELEGRAM_QUEUE) private readonly messages: Queue<TelegramMessageJob>,
  ) {}

  onModuleInit() {
    this.telegram.onRecovered(() => this.resend());
  }

  async resend(): Promise<number> {
    const cutoff = Date.now() - RESEND_WINDOW_MS;
    const recent = (job: Job) => (job.finishedOn ?? job.timestamp) >= cutoff;
    const orders = (await this.orders.getJobs(['failed'], 0, RESEND_LIMIT - 1)).filter((job) => job.name === OrderJob.NotifyNew && recent(job));
    const group = (await this.messages.getJobs(['failed'], 0, RESEND_LIMIT - 1)).filter((job) => !job.data.chatId && recent(job));
    for (const job of [...orders, ...group]) {
      await job.retry('failed', { resetAttemptsMade: true, resetAttemptsStarted: true });
    }
    const total = orders.length + group.length;
    if (total) this.logger.log(`Telegram tiklandi — yuborilmay qolgan ${total} ta xabar qayta yuborilmoqda (${orders.length} ta buyurtma)`);
    return total;
  }
}
