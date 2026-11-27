import { Module } from '@nestjs/common';
import { QueueModule } from '../queue/queue.module.js';
import { DevOnlyGuard } from './dev-only.guard.js';
import { SystemController } from './system.controller.js';

@Module({
  imports: [QueueModule],
  controllers: [SystemController],
  providers: [DevOnlyGuard],
})
export class SystemModule {}
