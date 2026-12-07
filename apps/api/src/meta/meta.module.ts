import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { SettingsModule } from '../settings/settings.module.js';
import { AdminMetaController } from './admin-meta.controller.js';
import { MetaCapiClient } from './meta-capi.client.js';
import { MetaCapiProcessor } from './meta-capi.processor.js';
import { MetaEventsService } from './meta-events.service.js';
import { META_CAPI_QUEUE } from './meta.constants.js';
import { TrackMetaController } from './track-meta.controller.js';

/** Meta Conversions API — server hodisalari (META-03) */
@Module({
  imports: [SettingsModule, BullModule.registerQueue({ name: META_CAPI_QUEUE })],
  controllers: [TrackMetaController, AdminMetaController],
  providers: [MetaCapiClient, MetaEventsService, MetaCapiProcessor],
  exports: [MetaEventsService],
})
export class MetaModule {}
