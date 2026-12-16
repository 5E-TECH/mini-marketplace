import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AppException, ErrorCode } from '../common/errors.js';
import { isTemporaryKind, TelegramError, TelegramErrorKind } from '../telegram/telegram.errors.js';
import { type TelegramSettings, type TelegramSettingValue, TelegramService, type TelegramStatus } from '../telegram/telegram.service.js';
import { LowStockService } from './low-stock.service.js';
import type { TestTelegramBody, UpdateTelegramBody } from './telegram-settings.schemas.js';
import { UndeliveredMessagesService } from './undelivered.service.js';

export const TelegramSettingsErrorCode = {
  /** Telegram so'rovni rad etdi (token, guruh) — `fields` qaysi maydon ekanini ko'rsatadi */
  Rejected: 'TELEGRAM_REJECTED',
  /** Telegram bilan aloqa yo'q yoki u ishlamayapti */
  Unavailable: 'TELEGRAM_UNAVAILABLE',
} as const;

/** Vaqtinchalik xato shuncha davom etsa — adminga ogohlantirish (qisqa uzilishlarda bezovta qilmaslik uchun) */
const TEMPORARY_ALERT_AFTER_MS = 5 * 60_000;
/**
 * Tarmoq yoki Telegram 5xx xatosi shuncha davom etsa — endi o'zi o'tib ketishi kutilmaydi: odatda server Telegram'ga
 * chiqa olmayapti (DNS, xavfsizlik devori, TELEGRAM_API_URL) va buni odam tuzatadi — Menejerga «Administratorga xabar
 * bering» qaytadi. 429 da tuzatadigan narsa yo'q — Telegram o'zi ochadi.
 */
const SELF_HEALING_MAX_MS = 3600_000;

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

/**
 * Ogohlantirish va kartadagi sabab: Telegram xatosining o'z matni (qanday tuzatish bilan). 429 da — eskirgan tafsilotsiz:
 * «3 soniya kutishni soʻradi» ogohlantirish chiqqan paytda (5 daqiqadan keyin) allaqachon yolg'on
 */
function failureCause(status: TelegramStatus): string {
  if (status.errorKind === TelegramErrorKind.RateLimited) return 'Telegram guruhga yuborishni vaqtincha cheklayapti (juda koʻp soʻrov)';
  return status.errorMessage ?? 'Telegram xatosi';
}

/** Tuzatadigan narsa yo'q (vaqtinchalik uzilish): 429 — har doim; tarmoq va 5xx — 1 soatgacha */
function selfHealing(status: TelegramStatus): boolean {
  if (status.errorKind === TelegramErrorKind.RateLimited) return true;
  if (!isTemporaryKind(status.errorKind)) return false;
  return Date.now() - new Date(status.failingSince ?? Date.now()).getTime() < SELF_HEALING_MAX_MS;
}

export interface AdminAlert {
  code: string;
  level: 'error' | 'warning';
  title: string;
  message: string;
  since: string | null;
  /** Qayerda tuzatiladi */
  section: string;
  /**
   * Vaqtinchalik uzilish (Telegram cheklagan; tarmoq yoki Telegram 5xx — 1 soatgacha): hech kim hech narsa tuzatishi
   * shart emas, tizim o'zi kutib yuboradi — Menejerga «Administratorga xabar bering» kerak emas
   */
  selfHealing?: boolean;
}

/**
 * Yangi buyurtma xabari hozir guruhga boryaptimi (Buyurtmalar sahifasi sarlavhasi uchun): `ON` — boryapti,
 * `OFF` — Sozlamalarda o'chirilgan, `NOT_CONFIGURED` — bot yoki guruh ulanmagan, `FAILING` — yuborilmayapti (ogohlantirish bor)
 */
export type NewOrdersDelivery = 'ON' | 'OFF' | 'NOT_CONFIGURED' | 'FAILING';

/** Sozlamalar › Telegram bildirishnomalar */
@Injectable()
export class TelegramSettingsService {
  constructor(
    private readonly telegram: TelegramService,
    private readonly lowStock: LowStockService,
    private readonly audit: AuditService,
    private readonly undelivered: UndeliveredMessagesService,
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
        // Kartadagi matn tepadagi ogohlantirish bilan bir manbadan (Administrator Sozlamalarda faqat shu kartani ko'radi):
        // `message` — sabab, `note` — buyurtmalar va guruhga yetmagan xabarlar bilan hozir nima bo'layapti
        error:
          status.state === 'FAILING'
            ? { kind: status.errorKind, message: failureCause(status), since: status.failingSince, note: await this.failureNote(status, settings) }
            : null,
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
      ...(chatId ? [] : [{ field: 'chatId', message: 'Guruh chat IDʼsini kiriting' }]),
    ];
    if (missing.length) throw new AppException(HttpStatus.BAD_REQUEST, ErrorCode.Validation, 'Maʼlumotlar notoʻgʻri toʻldirilgan', missing);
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
        title: 'Telegram bot tokeni oʻqilmadi',
        message: 'AUTH_SECRET almashtirilgan — Sozlamalar › Telegramʼda tokenni qayta kiriting',
        since: null,
        section,
      });
    } else if (settings.notifyNewOrder && (!settings.tokenSource || !settings.chatId)) {
      alerts.push({
        code: 'TELEGRAM_NOT_CONFIGURED',
        level: 'warning',
        title: 'Telegram ulanmagan',
        message: 'Yangi buyurtmalar guruhga bormaydi. Sozlamalar › Telegramʼda bot tokeni va guruh chat IDʼsini kiriting',
        since: null,
        section,
      });
    }
    if (this.alertWorthy(status)) {
      alerts.push({
        code: `TELEGRAM_${status.errorKind ?? 'FAILING'}`,
        level: 'error',
        title: 'Telegram xabarlari yuborilmayapti',
        message: `${failureCause(status)}. ${await this.failureNote(status, settings)}`,
        since: status.failingSince,
        section,
        ...(selfHealing(status) ? { selfHealing: true } : {}),
      });
    }
    return alerts;
  }

  /** Buyurtmalar sahifasi: yangi buyurtma xabari hozir guruhga boryaptimi (yuqoridagi ogohlantirishlar bilan bir xil mezon) */
  async newOrdersDelivery(): Promise<NewOrdersDelivery> {
    const [settings, status] = await Promise.all([this.telegram.settings(), this.telegram.status()]);
    if (!settings.notifyNewOrder) return 'OFF';
    // Ishchi (OrdersProcessor) bilan bir xil shart: sozlamalardagi token o'qilmasa ham muhitdagi zaxira token bilan boradi
    if (!settings.tokenSource || !settings.chatId) return 'NOT_CONFIGURED';
    return this.alertWorthy(status) ? 'FAILING' : 'ON';
  }

  /** Guruhga yuborish xatosi ogohlantirishga arziydimi: doimiy xato — darhol, vaqtinchalik — 5 daqiqa davom etsa */
  private alertWorthy(status: TelegramStatus): boolean {
    if (status.state !== 'FAILING') return false;
    return !isTemporaryKind(status.errorKind) || Date.now() - new Date(status.failingSince ?? Date.now()).getTime() >= TEMPORARY_ALERT_AFTER_MS;
  }

  /**
   * Buyurtmalar va guruhga yetmagan xabarlar bilan tizim aynan hozir nima qilayotgani (m4-rv-01) — ogohlantirishda ham,
   * Sozlamalar › Telegram kartasida ham. Yetmagan xabarlarni tiklanishni tekshirish o'zi yetkazadi
   * (undelivered.service.ts) — «Test xabar» bosish shart emas; 24 soatdan eskilari yuborilmasligi ham aytiladi
   * (va'da jim yo'qolmasin).
   */
  private async failureNote(status: TelegramStatus, settings: TelegramSettings): Promise<string> {
    const temporary = isTemporaryKind(status.errorKind);
    const { total, expired } = await this.undelivered.summary(settings).catch(() => ({ total: 0, expired: 0 }));
    const when = temporary ? 'Telegram yana qabul qila boshlagach' : 'tuzatilgach';
    const how = this.undelivered.automatic ? 'oʻzi yuboriladi' : 'navbatdagi xabar yoki «Test xabar» bilan yuboriladi';
    const note = total
      ? `Buyurtmalar saqlanmoqda, guruhga yetmagan ${total} ta xabar ${when} ${how} (24 soatdan eskilari yuborilmaydi)`
      : temporary
        ? 'Buyurtmalar saqlanmoqda, yangilarining xabari Telegram yana qabul qila boshlagach yuboriladi'
        : 'Buyurtmalar saqlanmoqda, lekin tuzatilmaguncha yangilarining xabari guruhga bormaydi';
    return expired ? `${note}. ${expired} ta xabar 24 soatdan eskirgani uchun guruhga qayta yuborilmaydi` : note;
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
