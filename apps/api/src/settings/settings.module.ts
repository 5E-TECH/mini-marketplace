import { Module } from '@nestjs/common';
import { EditorModule } from '../editor/editor.module.js';
import { AdminSettingsController } from './admin-settings.controller.js';
import { SettingsService } from './settings.service.js';

@Module({
  imports: [EditorModule],
  controllers: [AdminSettingsController],
  providers: [SettingsService],
  exports: [SettingsService],
})
export class SettingsModule {}
