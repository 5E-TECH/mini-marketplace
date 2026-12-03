import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { PrismaService } from '../prisma/prisma.service.js';
import { TelegramService } from '../telegram/telegram.service.js';
import { newOrderMessage } from './order-telegram.js';
import { maskPhone } from './phone.js';
import { ORDERS_QUEUE, OrderJob } from './orders.service.js';

interface TelegramSettings {
  chatId?: string | null;
  notifyNewOrder?: boolean;
}

/**
 * Yangi buyurtma — do'kon Telegram guruhiga. Telegram ishlamasa qayta uriniladi (10 marta, oraliq oshib boradi);
 * buyurtma baribir saqlangan. Guruh sozlanmagan yoki bildirishnoma o'chirilgan bo'lsa — yuborilmaydi.
 */
@Processor(ORDERS_QUEUE)
export class OrdersProcessor extends WorkerHost {
  private readonly logger = new Logger('Buyurtmalar');
  private lastError = '';

  constructor(
    private readonly prisma: PrismaService,
    private readonly telegram: TelegramService,
  ) {
    super();
  }

  async process(job: Job<{ orderId: number }>) {
    if (job.name !== OrderJob.NotifyNew) throw new Error(`Noma'lum vazifa: ${job.name}`);

    const setting = await this.prisma.setting.findUnique({ where: { key: 'telegram' } });
    const telegram = (setting?.value ?? {}) as TelegramSettings;
    if (!telegram.chatId || telegram.notifyNewOrder === false || !this.telegram.isConfigured) {
      return { skipped: true };
    }

    const order = await this.prisma.order.findUnique({ where: { id: job.data.orderId }, include: { items: { orderBy: { id: 'asc' } } } });
    if (!order) return { skipped: true };
    if (order.telegramSentAt) return { alreadySent: true };

    await this.telegram.sendMessage(telegram.chatId, newOrderMessage(order));
    await this.prisma.order.update({ where: { id: order.id }, data: { telegramSentAt: new Date() } });
    return { sent: true };
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job<{ orderId: number }> | undefined, error: Error) {
    // Telefon raqami logga tushmaydi
    this.logger.warn(`#${job?.data.orderId} Telegram'ga yuborilmadi (${job?.attemptsMade}-urinish): ${error.message.replace(/\+998\d{9}/g, (phone) => maskPhone(phone))}`);
  }

  @OnWorkerEvent('error')
  onError(error: Error) {
    if (error.message === this.lastError) return;
    this.lastError = error.message;
    this.logger.error(`Navbat ishchisi: ${error.message}`);
  }
}
