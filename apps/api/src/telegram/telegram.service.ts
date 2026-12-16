import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SecretBox } from '../common/secret-box.js';
import { uzApostrophes } from '../common/uz-text.js';
import type { Env } from '../config/env.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { TelegramApi, type TelegramBotInfo, type TelegramChatMember, type TelegramSentMessage } from './telegram.api.js';
import { TelegramError, TelegramErrorKind, telegramError } from './telegram.errors.js';

export const TELEGRAM_SETTING = 'telegram';
export const TELEGRAM_STATUS_SETTING = 'telegramStatus';

/** `settings.telegram` qiymati bazada (token — shifrlangan) */
export interface TelegramSettingValue {
  botTokenEnc?: string | null;
  /** Oxirgi muvaffaqiyatli tekshiruvdan: bot nomi va guruh nomi (admin ko'rishi uchun) */
  botUsername?: string | null;
  chatId?: string | null;
  chatTitle?: string | null;
  notifyNewOrder?: boolean;
  notifyLowStock?: boolean;
}

export type TokenSource = 'settings' | 'env' | null;

export interface TelegramSettings {
  chatId: string | null;
  chatTitle: string | null;
  botUsername: string | null;
  notifyNewOrder: boolean;
  notifyLowStock: boolean;
  tokenSource: TokenSource;
  /** Tokenning oxirgi 4 belgisi — admin qaysi token turganini bilishi uchun */
  tokenHint: string | null;
  /** Sozlamalardagi token shifri ochilmadi (AUTH_SECRET almashtirilgan) */
  tokenUnreadable: boolean;
}

export type TelegramState = 'OK' | 'FAILING' | 'UNKNOWN';

/**
 * Guruhga yuborishning umumiy holatini («xabarlar yuborilmayapti») shu xato o'zgartiradimi: «ulanmagan» — xato emas,
 * sozlanmagan holat (ogohlantirish alohida); Telegram bitta xabarni rad etgani (juda uzun) — guruh baribir ishlayapti
 */
const affectsGroupStatus = (error: TelegramError) => error.kind !== TelegramErrorKind.NotConfigured && error.kind !== TelegramErrorKind.MessageRejected;

/** `settings.telegramStatus`: guruhga oxirgi yuborish natijasi */
export interface TelegramStatus {
  state: TelegramState;
  errorKind: TelegramErrorKind | null;
  errorMessage: string | null;
  failingSince: string | null;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  /** 429 da Telegram shuncha soniya kutishni so'ragan — tiklanishni tekshirish undan oldin so'ramaydi */
  retryAfterSeconds: number | null;
}

const UNKNOWN_STATUS: TelegramStatus = {
  state: 'UNKNOWN',
  errorKind: null,
  errorMessage: null,
  failingSince: null,
  lastSuccessAt: null,
  lastFailureAt: null,
  retryAfterSeconds: null,
};

/**
 * Telegram bot: token va guruh sozlamalardan (Sozlamalar › Telegram), bo'lmasa token `TELEGRAM_BOT_TOKEN` dan.
 * Guruhga yuborish natijasi saqlanadi — bot guruhdan chiqarilsa yoki token bekor qilinsa admin ogohlantirish ko'radi.
 */
@Injectable()
export class TelegramService {
  private readonly logger = new Logger('Telegram');
  private readonly envToken?: string;
  private readonly box: SecretBox;
  private readonly recoveryListeners: ((before: TelegramStatus) => Promise<unknown>)[] = [];

  constructor(
    private readonly api: TelegramApi,
    private readonly prisma: PrismaService,
    config: ConfigService<Env, true>,
  ) {
    this.envToken = config.get('TELEGRAM_BOT_TOKEN', { infer: true }) || undefined;
    this.box = new SecretBox(config.get('AUTH_SECRET', { infer: true }));
  }

  /** Bazaga yozish uchun tokenni shifrlaydi */
  sealToken(token: string): string {
    return this.box.seal(token);
  }

  async rawSettings(): Promise<TelegramSettingValue> {
    const row = await this.prisma.setting.findUnique({ where: { key: TELEGRAM_SETTING } });
    return (row?.value ?? {}) as TelegramSettingValue;
  }

  async settings(): Promise<TelegramSettings> {
    return this.describe(await this.rawSettings()).settings;
  }

  /** Qaysi token ishlatilishi: sozlamalardagisi, bo'lmasa muhitdagisi */
  describe(value: TelegramSettingValue): { settings: TelegramSettings; token: string | null } {
    const stored = this.box.open(value.botTokenEnc);
    const tokenUnreadable = Boolean(value.botTokenEnc) && !stored;
    const token = stored ?? this.envToken ?? null;
    const tokenSource: TokenSource = stored ? 'settings' : this.envToken ? 'env' : null;
    return {
      token,
      settings: {
        chatId: value.chatId ?? null,
        chatTitle: value.chatTitle ?? null,
        botUsername: value.botUsername ?? null,
        notifyNewOrder: value.notifyNewOrder ?? true,
        notifyLowStock: value.notifyLowStock ?? true,
        tokenSource,
        tokenHint: token ? `…${token.slice(-4)}` : null,
        tokenUnreadable,
      },
    };
  }

  /** Qismiy yangilash: bir vaqtda yozilgan boshqa maydonlar o'chib ketmaydi (JSONB birlashtirish) */
  async patchSettings(patch: Partial<TelegramSettingValue>): Promise<void> {
    const json = JSON.stringify(patch);
    await this.prisma.$executeRaw`
      INSERT INTO settings (key, value, updated_at) VALUES (${TELEGRAM_SETTING}, ${json}::jsonb, now())
      ON CONFLICT (key) DO UPDATE SET value = settings.value || EXCLUDED.value, updated_at = now()`;
  }

  private notConfigured(settings: TelegramSettings): TelegramError {
    return new TelegramError(
      TelegramErrorKind.NotConfigured,
      settings.tokenUnreadable ? 'Bot tokeni oʻqilmadi (AUTH_SECRET almashtirilgan) — Sozlamalarda tokenni qayta kiriting' : 'Telegram bot ulanmagan: Sozlamalarda bot tokenini kiriting',
    );
  }

  private async token(): Promise<string> {
    const { token, settings } = this.describe(await this.rawSettings());
    if (!token) throw this.notConfigured(settings);
    return token;
  }

  async isConfigured(): Promise<boolean> {
    return Boolean(this.describe(await this.rawSettings()).token);
  }

  /** Shaxsiy chatga (masalan, parol tiklash kodi) */
  async sendMessage(chatId: string, text: string): Promise<TelegramSentMessage> {
    return this.api.sendMessage(await this.token(), chatId, text);
  }

  /**
   * Do'kon guruhiga. Guruh supergroup'ga aylangan bo'lsa — yangi ID saqlanadi va qayta yuboriladi.
   * Natija (muvaffaqiyat yoki xato) holatga yoziladi.
   */
  async sendToGroup(text: string): Promise<TelegramSentMessage> {
    try {
      const value = await this.rawSettings();
      const { token, settings } = this.describe(value);
      if (!token) throw this.notConfigured(settings);
      if (!value.chatId) throw new TelegramError(TelegramErrorKind.NotConfigured, 'Telegram guruhi ulanmagan: Sozlamalarda guruh chat IDʼsini kiriting');
      let sent: TelegramSentMessage;
      try {
        sent = await this.api.sendMessage(token, value.chatId, text);
      } catch (error) {
        const migrated = error instanceof TelegramError && error.kind === TelegramErrorKind.ChatMigrated ? error.details.migrateToChatId : undefined;
        if (!migrated) throw error;
        await this.patchSettings({ chatId: migrated });
        this.logger.warn(`Guruh supergroupʼga aylangan — chat ID yangilandi`);
        sent = await this.api.sendMessage(token, migrated, text);
      }
      await this.recordSuccess();
      return sent;
    } catch (error) {
      if (error instanceof TelegramError && affectsGroupStatus(error)) await this.recordFailure(error);
      throw error;
    }
  }

  /**
   * Guruhga xabar yubormasdan tekshiradi: token ishlaydimi (getMe) va bot guruhda yoza oladimi (getChatMember).
   * Natija holatga yoziladi — guruhga yetmagan xabar qolmagan bo'lsa ham (masalan, hammasi 24 soatdan eski yoki
   * bildirishnoma o'chirilgan) bot qaytarilgach ogohlantirish o'zi yo'qoladi (tiklanishni tekshirish, undelivered.service.ts).
   * Xabar yuborilmagani uchun «oxirgi xabar yetib bordi» vaqti o'zgarmaydi.
   */
  async checkGroup(): Promise<void> {
    try {
      const value = await this.rawSettings();
      const { token, settings } = this.describe(value);
      if (!token) throw this.notConfigured(settings);
      if (!value.chatId) throw new TelegramError(TelegramErrorKind.NotConfigured, 'Telegram guruhi ulanmagan: Sozlamalarda guruh chat IDʼsini kiriting');
      const bot = await this.api.getMe(token);
      let member: TelegramChatMember;
      try {
        member = await this.api.getChatMember(token, value.chatId, bot.id);
      } catch (error) {
        const migrated = error instanceof TelegramError && error.kind === TelegramErrorKind.ChatMigrated ? error.details.migrateToChatId : undefined;
        if (!migrated) throw error;
        await this.patchSettings({ chatId: migrated });
        this.logger.warn(`Guruh supergroupʼga aylangan — chat ID yangilandi`);
        member = await this.api.getChatMember(token, migrated, bot.id);
      }
      // Xatolar va matnlari — guruhga yuborishdagi bilan bir xil (telegram.errors.ts)
      if (member.status === 'left' || member.status === 'kicked' || (member.status === 'restricted' && member.is_member === false)) {
        throw telegramError(403, { description: 'Forbidden: bot is not a member of the group chat' });
      }
      if (member.status === 'restricted' && member.can_send_messages === false) {
        throw telegramError(403, { description: 'Forbidden: not enough rights to send text messages to the chat' });
      }
      await this.recordSuccess(false);
    } catch (error) {
      if (error instanceof TelegramError && affectsGroupStatus(error)) await this.recordFailure(error);
      throw error;
    }
  }

  getMe(token: string): Promise<TelegramBotInfo> {
    return this.api.getMe(token);
  }

  sendWithToken(token: string, chatId: string, text: string): Promise<TelegramSentMessage> {
    return this.api.sendMessage(token, chatId, text);
  }

  /** Saqlangan token (sinov uchun; tashqariga chiqmaydi) */
  async storedToken(): Promise<string | null> {
    return this.describe(await this.rawSettings()).token;
  }

  async status(): Promise<TelegramStatus> {
    const row = await this.prisma.setting.findUnique({ where: { key: TELEGRAM_STATUS_SETTING } });
    const status = { ...UNKNOWN_STATUS, ...((row?.value ?? {}) as Partial<TelegramStatus>) };
    // Xato matnini eski versiya «qo'shing» deb (oddiy apostrof bilan) saqlagan boʻlishi mumkin — panelga ʻ / ʼ bilan
    return { ...status, errorMessage: status.errorMessage && uzApostrophes(status.errorMessage) };
  }

  /**
   * Guruhga yuborish xatodan keyin yana ishlay boshlaganda (masalan, yuborilmay qolgan xabarlarni qayta yuborish).
   * Sozlama almashtirilgandan keyingi birinchi muvaffaqiyat ham shunday: token yoki guruh tuzatilganda holat
   * «noma'lum» ga qaytadi (resetStatus), lekin yiqilgan xabarlar o'sha xato tufayli qolgan.
   * Tinglovchi tiklanishdan oldingi holatni oladi (qaysi xato edi — masalan, 429 dan keyin shoshilmaslik uchun).
   */
  onRecovered(listener: (before: TelegramStatus) => Promise<unknown>): void {
    this.recoveryListeners.push(listener);
  }

  /** `delivered` — xabar haqiqatan yetib bordi («oxirgi xabar yetib bordi» vaqti); `false` — faqat tekshiruv o'tdi */
  async recordSuccess(delivered = true): Promise<void> {
    const before = await this.status();
    await this.writeStatus({ ...UNKNOWN_STATUS, state: 'OK', lastSuccessAt: delivered ? new Date().toISOString() : before.lastSuccessAt });
    if (before.state === 'OK') return;
    for (const listener of this.recoveryListeners) {
      await listener(before).catch((error: Error) => this.logger.error(`Telegram tiklangandan keyingi ish bajarilmadi: ${error.message}`));
    }
  }

  async recordFailure(error: TelegramError): Promise<void> {
    const before = await this.status();
    const now = new Date().toISOString();
    await this.writeStatus({
      state: 'FAILING',
      errorKind: error.kind,
      errorMessage: error.message,
      failingSince: before.state === 'FAILING' ? (before.failingSince ?? now) : now,
      lastSuccessAt: before.lastSuccessAt,
      lastFailureAt: now,
      retryAfterSeconds: error.retryAfterSeconds ?? null,
    });
  }

  /** Token yoki guruh almashtirilganda — eski xato endi tegishli emas */
  async resetStatus(): Promise<void> {
    await this.writeStatus(UNKNOWN_STATUS);
  }

  private async writeStatus(status: TelegramStatus): Promise<void> {
    const value = status as unknown as Prisma.InputJsonObject;
    await this.prisma.setting.upsert({ where: { key: TELEGRAM_STATUS_SETTING }, create: { key: TELEGRAM_STATUS_SETTING, value }, update: { value } });
  }
}
