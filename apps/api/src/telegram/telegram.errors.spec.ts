import { TelegramErrorKind, telegramError } from './telegram.errors.js';

describe('Telegram xatolari admin tilida', () => {
  it.each([
    [401, 'Unauthorized', TelegramErrorKind.Unauthorized, "Bot tokeni noto'g'ri"],
    [404, 'Not Found', TelegramErrorKind.Unauthorized, "Bot tokeni noto'g'ri"],
    [400, 'Bad Request: chat not found', TelegramErrorKind.ChatNotFound, 'Guruh topilmadi'],
    [403, 'Forbidden: bot was kicked from the supergroup chat', TelegramErrorKind.BotRemoved, 'Bot guruhdan chiqarilgan'],
    [403, 'Forbidden: bot is not a member of the group chat', TelegramErrorKind.BotRemoved, 'Bot guruhdan chiqarilgan'],
    [403, "Forbidden: bot can't initiate conversation with a user", TelegramErrorKind.UserBlocked, '/start'],
    [403, 'Forbidden: bot was blocked by the user', TelegramErrorKind.UserBlocked, '/start'],
    [403, 'Forbidden: not enough rights to send text messages to the chat', TelegramErrorKind.Forbidden, 'huquqi'],
    [502, 'Bad Gateway', TelegramErrorKind.Server, 'vaqtincha'],
    [400, 'Bad Request: message is too long', TelegramErrorKind.MessageRejected, 'message is too long'],
    [400, 'Bad Request: message text is empty', TelegramErrorKind.MessageRejected, 'bu xabarni'],
    [400, 'Bad Request: TOPIC_CLOSED', TelegramErrorKind.BadRequest, 'TOPIC_CLOSED'],
  ])('%i «%s» → %s', (status, description, kind, text) => {
    const error = telegramError(status, { description });
    expect(error.kind).toBe(kind);
    expect(error.message).toContain(text);
    expect(error.details).toMatchObject({ status, description });
  });

  it('429 → kutish vaqti bilan, vaqtinchalik', () => {
    const error = telegramError(429, { description: 'Too Many Requests: retry after 17', parameters: { retry_after: 17 } });
    expect(error).toMatchObject({ kind: TelegramErrorKind.RateLimited, retryAfterSeconds: 17, temporary: true });
    expect(error.message).toBe('Telegram soʻrovlarni vaqtincha chekladi (17 soniya kutishni soʻradi)');
    // m4-rv-01: «N soniyadan keyin qayta yuboriladi» va'dasi yo'q — test xabar qayta yuborilmaydi, navbat esa siyraklashadi
    expect(error.message).not.toContain('qayta yuboriladi');
  });

  it('m4-rv-01: 5xx — «keyinroq qayta yuboriladi» va’dasisiz (test xabar qayta yuborilmaydi; navbatdagilar taqdirini ogohlantirish aytadi)', () => {
    expect(telegramError(502, { description: 'Bad Gateway' }).message).toBe('Telegram vaqtincha ishlamayapti (xato 502)');
  });

  it('guruh supergroup’ga aylangan → yangi chat ID', () => {
    const error = telegramError(400, { description: 'Bad Request: group chat was upgraded to a supergroup chat', parameters: { migrate_to_chat_id: -1001234567890 } });
    expect(error).toMatchObject({ kind: TelegramErrorKind.ChatMigrated, details: { migrateToChatId: '-1001234567890' } });
  });

  it('vaqtinchalik — faqat 429, 5xx va aloqa; qolganlari admin tuzatmaguncha qayta urinilmaydi', () => {
    expect(telegramError(500, null).temporary).toBe(true);
    expect(telegramError(401, null).temporary).toBe(false);
    expect(telegramError(403, { description: 'Forbidden: bot was kicked from the group chat' }).temporary).toBe(false);
    expect(telegramError(400, { description: 'Bad Request: chat not found' }).temporary).toBe(false);
  });
});
