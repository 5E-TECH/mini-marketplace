import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import { TelegramError, TelegramErrorKind, telegramError, type TelegramErrorResponse } from './telegram.errors.js';

export const DEFAULT_TELEGRAM_API_URL = 'https://api.telegram.org';

export interface TelegramChat {
  id: number;
  type: string;
  title?: string;
  username?: string;
}

export interface TelegramSentMessage {
  message_id: number;
  chat: TelegramChat;
  entities?: { type: string; offset: number; length: number }[];
}

export interface TelegramBotInfo {
  id: number;
  username: string;
  first_name?: string;
}

/**
 * Telegram Bot API'ga bitta so'rov. Token faqat manzilda — xato matnlariga va logga tushmaydi.
 * Testlarda shu klass soxtasi bilan almashtiriladi (yuqoridagi mantiq haqiqiy ishlaydi).
 */
@Injectable()
export class TelegramApi {
  private readonly baseUrl: string;

  constructor(config: ConfigService<Env, true>) {
    this.baseUrl = (config.get('TELEGRAM_API_URL', { infer: true }) || DEFAULT_TELEGRAM_API_URL).replace(/\/+$/, '');
  }

  async call<T>(token: string, method: string, payload: Record<string, unknown> = {}, timeoutMs = 10_000): Promise<T> {
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/bot${token}/${method}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      // fetch xatosida manzil (token bilan) chiqmasligi uchun faqat sabab nomi
      const reason = (error as Error).name === 'TimeoutError' ? 'javob kelmadi' : (error as Error).name;
      // Qayta yuborish va'da qilinmaydi (test xabar qayta yuborilmaydi) — navbatdagilar haqida ogohlantirish aytadi
      throw new TelegramError(TelegramErrorKind.Network, `Telegram bilan aloqa yoʻq (${reason})`);
    }

    const body = (await response.json().catch(() => null)) as (TelegramErrorResponse & { ok?: boolean; result?: T }) | null;
    if (!response.ok || !body?.ok) throw telegramError(response.status, body);
    return body.result as T;
  }

  sendMessage(token: string, chatId: string, text: string): Promise<TelegramSentMessage> {
    return this.call<TelegramSentMessage>(token, 'sendMessage', { chat_id: chatId, text, link_preview_options: { is_disabled: true } });
  }

  getMe(token: string): Promise<TelegramBotInfo> {
    return this.call<TelegramBotInfo>(token, 'getMe', {}, 5_000);
  }
}
