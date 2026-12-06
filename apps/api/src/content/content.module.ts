import { Module } from '@nestjs/common';
import { EditorModule } from '../editor/editor.module.js';
import { MediaModule } from '../media/media.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { AdminBannersController } from './admin-banners.controller.js';
import { AdminHomeController } from './admin-home.controller.js';
import { AdminPagesController } from './admin-pages.controller.js';
import { BannersService } from './banners.service.js';
import { HomeBlocksService } from './home-blocks.js';
import { PagesService } from './pages.service.js';
import { SiteController } from './site.controller.js';
import { SiteService } from './site.service.js';

/** Bannerlar, bosh sahifa bloklari, statik sahifalar va sayt uchun ochiq ma'lumot */
@Module({
  imports: [MediaModule, SettingsModule, EditorModule],
  controllers: [AdminBannersController, AdminHomeController, AdminPagesController, SiteController],
  providers: [BannersService, HomeBlocksService, PagesService, SiteService],
})
export class ContentModule {}
