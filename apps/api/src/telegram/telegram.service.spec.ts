import type { ConfigService } from '@nestjs/config';
import { vi } from 'vitest';
import { SecretBox } from '../common/secret-box.js';
import type { Env } from '../config/env.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { TelegramApi, TelegramChatMember, TelegramSentMessage } from './telegram.api.js';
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
  const getMe = vi.fn(() => Promise.resolve({ id: 42, username: 'tarvuz_market_bot' }));
  const getChatMember = vi.fn((_token: string, _chatId: string, _userId: number): Promise<TelegramChatMember> => Promise.resolve({ status: 'administrator' }));
  const api = { sendMessage, getMe, getChatMember } as unknown as TelegramApi;
  const env: Record<string, string | undefined> = { AUTH_SECRET, TELEGRAM_BOT_TOKEN: options.envToken };
  const config = { get: (key: string) => env[key] } as unknown as ConfigService<Env, true>;
  const service = new TelegramService(api, prisma, config);
  const status = () => store.get(TELEGRAM_STATUS_SETTING) as TelegramStatus | undefined;
  return { service, sendMessage, getChatMember, store, status };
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

  it('eski versiya saqlagan xato matni (oddiy apostrof) — holatda ʻ / ʼ bilan; Telegramʼning inglizcha matni oʻzgarmaydi', async () => {
    const { service, store } = setup({ settings: { chatId: GROUP }, envToken: ENV_TOKEN });
    const failing = { state: 'FAILING', errorKind: TelegramErrorKind.BotRemoved, failingSince: '2026-12-10T09:00:00.000Z' };
    store.set(TELEGRAM_STATUS_SETTING, { ...failing, errorMessage: "Bot guruhdan chiqarilgan. Botni guruhga qayta qo'shing" });
    expect(await service.status()).toMatchObject({ ...failing, errorMessage: 'Bot guruhdan chiqarilgan. Botni guruhga qayta qoʻshing' });
    store.set(TELEGRAM_STATUS_SETTING, { ...failing, errorMessage: "Telegram xabarni qabul qilmadi: Bad Request: can't parse entities" });
    expect((await service.status()).errorMessage).toBe("Telegram xabarni qabul qilmadi: Bad Request: can't parse entities");
    expect((await setup().service.status()).errorMessage).toBeNull();
  });

  it('guruh supergroup’ga aylangan — yangi ID saqlanadi va xabar o‘sha yerga ketadi', async () => {
    const { service, sendMessage, store, status } = setup({ settings: { chatId: '-111222333' }, envToken: ENV_TOKEN });
    sendMessage.mockRejectedValueOnce(telegramError(400, { description: 'Bad Request: group chat was upgraded to a supergroup chat', parameters: { migrate_to_chat_id: -1009998887776 } }));
    await service.sendToGroup('salom');
    expect(sendMessage).toHaveBeenLastCalledWith(ENV_TOKEN, '-1009998887776', 'salom');
    expect(store.get(TELEGRAM_SETTING)).toMatchObject({ chatId: '-1009998887776' });
    expect(status()!.state).toBe('OK');
  });

  it('xatodan keyin ishlay boshlasa — tiklanish tinglovchilari oldingi holat (qaysi xato, qachondan) bilan chaqiriladi (bir marta)', async () => {
    const { service, sendMessage } = setup({ settings: { chatId: GROUP }, envToken: ENV_TOKEN });
    const listener = vi.fn((_before: TelegramStatus) => Promise.resolve());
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
    const previous = listener.mock.calls[0]![0];
    expect(previous).toMatchObject({ state: 'FAILING', errorKind: TelegramErrorKind.Network });
    expect(Date.parse(previous.failingSince!)).toBeGreaterThanOrEqual(before - 1);
  });

  it('m4-rv-01: token yoki guruh tuzatilib holat «nomaʼlum» ga qaytgan boʻlsa ham — birinchi muvaffaqiyatda yiqilganlar qayta yuboriladi', async () => {
    const { service, sendMessage } = setup({ settings: { chatId: GROUP }, envToken: ENV_TOKEN });
    const listener = vi.fn((_before: TelegramStatus) => Promise.resolve());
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

  it('Telegram aynan shu xabarni rad etdi (juda uzun) — umumiy holat o‘zgarmaydi: guruh ishlayapti, «xabarlar yuborilmayapti» chiqmaydi', async () => {
    const { service, sendMessage, status } = setup({ settings: { chatId: GROUP }, envToken: ENV_TOKEN });
    await service.sendToGroup('birinchi');
    sendMessage.mockRejectedValueOnce(telegramError(400, { description: 'Bad Request: message is too long' }));
    const error = (await service.sendToGroup('x'.repeat(5000)).catch((e: unknown) => e)) as TelegramError;
    expect(error.kind).toBe(TelegramErrorKind.MessageRejected);
    expect(status()!.state).toBe('OK');
  });
});

describe('TelegramService.checkGroup — xabar yubormasdan tekshiruv (m4-rv-01: yetmagan xabar qolmagan bo‘lsa ham ogohlantirish o‘zi yo‘qoladi)', () => {
  async function failed(setupResult: ReturnType<typeof setup>, error: TelegramError) {
    setupResult.sendMessage.mockRejectedValueOnce(error);
    await setupResult.service.sendToGroup('x').catch(() => undefined);
  }

  it('bot guruhga qaytarilgan — holat OK, tiklanish tinglovchilari chaqiriladi; «oxirgi xabar yetib bordi» vaqti o‘zgarmaydi (xabar ketmadi)', async () => {
    const context = setup({ settings: { chatId: GROUP }, envToken: ENV_TOKEN });
    await context.service.sendToGroup('birinchi');
    const delivered = context.status()!.lastSuccessAt;
    await failed(context, telegramError(403, { description: 'Forbidden: bot was kicked from the supergroup chat' }));
    const listener = vi.fn((_before: TelegramStatus) => Promise.resolve());
    context.service.onRecovered(listener);
    await new Promise((resolve) => setTimeout(resolve, 5));

    await context.service.checkGroup();
    expect(context.getChatMember).toHaveBeenCalledWith(ENV_TOKEN, GROUP, 42);
    expect(context.status()).toMatchObject({ state: 'OK', errorKind: null, lastSuccessAt: delivered });
    expect(listener).toHaveBeenCalledWith(expect.objectContaining({ errorKind: TelegramErrorKind.BotRemoved }));
    expect(context.sendMessage).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['chiqarilgan (left)', { status: 'left' } as TelegramChatMember, TelegramErrorKind.BotRemoved],
    ['yozish huquqi yo‘q', { status: 'restricted', is_member: true, can_send_messages: false } as TelegramChatMember, TelegramErrorKind.Forbidden],
  ])('bot guruhda %s — holat FAILING o‘sha sabab bilan (yuborishdagi matn)', async (_name, member, kind) => {
    const context = setup({ settings: { chatId: GROUP }, envToken: ENV_TOKEN });
    context.getChatMember.mockResolvedValueOnce(member);
    const error = (await context.service.checkGroup().catch((e: unknown) => e)) as TelegramError;
    expect(error.kind).toBe(kind);
    expect(context.status()).toMatchObject({ state: 'FAILING', errorKind: kind, errorMessage: error.message });
  });

  it('Telegram rad etdi (bot chiqarilgan) — FAILING; guruh supergroup’ga aylangan — yangi ID saqlanadi va tekshiriladi', async () => {
    const kicked = setup({ settings: { chatId: GROUP }, envToken: ENV_TOKEN });
    kicked.getChatMember.mockRejectedValueOnce(telegramError(403, { description: 'Forbidden: bot was kicked from the supergroup chat' }));
    await expect(kicked.service.checkGroup()).rejects.toMatchObject({ kind: TelegramErrorKind.BotRemoved });
    expect(kicked.status()).toMatchObject({ state: 'FAILING', errorKind: TelegramErrorKind.BotRemoved });

    const migrated = setup({ settings: { chatId: '-111222333' }, envToken: ENV_TOKEN });
    migrated.getChatMember.mockRejectedValueOnce(
      telegramError(400, { description: 'Bad Request: group chat was upgraded to a supergroup chat', parameters: { migrate_to_chat_id: -1009998887776 } }),
    );
    await migrated.service.checkGroup();
    expect(migrated.getChatMember).toHaveBeenLastCalledWith(ENV_TOKEN, '-1009998887776', 42);
    expect(migrated.store.get(TELEGRAM_SETTING)).toMatchObject({ chatId: '-1009998887776' });
    expect(migrated.status()!.state).toBe('OK');
  });
});
