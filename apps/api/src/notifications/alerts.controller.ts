import { Controller, Get, HttpStatus, Inject } from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { Roles } from '../auth/decorators.js';
import { ErrorCode } from '../common/errors.js';
import { errorExample } from '../common/swagger.js';
import { FEED_ERROR_KEY } from '../feeds/meta-feed.service.js';
import { AdminRole } from '../generated/prisma/enums.js';
import { Redis } from 'ioredis';
import { REDIS } from '../redis/redis.module.js';
import { type AdminAlert, TelegramSettingsService } from './telegram-settings.service.js';

@ApiTags('Admin · Sozlamalar')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ example: errorExample(HttpStatus.UNAUTHORIZED, '/admin/alerts', undefined, ErrorCode.Unauthorized, 'Avval tizimga kiring') })
@Controller('admin/alerts')
export class AlertsController {
  constructor(
    private readonly settings: TelegramSettingsService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  @Get()
  @Roles(AdminRole.ADMIN, AdminRole.MANAGER)
  @ApiOperation({
    summary: 'Admin panel tepasidagi ogohlantirishlar',
    description:
      "Masalan: Telegram xabarlari yuborilmayapti (bot guruhdan chiqarilgan, token bekor qilingan) yoki Telegram ulanmagan. Bo'sh ro'yxat — hammasi joyida. " +
      "Vaqtinchalik uzilish (tarmoq, 429) 5 daqiqadan oshsa ko'rsatiladi. Meta katalog feed yasalmasa — `META_FEED_FAILED`.",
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
  async list(): Promise<AdminAlert[]> {
    return [...(await this.settings.alerts()), ...(await this.feedAlerts())];
  }

  /** Meta katalog feed yasalmayapti (META-04) — xatoni feed xizmati Redis'ga yozadi */
  private async feedAlerts(): Promise<AdminAlert[]> {
    try {
      const raw = await this.redis.get(FEED_ERROR_KEY);
      if (!raw) return [];
      const error = JSON.parse(raw) as { message: string; since: string };
      return [
        {
          code: 'META_FEED_FAILED',
          level: 'error',
          title: 'Meta katalog (feed) yangilanmayapti',
          message: `Commerce Manager eski narx va mavjudlikni ko'rsatishi mumkin. Xato: ${error.message}`,
          since: error.since,
          section: 'feeds.meta',
        },
      ];
    } catch {
      return [];
    }
  }
}
