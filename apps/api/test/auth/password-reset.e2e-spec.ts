import { Redis } from 'ioredis';
import request from 'supertest';
import { resetCodeKey, resetCooldownKey } from '../../src/auth/password-reset.service.js';
import { truncateAllTables } from '../../src/prisma/seed/seed.js';
import { clearRateLimits, createAdmin, createTestApp, loginAgent, type TestApp } from '../support/app.js';

/** BE-03: parolni Telegram kodi bilan tiklash (3 qadam). */
let t: TestApp;
let redis: Redis;
let chat = 100_000_000;

beforeAll(async () => {
  t = await createTestApp();
  await truncateAllTables(t.prisma);
  redis = new Redis(process.env.REDIS_URL!);
});

beforeEach(async () => {
  await clearRateLimits(redis);
});

afterAll(async () => {
  await redis?.quit();
  await t?.app.close();
});

const post = (path: string, body: Record<string, unknown>) => request(t.server).post(`/admin/auth/password-reset/${path}`).send(body);
const codeFrom = (text: string) => /(\d{6})/.exec(text)?.[1] ?? '';

async function adminWithTelegram() {
  const chatId = String(++chat);
  const admin = await createAdmin(t.prisma, { telegramChatId: chatId });
  return { ...admin, chatId };
}

/** Kod so'rab, Telegram'ga kelgan kodni qaytaradi */
async function requestCode(login: string, chatId: string) {
  await post('request', { login }).expect(200);
  const message = await t.telegram.waitFor(chatId);
  return codeFrom(message.text);
}

describe('TC5: kod Telegram\'ga keladi, yangi parol o‘rnatiladi', () => {
  it('6 xonali kod → tasdiqlash → yangi parol: eski parol ishlamaydi, eski sessiyalar yopiladi', async () => {
    const admin = await adminWithTelegram();
    const oldSession = await loginAgent(t.server, admin.login, admin.password);

    const res = await post('request', { login: admin.login }).expect(200);
    expect(res.body).toMatchObject({ codeTtlSeconds: 600, resendAfterSeconds: 45 });

    const message = await t.telegram.waitFor(admin.chatId);
    expect(message.text).toMatch(/^Tarvuz market admin: parolni tiklash kodi — \d{6}\n/);
    const code = codeFrom(message.text);
    expect(code).toMatch(/^\d{6}$/);

    const verified = await post('verify', { login: admin.login, code }).expect(200);
    expect(verified.body).toMatchObject({ expiresInSeconds: 600 });
    expect(verified.body.resetToken).toEqual(expect.any(String));

    const confirmed = await post('confirm', { resetToken: verified.body.resetToken, newPassword: 'Yangi-parol-77' }).expect(200);
    expect(confirmed.body).toMatchObject({ closedSessions: 1 });

    await oldSession.get('/admin/auth/me').expect(401);
    await request(t.server).post('/admin/auth/login').send({ login: admin.login, password: admin.password }).expect(401);
    await request(t.server).post('/admin/auth/login').send({ login: admin.login, password: 'Yangi-parol-77' }).expect(200);
  });

  it('kod logga va navbat yozuviga tushmaydi (Redis\'da faqat imzosi)', async () => {
    const admin = await adminWithTelegram();
    const code = await requestCode(admin.login, admin.chatId);
    const stored = await redis.hgetall(resetCodeKey(admin.login));
    expect(stored.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(stored)).not.toContain(code);
    const leftovers = await redis.keys('bull:telegram:*');
    for (const key of leftovers.filter((name) => /bull:telegram:\d+$/.test(name))) {
      expect(JSON.stringify(await redis.hgetall(key))).not.toContain(code);
    }
  });

  it('yangi parol talablarga javob bermasa → 400, token kuymaydi', async () => {
    const admin = await adminWithTelegram();
    const code = await requestCode(admin.login, admin.chatId);
    const { body } = await post('verify', { login: admin.login, code }).expect(200);

    const short = await post('confirm', { resetToken: body.resetToken, newPassword: 'Abc1234' }).expect(400);
    expect(short.body.fields).toEqual([{ field: 'newPassword', message: "Kamida 8 belgi bo'lishi kerak" }]);
    const noDigit = await post('confirm', { resetToken: body.resetToken, newPassword: 'Faqatharflar' }).expect(400);
    expect(noDigit.body.fields).toEqual([{ field: 'newPassword', message: "Kamida bitta raqam bo'lishi kerak" }]);
    const same = await post('confirm', { resetToken: body.resetToken, newPassword: admin.password }).expect(400);
    expect(same.body.fields).toEqual([{ field: 'newPassword', message: 'Yangi parol eskisidan farq qilishi kerak' }]);

    await post('confirm', { resetToken: body.resetToken, newPassword: 'Yangi-parol-78' }).expect(200);
  });

  it('«boshqa qurilmalardan chiqarish» o‘chirilsa — sessiyalar qoladi', async () => {
    const admin = await adminWithTelegram();
    const session = await loginAgent(t.server, admin.login, admin.password);
    const code = await requestCode(admin.login, admin.chatId);
    const { body } = await post('verify', { login: admin.login, code }).expect(200);
    await post('confirm', { resetToken: body.resetToken, newPassword: 'Yangi-parol-79', logoutOtherDevices: false }).expect(200);
    await session.get('/admin/auth/me').expect(200);
  });

  it('tiklangach login bloki ham olib tashlanadi', async () => {
    const admin = await adminWithTelegram();
    for (let attempt = 1; attempt <= 5; attempt++) {
      await request(t.server).post('/admin/auth/login').send({ login: admin.login, password: 'xato' });
    }
    const code = await requestCode(admin.login, admin.chatId);
    const { body } = await post('verify', { login: admin.login, code }).expect(200);
    await post('confirm', { resetToken: body.resetToken, newPassword: 'Yangi-parol-80' }).expect(200);
    await request(t.server).post('/admin/auth/login').send({ login: admin.login, password: 'Yangi-parol-80' }).expect(200);
  });
});

describe('TC6: noto‘g‘ri, muddati o‘tgan yoki ishlatilgan kod', () => {
  it('noto‘g‘ri kod → 400 va qolgan urinishlar; 5-dan keyin to‘g‘ri kod ham ishlamaydi', async () => {
    const admin = await adminWithTelegram();
    const code = await requestCode(admin.login, admin.chatId);
    const wrong = code === '000000' ? '111111' : '000000';

    for (let attempt = 1; attempt <= 4; attempt++) {
      const res = await post('verify', { login: admin.login, code: wrong }).expect(400);
      expect(res.body).toMatchObject({ code: 'INVALID_RESET_CODE', details: { remainingAttempts: 5 - attempt } });
      expect(res.body.message).toBe(`Kod noto'g'ri. Yana ${5 - attempt} ta urinish qoldi`);
    }
    const last = await post('verify', { login: admin.login, code: wrong }).expect(400);
    expect(last.body.message).toContain('Urinishlar tugadi');
    await post('verify', { login: admin.login, code }).expect(400);
  });

  it('muddati o‘tgan kod → 400', async () => {
    const admin = await adminWithTelegram();
    const code = await requestCode(admin.login, admin.chatId);
    await redis.pexpire(resetCodeKey(admin.login), 1);
    await new Promise((resolve) => setTimeout(resolve, 20));
    const res = await post('verify', { login: admin.login, code }).expect(400);
    expect(res.body.message).toBe("Kod muddati o'tgan yoki so'ralmagan. Yangi kod so'rang");
  });

  it('kodni ikkinchi marta ishlatish → rad; tiklash tokenini ikkinchi marta ishlatish → rad', async () => {
    const admin = await adminWithTelegram();
    const code = await requestCode(admin.login, admin.chatId);
    const { body } = await post('verify', { login: admin.login, code }).expect(200);
    await post('verify', { login: admin.login, code }).expect(400);

    await post('confirm', { resetToken: body.resetToken, newPassword: 'Yangi-parol-81' }).expect(200);
    const again = await post('confirm', { resetToken: body.resetToken, newPassword: 'Yangi-parol-82' }).expect(400);
    expect(again.body.code).toBe('INVALID_RESET_TOKEN');
  });

  it('yangi kod so‘ralsa eskisi ishlamaydi', async () => {
    const admin = await adminWithTelegram();
    const first = await requestCode(admin.login, admin.chatId);
    await redis.del(resetCooldownKey(admin.login)); // 45 soniya o'tdi
    t.telegram.messages.length = 0;
    const second = await requestCode(admin.login, admin.chatId);
    if (first !== second) await post('verify', { login: admin.login, code: first }).expect(400);
    await post('verify', { login: admin.login, code: second }).expect(200);
  });
});

describe('TC7: 45 soniyadan oldin qayta so‘rash', () => {
  it('→ 429 va qolgan vaqt', async () => {
    const admin = await adminWithTelegram();
    await post('request', { login: admin.login }).expect(200);
    const res = await post('request', { login: admin.login }).expect(429);
    expect(res.body.code).toBe('RESET_COOLDOWN');
    expect(res.body.details.retryAfterSeconds).toBeGreaterThan(40);
    expect(res.body.details.retryAfterSeconds).toBeLessThanOrEqual(45);
    expect(res.body.message).toMatch(/^Kodni qayta so'rash uchun \d+ soniya kuting$/);
    expect(Number(res.headers['retry-after'])).toBe(res.body.details.retryAfterSeconds);
  });
});

describe('C: login borligi oshkor bo‘lmaydi', () => {
  it('mavjud bo‘lmagan login: javob, kutish va urinishlar soni bir xil', async () => {
    const admin = await adminWithTelegram();
    const existing = await post('request', { login: admin.login }).expect(200);
    const unknown = await post('request', { login: 'bunday-admin-yoq' }).expect(200);
    expect(unknown.body).toEqual(existing.body);

    await post('request', { login: 'bunday-admin-yoq' }).expect(429);
    const wrong = await post('verify', { login: 'bunday-admin-yoq', code: '123456' }).expect(400);
    expect(wrong.body.details).toEqual({ remainingAttempts: 4 });
    expect(wrong.body.message).toBe("Kod noto'g'ri. Yana 4 ta urinish qoldi");
  });

  it('C: Telegram ulanmagan admin → xuddi shu tushunarli javob (Administratorga murojaat), xabar yuborilmaydi', async () => {
    const admin = await createAdmin(t.prisma, { telegramChatId: null });
    const before = t.telegram.messages.length;
    const res = await post('request', { login: admin.login }).expect(200);
    expect(res.body.message).toContain("Telegram bog'lanmagan bo'lsa, Administratorga murojaat qiling");
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(t.telegram.messages.length).toBe(before);
  });

  it('noto‘g‘ri formatdagi kod → 400 maydon xatosi', async () => {
    const res = await post('verify', { login: 'kimdir', code: '12ab' }).expect(400);
    expect(res.body.fields).toEqual([{ field: 'code', message: 'Kod 6 ta raqamdan iborat' }]);
  });
});
