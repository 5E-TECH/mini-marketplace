import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { TelegramModule } from '../telegram/telegram.module.js';
import { AdminOrdersController } from './admin-orders.controller.js';
import { OrdersController } from './orders.controller.js';
import { OrdersProcessor } from './orders.queue.js';
import { ORDERS_QUEUE, OrdersService } from './orders.service.js';

@Module({
  imports: [AuthModule, TelegramModule, BullModule.registerQueue({ name: ORDERS_QUEUE })],
  controllers: [OrdersController, AdminOrdersController],
  providers: [OrdersService, OrdersProcessor],
})
export class OrdersModule {}
