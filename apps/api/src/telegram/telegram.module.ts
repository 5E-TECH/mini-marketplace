import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { TELEGRAM_QUEUE, TelegramNotifier, TelegramProcessor } from './telegram.queue.js';
import { TelegramService } from './telegram.service.js';

@Module({
  imports: [BullModule.registerQueue({ name: TELEGRAM_QUEUE })],
  providers: [TelegramService, TelegramNotifier, TelegramProcessor],
  exports: [TelegramService, TelegramNotifier],
})
export class TelegramModule {}
