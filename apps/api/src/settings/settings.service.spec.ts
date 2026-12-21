import type { ConfigService } from '@nestjs/config';
import { vi } from 'vitest';
import type { AuditService } from '../audit/audit.service.js';
import { ValidationException } from '../common/errors.js';
import type { Env } from '../config/env.js';
import { EditorService } from '../editor/editor.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { StorageService } from '../storage/storage.service.js';
import { SettingsService } from './settings.service.js';

const TOKEN = 'EAAGm0PX4ZCpsBAFakeCapiTokenForUnitTests1234Zx9Q';

function setup(initial: Record<string, unknown> = {}) {
  const store = new Map<string, unknown>(Object.entries(initial));
  const update = vi.fn(({ where, data }: { where: { key: string }; data: { value: unknown } }) => {
    if (!store.has(where.key)) return Promise.reject(new Error('Yozuv yo‘q — avval bo‘sh yozuv qo‘shilishi kerak'));
    store.set(where.key, data.value);
    return Promise.resolve({});
  });
  const tx = {
    // INSERT … ON CONFLICT DO NOTHING — yozuv bo'lmasa bo'sh qiymat bilan
    $executeRaw: vi.fn((_sql: TemplateStringsArray, key: string) => {
      if (!store.has(key)) store.set(key, {});
      return Promise.resolve(1);
    }),
    $queryRaw: vi.fn((_sql: TemplateStringsArray, key: string) => Promise.resolve(store.has(key) ? [{ value: store.get(key) }] : [])),
    setting: { update },
  };
  const prisma = {
    setting: {
      findUnique: vi.fn(({ where }: { where: { key: string } }) => Promise.resolve(store.has(where.key) ? { key: where.key, value: store.get(where.key) } : null)),
      findMany: vi.fn(() => Promise.resolve([...store.entries()].map(([key, value]) => ({ key, value })))),
    },
    $transaction: vi.fn((run: (client: typeof tx) => Promise<unknown>) => run(tx)),
  } as unknown as PrismaService;
  const recordChange = vi.fn((_entry: { before: unknown; after: unknown; entityLabel: string }) => Promise.resolve(true));
  const audit = { recordChange } as unknown as AuditService;
  const config = { get: () => 'unit-test-secret-at-least-32-characters!!' } as unknown as ConfigService<Env, true>;
  const editor = new EditorService({ publicUrl: (key: string) => `http://localhost:9100/nafis-media/${key}` } as unknown as StorageService);
  return { service: new SettingsService(prisma, audit, config, editor), store, recordChange };
}

describe('SettingsService', () => {
  it('faqat yuborilgan maydonlar o‘zgaradi; qolganlari saqlanadi', async () => {
    const { service, store } = setup({ delivery: { tashkentCity: 30_000, tashkentRegion: 45_000, otherRegions: null, freeFrom: 500_000, pickupAddress: { uz: 'Chilonzor', ru: null } } });
    expect(await service.update('delivery', { tashkentCity: 35_000 })).toMatchObject({ tashkentCity: 35_000, tashkentRegion: 45_000, freeFrom: 500_000, pickupAddress: { uz: 'Chilonzor' } });
    expect(store.get('delivery')).toMatchObject({ tashkentCity: 35_000, tashkentRegion: 45_000 });
  });

  it('TC6: CAPI tokeni — bazada shifrlangan; javobda va jurnalda faqat oxirgi 4 belgi / yashirin', async () => {
    const { service, store, recordChange } = setup({ meta: { pixelId: null, capiToken: null } });
    const view = await service.update('meta', { pixelId: '123456789012345', capiToken: TOKEN });
    expect(view).toEqual({ pixelId: '123456789012345', domainVerification: null, testEventCode: null, capiToken: { set: true, hint: '…Zx9Q', unreadable: false } });
    const stored = store.get('meta') as Record<string, unknown>;
    expect(JSON.stringify(stored)).not.toContain(TOKEN);
    expect(stored).not.toHaveProperty('capiToken');
    expect(stored.capiTokenEnc).toMatch(/^v1\./);
    expect(await service.metaCapiToken()).toBe(TOKEN);
    // Jurnalga «capiTokenEnc» o'zgarishi yoziladi — redaksiya kalit nomi (token) bo'yicha
    expect(Object.keys(recordChange.mock.calls[0]![0].after as object)).toContain('capiTokenEnc');

    expect(await service.update('meta', { capiToken: null })).toMatchObject({ capiToken: { set: false, hint: null } });
    expect(await service.metaCapiToken()).toBeNull();
  });

  it('noto‘g‘ri kiritma → maydon nomi bilan; bo‘sh — «Kamida bitta maydon»', async () => {
    const { service } = setup();
    const error = (await service.update('announcement', { path: 'javascript:alert(1)' }).catch((e: unknown) => e)) as ValidationException;
    expect(error).toBeInstanceOf(ValidationException);
    expect(error.fields).toEqual([{ field: 'path', message: expect.stringContaining('https://') }]);
    expect(((await service.update('delivery', { tashkentCity: -1 }).catch((e: unknown) => e)) as ValidationException).fields?.[0]?.field).toBe('tashkentCity');
    expect(((await service.update('shop', { phone: '12345' }).catch((e: unknown) => e)) as ValidationException).fields?.[0]?.field).toBe('phone');
    await expect(service.update('languages', {})).rejects.toMatchObject({ code: 'NOTHING_TO_UPDATE' });
  });

  it('telefon va ijtimoiy tarmoqlar normallashtiriladi', async () => {
    const { service } = setup();
    expect(await service.update('shop', { phone: '71 200 00 00', telegram: '@nafis_uz', instagram: '@nafis.uz' })).toMatchObject({
      phone: '+998712000000',
      telegram: 'nafis_uz',
      instagram: 'nafis.uz',
      name: 'Tarvuz market',
    });
  });

  it('Telegram va Instagram xatosida misol — yangi brend nomlari (admin xabari bilan bir xil), misolning o‘zi qabul qilinadi', async () => {
    const { service } = setup();
    const error = (await service.update('shop', { telegram: 'ab', instagram: 'a b' }).catch((e: unknown) => e)) as ValidationException;
    expect(error.fields).toEqual([
      { field: 'telegram', message: 'Telegram nomi: 5–32 belgi, masalan tarvuz_market' },
      { field: 'instagram', message: 'Instagram nomi, masalan tarvuz.market' },
    ]);
    expect(await service.update('shop', { telegram: 'tarvuz_market', instagram: 'tarvuz.market' })).toMatchObject({
      telegram: 'tarvuz_market',
      instagram: 'tarvuz.market',
    });
  });

  it('bosh sahifa SEO: bo‘sh matn → null, uzunligi cheklangan, faqat yuborilgan maydon o‘zgaradi', async () => {
    const { service, recordChange } = setup();
    expect(await service.get('seo')).toEqual({ seoTitleUz: null, seoTitleRu: null, seoDescriptionUz: null, seoDescriptionRu: null });
    expect(await service.update('seo', { seoTitleUz: '  Tarvuz market — atirlar  ', seoTitleRu: '' })).toEqual({
      seoTitleUz: 'Tarvuz market — atirlar',
      seoTitleRu: null,
      seoDescriptionUz: null,
      seoDescriptionRu: null,
    });
    expect(await service.update('seo', { seoDescriptionRu: 'Духи и интимные товары' })).toMatchObject({ seoTitleUz: 'Tarvuz market — atirlar', seoDescriptionRu: 'Духи и интимные товары' });
    expect(recordChange.mock.calls[0]![0].entityLabel).toBe('Bosh sahifa: Google sarlavhasi va tavsifi');
    const error = (await service.update('seo', { seoTitleRu: 'a'.repeat(201), seoDescriptionUz: 'a'.repeat(501), robots: 'noindex' }).catch((e: unknown) => e)) as ValidationException;
    expect(new Set(error.fields?.map((field) => field.field))).toEqual(new Set(['seoTitleRu', 'seoDescriptionUz', 'robots']));
  });

  it('jurnalda katta matn o‘rniga qisqa belgi (o‘zgargani ko‘rinadi)', async () => {
    const { service, recordChange } = setup();
    const doc = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
    await service.update('deliveryTerms', { uz: doc('Eski matn') });
    await service.update('deliveryTerms', { uz: doc('Yangi matn') });
    const { before, after } = recordChange.mock.calls[1]![0] as { before: { uz: string }; after: { uz: string } };
    expect(before.uz).toMatch(/^#[0-9a-f]{8}$/);
    expect(after.uz).not.toBe(before.uz);
  });
});
