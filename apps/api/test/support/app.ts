import type { INestApplication, Type } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { Redis } from 'ioredis';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { hashPassword } from '../../src/common/password.js';
import type { AdminRole } from '../../src/generated/prisma/enums.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { TelegramApi, type TelegramBotInfo, type TelegramChatMember, type TelegramSentMessage } from '../../src/telegram/telegram.api.js';
import { TelegramError, TelegramErrorKind, telegramError } from '../../src/telegram/telegram.errors.js';

/**
 * Telegram Bot API soxtasi (`TelegramApi` o'rniga): haqiqatan yubormaydi — xabarlarni yig'ib qo'yadi.
 * Token, guruh, holat va qayta urinish mantig'i (TelegramService, navbatlar) haqiqiy ishlaydi.
 */
export class FakeTelegram {
  readonly messages: { chatId: string; text: string; token: string }[] = [];
  /** Xabarsiz tekshiruvlar (getChatMember) — qaysi chat */
  readonly memberChecks: string[] = [];
  /** Keyingi shuncha yuborish «aloqa yo'q» (vaqtinchalik) xatosi bilan tugaydi */
  failNext = 0;
  /** Keyingi chaqiruvlar (getMe yoki sendMessage) shu xatolar bilan tugaydi — navbat bilan */
  readonly errors: TelegramError[] = [];
  /** Bu chatlardan bot chiqarilgan (har safar 403) */
  readonly kickedFrom = new Set<string>();
  /** Bunday chat yo'q yoki bot qo'shilmagan (har safar 400 chat not found) */
  readonly missingChats = new Set<string>();
  /** Bu tokenlar noto'g'ri (har safar 401) */
  readonly invalidTokens = new Set<string>();
  bot = { id: 7000001, username: 'nafis_test_bot', first_name: 'Nafis test' };
  private nextId = 1;

  getMe(token: string): Promise<TelegramBotInfo> {
    const error = this.errors.shift() ?? (this.invalidTokens.has(token) ? telegramError(401, { description: 'Unauthorized' }) : undefined);
    return error ? Promise.reject(error) : Promise.resolve(this.bot);
  }

  sendMessage(token: string, chatId: string, text: string): Promise<TelegramSentMessage> {
    if (this.failNext > 0) {
      this.failNext--;
      return Promise.reject(new TelegramError(TelegramErrorKind.Network, 'Telegram bilan aloqa yoʻq (test)'));
    }
    const error =
      this.errors.shift() ??
      (this.invalidTokens.has(token) ? telegramError(401, { description: 'Unauthorized' }) : undefined) ??
      (this.kickedFrom.has(chatId) ? telegramError(403, { description: 'Forbidden: bot was kicked from the supergroup chat' }) : undefined) ??
      (this.missingChats.has(chatId) ? telegramError(400, { description: 'Bad Request: chat not found' }) : undefined);
    if (error) return Promise.reject(error);
    this.messages.push({ chatId, text, token });
    const group = chatId.startsWith('-');
    return Promise.resolve({
      message_id: this.nextId++,
      chat: { id: Number(chatId), type: group ? 'supergroup' : 'private', ...(group ? { title: 'Test guruh' } : {}) },
    });
  }

  /** Bot guruhda kimligi (xabarsiz tekshiruv): chiqarilgan guruhda 403, yo'q guruhda 400 — xuddi yuborishdagidek */
  getChatMember(token: string, chatId: string, _userId: number): Promise<TelegramChatMember> {
    this.memberChecks.push(chatId);
    const error =
      this.errors.shift() ??
      (this.invalidTokens.has(token) ? telegramError(401, { description: 'Unauthorized' }) : undefined) ??
      (this.kickedFrom.has(chatId) ? telegramError(403, { description: 'Forbidden: bot was kicked from the supergroup chat' }) : undefined) ??
      (this.missingChats.has(chatId) ? telegramError(400, { description: 'Bad Request: chat not found' }) : undefined);
    return error ? Promise.reject(error) : Promise.resolve({ status: 'administrator' });
  }

  /** Navbat ishchisi xabarni yuborguncha kutadi */
  async waitFor(chatId: string, timeoutMs = 5_000, match?: (text: string) => boolean) {
    const started = Date.now();
    for (;;) {
      const message = this.messages.findLast((item) => item.chatId === chatId && (!match || match(item.text)));
      if (message) return message;
      if (Date.now() - started > timeoutMs) throw new Error(`Telegram xabari kelmadi (chat ${chatId})`);
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
}

export interface TestApp {
  app: INestApplication;
  prisma: PrismaService;
  telegram: FakeTelegram;
  server: Parameters<typeof request>[0];
}

/**
 * Haqiqiy AppModule (test bazasi va test Redis bilan). `controllers` — faqat test uchun qo'shimcha yo'llar;
 * `overrides` — servisni test varianti bilan almashtirish (masalan, yiqiladigan rasm ishlovi).
 */
export async function createTestApp(options: { controllers?: Type[]; overrides?: { provide: Type; useValue: unknown }[] } = {}): Promise<TestApp> {
  const telegram = new FakeTelegram();
  let builder = Test.createTestingModule({ imports: [AppModule], controllers: options.controllers ?? [] })
    .overrideProvider(TelegramApi)
    .useValue(telegram);
  for (const override of options.overrides ?? []) builder = builder.overrideProvider(override.provide).useValue(override.useValue);
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ logger: ['error'] });
  configureApp(app);
  await app.init();
  return { app, prisma: app.get(PrismaService), telegram, server: app.getHttpServer() };
}

let counter = 0;

export async function createAdmin(
  prisma: PrismaService,
  data: { role?: AdminRole; password?: string; telegramChatId?: string | null; login?: string } = {},
) {
  const login = data.login ?? `admin${Date.now().toString(36)}${++counter}`;
  const password = data.password ?? 'Parol-12345';
  const admin = await prisma.adminUser.create({
    data: {
      login,
      fullName: `Test ${login}`,
      role: data.role ?? 'ADMIN',
      telegramChatId: data.telegramChatId ?? null,
      passwordHash: await hashPassword(password),
    },
  });
  return { ...admin, password };
}

/** Kirgan holatdagi agent: cookie'ni o'zi saqlaydi va yuboradi. */
export async function loginAgent(server: TestApp['server'], login: string, password: string, remember = false) {
  const agent = request.agent(server);
  await agent.post('/admin/auth/login').send({ login, password, remember }).expect(200);
  return agent;
}

export const sessionCookie = (res: { headers: Record<string, unknown> }) =>
  ([res.headers['set-cookie']].flat() as string[]).find((cookie) => cookie?.startsWith('nafis_admin='));

/** IP bo'yicha cheklov hisoblagichlari: testlar hammasi bitta IP'dan keladi, shuning uchun har test oldidan tozalanadi */
export async function clearRateLimits(redis: Redis) {
  const keys = await redis.keys('ratelimit:*');
  if (keys.length) await redis.del(...keys);
}
