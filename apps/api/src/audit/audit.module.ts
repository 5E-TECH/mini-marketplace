import { Global, Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { AuditLogController } from './audit-log.controller.js';
import { AuditLogService } from './audit-log.service.js';
import { AuditService } from './audit.service.js';
import { RequestContextInterceptor } from './request-context.js';

/** Global: har qanday modul `AuditService` ni import qilmasdan ishlata oladi. */
@Global()
@Module({
  controllers: [AuditLogController],
  providers: [AuditService, AuditLogService, { provide: APP_INTERCEPTOR, useClass: RequestContextInterceptor }],
  exports: [AuditService],
})
export class AuditModule {}
