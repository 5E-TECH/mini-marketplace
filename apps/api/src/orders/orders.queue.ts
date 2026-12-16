import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { type Job, UnrecoverableError } from 'bullmq';
import { PrismaService } from '../prisma/prisma.service.js';
import { telegramBackoff } from '../telegram/telegram.backoff.js';
import { TelegramError, TelegramErrorKind } from '../telegram/telegram.errors.js';
import { TelegramService } from '../telegram/telegram.service.js';
import { newOrderMessage } from './order-telegram.js';
import { ORDERS_QUEUE, OrderJob } from './orders.constants.js';
import { maskPhone } from './phone.js';

/**
 * Yangi buyurtma — do'kon Telegram guruhiga. Telegram vaqtincha ishlamasa qayta uriniladi (orders.constants.ts);
 * token noto'g'ri yoki bot guruhdan chiqarilgan bo'lsa — qayta urinilmaydi, admin ogohlantirish ko'radi va tuzatilgach
 * yuborilmay qolganlar o'zi qayta yuboriladi (undelivered.service.ts). Buyurtma har holda saqlangan.
 * Guruh yoki bot ulanmagan, yoki bildirishnoma o'chirilgan bo'lsa — yuborilmaydi.
 */
@Processor(ORDERS_QUEUE, { settings: { backoffStrategy: telegramBackoff } })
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
    if (job.name !== OrderJob.NotifyNew) throw new Error(`Nomaʼlum vazifa: ${job.name}`);

    const settings = await this.telegram.settings();
    if (!settings.chatId || !settings.notifyNewOrder || !settings.tokenSource) return { skipped: true };

    const order = await this.prisma.order.findUnique({ where: { id: job.data.orderId }, include: { items: { orderBy: { id: 'asc' } } } });
    if (!order) return { skipped: true };
    if (order.telegramSentAt) return { alreadySent: true };

    try {
      await this.telegram.sendToGroup(newOrderMessage(order));
    } catch (error) {
      // Telegram aynan shu xabarni rad etdi — qayta yuborilsa ham o'sha javob; guruh ishlayapti, tiklanish uni kutmaydi
      if (error instanceof TelegramError && error.kind === TelegramErrorKind.MessageRejected) {
        this.logger.error(`#${order.id} xabarini Telegram rad etdi: ${error.message}`);
        return { rejected: true };
      }
      if (error instanceof TelegramError && !error.temporary) throw new UnrecoverableError(error.message);
      throw error;
    }
    await this.prisma.order.update({ where: { id: order.id }, data: { telegramSentAt: new Date() } });
    return { sent: true };
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job<{ orderId: number }> | undefined, error: Error) {
    // Telefon raqami logga tushmaydi
    this.logger.warn(`#${job?.data.orderId} Telegramʼga yuborilmadi (${job?.attemptsMade}-urinish): ${error.message.replace(/\+998\d{9}/g, (phone) => maskPhone(phone))}`);
  }

  @OnWorkerEvent('error')
  onError(error: Error) {
    if (error.message === this.lastError) return;
    this.lastError = error.message;
    this.logger.error(`Navbat ishchisi: ${error.message}`);
  }
}
