import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';

export class TelegramError extends Error {
  constructor(
    message: string,
    /** Telegram 429 qaytarsa — necha soniyadan keyin qayta urinish kerak */
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = 'TelegramError';
  }
}

interface TelegramResponse {
  ok: boolean;
  description?: string;
  parameters?: { retry_after?: number };
}

/**
 * Telegram Bot API klienti. Token xato matnlariga va logga tushmaydi.
 * Bot tokeni hozircha `TELEGRAM_BOT_TOKEN` dan; sozlamalar bo'limidan ulash — BE-11/BE-12.
 */
@Injectable()
export class TelegramService {
  private readonly token?: string;

  constructor(config: ConfigService<Env, true>) {
    this.token = config.get('TELEGRAM_BOT_TOKEN', { infer: true }) || undefined;
  }

  get isConfigured(): boolean {
    return Boolean(this.token);
  }

  async sendMessage(chatId: string, text: string): Promise<void> {
    if (!this.token) throw new TelegramError('Telegram bot tokeni sozlanmagan (TELEGRAM_BOT_TOKEN)');

    let response: Response;
    try {
      response = await fetch(`https://api.telegram.org/bot${this.token}/sendMessage`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch (error) {
      // fetch xatosida URL (token bilan) chiqmasligi uchun faqat sabab nomi
      throw new TelegramError(`Telegram bilan aloqa yo'q: ${(error as Error).name}`);
    }

    const body = (await response.json().catch(() => null)) as TelegramResponse | null;
    if (!response.ok || !body?.ok) {
      throw new TelegramError(
        `Telegram xatosi ${response.status}: ${body?.description ?? 'javob yo‘q'}`,
        body?.parameters?.retry_after,
      );
    }
  }
}
