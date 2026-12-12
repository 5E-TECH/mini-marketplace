import { Body, Controller, Param, Patch, Put } from '@nestjs/common';
import ExcelJS from 'exceljs';
import { Redis } from 'ioredis';
import request from 'supertest';
import { AuditService } from '../../src/audit/audit.service.js';
import { REDACTED } from '../../src/audit/diff.js';
import { Roles } from '../../src/auth/decorators.js';
import { fromTashkentTime } from '../../src/common/time.js';
import type { Prisma } from '../../src/generated/prisma/client.js';
import { AdminRole } from '../../src/generated/prisma/enums.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { truncateAllTables } from '../../src/prisma/seed/seed.js';
import { clearRateLimits, createAdmin, createTestApp, loginAgent, type TestApp } from '../support/app.js';

/**
 * Keyingi kartalardagi bo'limlar (mahsulot, sozlamalar) jurnalga xuddi shunday yozadi:
 * servis o'zgarishni saqlaydi va `recordChange` chaqiradi. Bu yerda — o'sha naqsh.
 */
@Roles(AdminRole.ADMIN, AdminRole.MANAGER)
@Controller('admin/__test/products')
class TestProductsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Patch(':id')
  async update(@Param('id') id: string, @Body() body: { price?: number; status?: 'PUBLISHED' | 'HIDDEN' }) {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.product.findUniqueOrThrow({ where: { id: Number(id) } });
      const after = await tx.product.update({ where: { id: before.id }, data: body });
      await this.audit.recordChange(
        { action: 'product.update', section: 'product', entityId: after.id, entityLabel: after.nameUz, before, after },
        tx,
      );
      return after;
    });
  }
}

@Controller('admin/__test/settings')
class TestSettingsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Put(':key')
  async put(@Param('key') key: string, @Body() value: Prisma.InputJsonObject) {
    const before = await this.prisma.setting.findUnique({ where: { key } });
    await this.prisma.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
    await this.audit.recordChange({ action: 'setting.update', section: 'setting', entityId: key, entityLabel: key, before: { [key]: before?.value }, after: { [key]: value } });
    return { ok: true };
  }
}

let t: TestApp;
let redis: Redis;
let owner: Awaited<ReturnType<typeof createAdmin>>;

beforeAll(async () => {
  t = await createTestApp({ controllers: [TestProductsController, TestSettingsController] });
  await truncateAllTables(t.prisma);
  redis = new Redis(process.env.REDIS_URL!);
  owner = await createAdmin(t.prisma, { role: 'ADMIN' });
});

beforeEach(async () => {
  await clearRateLimits(redis);
});

afterAll(async () => {
  await redis?.quit();
  await t?.app.close();
});

const logs = (where: Record<string, unknown> = {}) => t.prisma.auditLog.findMany({ where, orderBy: { id: 'asc' } });

describe('Kirish hodisalari', () => {
  it('TC4: 3 marta xato parol → 3 ta muvaffaqiyatsiz kirish yozuvi, IP va sabab bilan; parol yozilmaydi', async () => {
    const admin = await createAdmin(t.prisma);
    for (let attempt = 1; attempt <= 3; attempt++) {
      await request(t.server).post('/admin/auth/login').set('X-Forwarded-For', '203.0.113.9').send({ login: admin.login, password: `Xato-parol-${attempt}` }).expect(401);
    }
    const failed = await logs({ action: 'auth.login_failed', entityLabel: admin.login });
    expect(failed).toHaveLength(3);
    for (const log of failed) {
      expect(log).toMatchObject({ actorType: 'GUEST', actorName: 'Mehmon', entityType: 'auth', entityId: String(admin.id), ip: '203.0.113.9' });
      expect(log.changes).toEqual({ reason: "Noto'g'ri parol" });
    }
    expect(JSON.stringify(failed)).not.toContain('Xato-parol');
  });

  it('mavjud bo‘lmagan login va blok ham yoziladi', async () => {
    await request(t.server).post('/admin/auth/login').send({ login: 'hujumchi', password: 'x' }).expect(401);
    const [log] = await logs({ entityLabel: 'hujumchi' });
    expect(log.changes).toEqual({ reason: "Bunday login yo'q" });
  });

  it('muvaffaqiyatli kirish, chiqish va parol o‘zgarishi — admin nomidan', async () => {
    const admin = await createAdmin(t.prisma);
    const agent = await loginAgent(t.server, admin.login, admin.password);
    await agent.post('/admin/auth/change-password').send({ currentPassword: admin.password, newPassword: 'Yangi-parol-1' }).expect(200);
    await agent.post('/admin/auth/logout').expect(204);

    const actions = (await logs({ actorId: admin.id })).map((log) => log.action);
    expect(actions).toEqual(['auth.login', 'auth.password_changed', 'auth.logout']);
    expect(JSON.stringify(await logs({ actorId: admin.id }))).not.toContain('Yangi-parol-1');
  });
});

describe('Adminlar bo‘limi', () => {
  it('qo‘shish, o‘zgartirish (eski → yangi), parol berish (qiymatsiz), o‘chirish', async () => {
    const agent = await loginAgent(t.server, owner.login, owner.password);
    const { body: created } = await agent
      .post('/admin/admins')
      .send({ login: 'jurnal.menejer', fullName: 'Jurnal Menejer', role: 'MANAGER', password: 'Menejer-2026' })
      .expect(201);
    await agent.patch(`/admin/admins/${created.id}`).send({ role: 'ADMIN', fullName: 'Bosh Menejer' }).expect(200);
    await agent.put(`/admin/admins/${created.id}/password`).send({ password: 'Berilgan-parol-1' }).expect(200);
    await agent.delete(`/admin/admins/${created.id}`).expect(204);

    const entries = await logs({ entityType: 'admin', entityId: String(created.id) });
    expect(entries.map((log) => log.action)).toEqual(['admin.create', 'admin.update', 'admin.password_set', 'admin.delete']);
    expect(entries.every((log) => log.actorId === owner.id && log.actorName === owner.fullName)).toBe(true);
    expect(entries[0].changes).toMatchObject({ login: { old: null, new: 'jurnal.menejer' }, role: { old: null, new: 'MANAGER' } });
    expect(entries[1].changes).toEqual({ role: { old: 'MANAGER', new: 'ADMIN' }, fullName: { old: 'Jurnal Menejer', new: 'Bosh Menejer' } });
    expect(entries[2].changes).toEqual({ password: REDACTED, closedSessions: 0 });
    expect(JSON.stringify(entries)).not.toMatch(/Menejer-2026|Berilgan-parol-1|argon2/);
  });

  it('C: o‘zgarishsiz saqlash → ortiqcha yozuv chiqmaydi', async () => {
    const agent = await loginAgent(t.server, owner.login, owner.password);
    const target = await createAdmin(t.prisma, { role: 'MANAGER' });
    const before = await t.prisma.auditLog.count();
    await agent.patch(`/admin/admins/${target.id}`).send({ fullName: target.fullName, role: 'MANAGER' }).expect(200);
    expect(await t.prisma.auditLog.count()).toBe(before);
  });

  it('C: o‘chirilgan admin yozuvlari nomi bilan saqlanib qoladi', async () => {
    const leaving = await createAdmin(t.prisma, { role: 'ADMIN' });
    const leavingAgent = await loginAgent(t.server, leaving.login, leaving.password);
    await leavingAgent.get('/admin/admins').expect(200);
    const ownerAgent = await loginAgent(t.server, owner.login, owner.password);
    await ownerAgent.delete(`/admin/admins/${leaving.id}`).expect(204);

    const { body } = await ownerAgent.get('/admin/audit-logs').query({ actorId: leaving.id }).expect(200);
    expect(body.total).toBeGreaterThan(0);
    expect(body.items.every((item: { actor: { name: string } }) => item.actor.name === leaving.fullName)).toBe(true);
    const meta = await ownerAgent.get('/admin/audit-logs/meta').expect(200);
    expect(meta.body.actors).toContainEqual(expect.objectContaining({ id: leaving.id, name: leaving.fullName, deleted: true }));
  });
});

describe('Boshqa bo‘limlar uchun naqsh (namunaviy yo‘llar)', () => {
  it('TC1 shakli: narx 239 000 → 189 000 → eski va yangi qiymat, kim va IP bilan', async () => {
    const product = await t.prisma.product.create({ data: { sku: 'AUD-1', slug: 'jurnal-kurtka', nameUz: 'Kuzgi kurtka', price: 239_000 } });
    const agent = await loginAgent(t.server, owner.login, owner.password);
    await agent.patch(`/admin/__test/products/${product.id}`).set('X-Forwarded-For', '198.51.100.20').send({ price: 189_000 }).expect(200);

    const [log] = await logs({ entityType: 'product', entityId: String(product.id) });
    expect(log).toMatchObject({ action: 'product.update', actorId: owner.id, actorName: owner.fullName, ip: '198.51.100.20', entityLabel: 'Kuzgi kurtka' });
    expect(log.changes).toEqual({ price: { old: 239_000, new: 189_000 } });
    const { body } = await agent.get(`/admin/audit-logs/${log.id}`).expect(200);
    expect(body.summary).toBe('Narx: 239 000 → 189 000');
  });

  it('C shakli: 50 ta mahsulotni yashirish → har biri bo‘yicha alohida yozuv', async () => {
    await t.prisma.product.createMany({
      data: Array.from({ length: 50 }, (_, i) => ({ sku: `BULK-${i}`, slug: `bulk-${i}`, nameUz: `Ommaviy ${i}`, price: 10_000, status: 'PUBLISHED' as const })),
    });
    const products = await t.prisma.product.findMany({ where: { sku: { startsWith: 'BULK-' } } });
    const agent = await loginAgent(t.server, owner.login, owner.password);
    for (const product of products) await agent.patch(`/admin/__test/products/${product.id}`).send({ status: 'HIDDEN' }).expect(200);
    const entries = await logs({ entityType: 'product', entityLabel: { startsWith: 'Ommaviy' } });
    expect(entries).toHaveLength(50);
    for (const log of entries) expect(log.changes).toEqual({ status: { old: 'PUBLISHED', new: 'HIDDEN' } });
  });

  it('TC7 shakli: Conversions API tokeni almashtirilsa — yozuv bor, token qiymati yo‘q', async () => {
    const agent = await loginAgent(t.server, owner.login, owner.password);
    await agent.put('/admin/__test/settings/meta').send({ pixelId: '1234567890', capiToken: 'EAAG-birinchi-token' }).expect(200);
    await agent.put('/admin/__test/settings/meta').send({ pixelId: '1234567890', capiToken: 'EAAG-ikkinchi-token' }).expect(200);
    const entries = await logs({ entityType: 'setting', entityId: 'meta' });
    expect(entries.at(-1)?.changes).toEqual({ 'meta.capiToken': { old: REDACTED, new: REDACTED } });
    expect(JSON.stringify(entries)).not.toContain('EAAG');
  });

  it('TC3 shakli: so‘rovdan tashqaridagi (fon vazifasi) yozuv — «Tizim» nomidan', async () => {
    await t.app.get(AuditService).record({ action: 'promotion.activate', section: 'promotion', entityId: 1, entityLabel: 'Kuzgi aksiya' });
    const [log] = await logs({ action: 'promotion.activate' });
    expect(log).toMatchObject({ actorType: 'SYSTEM', actorId: null, actorName: 'Tizim' });
  });
});

describe('Jurnal API', () => {
  let filterAdmin: Awaited<ReturnType<typeof createAdmin>>;
  const at = (local: string) => fromTashkentTime(local);

  beforeAll(async () => {
    filterAdmin = await createAdmin(t.prisma, { role: 'ADMIN' });
    const rows = [
      // 1-dekabr, Toshkent: 3 ta mahsulot (biri 23:59 da — kun oxiri), 1 ta buyurtma
      { at: '2026-12-01T09:00', section: 'product', action: 'product.update', label: 'Qoʻl kremi, limonli' },
      { at: '2026-12-01T15:30', section: 'product', action: 'product.update', label: 'Крем для рук' },
      { at: '2026-12-01T23:59', section: 'product', action: 'product.update', label: 'Zigʻir koʻylak' },
      { at: '2026-12-01T12:00', section: 'order', action: 'order.status', label: 'Buyurtma 1001' },
      // 2-dekabr 00:00 Toshkent — boshqa kun
      { at: '2026-12-02T00:00', section: 'product', action: 'product.update', label: 'Ertangi mahsulot' },
    ];
    for (const row of rows) {
      await t.prisma.auditLog.create({
        data: {
          actorType: 'ADMIN',
          actorId: filterAdmin.id,
          actorName: filterAdmin.fullName,
          action: row.action,
          entityType: row.section,
          entityId: '1',
          entityLabel: row.label,
          changes: { price: { old: 239_000, new: 189_000 } },
          createdAt: at(row.at),
        },
      });
    }
  });

  it('TC5: kim + bo‘lim + sana filtri → faqat moslari, jami son to‘g‘ri (Toshkent kuni chegarasi)', async () => {
    const agent = await loginAgent(t.server, owner.login, owner.password);
    const { body } = await agent
      .get('/admin/audit-logs')
      .query({ actorId: filterAdmin.id, section: 'product', from: '2026-12-01', to: '2026-12-01' })
      .expect(200);
    expect(body.total).toBe(3);
    expect(body.items.map((item: { entity: { label: string } }) => item.entity.label)).toEqual([
      'Zigʻir koʻylak',
      'Крем для рук',
      'Qoʻl kremi, limonli',
    ]);
    expect(body.items[0]).toMatchObject({ sectionLabel: 'Mahsulotlar', actor: { id: filterAdmin.id, name: filterAdmin.fullName }, summary: 'Narx: 239 000 → 189 000' });

    const nextDay = await agent.get('/admin/audit-logs').query({ actorId: filterAdmin.id, from: '2026-12-02', to: '2026-12-02' }).expect(200);
    expect(nextDay.body.total).toBe(1);
  });

  it('sahifalash: takror va tushib qolgan yozuv yo‘q', async () => {
    const agent = await loginAgent(t.server, owner.login, owner.password);
    const pages = await Promise.all(
      [1, 2, 3].map((page) => agent.get('/admin/audit-logs').query({ actorId: filterAdmin.id, pageSize: 2, page }).expect(200)),
    );
    const ids = pages.flatMap((res) => res.body.items.map((item: { id: number }) => item.id));
    expect(pages[0].body.total).toBe(5);
    expect(new Set(ids).size).toBe(5);
  });

  it('qidiruv obyekt nomi bo‘yicha (kirill ham)', async () => {
    const agent = await loginAgent(t.server, owner.login, owner.password);
    const { body } = await agent.get('/admin/audit-logs').query({ q: 'крем' }).expect(200);
    expect(body.items.map((item: { entity: { label: string } }) => item.entity.label)).toEqual(['Крем для рук']);
    // «%» va «_» oddiy belgi sifatida qidiriladi
    expect((await agent.get('/admin/audit-logs').query({ q: '%' }).expect(200)).body.total).toBe(0);
  });

  it('TC6: Excel eksport → filtrga mos qatorlar, kirill va oʻ/gʻ buzilmagan', async () => {
    const agent = await loginAgent(t.server, owner.login, owner.password);
    const res = await agent
      .get('/admin/audit-logs/export')
      .query({ actorId: filterAdmin.id, section: 'product', from: '2026-12-01', to: '2026-12-01' })
      .buffer(true)
      .parse((response, done) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => done(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(res.headers['content-type']).toContain('spreadsheetml.sheet');
    expect(res.headers['content-disposition']).toMatch(/attachment; filename="jurnal-\d{4}-\d{2}-\d{2}\.xlsx"/);

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(res.body as ExcelJS.Buffer);
    const sheet = workbook.worksheets[0];
    const rows = sheet.getSheetValues().slice(1).map((row) => (row as ExcelJS.CellValue[]).slice(1));
    expect(rows[0]).toEqual(['Vaqt (Toshkent)', 'Kim', 'Harakat', "Bo'lim", 'Obyekt', 'Tafsilot', 'IP']);
    expect(rows).toHaveLength(1 + 3);
    expect(rows.slice(1).map((row) => row[4])).toEqual(['Zigʻir koʻylak #1', 'Крем для рук #1', 'Qoʻl kremi, limonli #1']);
    expect(rows[1][0]).toBe('01.12.2026 23:59');
    expect(rows[1][1]).toBe(filterAdmin.fullName);
    expect(rows[1][5]).toBe('Narx: 239 000 → 189 000');
  });

  it('a1-03: ro‘yxat va Excel tafsiloti — sozlama, sahifa, banner, shablon maydonlari va qiymatlari o‘zbekcha', async () => {
    const a1Admin = await createAdmin(t.prisma, { role: 'ADMIN' });
    // Servislar jurnalga shu ko'rinishda yozadi (sozlamalar — bo'lim qiymati, sahifa/shablon matni — belgi, eski banner yozuvi — rasm nusxasi bilan)
    const entries: { section: string; action: string; label: string; changes: Prisma.InputJsonObject }[] = [
      { section: 'setting', action: 'setting.update', label: 'Doʻkon maʼlumotlari', changes: { phone: { old: '+998901234567', new: '+998712000001' } } },
      { section: 'setting', action: 'setting.update', label: 'Yuqori eʼlon satri', changes: { enabled: { old: true, new: false }, path: { old: null, new: '/aksiya' } } },
      { section: 'setting', action: 'setting.update', label: 'Yetkazib berish narxlari', changes: { tashkentCity: { old: 35_000, new: 30_000 } } },
      { section: 'setting', action: 'setting.update', label: '«Toʻlov va yetkazish» umumiy matni', changes: { uz: { old: '#830fecfe', new: '#9b267593' } } },
      { section: 'page', action: 'page.create', label: 'Kafolat', changes: { slug: 'kafolat', status: 'DRAFT' } },
      {
        section: 'page',
        action: 'page.update',
        label: 'Yetkazib berish',
        changes: { titleUz: { old: 'Eski', new: 'Yangi' }, showInFooter: { old: true, new: false }, contentUz: { old: 'matn #5af1d89e', new: 'matn #b9d12e60' } },
      },
      {
        section: 'banner',
        action: 'banner.update',
        label: 'Qishki chegirma',
        changes: {
          desktopImageId: { old: 54, new: 55 },
          'desktopImage.id': { old: null, new: 55 },
          'mobileImage.storageKey': { old: null, new: 'banners/56/asl.png' },
          'promotion.id': { old: null, new: 6 },
          targetType: { old: 'CATEGORY', new: 'PROMOTION' },
        },
      },
      { section: 'template', action: 'template.delete', label: 'Oʻlcham jadvali', changes: { isShared: true, usageCount: 2, updatedProducts: 2 } },
    ];
    for (const [index, entry] of entries.entries()) {
      await t.prisma.auditLog.create({
        data: {
          actorType: 'ADMIN',
          actorId: a1Admin.id,
          actorName: a1Admin.fullName,
          action: entry.action,
          entityType: entry.section,
          entityId: '1',
          entityLabel: entry.label,
          changes: entry.changes,
          createdAt: at(`2026-11-15T10:${String(index).padStart(2, '0')}`),
        },
      });
    }
    const expected = {
      'Doʻkon maʼlumotlari': 'Telefon: +998 90 123 45 67 → +998 71 200 00 01',
      // Kalitlar tartibi — PostgreSQL jsonb tartibida (qisqasi oldin)
      'Yuqori eʼlon satri': 'Havola: — → /aksiya; Yoqilgan: ha → yoʻq',
      'Yetkazib berish narxlari': 'Toshkent shahri: 35 000 → 30 000',
      '«Toʻlov va yetkazish» umumiy matni': 'UZ: oʻzgartirildi',
      Kafolat: 'Havola: kafolat; Holat: Qoralama',
      'Yetkazib berish': 'Sarlavha (uz): Eski → Yangi; Matn (uz): oʻzgartirildi; Footerda: ha → yoʻq',
      'Qishki chegirma': 'Qayerga olib boradi: Kategoriya → Aksiya; Rasm (kompyuter): 54 → 55',
      'Oʻlcham jadvali': 'Umumiy blok: ha; Ishlatilgan mahsulotlar: 2; Yangilangan mahsulotlar: 2',
    };

    const agent = await loginAgent(t.server, owner.login, owner.password);
    const { body } = await agent.get('/admin/audit-logs').query({ actorId: a1Admin.id }).expect(200);
    expect(Object.fromEntries(body.items.map((item: { entity: { label: string }; summary: string }) => [item.entity.label, item.summary]))).toEqual(expected);

    const res = await agent
      .get('/admin/audit-logs/export')
      .query({ actorId: a1Admin.id })
      .buffer(true)
      .parse((response, done) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => done(null, Buffer.concat(chunks)));
      })
      .expect(200);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(res.body as ExcelJS.Buffer);
    const rows = workbook.worksheets[0]
      .getSheetValues()
      .slice(2)
      .map((row) => (row as ExcelJS.CellValue[]).slice(1));
    expect(Object.fromEntries(rows.map((row) => [(row[4] as string).replace(/ #1$/, ''), row[5]]))).toEqual(expected);
    expect(JSON.stringify(rows)).not.toMatch(/phone|enabled|tashkentCity|titleUz|showInFooter|DRAFT|matn #|desktopImage|storageKey|isShared|targetType/);
  });

  it('noto‘g‘ri filtr → 400, 500 emas', async () => {
    const agent = await loginAgent(t.server, owner.login, owner.password);
    const reversed = await agent.get('/admin/audit-logs').query({ from: '2026-12-10', to: '2026-12-01' }).expect(400);
    expect(reversed.body.fields).toEqual([{ field: 'to', message: "«gacha» sanasi «dan» sanasidan oldin bo'lmasligi kerak" }]);
    const fake = await agent.get('/admin/audit-logs').query({ from: '2026-02-30' }).expect(400);
    expect(fake.body.fields).toEqual([{ field: 'from', message: "Bunday sana yo'q" }]);
    await agent.get('/admin/audit-logs').query({ section: 'nimadir' }).expect(400);
    await agent.get('/admin/audit-logs').query({ pageSize: 1000 }).expect(400);
    await agent.get('/admin/audit-logs/999999').expect(404);
  });

  it('yozuvni o‘zgartirish yoki o‘chirish endpointi yo‘q', async () => {
    const agent = await loginAgent(t.server, owner.login, owner.password);
    const [log] = await logs();
    await agent.patch(`/admin/audit-logs/${log.id}`).send({ actorName: 'x' }).expect(404);
    await agent.put(`/admin/audit-logs/${log.id}`).send({ actorName: 'x' }).expect(404);
    await agent.delete(`/admin/audit-logs/${log.id}`).expect(404);
    await agent.post('/admin/audit-logs').send({ action: 'x.y' }).expect(404);
  });

  it('faqat Administrator: Menejer → 403, kirmagan → 401', async () => {
    const manager = await createAdmin(t.prisma, { role: 'MANAGER' });
    const agent = await loginAgent(t.server, manager.login, manager.password);
    for (const path of ['/admin/audit-logs', '/admin/audit-logs/meta', '/admin/audit-logs/export']) {
      await agent.get(path).expect(403);
      await request(t.server).get(path).expect(401);
    }
  });
});
