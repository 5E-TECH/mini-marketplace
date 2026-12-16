import { Controller, Get, HttpStatus, Inject } from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { Roles } from '../auth/decorators.js';
import { ErrorCode } from '../common/errors.js';
import { errorExample } from '../common/swagger.js';
import { uzApostrophes } from '../common/uz-text.js';
import { FEED_ADMIN_PLACE, FEED_ERROR_KEY, type FeedError, feedFailureEffect } from '../feeds/meta-feed.service.js';
import { AdminRole } from '../generated/prisma/enums.js';
import { META_CAPI_STATUS_KEY, type MetaCapiStatus } from '../meta/meta.constants.js';
import { Redis } from 'ioredis';
import { REDIS } from '../redis/redis.module.js';
import { type AdminAlert, type NewOrdersDelivery, TelegramSettingsService } from './telegram-settings.service.js';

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
      'Masalan: Telegram xabarlari yuborilmayapti (bot guruhdan chiqarilgan, token bekor qilingan) yoki Telegram ulanmagan. Boʻsh roʻyxat — hammasi joyida. ' +
      'Vaqtinchalik uzilish (tarmoq, 429) 5 daqiqadan oshsa koʻrsatiladi — `selfHealing: true`: tizim oʻzi kutib yuboradi, hech kim hech narsa tuzatishi shart emas ' +
      '(tarmoq va Telegram 5xx — 1 soatgacha; undan uzoq davom etsa, odatda server Telegramʼga chiqa olmayapti — `selfHealing` yoʻq). ' +
      "Matn guruhga yetmagan xabarlar soni va ular qachon yuborilishini aytadi. Meta katalog feed yasalmasa — `META_FEED_FAILED`; " +
      'Conversions APIʼga hodisalar yetmasa (token notoʻgʻri, Meta javob bermaydi) — `META_CAPI_FAILED`.',
  })
  @ApiOkResponse({
    example: [
      {
        code: 'TELEGRAM_BOT_REMOVED',
        level: 'error',
        title: 'Telegram xabarlari yuborilmayapti',
        message: 'Bot guruhdan chiqarilgan. Botni guruhga qayta qoʻshing. Buyurtmalar saqlanmoqda, guruhga yetmagan 2 ta xabar tuzatilgach oʻzi yuboriladi (24 soatdan eskilari yuborilmaydi)',
        since: '2026-12-03T09:15:00.000Z',
        section: 'settings.telegram',
      },
    ],
  })
  async list(): Promise<AdminAlert[]> {
    const alerts = [...(await this.settings.alerts()), ...(await this.feedAlerts()), ...(await this.capiAlerts())];
    // Xato matni saqlangan holatdan (Telegram holati, Redis'dagi feed va CAPI xatosi) — eski versiya uni «qo'shing»,
    // «Meta'ga» deb yozgan boʻlishi mumkin: panel boʻylab ogohlantirish doim ʻ / ʼ bilan
    return alerts.map((alert) => ({ ...alert, message: uzApostrophes(alert.message) }));
  }

  @Get('telegram')
  @Roles(AdminRole.ADMIN, AdminRole.MANAGER)
  @ApiOperation({
    summary: 'Yangi buyurtma xabari Telegram guruhga boryaptimi',
    description:
      "Buyurtmalar sahifasi sarlavhasi uchun (ikkala rolga): `ON` — boryapti; `OFF` — Sozlamalarda oʻchirilgan; `NOT_CONFIGURED` — bot yoki guruh ulanmagan; " +
      '`FAILING` — yuborilmayapti (shu payt `GET /admin/alerts` da Telegram ogohlantirishi bor; vaqtinchalik uzilish — 5 daqiqadan keyin).',
  })
  @ApiOkResponse({ example: { newOrders: 'FAILING' } })
  async telegram(): Promise<{ newOrders: NewOrdersDelivery }> {
    return { newOrders: await this.settings.newOrdersDelivery() };
  }

  /** Meta Conversions API'ga hodisalar yetmayapti (META-03) — holatni navbat ishchisi Redis'ga yozadi */
  private async capiAlerts(): Promise<AdminAlert[]> {
    try {
      const raw = await this.redis.get(META_CAPI_STATUS_KEY);
      if (!raw) return [];
      const status = JSON.parse(raw) as MetaCapiStatus;
      if (status.state !== 'FAILING') return [];
      const hint =
        status.kind === 'TOKEN'
          ? 'Conversions API tokeni notoʻgʻri yoki muddati oʻtgan — Sozlamalar › Metaʼda yangi token kiriting. Hodisalar navbatda: token tuzatilgach qayta yuboriladi'
          : status.kind === 'REQUEST'
            ? 'Meta hodisani qabul qilmadi — Sozlamalar › Metaʼda Pixel ID va Test Events kodini tekshiring'
            : 'Meta javob bermayapti — hodisalar 5 marta qayta yuborildi, yetmaganlari xato roʻyxatida (Sozlamalar › Meta)';
      return [
        {
          code: 'META_CAPI_FAILED',
          level: 'error',
          title: 'Meta Conversions API: hodisalar yuborilmayapti',
          message: `${hint}. Buyurtmalar qabul qilinmoqda. Xato: ${status.message ?? '—'}`,
          since: status.since,
          section: 'settings.meta',
        },
      ];
    } catch {
      return [];
    }
  }

  /** Meta katalog feed yasalmayapti (META-04) — xatoni feed xizmati Redis'ga yozadi */
  private async feedAlerts(): Promise<AdminAlert[]> {
    try {
      const raw = await this.redis.get(FEED_ERROR_KEY);
      if (!raw) return [];
      const error = JSON.parse(raw) as FeedError;
      return [
        {
          code: 'META_FEED_FAILED',
          level: 'error',
          title: 'Meta katalog (feed) yangilanmayapti',
          // «Oxirgi tayyor nusxa berilmoqda» — faqat nusxa haqiqatan berilgan bo'lsa (API qayta ishga tushgan bo'lsa nusxa yo'q, 503)
          message: `${feedFailureEffect(error.stale)}. Holati: ${FEED_ADMIN_PLACE}. Xato: ${error.message}`,
          since: error.since,
          section: 'feeds.meta',
        },
      ];
    } catch {
      return [];
    }
  }
}
