import { Controller, Get, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiCookieAuth, ApiForbiddenResponse, ApiOkResponse, ApiOperation, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { Roles } from '../auth/decorators.js';
import { ErrorCode } from '../common/errors.js';
import { errorExample } from '../common/swagger.js';
import { AdminRole } from '../generated/prisma/enums.js';
import { MetaEventsService } from './meta-events.service.js';

/** Sozlamalar › Meta: Conversions API holati — faqat Administrator (sozlamalar kabi) */
@ApiTags('Admin · Sozlamalar')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ example: errorExample(HttpStatus.UNAUTHORIZED, '/admin/meta/capi', undefined, ErrorCode.Unauthorized, 'Avval tizimga kiring') })
@ApiForbiddenResponse({ description: 'Menejer yoki begona saytdan so‘rov (CSRF)' })
@Roles(AdminRole.ADMIN)
@Controller('admin/meta/capi')
export class AdminMetaController {
  constructor(private readonly meta: MetaEventsService) {}

  @Get()
  @ApiOperation({
    summary: 'Conversions API holati, navbat va yuborilmagan hodisalar',
    description:
      "`status.state = FAILING` — oxirgi yuborish yiqilgan (`kind`: TOKEN — token noto'g'ri, TEMPORARY — Meta javob bermadi, " +
      "REQUEST — hodisa rad etildi). `failed` — 5 marta urinib ham yuborilmaganlar (oxirgi 50 ta, 7 kun saqlanadi).",
  })
  @ApiOkResponse({
    example: {
      configured: true,
      testEventCode: null,
      status: { state: 'FAILING', kind: 'TOKEN', message: "Meta 400 (kod 190): Invalid OAuth access token.", since: '2026-12-07T09:15:00.000Z', lastSuccessAt: '2026-12-07T08:40:00.000Z' },
      queue: { waiting: 0, delayed: 2, active: 0, failed: 1 },
      failed: [{ id: 'purchase-0b8e3d6c-2f1a-4c5e-9d7b-1a2b3c4d5e6f', event: 'Purchase', orderId: 1048, attempts: 6, createdAt: '2026-12-07T09:10:00.000Z', failedAt: '2026-12-07T09:25:00.000Z', error: 'Meta 503: javob yo‘q' }],
    },
  })
  overview() {
    return this.meta.overview();
  }

  @Post('retry')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Yuborilmagan hodisalarni qayta yuborish',
    description: "Token tuzatilgach yoki Meta tiklangach. 7 kundan eski hodisalar (`expired`) qayta yuborilmaydi — Meta qabul qilmaydi.",
  })
  @ApiOkResponse({ example: { retried: 3, expired: 0 } })
  retry() {
    return this.meta.retryFailed();
  }
}
