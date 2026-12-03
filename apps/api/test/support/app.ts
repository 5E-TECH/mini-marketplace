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
import { TelegramService } from '../../src/telegram/telegram.service.js';

/** Telegram'ga haqiqatan yubormaydi — xabarlarni yig'ib qo'yadi. */
export class FakeTelegram {
  readonly isConfigured = true;
  readonly messages: { chatId: string; text: string }[] = [];
  /** Keyingi shuncha yuborish «Telegram ishlamayapti» xatosi bilan tugaydi */
  failNext = 0;

  sendMessage(chatId: string, text: string): Promise<void> {
    if (this.failNext > 0) {
      this.failNext--;
      return Promise.reject(new Error('Telegram vaqtincha ishlamayapti (test)'));
    }
    this.messages.push({ chatId, text });
    return Promise.resolve();
  }

  /** Navbat ishchisi xabarni yuborguncha kutadi */
  async waitFor(chatId: string, timeoutMs = 5_000) {
    const started = Date.now();
    for (;;) {
      const message = this.messages.findLast((item) => item.chatId === chatId);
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

/** Haqiqiy AppModule (test bazasi va test Redis bilan). `controllers` — faqat test uchun qo'shimcha yo'llar. */
export async function createTestApp(options: { controllers?: Type[] } = {}): Promise<TestApp> {
  const telegram = new FakeTelegram();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule], controllers: options.controllers ?? [] })
    .overrideProvider(TelegramService)
    .useValue(telegram)
    .compile();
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
