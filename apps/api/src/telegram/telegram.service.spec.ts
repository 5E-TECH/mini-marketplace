import type { ConfigService } from '@nestjs/config';
import { vi } from 'vitest';
import { SecretBox } from '../common/secret-box.js';
import type { Env } from '../config/env.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { TelegramApi, TelegramSentMessage } from './telegram.api.js';
import { TelegramError, TelegramErrorKind, telegramError } from './telegram.errors.js';
import { TELEGRAM_SETTING, TELEGRAM_STATUS_SETTING, TelegramService, type TelegramStatus } from './telegram.service.js';

const AUTH_SECRET = 'unit-test-secret-at-least-32-characters!!';
const SETTINGS_TOKEN = '111111:AAsettingsTokenForUnitTests_aaaaaaaaaaaa';
const ENV_TOKEN = '222222:AAenvTokenForUnitTests_bbbbbbbbbbbbbbbbbbb';
const GROUP = '-1001111111111';

const sent = (chatId: string): TelegramSentMessage => ({ message_id: 1, chat: { id: Number(chatId), type: 'supergroup', title: 'Nafis' } });

function setup(options: { settings?: Record<string, unknown>; envToken?: string } = {}) {
  const store = new Map<string, unknown>(options.settings ? [[TELEGRAM_SETTING, options.settings]] : []);
  const prisma = {
    setting: {
      findUnique: vi.fn(({ where }: { where: { key: string } }) => Promise.resolve(store.has(where.key) ? { key: where.key, value: store.get(where.key) } : null)),
      upsert: vi.fn(({ where, create, update }: { where: { key: string }; create: { value: unknown }; update: { value: unknown } }) => {
        store.set(where.key, store.has(where.key) ? update.value : create.value);
        return Promise.resolve({});
      }),
    },
    // patchSettings: INSERT … ON CONFLICT DO UPDATE SET value = value || EXCLUDED.value
    $executeRaw: vi.fn((_sql: TemplateStringsArray, key: string, json: string) => {
      store.set(key, { ...(store.get(key) as object | undefined), ...(JSON.parse(json) as object) });
      return Promise.resolve(1);
    }),
  } as unknown as PrismaService;
  const sendMessage = vi.fn((_token: string, chatId: string, _text: string) => Promise.resolve(sent(chatId)));
  const api = { sendMessage, getMe: vi.fn() } as unknown as TelegramApi;
  const env: Record<string, string | undefined> = { AUTH_SECRET, TELEGRAM_BOT_TOKEN: options.envToken };
  const config = { get: (key: string) => env[key] } as unknown as ConfigService<Env, true>;
  const service = new TelegramService(api, prisma, config);
  const status = () => store.get(TELEGRAM_STATUS_SETTING) as TelegramStatus | undefined;
  return { service, sendMessage, store, status };
}

const sealed = (token: string, secret = AUTH_SECRET) => new SecretBox(secret).seal(token);

describe('TelegramService: token qayerdan', () => {
  it('sozlamalardagi token muhitdagidan ustun; tashqariga faqat oxirgi 4 belgi', async () => {
    const { service, sendMessage } = setup({ settings: { botTokenEnc: sealed(SETTINGS_TOKEN), chatId: GROUP }, envToken: ENV_TOKEN });
    expect(await service.settings()).toMatchObject({ tokenSource: 'settings', tokenHint: `…${SETTINGS_TOKEN.slice(-4)}`, tokenUnreadable: false });
    await service.sendToGroup('salom');
    expect(sendMessage).toHaveBeenCalledWith(SETTINGS_TOKEN, GROUP, 'salom');
  });

  it('sozlamalarda yo‘q — muhitdagi (zaxira)', async () => {
    const { service, sendMessage } = setup({ settings: { chatId: GROUP }, envToken: ENV_TOKEN });
    expect((await service.settings()).tokenSource).toBe('env');
    await service.sendMessage('12345', 'kod');
    expect(sendMessage).toHaveBeenCalledWith(ENV_TOKEN, '12345', 'kod');
  });

  it('AUTH_SECRET almashtirilgan — token o‘qilmaydi, tushunarli xato', async () => {
    const { service } = setup({ settings: { botTokenEnc: sealed(SETTINGS_TOKEN, `${AUTH_SECRET}-eski`), chatId: GROUP } });
    expect(await service.settings()).toMatchObject({ tokenSource: null, tokenUnreadable: true });
    const error = (await service.sendToGroup('x').catch((e: unknown) => e)) as TelegramError;
    expect(error.kind).toBe(TelegramErrorKind.NotConfigured);
    expect(error.message).toContain('qayta kiriting');
  });

  it('standart: bildirishnomalar yoqilgan, guruh yo‘q', async () => {
    expect(await setup().service.settings()).toMatchObject({ notifyNewOrder: true, notifyLowStock: true, chatId: null, tokenSource: null });
  });
});

describe('TelegramService: guruhga yuborish va holat', () => {
  it('guruh yo‘q — «ulanmagan» (holat xato deb yozilmaydi)', async () => {
    const { service, status } = setup({ envToken: ENV_TOKEN });
    expect(((await service.sendToGroup('x').catch((e: unknown) => e)) as TelegramError).kind).toBe(TelegramErrorKind.NotConfigured);
    expect(status()).toBeUndefined();
  });

  it('bot chiqarilgan → FAILING, sabab bilan; birinchi xato vaqti saqlanadi', async () => {
    const { service, sendMessage, status } = setup({ settings: { chatId: GROUP }, envToken: ENV_TOKEN });
    sendMessage.mockRejectedValue(telegramError(403, { description: 'Forbidden: bot was kicked from the supergroup chat' }));
    await service.sendToGroup('x').catch(() => undefined);
    const first = status()!;
    expect(first).toMatchObject({ state: 'FAILING', errorKind: TelegramErrorKind.BotRemoved });
    await new Promise((resolve) => setTimeout(resolve, 5));
    await service.sendToGroup('x').catch(() => undefined);
    expect(status()!.failingSince).toBe(first.failingSince);
    expect(status()!.lastFailureAt).not.toBe(first.lastFailureAt);
  });

  it('guruh supergroup’ga aylangan — yangi ID saqlanadi va xabar o‘sha yerga ketadi', async () => {
    const { service, sendMessage, store, status } = setup({ settings: { chatId: '-111222333' }, envToken: ENV_TOKEN });
    sendMessage.mockRejectedValueOnce(telegramError(400, { description: 'Bad Request: group chat was upgraded to a supergroup chat', parameters: { migrate_to_chat_id: -1009998887776 } }));
    await service.sendToGroup('salom');
    expect(sendMessage).toHaveBeenLastCalledWith(ENV_TOKEN, '-1009998887776', 'salom');
    expect(store.get(TELEGRAM_SETTING)).toMatchObject({ chatId: '-1009998887776' });
    expect(status()!.state).toBe('OK');
  });

  it('xatodan keyin ishlay boshlasa — tiklanish tinglovchilari xato boshlangan vaqt bilan chaqiriladi (bir marta)', async () => {
    const { service, sendMessage } = setup({ settings: { chatId: GROUP }, envToken: ENV_TOKEN });
    const listener = vi.fn((_since: Date) => Promise.resolve());
    service.onRecovered(listener);
    await service.sendToGroup('birinchi');
    listener.mockClear();
    await service.sendToGroup('ok');
    expect(listener).not.toHaveBeenCalled();

    sendMessage.mockRejectedValueOnce(new TelegramError(TelegramErrorKind.Network, "aloqa yo'q"));
    const before = Date.now();
    await service.sendToGroup('x').catch(() => undefined);
    await service.sendToGroup('qaytdi');
    await service.sendToGroup('yana');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener.mock.calls[0]![0].getTime()).toBeGreaterThanOrEqual(before - 1);
  });

  it('m4-rv-01: token yoki guruh tuzatilib holat «nomaʼlum» ga qaytgan boʻlsa ham — birinchi muvaffaqiyatda yiqilganlar qayta yuboriladi', async () => {
    const { service, sendMessage } = setup({ settings: { chatId: GROUP }, envToken: ENV_TOKEN });
    const listener = vi.fn((_since: Date) => Promise.resolve());
    service.onRecovered(listener);
    sendMessage.mockRejectedValueOnce(telegramError(401, { description: 'Unauthorized' }));
    await service.sendToGroup('x').catch(() => undefined);
    // Sozlamalarda yangi token kiritildi — eski xato endi tegishli emas
    await service.resetStatus();
    await service.sendToGroup('test');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('m4-rv-01: 429 — Telegram soʻragan kutish vaqti holatda saqlanadi (tiklanish tekshiruvi undan oldin soʻramaydi)', async () => {
    const { service, sendMessage, status } = setup({ settings: { chatId: GROUP }, envToken: ENV_TOKEN });
    sendMessage.mockRejectedValueOnce(telegramError(429, { parameters: { retry_after: 42 } }));
    await service.sendToGroup('x').catch(() => undefined);
    expect(status()).toMatchObject({ state: 'FAILING', errorKind: TelegramErrorKind.RateLimited, retryAfterSeconds: 42 });
    sendMessage.mockRejectedValueOnce(new TelegramError(TelegramErrorKind.Network, "aloqa yo'q"));
    await service.sendToGroup('x').catch(() => undefined);
    expect(status()).toMatchObject({ errorKind: TelegramErrorKind.Network, retryAfterSeconds: null });
  });
});
