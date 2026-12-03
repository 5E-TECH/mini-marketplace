import { vi } from 'vitest';
import type { PrismaService } from '../prisma/prisma.service.js';
import { summarizeChanges } from './audit.labels.js';
import { AuditService } from './audit.service.js';
import { runWithRequestContext } from './request-context.js';

function setup() {
  const create = vi.fn((_args: { data: Record<string, unknown> }) => Promise.resolve({}));
  const prisma = { auditLog: { create } } as unknown as PrismaService;
  const written = () => create.mock.calls.map(([args]) => args.data);
  return { service: new AuditService(prisma), written };
}

const admin = { id: 7, login: 'admin', fullName: 'Administrator', role: 'ADMIN' as const, sessionId: 's' };

describe('AuditService: kim yozgani', () => {
  it('so‘rov ichida kirgan admin — o‘sha admin, IP va brauzer bilan', async () => {
    const { service, written } = setup();
    await runWithRequestContext({ ip: '203.0.113.7', userAgent: 'Safari', admin }, () =>
      service.record({ action: 'product.update', section: 'product', entityId: 5, entityLabel: 'Kurtka' }),
    );
    expect(written()[0]).toMatchObject({
      actorType: 'ADMIN',
      actorId: 7,
      actorName: 'Administrator',
      entityType: 'product',
      entityId: '5',
      ip: '203.0.113.7',
      userAgent: 'Safari',
    });
  });

  it('TC3 shakli: so‘rovdan tashqarida (fon vazifasi) — «Tizim»', async () => {
    const { service, written } = setup();
    await service.record({ action: 'promotion.activate', section: 'promotion', entityId: 3, entityLabel: 'Kuzgi aksiya' });
    expect(written()[0]).toMatchObject({ actorType: 'SYSTEM', actorId: null, actorName: 'Tizim', ip: null });
  });

  it('kirmagan foydalanuvchi so‘rovi — «Mehmon»', async () => {
    const { service, written } = setup();
    await runWithRequestContext({ ip: '198.51.100.1', userAgent: null }, () => service.record({ action: 'auth.login_failed', section: 'auth' }));
    expect(written()[0]).toMatchObject({ actorType: 'GUEST', actorName: 'Mehmon', ip: '198.51.100.1' });
  });

  it('maxfiy qiymatlar yozilmaydi', async () => {
    const { service, written } = setup();
    await service.record({ action: 'setting.update', section: 'setting', changes: { botToken: '123:ABC', chatId: '-100' } });
    expect(JSON.stringify(written()[0].changes)).not.toContain('123:ABC');
  });

  it('o‘zgarish bo‘lmasa recordChange hech narsa yozmaydi', async () => {
    const { service, written } = setup();
    expect(await service.recordChange({ action: 'admin.update', section: 'admin', before: { role: 'ADMIN' }, after: { role: 'ADMIN' } })).toBe(false);
    expect(await service.recordChange({ action: 'admin.update', section: 'admin', before: { role: 'ADMIN' }, after: { role: 'MANAGER' } })).toBe(true);
    expect(written()).toHaveLength(1);
  });
});

describe('summarizeChanges («Tafsilot» ustuni)', () => {
  it('eski → yangi, sonlar bo‘shliq bilan, maydonlar o‘zbekcha', () => {
    expect(summarizeChanges({ price: { old: 239_000, new: 189_000 }, isActive: { old: true, new: false } })).toBe(
      "Narx: 239 000 → 189 000; Faol: ha → yo'q",
    );
  });

  it('oddiy qiymatlar va ichki maydonlar', () => {
    expect(summarizeChanges({ reason: "Noto'g'ri parol", 'meta.pixelId': { old: null, new: '123' } })).toBe(
      "Sabab: Noto'g'ri parol; meta › pixelId: — → 123",
    );
    expect(summarizeChanges(null)).toBe('');
  });
});
