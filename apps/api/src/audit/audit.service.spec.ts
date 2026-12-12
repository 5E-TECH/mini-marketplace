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
      'Narx: 239 000 → 189 000; Faol: ha → yoʻq',
    );
  });

  it('oddiy qiymatlar va ichki maydonlar', () => {
    expect(summarizeChanges({ reason: "Noto'g'ri parol", 'meta.pixelId': { old: null, new: '123' } })).toBe(
      "Sabab: Noto'g'ri parol; meta › Pixel ID: — → 123",
    );
    expect(summarizeChanges(null)).toBe('');
  });

  it('buyurtma tarixi: holat va qabul qilish usuli — buyurtma panelidagi nomlar bilan', () => {
    expect(summarizeChanges({ status: { old: 'NEW', new: 'CONFIRMED' }, deliveryMethod: { old: null, new: 'COURIER' } })).toBe(
      'Holat: Yangi → Tasdiqlandi; Qabul qilish usuli: — → Kuryer orqali',
    );
    expect(summarizeChanges({ role: { old: 'MANAGER', new: 'ADMIN' } })).toBe('Rol: Menejer → Administrator');
    // Panel bu matnni o'zgartirmasdan ko'rsatadi — «ʻ» panelning o'zidagidek (`deliveryLabel`: «Oʻzi olib ketadi»)
    expect(summarizeChanges({ deliveryMethod: { old: 'COURIER', new: 'PICKUP' }, address: { old: 'Chilonzor 5', new: null } })).toBe(
      'Qabul qilish usuli: Kuryer orqali → Oʻzi olib ketadi; Manzil: Chilonzor 5 → —',
    );
    expect(summarizeChanges({ status: { old: 'ACTIVE', new: 'DISABLED' }, scope: { old: 'PRODUCTS', new: 'ALL' } })).toBe(
      'Holat: Faol → Oʻchirilgan; Qamrov: Tanlangan mahsulotlar → Butun doʻkon',
    );
  });

  // a1-03: Excel'da ham ekrandagidek — texnik kalit, enum va matn belgisi chiqmaydi
  it('sozlamalar, sahifa, banner, shablon, reklama havolasi, tizim — nomlar va qiymatlar o‘zbekcha', () => {
    expect(summarizeChanges({ phone: { old: '+998901234567', new: '+998712000001' }, enabled: { old: true, new: false } })).toBe(
      'Telefon: +998 90 123 45 67 → +998 71 200 00 01; Yoqilgan: ha → yoʻq',
    );
    expect(summarizeChanges({ path: '/aksiya', textUz: 'Chegirma', textRu: null, tashkentCity: { old: 35_000, new: 30_000 } })).toBe(
      'Havola: /aksiya; Matn (uz): Chegirma; Matn (ru): —; Toshkent shahri: 35 000 → 30 000',
    );
    // To'lov matni, sahifa va shablon matni — belgi o'rniga nima bo'lgani
    expect(summarizeChanges({ uz: { old: '#830fecfe', new: '#9b267593' }, ru: { old: null, new: '#9b267593' } })).toBe('UZ: oʻzgartirildi; RU: kiritildi');
    expect(
      summarizeChanges({
        titleUz: { old: 'Eski', new: 'Yangi' },
        showInFooter: { old: true, new: false },
        contentUz: { old: 'matn #5af1d89e', new: 'matn #b9d12e60' },
        contentRu: { old: 'matn #5af1d89e', new: null },
        status: { old: 'DRAFT', new: 'PUBLISHED' },
      }),
    ).toBe('Sarlavha (uz): Eski → Yangi; Footerda: ha → yoʻq; Matn (uz): oʻzgartirildi; Matn (ru): oʻchirildi; Holat: Qoralama → Nashr etilgan');
    expect(summarizeChanges({ slug: 'yangi-sahifa', status: 'DRAFT' })).toBe('Havola: yangi-sahifa; Holat: Qoralama');
    expect(summarizeChanges({ status: { old: 'ACTIVE', new: 'ENDED' } })).toBe('Holat: Faol → Tugagan');
    expect(summarizeChanges({ faq: { old: '3 ta #3f9ba6c6', new: '4 ta #c78e5eef' } })).toBe('Savol-javob: 3 ta → 4 ta');
    // Banner: eski yozuvlardagi bog'langan yozuv nusxasi («desktopImage › …») chiqmaydi
    expect(
      summarizeChanges({
        targetType: { old: 'CATEGORY', new: 'URL' },
        url: { old: null, new: '/catalog/kiyim' },
        desktopImageId: { old: 54, new: 55 },
        'desktopImage.id': { old: null, new: 55 },
        'mobileImage.storageKey': { old: null, new: 'banners/55/asl.png' },
        'promotion.id': { old: null, new: 6 },
        endsAt: { old: null, new: '2026-12-31T18:59:00.000Z' },
      }),
    ).toBe('Qayerga olib boradi: Kategoriya → Boshqa havola; Havola: — → /catalog/kiyim; Rasm (kompyuter): 54 → 55; Tugashi: — → 31.12.2026 23:59');
    expect(summarizeChanges({ order: [3, 1, 2] })).toBe('Tartib: 3, 1, 2');
    expect(summarizeChanges({ isShared: true, usageCount: 2, updatedProducts: 2 })).toBe('Umumiy blok: ha; Ishlatilgan mahsulotlar: 2; Yangilangan mahsulotlar: 2');
    expect(summarizeChanges({ url: 'https://nafis.uz/?utm_source=instagram' })).toBe('Havola: https://nafis.uz/?utm_source=instagram');
    expect(summarizeChanges({ pages: 5, admins: 2, createdAdminId: 1 })).toBe('Sahifalar: 5; Adminlar: 2; Yaratilgan admin: 1');
    expect(summarizeChanges({ BANNERS: { old: '1', new: '2 (yashirin)' } })).toBe('Slayder (bannerlar): 1 → 2 (yashirin)');
    expect(summarizeChanges({ capiTokenEnc: { old: '[yashirilgan]', new: '[yashirilgan]' } })).toBe('Conversions API tokeni: almashtirildi');
  });
});
