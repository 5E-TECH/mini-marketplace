import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { AdminPromotionsController } from './admin-promotions.controller.js';
import { CatalogPromotionsController } from './catalog-promotions.controller.js';
import { PromotionEngine } from './promotion-engine.js';
import { PromotionsService } from './promotions.service.js';
import { PROMOTIONS_QUEUE, PromotionScheduler, PromotionsProcessor } from './promotions.queue.js';

@Module({
  imports: [BullModule.registerQueue({ name: PROMOTIONS_QUEUE })],
  controllers: [AdminPromotionsController, CatalogPromotionsController],
  providers: [PromotionEngine, PromotionsService, PromotionScheduler, PromotionsProcessor],
  exports: [PromotionEngine],
})
export class PromotionsModule {}
