import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AppException, ErrorCode } from '../common/errors.js';
import { TelegramError, TelegramErrorKind } from '../telegram/telegram.errors.js';
import { type TelegramSettingValue, TelegramService } from '../telegram/telegram.service.js';
import { LowStockService } from './low-stock.service.js';
import type { TestTelegramBody, UpdateTelegramBody } from './telegram-settings.schemas.js';

export const TelegramSettingsErrorCode = {
  /** Telegram so'rovni rad etdi (token, guruh) — `fields` qaysi maydon ekanini ko'rsatadi */
  Rejected: 'TELEGRAM_REJECTED',
  /** Telegram bilan aloqa yo'q yoki u ishlamayapti */
  Unavailable: 'TELEGRAM_UNAVAILABLE',
} as const;

/** Vaqtinchalik xato shuncha davom etsa — adminga ogohlantirish (qisqa uzilishlarda bezovta qilmaslik uchun) */
const TEMPORARY_ALERT_AFTER_MS = 5 * 60_000;

export const TEST_MESSAGE =
  '✅ Tarvuz market: test xabar\nBot ulandi. Yangi buyurtmalar va «qoldiq kam» xabarlari shu guruhga keladi.';

const FIELD_OF: Partial<Record<TelegramErrorKind, 'botToken' | 'chatId'>> = {
  [TelegramErrorKind.Unauthorized]: 'botToken',
  [TelegramErrorKind.ChatNotFound]: 'chatId',
  [TelegramErrorKind.BotRemoved]: 'chatId',
  [TelegramErrorKind.Forbidden]: 'chatId',
  [TelegramErrorKind.ChatMigrated]: 'chatId',
  [TelegramErrorKind.UserBlocked]: 'chatId',
};

export interface AdminAlert {
  code: string;
  level: 'error' | 'warning';
  title: string;
  message: string;
  since: string | null;
  /** Qayerda tuzatiladi */
  section: string;
}

/** Sozlamalar › Telegram bildirishnomalar */
@Injectable()
export class TelegramSettingsService {
  constructor(
    private readonly telegram: TelegramService,
    private readonly lowStock: LowStockService,
    private readonly audit: AuditService,
  ) {}

  async view() {
    const [settings, status, threshold] = await Promise.all([this.telegram.settings(), this.telegram.status(), this.lowStock.threshold()]);
    return {
      botToken: { set: settings.tokenSource !== null, hint: settings.tokenHint, source: settings.tokenSource, unreadable: settings.tokenUnreadable },
      botUsername: settings.botUsername,
      chatId: settings.chatId,
      chatTitle: settings.chatTitle,
      notifyNewOrder: settings.notifyNewOrder,
      notifyLowStock: settings.notifyLowStock,
      lowStockThreshold: threshold,
      status: {
        state: status.state,
        lastSuccessAt: status.lastSuccessAt,
        error: status.state === 'FAILING' ? { kind: status.errorKind, message: status.errorMessage, since: status.failingSince } : null,
      },
    };
  }

  async update(body: UpdateTelegramBody) {
    const before = await this.telegram.rawSettings();
    const patch: Partial<TelegramSettingValue> = {};
    if (body.botToken !== undefined) {
      patch.botTokenEnc = body.botToken ? this.telegram.sealToken(body.botToken) : null;
      patch.botUsername = null;
    }
    if (body.chatId !== undefined && body.chatId !== (before.chatId ?? null)) {
      patch.chatId = body.chatId;
      patch.chatTitle = null;
    }
    if (body.notifyNewOrder !== undefined) patch.notifyNewOrder = body.notifyNewOrder;
    if (body.notifyLowStock !== undefined) patch.notifyLowStock = body.notifyLowStock;

    await this.telegram.patchSettings(patch);
    // Yangi token yoki guruh — eski xato endi tegishli emas (keyingi yuborish yoki test natijasi ko'rsatadi)
    if ('botTokenEnc' in patch || 'chatId' in patch) await this.telegram.resetStatus();

    const after = { ...before, ...patch };
    const auditView = (value: TelegramSettingValue) => ({
      botToken: value.botTokenEnc ?? null,
      chatId: value.chatId ?? null,
      notifyNewOrder: value.notifyNewOrder ?? true,
      notifyLowStock: value.notifyLowStock ?? true,
    });
    await this.audit.recordChange({ action: 'setting.telegram', section: 'setting', entityLabel: 'Telegram bildirishnomalar', before: auditView(before), after: auditView(after) });
    return this.view();
  }

  /**
   * «Test xabar yuborish»: bot tokenini tekshiradi (getMe) va guruhga xabar yuboradi.
   * Saqlangan sozlama sinalsa — natija holatga yoziladi (muvaffaqiyatda yuborilmay qolgan buyurtmalar qayta yuboriladi).
   */
  async test(body: TestTelegramBody) {
    const settings = await this.telegram.rawSettings();
    const token = body.botToken ?? (await this.telegram.storedToken());
    const chatId = body.chatId ?? settings.chatId ?? null;
    const missing = [
      ...(token ? [] : [{ field: 'botToken', message: 'Bot tokenini kiriting' }]),
      ...(chatId ? [] : [{ field: 'chatId', message: "Guruh chat ID'sini kiriting" }]),
    ];
    if (missing.length) throw new AppException(HttpStatus.BAD_REQUEST, ErrorCode.Validation, "Ma'lumotlar noto'g'ri to'ldirilgan", missing);
    const savedConfig = !body.botToken && (!body.chatId || body.chatId === settings.chatId);

    try {
      const bot = await this.telegram.getMe(token!);
      const sent = await this.telegram.sendWithToken(token!, chatId!, TEST_MESSAGE);
      if (savedConfig) {
        await this.telegram.patchSettings({ botUsername: bot.username, chatTitle: sent.chat.title ?? sent.chat.username ?? null });
        await this.telegram.recordSuccess();
      }
      return { ok: true, bot: { username: bot.username }, chat: { id: String(sent.chat.id), title: sent.chat.title ?? null, type: sent.chat.type } };
    } catch (error) {
      if (!(error instanceof TelegramError)) throw error;
      if (savedConfig && !error.temporary) await this.telegram.recordFailure(error);
      throw this.toHttp(error);
    }
  }

  /** Admin panel tepasida ko'rsatiladigan ogohlantirishlar (Menejer ham ko'radi — buyurtmalar uning ishi) */
  async alerts(): Promise<AdminAlert[]> {
    const [settings, status] = await Promise.all([this.telegram.settings(), this.telegram.status()]);
    const alerts: AdminAlert[] = [];
    const section = 'settings.telegram';
    if (settings.tokenUnreadable) {
      alerts.push({
        code: 'TELEGRAM_TOKEN_UNREADABLE',
        level: 'error',
        title: 'Telegram bot tokeni o‘qilmadi',
        message: "AUTH_SECRET almashtirilgan — Sozlamalar › Telegram'da tokenni qayta kiriting",
        since: null,
        section,
      });
    } else if (settings.notifyNewOrder && (!settings.tokenSource || !settings.chatId)) {
      alerts.push({
        code: 'TELEGRAM_NOT_CONFIGURED',
        level: 'warning',
        title: 'Telegram ulanmagan',
        message: "Yangi buyurtmalar guruhga bormaydi. Sozlamalar › Telegram'da bot tokeni va guruh chat ID'sini kiriting",
        since: null,
        section,
      });
    }
    if (status.state === 'FAILING') {
      const temporary = [TelegramErrorKind.RateLimited, TelegramErrorKind.Server, TelegramErrorKind.Network].includes(status.errorKind as never);
      const longEnough = !temporary || Date.now() - new Date(status.failingSince ?? Date.now()).getTime() >= TEMPORARY_ALERT_AFTER_MS;
      if (longEnough) {
        alerts.push({
          code: `TELEGRAM_${status.errorKind ?? 'FAILING'}`,
          level: 'error',
          title: 'Telegram xabarlari yuborilmayapti',
          message: `${status.errorMessage ?? 'Telegram xatosi'}. Buyurtmalar saqlanmoqda — tuzatilgach guruhga qayta yuboriladi`,
          since: status.failingSince,
          section,
        });
      }
    }
    return alerts;
  }

  private toHttp(error: TelegramError): AppException {
    const details = { kind: error.kind, ...(error.details.migrateToChatId ? { migrateToChatId: error.details.migrateToChatId } : {}) };
    if (error.kind === TelegramErrorKind.RateLimited) {
      return new AppException(HttpStatus.TOO_MANY_REQUESTS, ErrorCode.TooManyRequests, error.message, undefined, { ...details, retryAfterSeconds: error.retryAfterSeconds });
    }
    if (error.temporary) return new AppException(HttpStatus.BAD_GATEWAY, TelegramSettingsErrorCode.Unavailable, error.message, undefined, details);
    const field = FIELD_OF[error.kind];
    return new AppException(HttpStatus.BAD_REQUEST, TelegramSettingsErrorCode.Rejected, error.message, field ? [{ field, message: error.message }] : undefined, details);
  }
}
