import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ImagePipeline } from './image-pipeline.js';
import { MediaCleanupService } from './media-cleanup.service.js';
import { MEDIA_QUEUE } from './media.constants.js';
import { MediaController } from './media.controller.js';
import { MediaProcessor } from './media.queue.js';
import { MediaService } from './media.service.js';
import { MediaUploadInterceptor } from './upload.interceptor.js';

/** Rasm va video yuklash (MinIO + sharp), fon navbatida siqish, ishlatilmaganlarini tozalash */
@Module({
  imports: [BullModule.registerQueue({ name: MEDIA_QUEUE })],
  controllers: [MediaController],
  providers: [MediaService, MediaCleanupService, MediaProcessor, ImagePipeline, MediaUploadInterceptor],
  exports: [MediaService, MediaCleanupService],
})
export class MediaModule {}
