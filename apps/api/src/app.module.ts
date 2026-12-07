import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AdminsModule } from './admins/admins.module.js';
import { AnalyticsModule } from './analytics/analytics.module.js';
import { AuditModule } from './audit/audit.module.js';
import { AuthModule } from './auth/auth.module.js';
import { CategoriesModule } from './categories/categories.module.js';
import { ContentModule } from './content/content.module.js';
import { EditorModule } from './editor/editor.module.js';
import { FeedsModule } from './feeds/feeds.module.js';
import { validateEnv } from './config/env.js';
import { HealthModule } from './health/health.module.js';
import { MediaModule } from './media/media.module.js';
import { MetaModule } from './meta/meta.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { OrdersModule } from './orders/orders.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { ProductsModule } from './products/products.module.js';
import { PromotionsModule } from './promotions/promotions.module.js';
import { QueueModule } from './queue/queue.module.js';
import { RedisModule } from './redis/redis.module.js';
import { SearchModule } from './search/search.module.js';
import { SettingsModule } from './settings/settings.module.js';
import { StorageModule } from './storage/storage.module.js';
import { SystemModule } from './system/system.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, cache: true, validate: validateEnv }),
    PrismaModule,
    RedisModule,
    StorageModule,
    QueueModule,
    HealthModule,
    SystemModule,
    AuditModule,
    AuthModule,
    AdminsModule,
    MediaModule,
    CategoriesModule,
    ProductsModule,
    SearchModule,
    PromotionsModule,
    OrdersModule,
    AnalyticsModule,
    FeedsModule,
    MetaModule,
    NotificationsModule,
    ContentModule,
    EditorModule,
    // Oxirida: /admin/settings/telegram (NotificationsModule) /admin/settings/:section dan oldin ro'yxatdan o'tadi
    SettingsModule,
  ],
})
export class AppModule {}
