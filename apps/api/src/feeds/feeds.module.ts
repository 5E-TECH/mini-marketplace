import { Module } from '@nestjs/common';
import { SettingsModule } from '../settings/settings.module.js';
import { TelegramModule } from '../telegram/telegram.module.js';
import { AdminFeedsController } from './admin-feeds.controller.js';
import { FeedsController } from './feeds.controller.js';
import { MetaFeedService } from './meta-feed.service.js';

/** Meta katalog feed (META-04) */
@Module({
  imports: [SettingsModule, TelegramModule],
  controllers: [FeedsController, AdminFeedsController],
  providers: [MetaFeedService],
})
export class FeedsModule {}
