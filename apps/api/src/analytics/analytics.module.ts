import { Module } from '@nestjs/common';
import { MetaModule } from '../meta/meta.module.js';
import { SearchModule } from '../search/search.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { AdLinksService } from './ad-links.service.js';
import { AdminAdLinksController } from './admin-ad-links.controller.js';
import { AdminDashboardController } from './admin-dashboard.controller.js';
import { DashboardService } from './dashboard.service.js';
import { LandingResolver } from './landing-resolver.service.js';
import { TrackingController } from './tracking.controller.js';
import { TrackingService } from './tracking.service.js';

/** Dashboard, sayt statistikasi (ko'rish, reklama bilan kirish, qidiruv) va reklama havolalari (BE-14, BE-15) */
@Module({
  // MetaModule — «Reklamaga tayyorlik» Conversions API holatini ham tekshiradi (token rad etilgan bo'lsa — tayyor emas)
  imports: [SettingsModule, SearchModule, MetaModule],
  controllers: [AdminDashboardController, AdminAdLinksController, TrackingController],
  providers: [DashboardService, AdLinksService, TrackingService, LandingResolver],
})
export class AnalyticsModule {}
