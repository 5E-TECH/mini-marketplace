import { Controller, Get, HttpStatus } from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { Roles } from '../auth/decorators.js';
import { ErrorCode } from '../common/errors.js';
import { errorExample } from '../common/swagger.js';
import { AdminRole } from '../generated/prisma/enums.js';
import { TelegramSettingsService } from './telegram-settings.service.js';

@ApiTags('Admin · Sozlamalar')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ example: errorExample(HttpStatus.UNAUTHORIZED, '/admin/alerts', undefined, ErrorCode.Unauthorized, 'Avval tizimga kiring') })
@Controller('admin/alerts')
export class AlertsController {
  constructor(private readonly settings: TelegramSettingsService) {}

  @Get()
  @Roles(AdminRole.ADMIN, AdminRole.MANAGER)
  @ApiOperation({
    summary: 'Admin panel tepasidagi ogohlantirishlar',
    description:
      "Masalan: Telegram xabarlari yuborilmayapti (bot guruhdan chiqarilgan, token bekor qilingan) yoki Telegram ulanmagan. Bo'sh ro'yxat — hammasi joyida. " +
      "Vaqtinchalik uzilish (tarmoq, 429) 5 daqiqadan oshsa ko'rsatiladi.",
  })
  @ApiOkResponse({
    example: [
      {
        code: 'TELEGRAM_BOT_REMOVED',
        level: 'error',
        title: 'Telegram xabarlari yuborilmayapti',
        message: "Bot guruhdan chiqarilgan. Botni guruhga qayta qo'shing. Buyurtmalar saqlanmoqda — tuzatilgach guruhga qayta yuboriladi",
        since: '2026-12-03T09:15:00.000Z',
        section: 'settings.telegram',
      },
    ],
  })
  list() {
    return this.settings.alerts();
  }
}
