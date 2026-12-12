import { Controller, Get, Post } from '@nestjs/common';
import { Redis } from 'ioredis';
import request from 'supertest';
import { Roles } from '../../src/auth/decorators.js';
import { AdminRole } from '../../src/generated/prisma/enums.js';
import { truncateAllTables } from '../../src/prisma/seed/seed.js';
import { clearRateLimits, createAdmin, createTestApp, loginAgent, type TestApp } from '../support/app.js';

/**
 * BE-03 TC4: rollar har bir endpointda tekshiriladi.
 * Mahsulot, aksiya, buyurtma, sozlamalar va jurnal bo'limlari keyingi kartalarda quriladi —
 * bu yerda ular xuddi shu qoida bilan e'lon qilingan namunaviy yo'llar orqali tekshiriladi.
 */
@Roles(AdminRole.ADMIN, AdminRole.MANAGER)
@Controller('admin/__test/products')
class TestProductsController {
  @Get() list() {
    return [];
  }
  @Post() create() {
    return { id: 1 };
  }
}

@Roles(AdminRole.ADMIN, AdminRole.MANAGER)
@Controller('admin/__test/orders')
class TestOrdersController {
  @Get() list() {
    return [];
  }
}

/** `@Roles` yo'q → faqat Administrator */
@Controller('admin/__test/settings')
class TestSettingsController {
  @Get() get() {
    return {};
  }
}

@Controller('admin/__test/audit-log')
class TestAuditLogController {
  @Get() list() {
    return [];
  }
}

/** Sayt uchun ochiq yo'l — guard tegmaydi */
@Controller('__test/catalog')
class TestCatalogController {
  @Get() list() {
    return [];
  }
}

let t: TestApp;
let redis: Redis;
let admin: Awaited<ReturnType<typeof createAdmin>>;
let manager: Awaited<ReturnType<typeof createAdmin>>;

beforeAll(async () => {
  t = await createTestApp({
    controllers: [TestProductsController, TestOrdersController, TestSettingsController, TestAuditLogController, TestCatalogController],
  });
  await truncateAllTables(t.prisma);
  redis = new Redis(process.env.REDIS_URL!);
  admin = await createAdmin(t.prisma, { role: 'ADMIN' });
  manager = await createAdmin(t.prisma, { role: 'MANAGER' });
});

beforeEach(async () => {
  await clearRateLimits(redis);
});

afterAll(async () => {
  await redis?.quit();
  await t?.app.close();
});

describe('TC4: rollar', () => {
  it('Menejer: sozlamalar, adminlar va jurnal → 403; mahsulot, buyurtma → 200', async () => {
    const agent = await loginAgent(t.server, manager.login, manager.password);
    for (const path of ['/admin/__test/settings', '/admin/__test/audit-log', '/admin/admins']) {
      const res = await agent.get(path).expect(403);
      expect(res.body).toMatchObject({ code: 'FORBIDDEN', message: "Bu bo'lim uchun ruxsat yo'q" });
    }
    await agent.get('/admin/__test/products').expect(200);
    await agent.post('/admin/__test/products').expect(201);
    await agent.get('/admin/__test/orders').expect(200);
    await agent.get('/admin/auth/me').expect(200);
  });

  it('Administrator: hammasi → 2xx', async () => {
    const agent = await loginAgent(t.server, admin.login, admin.password);
    for (const path of ['/admin/__test/settings', '/admin/__test/audit-log', '/admin/admins', '/admin/__test/products', '/admin/__test/orders']) {
      await agent.get(path).expect(200);
    }
  });

  it('tokensiz → 401 hamma /admin yo‘llarida', async () => {
    for (const path of ['/admin/__test/settings', '/admin/__test/products', '/admin/admins']) {
      const res = await request(t.server).get(path).expect(401);
      expect(res.body.code).toBe('UNAUTHORIZED');
    }
  });

  it('sayt yo‘llari himoyalanmaydi', async () => {
    await request(t.server).get('/__test/catalog').expect(200);
    await request(t.server).get('/health/live').expect(200);
  });

  it('rol o‘zgarsa darhol kuchga kiradi (qayta kirish shart emas)', async () => {
    const promoted = await createAdmin(t.prisma, { role: 'MANAGER' });
    const agent = await loginAgent(t.server, promoted.login, promoted.password);
    await agent.get('/admin/__test/settings').expect(403);
    await t.prisma.adminUser.update({ where: { id: promoted.id }, data: { role: 'ADMIN' } });
    await agent.get('/admin/__test/settings').expect(200);
  });
});

describe('Adminlar bo‘limi', () => {
  it('admin qo‘shish → yangi Menejer kiradi, huquqi cheklangan; parol hash bilan', async () => {
    const agent = await loginAgent(t.server, admin.login, admin.password);
    const res = await agent
      .post('/admin/admins')
      .send({ login: 'Yangi.Menejer', fullName: 'Yangi Menejer', role: 'MANAGER', password: 'Menejer-2026', telegramChatId: '555000111' })
      .expect(201);
    expect(res.body).toMatchObject({ login: 'yangi.menejer', role: 'MANAGER', isActive: true, telegramConnected: true });
    expect(res.body).not.toHaveProperty('passwordHash');

    const created = await loginAgent(t.server, 'yangi.menejer', 'Menejer-2026');
    await created.get('/admin/__test/products').expect(200);
    await created.get('/admin/admins').expect(403);
  });

  it('band login → 409; noto‘g‘ri ma‘lumot → 400 maydonlar bilan', async () => {
    const agent = await loginAgent(t.server, admin.login, admin.password);
    const taken = await agent.post('/admin/admins').send({ login: manager.login, fullName: 'Takror', role: 'MANAGER', password: 'Parol-12345' }).expect(409);
    expect(taken.body).toMatchObject({ code: 'LOGIN_TAKEN', fields: [{ field: 'login', message: 'Bu login band — boshqasini tanlang' }] });

    const invalid = await agent.post('/admin/admins').send({ login: 'a b', fullName: '', role: 'BOSS', password: '123', extra: 1 }).expect(400);
    const fields = new Set(invalid.body.fields.map((field: { field: string }) => field.field));
    expect(fields).toEqual(new Set(['extra', 'fullName', 'login', 'password', 'role']));
  });

  it('bloklash → kira olmaydi, ochiq sessiyasi darhol yopiladi', async () => {
    const target = await createAdmin(t.prisma, { role: 'MANAGER' });
    const targetAgent = await loginAgent(t.server, target.login, target.password);
    const agent = await loginAgent(t.server, admin.login, admin.password);

    await agent.patch(`/admin/admins/${target.id}`).send({ isActive: false }).expect(200);
    await targetAgent.get('/admin/auth/me').expect(401);
    const blocked = await request(t.server).post('/admin/auth/login').send({ login: target.login, password: target.password }).expect(403);
    expect(blocked.body).toMatchObject({ code: 'ACCOUNT_BLOCKED', message: 'Hisobingiz bloklangan — Administratorga murojaat qiling' });
  });

  it('QA a1-02: «Blokdan chiqarish» xato urinishlar hisobini nolga qaytaradi — yana 5 ta urinish', async () => {
    const target = await createAdmin(t.prisma, { role: 'MANAGER' });
    const agent = await loginAgent(t.server, admin.login, admin.password);
    const attempt = (password: string) => request(t.server).post('/admin/auth/login').send({ login: target.login, password });

    await agent.patch(`/admin/admins/${target.id}`).send({ isActive: false }).expect(200);
    for (let n = 1; n <= 3; n++) expect((await attempt('Xato-parol-1').expect(401)).body.details.remainingAttempts).toBe(5 - n);
    expect((await attempt(target.password).expect(403)).body.code).toBe('ACCOUNT_BLOCKED');

    // Boshqa maydonni saqlash hisobni o'zgartirmaydi; blokdan chiqarish — noldan
    await agent.patch(`/admin/admins/${target.id}`).send({ fullName: 'Blokdagi menejer' }).expect(200);
    expect((await attempt('Xato-parol-1').expect(401)).body.details.remainingAttempts).toBe(1);
    await agent.patch(`/admin/admins/${target.id}`).send({ isActive: true }).expect(200);
    expect((await attempt('Xato-parol-1').expect(401)).body.details.remainingAttempts).toBe(4);
    await attempt(target.password).expect(200);
  });

  it('Administrator boshqa adminga yangi parol beradi → uning sessiyalari yopiladi, yangi parol ishlaydi', async () => {
    const target = await createAdmin(t.prisma, { role: 'MANAGER' });
    const targetAgent = await loginAgent(t.server, target.login, target.password);
    const agent = await loginAgent(t.server, admin.login, admin.password);

    const res = await agent.put(`/admin/admins/${target.id}/password`).send({ password: 'Berilgan-parol-1' }).expect(200);
    expect(res.body).toEqual({ closedSessions: 1 });
    await targetAgent.get('/admin/auth/me').expect(401);
    await loginAgent(t.server, target.login, 'Berilgan-parol-1');
  });

  it('C: oxirgi Administratorni o‘chirish, bloklash yoki rolini tushirish → 409', async () => {
    await truncateAllTables(t.prisma);
    const only = await createAdmin(t.prisma, { role: 'ADMIN' });
    const other = await createAdmin(t.prisma, { role: 'ADMIN' });
    const agent = await loginAgent(t.server, only.login, only.password);

    // Ikkinchi Administrator bor — uning rolini tushirish mumkin
    await agent.patch(`/admin/admins/${other.id}`).send({ role: 'MANAGER' }).expect(200);

    for (const body of [{ role: 'MANAGER' }, { isActive: false }]) {
      const res = await agent.patch(`/admin/admins/${only.id}`).send(body).expect(409);
      expect(res.body.code).toBe('LAST_ADMIN');
    }
    // O'zini o'chirish — alohida taqiq; boshqa admin o'chirsa ham oxirgisi o'chmaydi
    await agent.delete(`/admin/admins/${only.id}`).expect(409);
    await agent.patch(`/admin/admins/${other.id}`).send({ role: 'ADMIN' }).expect(200);
    const otherAgent = await loginAgent(t.server, other.login, other.password);
    await otherAgent.delete(`/admin/admins/${only.id}`).expect(204);
    const last = await agent.get('/admin/auth/me');
    expect(last.status).toBe(401); // o'chirilgan adminning sessiyasi yopildi
    const res = await otherAgent.patch(`/admin/admins/${other.id}`).send({ role: 'MANAGER' }).expect(409);
    expect(res.body.message).toContain('Oxirgi Administrator');
  });

  it('ikki Administrator bir vaqtda bir-birining rolini tushirsa — bittasi qoladi', async () => {
    await truncateAllTables(t.prisma);
    const first = await createAdmin(t.prisma, { role: 'ADMIN' });
    const second = await createAdmin(t.prisma, { role: 'ADMIN' });
    const firstAgent = await loginAgent(t.server, first.login, first.password);
    const secondAgent = await loginAgent(t.server, second.login, second.password);

    const results = await Promise.all([
      firstAgent.patch(`/admin/admins/${second.id}`).send({ role: 'MANAGER' }),
      secondAgent.patch(`/admin/admins/${first.id}`).send({ role: 'MANAGER' }),
    ]);
    // Yutqazgan so'rov guard'dan o'tib bo'lgan bo'lsa 409, rolini allaqachon yo'qotgan bo'lsa 403
    const [winner, loser] = results.map((res) => res.status).toSorted((a, b) => a - b);
    expect(winner).toBe(200);
    expect([403, 409]).toContain(loser);
    expect(await t.prisma.adminUser.count({ where: { role: 'ADMIN', isActive: true, deletedAt: null } })).toBe(1);
  });

  it('o‘chirilgan admin ro‘yxatda yo‘q, mavjud bo‘lmagan id → 404', async () => {
    await truncateAllTables(t.prisma);
    const owner = await createAdmin(t.prisma, { role: 'ADMIN' });
    const removed = await createAdmin(t.prisma, { role: 'MANAGER' });
    const agent = await loginAgent(t.server, owner.login, owner.password);
    await agent.delete(`/admin/admins/${removed.id}`).expect(204);
    const list = await agent.get('/admin/admins').expect(200);
    expect(list.body.map((item: { id: number }) => item.id)).toEqual([owner.id]);
    await agent.patch('/admin/admins/999999').send({ fullName: 'Kimdir' }).expect(404);
    await agent.patch('/admin/admins/abc').send({ fullName: 'Kimdir' }).expect(400);
  });
});
