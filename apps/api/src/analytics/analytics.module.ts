import { Module } from '@nestjs/common';
import { SettingsModule } from '../settings/settings.module.js';
import { AdLinksService } from './ad-links.service.js';
import { AdminAdLinksController } from './admin-ad-links.controller.js';
import { AdminDashboardController } from './admin-dashboard.controller.js';
import { DashboardService } from './dashboard.service.js';
import { LandingResolver } from './landing-resolver.service.js';
import { TrackingController } from './tracking.controller.js';
import { TrackingService } from './tracking.service.js';

/** Dashboard, sayt statistikasi (ko'rish, reklama bilan kirish) va reklama havolalari (BE-14) */
@Module({
  imports: [SettingsModule],
  controllers: [AdminDashboardController, AdminAdLinksController, TrackingController],
  providers: [DashboardService, AdLinksService, TrackingService, LandingResolver],
})
export class AnalyticsModule {}
