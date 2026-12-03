import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ORDERS_QUEUE } from '../orders/orders.constants.js';
import { TelegramModule } from '../telegram/telegram.module.js';
import { TELEGRAM_QUEUE } from '../telegram/telegram.queue.js';
import { AlertsController } from './alerts.controller.js';
import { LowStockService } from './low-stock.service.js';
import { TelegramSettingsController } from './telegram-settings.controller.js';
import { TelegramSettingsService } from './telegram-settings.service.js';
import { UndeliveredMessagesService } from './undelivered.service.js';

/** Do'kon guruhiga bildirishnomalar: Telegram sozlamalari, «qoldiq kam», ogohlantirishlar */
@Module({
  imports: [TelegramModule, BullModule.registerQueue({ name: ORDERS_QUEUE }, { name: TELEGRAM_QUEUE })],
  controllers: [TelegramSettingsController, AlertsController],
  providers: [TelegramSettingsService, LowStockService, UndeliveredMessagesService],
  exports: [LowStockService],
})
export class NotificationsModule {}
