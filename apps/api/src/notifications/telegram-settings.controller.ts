import { Body, Controller, Get, HttpCode, HttpStatus, Patch, Post } from '@nestjs/common';
import {
  ApiBadGatewayResponse,
  ApiBadRequestResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { RateLimit } from '../auth/rate-limit.js';
import { ErrorCode } from '../common/errors.js';
import { errorExample } from '../common/swagger.js';
import { testTelegramSchema, updateTelegramSchema } from './telegram-settings.schemas.js';
import type { TestTelegramBody, UpdateTelegramBody } from './telegram-settings.schemas.js';
import { TelegramSettingsErrorCode, TelegramSettingsService } from './telegram-settings.service.js';

const PATH = '/admin/settings/telegram';

const settingsExample = {
  botToken: { set: true, hint: '…x9Qa', source: 'settings', unreadable: false },
  botUsername: 'tarvuz_market_bot',
  chatId: '-1001234567890',
  chatTitle: 'Tarvuz market — buyurtmalar',
  notifyNewOrder: true,
  notifyLowStock: true,
  lowStockThreshold: 3,
  status: {
    state: 'FAILING',
    lastSuccessAt: '2026-12-03T09:10:00.000Z',
    error: {
      kind: 'BOT_REMOVED',
      message: "Bot guruhdan chiqarilgan. Botni guruhga qayta qo'shing",
      since: '2026-12-03T09:15:00.000Z',
      note: 'Buyurtmalar saqlanmoqda, guruhga yetmagan 2 ta xabar tuzatilgach oʻzi yuboriladi (24 soatdan eskilari yuborilmaydi)',
    },
  },
};

/** Sozlamalar › Telegram bildirishnomalar. `@Roles` yo'q — faqat Administrator (Menejerga 403). */
@ApiTags('Admin · Sozlamalar')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ example: errorExample(HttpStatus.UNAUTHORIZED, PATH, undefined, ErrorCode.Unauthorized, 'Avval tizimga kiring') })
@ApiForbiddenResponse({ description: 'Menejer', example: errorExample(HttpStatus.FORBIDDEN, PATH, undefined, ErrorCode.Forbidden, "Bu bo'lim uchun ruxsat yo'q") })
@Controller('admin/settings/telegram')
export class TelegramSettingsController {
  constructor(private readonly settings: TelegramSettingsService) {}

  @Get()
  @ApiOperation({
    summary: 'Telegram sozlamalari va holati',
    description:
      "Token hech qachon qaytmaydi — faqat bor-yo'qligi va oxirgi 4 belgisi. `status.state`: OK — guruhga oxirgi xabar yetib bordi; " +
      'FAILING — yuborilmayapti (`error.message` — sabab va nima qilish kerak; `error.note` — buyurtmalar va guruhga yetmagan xabarlar bilan hozir nima boʻlayapti, ' +
      'tepadagi ogohlantirish bilan bir xil); UNKNOWN — hali yuborilmagan yoki sozlama yangilangan.',
  })
  @ApiOkResponse({ example: settingsExample })
  get() {
    return this.settings.view();
  }

  @Patch()
  @ApiOperation({
    summary: "Bot tokeni, guruh va bildirishnomalarni o'zgartirish",
    description:
      "Faqat yuborilgan maydonlar o'zgaradi. `botToken: null` — tokenni o'chirish. Token bazada shifrlangan holda saqlanadi, jurnalga yozilmaydi. " +
      "Saqlash Telegram'ga murojaat qilmaydi — tekshirish uchun «Test xabar yuborish».",
  })
  @ApiOkResponse({ example: { ...settingsExample, status: { state: 'UNKNOWN', lastSuccessAt: null, error: null } } })
  @ApiBadRequestResponse({
    example: errorExample(
      HttpStatus.BAD_REQUEST,
      PATH,
      [{ field: 'chatId', message: "Chat ID noto'g'ri: guruh ID'si raqam bo'ladi, odatda -100 bilan boshlanadi (masalan, -1001234567890)" }],
      ErrorCode.Validation,
      "Ma'lumotlar noto'g'ri to'ldirilgan",
    ),
  })
  update(@Body({ schema: updateTelegramSchema }) body: UpdateTelegramBody) {
    return this.settings.update(body);
  }

  @Post('test')
  @HttpCode(HttpStatus.OK)
  @RateLimit({ scope: 'telegram-test', limit: 10, windowSeconds: 60 })
  @ApiOperation({
    summary: 'Test xabar yuborish',
    description:
      "Tokenni tekshiradi va guruhga test xabar yuboradi. `botToken`/`chatId` berilsa — saqlamasdan sinaladi, berilmasa — saqlangani. " +
      'Saqlangan sozlama ishlasa, xato tufayli yuborilmay qolgan buyurtmalar guruhga qayta yuboriladi.',
  })
  @ApiOkResponse({ example: { ok: true, bot: { username: 'tarvuz_market_bot' }, chat: { id: '-1001234567890', title: 'Tarvuz market — buyurtmalar', type: 'supergroup' } } })
  @ApiBadRequestResponse({
    description: "Telegram rad etdi: token noto'g'ri, guruh topilmadi, bot guruhdan chiqarilgan. `fields` — qaysi maydonni tuzatish kerak",
    examples: {
      UNAUTHORIZED: {
        summary: "Token noto'g'ri",
        value: errorExample(
          HttpStatus.BAD_REQUEST,
          `${PATH}/test`,
          [{ field: 'botToken', message: "Bot tokeni noto'g'ri yoki bekor qilingan. BotFather'dan olingan tokenni tekshiring" }],
          TelegramSettingsErrorCode.Rejected,
          "Bot tokeni noto'g'ri yoki bekor qilingan. BotFather'dan olingan tokenni tekshiring",
          { kind: 'UNAUTHORIZED' },
        ),
      },
      CHAT_NOT_FOUND: {
        summary: 'Guruh topilmadi',
        value: errorExample(
          HttpStatus.BAD_REQUEST,
          `${PATH}/test`,
          [{ field: 'chatId', message: "Guruh topilmadi: chat ID noto'g'ri yoki bot guruhga qo'shilmagan" }],
          TelegramSettingsErrorCode.Rejected,
          "Guruh topilmadi: chat ID noto'g'ri yoki bot guruhga qo'shilmagan",
          { kind: 'CHAT_NOT_FOUND' },
        ),
      },
      NOT_SET: {
        summary: 'Token yoki guruh kiritilmagan',
        value: errorExample(HttpStatus.BAD_REQUEST, `${PATH}/test`, [{ field: 'chatId', message: "Guruh chat ID'sini kiriting" }], ErrorCode.Validation, "Ma'lumotlar noto'g'ri to'ldirilgan"),
      },
    },
  })
  @ApiTooManyRequestsResponse({
    example: errorExample(HttpStatus.TOO_MANY_REQUESTS, `${PATH}/test`, undefined, ErrorCode.TooManyRequests, "So'rovlar juda ko'p, birozdan keyin urinib ko'ring", { retryAfterSeconds: 42 }),
  })
  @ApiBadGatewayResponse({
    example: errorExample(HttpStatus.BAD_GATEWAY, `${PATH}/test`, undefined, TelegramSettingsErrorCode.Unavailable, "Telegram bilan aloqa yoʻq (javob kelmadi)", {
      kind: 'NETWORK',
    }),
  })
  test(@Body({ schema: testTelegramSchema }) body: TestTelegramBody) {
    return this.settings.test(body);
  }
}
