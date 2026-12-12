import { Redis } from 'ioredis';
import request from 'supertest';
import { loginLockKey } from '../../src/auth/auth-throttle.service.js';
import { truncateAllTables } from '../../src/prisma/seed/seed.js';
import { clearRateLimits, createAdmin, createTestApp, loginAgent, sessionCookie, type TestApp } from '../support/app.js';

/** BE-03: kirish, sessiya, blok, chiqish va CSRF. */
let t: TestApp;
let redis: Redis;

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

const login = (body: Record<string, unknown>) => request(t.server).post('/admin/auth/login').send(body);

describe('TC1: to‘g‘ri login va parol', () => {
  it('200, sessiya ochiladi (HttpOnly cookie), bazada parol hash va token hash', async () => {
    const admin = await createAdmin(t.prisma);
    const res = await login({ login: admin.login, password: admin.password }).expect(200);

    expect(res.body).toMatchObject({ admin: { id: admin.id, login: admin.login, role: 'ADMIN' }, session: { remember: false } });
    expect(res.body.admin).not.toHaveProperty('passwordHash');

    const cookie = sessionCookie(res)!;
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
    expect(cookie).toMatch(/Path=\/admin/);
    expect(cookie).not.toMatch(/Max-Age|Expires/i); // «Eslab qolish»siz — brauzer yopilsa o'chadi

    const token = decodeURIComponent(cookie.split(';')[0].split('=')[1]);
    const stored = await t.prisma.adminUser.findUniqueOrThrow({ where: { id: admin.id } });
    expect(stored.passwordHash).toMatch(/^\$argon2id\$/);
    expect(stored.passwordHash).not.toContain(admin.password);
    const sessions = await t.prisma.adminSession.findMany({ where: { adminId: admin.id } });
    expect(sessions).toHaveLength(1);
    expect(sessions[0].tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(sessions[0].tokenHash).not.toBe(token);

    const me = await request(t.server).get('/admin/auth/me').set('Cookie', cookie.split(';')[0]).expect(200);
    expect(me.body.admin).toMatchObject({ login: admin.login, role: 'ADMIN' });
  });

  it('login katta harf va bo‘sh joy bilan ham ishlaydi', async () => {
    const admin = await createAdmin(t.prisma);
    await login({ login: `  ${admin.login.toUpperCase()} `, password: admin.password }).expect(200);
  });

  it('«Eslab qolish» → doimiy cookie (30 kun), sessiya uzoqroq', async () => {
    const admin = await createAdmin(t.prisma);
    const res = await login({ login: admin.login, password: admin.password, remember: true }).expect(200);
    expect(sessionCookie(res)).toMatch(/Max-Age=2592000/);
    const session = await t.prisma.adminSession.findFirstOrThrow({ where: { adminId: admin.id } });
    expect(session.remember).toBe(true);
    expect(session.absoluteExpiresAt.getTime() - session.createdAt.getTime()).toBe(30 * 86_400_000);
  });
});

describe('TC2: noto‘g‘ri parol', () => {
  it('401, xabar login borligini oshkor qilmaydi (mavjud va mavjud bo‘lmagan login uchun bir xil)', async () => {
    const admin = await createAdmin(t.prisma);
    const wrongPassword = await login({ login: admin.login, password: 'Noto-gri-1' }).expect(401);
    const unknownLogin = await login({ login: 'bunday-login-yoq', password: 'Noto-gri-1' }).expect(401);

    const pick = ({ statusCode, code, message, details }: Record<string, unknown>) => ({ statusCode, code, message, details });
    expect(pick(wrongPassword.body)).toEqual({
      statusCode: 401,
      code: 'INVALID_CREDENTIALS',
      message: "Login yoki parol noto'g'ri",
      details: { remainingAttempts: 4 },
    });
    expect(pick(unknownLogin.body)).toEqual(pick(wrongPassword.body));
    expect(sessionCookie(wrongPassword)).toBeUndefined();
  });

  it('QA a1-02: bloklangan (isActive=false) admin kira olmaydi: xato parolda — umumiy xabar; to‘g‘ri parolda — «Hisobingiz bloklangan», urinish sanalmaydi', async () => {
    const admin = await createAdmin(t.prisma);
    await t.prisma.adminUser.update({ where: { id: admin.id }, data: { isActive: false } });
    // Parolsiz blok holati oshkor bo'lmaydi: xato parol — mavjud bo'lmagan login bilan bir xil javob
    const wrong = await login({ login: admin.login, password: 'Noto-gri-1' }).expect(401);
    expect(wrong.body).toMatchObject({ code: 'INVALID_CREDENTIALS', message: "Login yoki parol noto'g'ri", details: { remainingAttempts: 4 } });

    // To'g'ri parol 5 marta ham — blokka olib kelmaydi, sessiya ochilmaydi
    for (let attempt = 1; attempt <= 5; attempt++) {
      const res = await login({ login: admin.login, password: admin.password }).expect(403);
      expect(res.body).toMatchObject({ code: 'ACCOUNT_BLOCKED', message: 'Hisobingiz bloklangan — Administratorga murojaat qiling' });
      expect(sessionCookie(res)).toBeUndefined();
    }
    expect(await t.prisma.adminSession.count({ where: { adminId: admin.id } })).toBe(0);
    expect((await login({ login: admin.login, password: 'Noto-gri-1' }).expect(401)).body.details.remainingAttempts).toBe(3);
    // Jurnalda — muvaffaqiyatsiz kirish, sababi bilan
    const failed = await t.prisma.auditLog.findMany({ where: { action: 'auth.login_failed', entityLabel: admin.login }, orderBy: { id: 'asc' } });
    expect(failed.map((log) => (log.changes as { reason: string }).reason)).toEqual([
      "Admin bloklangan yoki o'chirilgan",
      ...Array<string>(5).fill("Bloklangan admin: parol to'g'ri"),
      "Admin bloklangan yoki o'chirilgan",
    ]);
  });

  it('o‘chirilgan admin to‘g‘ri parol bilan ham — mavjud bo‘lmagan login kabi (401, sanaladi)', async () => {
    const admin = await createAdmin(t.prisma);
    await t.prisma.adminUser.update({ where: { id: admin.id }, data: { isActive: false, deletedAt: new Date() } });
    const res = await login({ login: admin.login, password: admin.password }).expect(401);
    expect(res.body).toMatchObject({ code: 'INVALID_CREDENTIALS', details: { remainingAttempts: 4 } });
  });

  it('C: 1000 belgili parol → server osilib qolmaydi, aniq 400', async () => {
    const started = Date.now();
    const res = await login({ login: 'kimdir', password: 'a'.repeat(1000) }).expect(400);
    expect(res.body.fields).toEqual([{ field: 'password', message: 'Parol juda uzun' }]);
    expect(Date.now() - started).toBeLessThan(1_000);
  });

  it('bo‘sh maydonlar → 400, qaysi maydon ekani bilan', async () => {
    const res = await login({ login: '', password: '' }).expect(400);
    expect(res.body.fields.map((field: { field: string }) => field.field).sort()).toEqual(['login', 'password']);
  });
});

describe('TC3: 5 ta noto‘g‘ri urinish → 15 daqiqa blok', () => {
  it('5-urinishda blok va qolgan vaqt; 6-urinish to‘g‘ri parol bilan ham rad; 15 daqiqadan keyin kiradi', async () => {
    const admin = await createAdmin(t.prisma);
    for (let attempt = 1; attempt <= 4; attempt++) {
      const res = await login({ login: admin.login, password: 'Noto-gri-1' }).expect(401);
      expect(res.body.details.remainingAttempts).toBe(5 - attempt);
    }
    const fifth = await login({ login: admin.login, password: 'Noto-gri-1' }).expect(429);
    expect(fifth.body).toMatchObject({ code: 'LOGIN_LOCKED', details: { retryAfterSeconds: 900 } });
    expect(fifth.body.message).toContain('15 daqiqa');
    expect(fifth.headers['retry-after']).toBe('900');

    const sixth = await login({ login: admin.login, password: admin.password }).expect(429);
    expect(sixth.body.code).toBe('LOGIN_LOCKED');
    expect(sixth.body.details.retryAfterSeconds).toBeGreaterThan(890);
    expect(await t.prisma.adminSession.count({ where: { adminId: admin.id } })).toBe(0);

    // 15 daqiqa o'tdi: blok kalitining muddati tugaydi
    expect(await redis.ttl(loginLockKey(admin.login))).toBeGreaterThan(890);
    await redis.pexpire(loginLockKey(admin.login), 1);
    await new Promise((resolve) => setTimeout(resolve, 20));
    await login({ login: admin.login, password: admin.password }).expect(200);
  });

  it('mavjud bo‘lmagan login ham xuddi shunday bloklanadi (oshkor bo‘lmaydi)', async () => {
    for (let attempt = 1; attempt <= 4; attempt++) await login({ login: 'yoq-login', password: 'x' }).expect(401);
    const res = await login({ login: 'yoq-login', password: 'x' }).expect(429);
    expect(res.body.code).toBe('LOGIN_LOCKED');
  });

  it('muvaffaqiyatli kirish hisobni nolga qaytaradi', async () => {
    const admin = await createAdmin(t.prisma);
    for (let attempt = 1; attempt <= 3; attempt++) await login({ login: admin.login, password: 'xato' }).expect(401);
    await login({ login: admin.login, password: admin.password }).expect(200);
    const res = await login({ login: admin.login, password: 'xato' }).expect(401);
    expect(res.body.details.remainingAttempts).toBe(4);
  });
});

describe('TC8: chiqish va sessiya muddati', () => {
  it('chiqishdan keyin eski token bilan so‘rov → 401', async () => {
    const admin = await createAdmin(t.prisma);
    const res = await login({ login: admin.login, password: admin.password }).expect(200);
    const cookie = sessionCookie(res)!.split(';')[0];

    const logout = await request(t.server).post('/admin/auth/logout').set('Cookie', cookie).expect(204);
    expect(sessionCookie(logout)).toMatch(/nafis_admin=;/); // cookie tozalanadi

    const after = await request(t.server).get('/admin/auth/me').set('Cookie', cookie).expect(401);
    expect(after.body).toMatchObject({ code: 'SESSION_EXPIRED', message: 'Sessiya tugagan. Qaytadan kiring' });
  });

  it('barcha qurilmalardan chiqish: boshqa qurilmadagi sessiya ham yopiladi', async () => {
    const admin = await createAdmin(t.prisma);
    const phone = await loginAgent(t.server, admin.login, admin.password);
    const laptop = await loginAgent(t.server, admin.login, admin.password);
    await phone.get('/admin/auth/me').expect(200);

    await laptop.post('/admin/auth/logout-all').expect(204);
    await phone.get('/admin/auth/me').expect(401);
    await laptop.get('/admin/auth/me').expect(401);
    expect(await t.prisma.adminSession.count({ where: { adminId: admin.id } })).toBe(0);
  });

  it('muddati o‘tgan sessiya → 401 va bazadan o‘chiriladi', async () => {
    const admin = await createAdmin(t.prisma);
    const agent = await loginAgent(t.server, admin.login, admin.password);
    await t.prisma.adminSession.updateMany({ where: { adminId: admin.id }, data: { expiresAt: new Date(Date.now() - 1_000) } });
    const res = await agent.get('/admin/auth/me').expect(401);
    expect(res.body.code).toBe('SESSION_EXPIRED');
    expect(await t.prisma.adminSession.count({ where: { adminId: admin.id } })).toBe(0);
  });

  it('cookie yo‘q → 401 «Avval tizimga kiring»', async () => {
    const res = await request(t.server).get('/admin/auth/me').expect(401);
    expect(res.body).toMatchObject({ code: 'UNAUTHORIZED', message: 'Avval tizimga kiring' });
  });

  it('soxta token → 401', async () => {
    await request(t.server).get('/admin/auth/me').set('Cookie', 'nafis_admin=soxta-token').expect(401);
  });

  it('faollik bo‘lsa sessiya uzayadi (5 daqiqada bir yangilanadi)', async () => {
    const admin = await createAdmin(t.prisma);
    const agent = await loginAgent(t.server, admin.login, admin.password);
    const old = new Date(Date.now() - 10 * 60_000);
    await t.prisma.adminSession.updateMany({ where: { adminId: admin.id }, data: { lastUsedAt: old, expiresAt: new Date(Date.now() + 60_000) } });
    await agent.get('/admin/auth/me').expect(200);
    const session = await t.prisma.adminSession.findFirstOrThrow({ where: { adminId: admin.id } });
    expect(session.lastUsedAt.getTime()).toBeGreaterThan(old.getTime());
    expect(session.expiresAt.getTime()).toBeGreaterThan(Date.now() + 11 * 3_600_000);
  });
});

describe('O‘z parolini almashtirish', () => {
  it('joriy parol noto‘g‘ri → 400; to‘g‘ri → boshqa qurilmalar chiqadi, joriysi qoladi', async () => {
    const admin = await createAdmin(t.prisma);
    const current = await loginAgent(t.server, admin.login, admin.password);
    const other = await loginAgent(t.server, admin.login, admin.password);

    const wrong = await current.post('/admin/auth/change-password').send({ currentPassword: 'xato', newPassword: 'Yangi-parol-1' }).expect(400);
    expect(wrong.body.fields).toEqual([{ field: 'currentPassword', message: "Joriy parol noto'g'ri" }]);

    const weak = await current.post('/admin/auth/change-password').send({ currentPassword: admin.password, newPassword: 'qisqa' }).expect(400);
    expect(weak.body.fields.map((field: { field: string }) => field.field)).toContain('newPassword');

    const ok = await current.post('/admin/auth/change-password').send({ currentPassword: admin.password, newPassword: 'Yangi-parol-1' }).expect(200);
    expect(ok.body).toEqual({ closedSessions: 1 });
    await current.get('/admin/auth/me').expect(200);
    await other.get('/admin/auth/me').expect(401);

    await login({ login: admin.login, password: admin.password }).expect(401);
    await login({ login: admin.login, password: 'Yangi-parol-1' }).expect(200);
  });
});

describe('C: CSRF — boshqa domendan so‘rov', () => {
  it('begona Origin bilan o‘zgartiruvchi so‘rov → 403', async () => {
    const admin = await createAdmin(t.prisma);
    const res = await login({ login: admin.login, password: admin.password }).set('Origin', 'https://evil.example').expect(403);
    expect(res.body).toMatchObject({ code: 'CSRF_ORIGIN' });

    const agent = await loginAgent(t.server, admin.login, admin.password);
    await agent.post('/admin/auth/logout').set('Origin', 'https://evil.example').expect(403);
    await agent.post('/admin/auth/logout').set('Referer', 'https://evil.example/page').expect(403);
    await agent.get('/admin/auth/me').expect(200); // sessiya tegilmagan
  });

  it('admin panel manzilidan → ruxsat, CORS cookie bilan ishlashga ruxsat beradi', async () => {
    const admin = await createAdmin(t.prisma);
    const res = await login({ login: admin.login, password: admin.password }).set('Origin', 'http://localhost:5173').expect(200);
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(res.headers['access-control-allow-credentials']).toBe('true');
  });
});

describe('Bitta IP dan juda ko‘p kirish urinishi', () => {
  it('15 daqiqada 30 tadan ko‘p → 429, Retry-After bilan', async () => {
    const ip = '203.0.113.7';
    for (let attempt = 1; attempt <= 30; attempt++) {
      await login({ login: `boshqa${attempt}`, password: 'x' }).set('X-Forwarded-For', ip).expect(401);
    }
    const res = await login({ login: 'boshqa31', password: 'x' }).set('X-Forwarded-For', ip).expect(429);
    expect(res.body.code).toBe('TOO_MANY_REQUESTS');
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
  });
});
