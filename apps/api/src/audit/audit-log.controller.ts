import { Controller, Get, HttpStatus, Param, Query, Res } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { ErrorCode } from '../common/errors.js';
import { errorExample } from '../common/swagger.js';
import { auditFilterSchema, auditIdSchema, auditListSchema } from './audit-log.schemas.js';
import type { AuditFilter, AuditListQuery } from './audit-log.schemas.js';
import { XLSX_CONTENT_TYPE } from '../common/xlsx.js';
import { AuditLogService } from './audit-log.service.js';

const itemExample = {
  id: 1042,
  createdAt: '2026-12-03T09:15:00.000Z',
  actor: { type: 'ADMIN', id: 1, name: 'Administrator' },
  action: 'admin.update',
  actionLabel: "Admin ma'lumotlari o'zgardi",
  section: 'admin',
  sectionLabel: 'Adminlar',
  entity: { id: '2', label: 'Menejer (menejer)' },
  summary: 'Rol: Menejer → Administrator',
  changes: { role: { old: 'MANAGER', new: 'ADMIN' } },
  ip: '203.0.113.7',
};

/**
 * Sozlamalar › Harakatlar jurnali. Faqat Administrator (`@Roles` yo'q).
 * Faqat o'qish: yozuvni o'zgartirish yoki o'chirish endpointi ataylab yo'q.
 */
@ApiTags('Admin · Harakatlar jurnali')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ example: errorExample(HttpStatus.UNAUTHORIZED, '/admin/audit-logs', undefined, ErrorCode.Unauthorized, 'Avval tizimga kiring') })
@ApiForbiddenResponse({
  description: 'Menejer',
  example: errorExample(HttpStatus.FORBIDDEN, '/admin/audit-logs', undefined, ErrorCode.Forbidden, "Bu bo'lim uchun ruxsat yo'q"),
})
@Controller('admin/audit-logs')
export class AuditLogController {
  constructor(private readonly logs: AuditLogService) {}

  @Get()
  @ApiOperation({ summary: "Jurnal: filtr (kim, bo'lim, harakat, sana — Toshkent kuni) va sahifalash", description: 'Yangi yozuvlar birinchi.' })
  @ApiOkResponse({ example: { items: [itemExample], total: 1, page: 1, pageSize: 50 } })
  @ApiBadRequestResponse({
    example: errorExample(HttpStatus.BAD_REQUEST, '/admin/audit-logs?from=2026-12-10&to=2026-12-01', [
      { field: 'to', message: "«gacha» sanasi «dan» sanasidan oldin bo'lmasligi kerak" },
    ], ErrorCode.Validation, "Ma'lumotlar noto'g'ri to'ldirilgan"),
  })
  list(@Query({ schema: auditListSchema }) query: AuditListQuery) {
    return this.logs.list(query);
  }

  @Get('meta')
  @ApiOperation({ summary: "Filtr ro'yxatlari: kim (o'chirilgan adminlar ham), bo'limlar, harakatlar" })
  @ApiOkResponse({
    example: {
      actors: [
        { type: 'SYSTEM', id: null, name: 'Tizim', login: null, deleted: false },
        { type: 'ADMIN', id: 1, name: 'Administrator', login: 'admin', deleted: false },
      ],
      sections: [{ value: 'product', label: 'Mahsulotlar' }],
      actions: [{ value: 'auth.login', label: 'Tizimga kirdi' }],
    },
  })
  meta() {
    return this.logs.meta();
  }

  @Get('export')
  @ApiOperation({ summary: "Excel'ga eksport (ro'yxatdagi filtrlar bilan, ko'pi bilan 50 000 qator)" })
  @ApiProduces(XLSX_CONTENT_TYPE)
  @ApiOkResponse({ description: '`jurnal-YYYY-MM-DD.xlsx` fayli' })
  @ApiBadRequestResponse({
    example: errorExample(HttpStatus.BAD_REQUEST, '/admin/audit-logs/export', undefined, 'EXPORT_TOO_LARGE', "Juda ko'p qator (61200). Bir faylga ko'pi bilan 50000 — sana oralig'ini toraytiring", {
      total: 61_200,
      limit: 50_000,
    }),
  })
  async export(@Query({ schema: auditFilterSchema }) filter: AuditFilter, @Res() res: Response) {
    await this.logs.export(filter, res);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Bitta yozuv: eski va yangi qiymatlar, IP, brauzer' })
  @ApiOkResponse({ example: { ...itemExample, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' } })
  @ApiNotFoundResponse({ example: errorExample(HttpStatus.NOT_FOUND, '/admin/audit-logs/99', undefined, ErrorCode.NotFound, 'Jurnal yozuvi topilmadi') })
  get(@Param('id', { schema: auditIdSchema }) id: number) {
    return this.logs.get(id);
  }
}
