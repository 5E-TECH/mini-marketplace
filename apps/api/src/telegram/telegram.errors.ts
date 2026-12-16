/** Telegram xatosining turi: admin ko'radigan matn va qayta urinish kerakmi — shunga qarab */
export const TelegramErrorKind = {
  /** Token yo'q (sozlamalarda ham, muhitda ham) */
  NotConfigured: 'NOT_CONFIGURED',
  /** Token noto'g'ri yoki BotFather'da bekor qilingan */
  Unauthorized: 'UNAUTHORIZED',
  /** Chat ID noto'g'ri yoki bot guruhga qo'shilmagan */
  ChatNotFound: 'CHAT_NOT_FOUND',
  /** Bot guruhdan chiqarilgan */
  BotRemoved: 'BOT_REMOVED',
  /** Foydalanuvchi botga /start yubormagan yoki botni bloklagan */
  UserBlocked: 'USER_BLOCKED',
  /** Guruhda yozish huquqi yo'q */
  Forbidden: 'FORBIDDEN',
  /** Guruh supergroup'ga aylangan — yangi ID bilan qayta yuborish kerak */
  ChatMigrated: 'CHAT_MIGRATED',
  /** Telegram so'rovlarni vaqtincha chekladi (429) */
  RateLimited: 'RATE_LIMITED',
  /** Telegram 5xx */
  Server: 'SERVER',
  /** Tarmoq xatosi yoki vaqt tugadi */
  Network: 'NETWORK',
  /** Boshqa 400 (masalan, xabar juda uzun) */
  BadRequest: 'BAD_REQUEST',
} as const;
export type TelegramErrorKind = (typeof TelegramErrorKind)[keyof typeof TelegramErrorKind];

/** Bular vaqtinchalik — kutib qayta yuboriladi. Qolganlari admin aralashmaguncha tuzalmaydi. */
const TEMPORARY = new Set<TelegramErrorKind>([TelegramErrorKind.RateLimited, TelegramErrorKind.Server, TelegramErrorKind.Network]);

/** Vaqtinchalik xato turi (holatda saqlangan `errorKind` uchun) */
export const isTemporaryKind = (kind: TelegramErrorKind | null | undefined): boolean => (kind ? TEMPORARY.has(kind) : false);

export class TelegramError extends Error {
  constructor(
    readonly kind: TelegramErrorKind,
    /** Admin uchun tushunarli matn (token va shaxsiy ma'lumotsiz) */
    message: string,
    readonly details: { status?: number; description?: string; retryAfterSeconds?: number; migrateToChatId?: string } = {},
  ) {
    super(message);
    this.name = 'TelegramError';
  }

  get retryAfterSeconds(): number | undefined {
    return this.details.retryAfterSeconds;
  }

  get temporary(): boolean {
    return TEMPORARY.has(this.kind);
  }
}

export interface TelegramErrorResponse {
  description?: string;
  parameters?: { retry_after?: number; migrate_to_chat_id?: number };
}

/** Telegram javobini (status + description) admin tushunadigan xatoga aylantiradi */
export function telegramError(status: number, body: TelegramErrorResponse | null): TelegramError {
  const description = body?.description ?? '';
  const text = description.toLowerCase();
  const details = { status, description: description || undefined };

  if (status === 429) {
    const retryAfterSeconds = Math.max(1, body?.parameters?.retry_after ?? 5);
    // Qayta yuborish va'da qilinmaydi: test xabar qayta yuborilmaydi, navbatdagi xabar esa keyinroq (telegram.backoff.ts)
    return new TelegramError(TelegramErrorKind.RateLimited, `Telegram soʻrovlarni vaqtincha chekladi (${retryAfterSeconds} soniya kutishni soʻradi)`, {
      ...details,
      retryAfterSeconds,
    });
  }
  // Noto'g'ri ko'rinishdagi token uchun Telegram 404 qaytaradi
  if (status === 401 || status === 404) {
    return new TelegramError(TelegramErrorKind.Unauthorized, "Bot tokeni noto'g'ri yoki bekor qilingan. BotFather'dan olingan tokenni tekshiring", details);
  }
  if (body?.parameters?.migrate_to_chat_id) {
    const migrateToChatId = String(body.parameters.migrate_to_chat_id);
    return new TelegramError(TelegramErrorKind.ChatMigrated, `Guruh supergroup'ga aylangan, yangi chat ID: ${migrateToChatId}`, { ...details, migrateToChatId });
  }
  if (status === 403) {
    if (text.includes('kicked') || text.includes('not a member') || text.includes('chat was deleted')) {
      return new TelegramError(TelegramErrorKind.BotRemoved, "Bot guruhdan chiqarilgan. Botni guruhga qayta qo'shing", details);
    }
    if (text.includes("can't initiate") || text.includes('blocked by the user') || text.includes('user is deactivated')) {
      return new TelegramError(TelegramErrorKind.UserBlocked, "Bot bu foydalanuvchiga yoza olmaydi: Telegram'da botga /start yuborilishi kerak", details);
    }
    return new TelegramError(TelegramErrorKind.Forbidden, "Botda bu guruhga yozish huquqi yo'q. Guruh sozlamalarida botga ruxsat bering", details);
  }
  if (status === 400 && text.includes('chat not found')) {
    return new TelegramError(TelegramErrorKind.ChatNotFound, "Guruh topilmadi: chat ID noto'g'ri yoki bot guruhga qo'shilmagan", details);
  }
  if (status >= 500) {
    // Qayta yuborish va'da qilinmaydi (test xabar qayta yuborilmaydi) — navbatdagilar haqida ogohlantirish aytadi
    return new TelegramError(TelegramErrorKind.Server, `Telegram vaqtincha ishlamayapti (xato ${status})`, details);
  }
  return new TelegramError(TelegramErrorKind.BadRequest, `Telegram xabarni qabul qilmadi: ${description || `xato ${status}`}`, details);
}
