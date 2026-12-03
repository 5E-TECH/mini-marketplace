import { Injectable, Logger } from '@nestjs/common';
import { ProductStatus } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { TelegramNotifier } from '../telegram/telegram.queue.js';
import { TelegramService } from '../telegram/telegram.service.js';
import { DEFAULT_LOW_STOCK_THRESHOLD, lowStockMessage } from './low-stock.js';

/**
 * «Qoldiq kam» xabari. Mahsulot chegaradan pastga tushganda bir marta yuboriladi (`low_stock_notified_at`),
 * keyingi buyurtmalarda takrorlanmaydi; qoldiq to'ldirilsa belgi tozalanadi va keyingi safar yana xabar keladi.
 * «Buyurtma asosida» mahsulotlar va saytda yo'q mahsulotlar hisobga olinmaydi.
 */
@Injectable()
export class LowStockService {
  private readonly logger = new Logger('Qoldiq');

  constructor(
    private readonly prisma: PrismaService,
    private readonly telegram: TelegramService,
    private readonly notifier: TelegramNotifier,
  ) {}

  async threshold(): Promise<number> {
    const row = await this.prisma.setting.findUnique({ where: { key: 'inventory' } });
    const value = (row?.value ?? {}) as { lowStockThreshold?: unknown };
    return typeof value.lowStockThreshold === 'number' && value.lowStockThreshold > 0 ? value.lowStockThreshold : DEFAULT_LOW_STOCK_THRESHOLD;
  }

  /**
   * Qoldiq o'zgargandan keyin chaqiriladi (tranzaksiyadan tashqarida). Xato bo'lsa — faqat log:
   * buyurtma yoki mahsulotni saqlash bunga bog'liq emas.
   * @param notify — kamayish bo'ldimi (tasdiqlash, qo'lda kamaytirish). Ko'payishda faqat belgi tozalanadi.
   */
  async afterStockChange(productIds: number[], options: { notify: boolean; reason?: string }): Promise<{ notified: number[] }> {
    const ids = [...new Set(productIds)];
    if (!ids.length) return { notified: [] };
    try {
      const threshold = await this.threshold();
      await this.prisma.product.updateMany({
        where: { id: { in: ids }, stock: { gte: threshold }, lowStockNotifiedAt: { not: null } },
        data: { lowStockNotifiedAt: null },
      });
      if (!options.notify) return { notified: [] };

      const settings = await this.telegram.settings();
      if (!settings.notifyLowStock || !settings.chatId || !settings.tokenSource) return { notified: [] };

      // Bitta UPDATE: ikki parallel tasdiqlash bir mahsulot uchun ikki xabar yubormaydi
      const markedAt = new Date();
      const marked = await this.prisma.product.updateManyAndReturn({
        where: { id: { in: ids }, stock: { lt: threshold }, isMadeToOrder: false, status: ProductStatus.PUBLISHED, lowStockNotifiedAt: null },
        data: { lowStockNotifiedAt: markedAt },
        select: { id: true, nameUz: true, sku: true, stock: true },
      });
      if (!marked.length) return { notified: [] };

      marked.sort((a, b) => a.id - b.id);
      try {
        await this.notifier.send(
          { text: lowStockMessage(marked.map((item) => ({ name: item.nameUz, sku: item.sku, stock: item.stock })), threshold, options.reason), purpose: 'qoldiq kam' },
          { attempts: 30 },
        );
      } catch (error) {
        // Navbatga tushmadi (masalan, Redis uzildi) — belgi qaytariladi, keyingi kamayishda xabar yana yuboriladi
        await this.prisma.product.updateMany({ where: { id: { in: marked.map((item) => item.id) }, lowStockNotifiedAt: markedAt }, data: { lowStockNotifiedAt: null } });
        throw error;
      }
      return { notified: marked.map((item) => item.id) };
    } catch (error) {
      this.logger.error(`«Qoldiq kam» tekshiruvi bajarilmadi: ${(error as Error).message}`);
      return { notified: [] };
    }
  }
}
