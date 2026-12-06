import { Module } from '@nestjs/common';
import { MediaModule } from '../media/media.module.js';
import { AdminEditorController } from './admin-editor.controller.js';
import { EditorService } from './editor.service.js';
import { TemplatesService } from './templates.service.js';

/** Muharrir: HTML/hujjatni tozalash (XSS), shablonlar va umumiy bloklar (BE-13, TZ 6.1) */
@Module({
  imports: [MediaModule],
  controllers: [AdminEditorController],
  providers: [EditorService, TemplatesService],
  exports: [EditorService, TemplatesService],
})
export class EditorModule {}
