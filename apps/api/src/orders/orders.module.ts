import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { MetaModule } from '../meta/meta.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { ProductsModule } from '../products/products.module.js';
import { TelegramModule } from '../telegram/telegram.module.js';
import { AdminOrdersController } from './admin-orders.controller.js';
import { OrderPageController } from './order-page.controller.js';
import { OrderPageService } from './order-page.service.js';
import { OrdersController } from './orders.controller.js';
import { OrdersProcessor } from './orders.queue.js';
import { ORDERS_QUEUE } from './orders.constants.js';
import { OrdersService } from './orders.service.js';

@Module({
  imports: [AuthModule, TelegramModule, ProductsModule, NotificationsModule, MetaModule, BullModule.registerQueue({ name: ORDERS_QUEUE })],
  controllers: [OrdersController, AdminOrdersController, OrderPageController],
  providers: [OrdersService, OrdersProcessor, OrderPageService],
})
export class OrdersModule {}
