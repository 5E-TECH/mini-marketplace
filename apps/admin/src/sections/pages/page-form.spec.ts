import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Page } from '@/api/pages';
import { PAGE_SLUG_MAX, PAGE_SLUG_PATTERN } from '@/api/pages';
import { updatedLabel } from './format';
import {
  applyDraft,
  changedFields,
  conflictingFields,
  draftPayload,
  effectiveSlug,
  mergeChanges,
  NEW_PAGE_VALUES,
  pageInput,
  pageValues,
  parseDraft,
  slugError,
  slugFromTitle,
  type PageFormValues,
} from './page-form';

const doc = (text: string) => ({
  type: 'doc' as const,
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

const page = (patch: Partial<Page> = {}): Page => ({
  id: 7,
  slug: 'qaytarish',
  titleUz: 'Qaytarish',
  titleRu: null,
  contentUz: doc('Matn'),
  contentRu: null,
  status: 'PUBLISHED',
  statusLabel: 'Nashr etilgan',
  showInFooter: false,
  position: 5,
  seoTitleUz: null,
  seoTitleRu: null,
  seoDescriptionUz: null,
  seoDescriptionRu: null,
  draft: null,
  draftSavedAt: null,
  version: 3,
  publishedAt: null,
  createdAt: '2026-11-01T10:00:00.000Z',
  updatedAt: '2026-11-01T10:00:00.000Z',
  isSystem: false,
  languages: { uz: true, ru: false },
  warnings: [],
  ...patch,
});

describe('pageInput — API tanasi', () => {
  it('yangi sahifa: hamma maydon, bo‘sh matn → null, bo‘sh manzil yuborilmaydi (API sarlavhadan oladi)', () => {
    const values: PageFormValues = { ...NEW_PAGE_VALUES, titleUz: '  Qaytarish shartlari ', titleRu: '   ' };
    expect(pageInput(values, null)).toEqual({
      titleUz: 'Qaytarish shartlari',
      titleRu: null,
      contentUz: null,
      contentRu: null,
      status: 'DRAFT',
      showInFooter: false,
      seoTitleUz: null,
      seoTitleRu: null,
      seoDescriptionUz: null,
      seoDescriptionRu: null,
    });
    expect(pageInput({ ...values, slug: ' Qaytarish-30 ' }, null).slug).toBe('qaytarish-30');
  });

  it('mavjud sahifa: faqat o‘zgargan maydonlar; bo‘sh joy va bo‘sh hujjat — o‘zgarish emas', () => {
    const base = pageValues(page());
    expect(pageInput({ ...base, titleUz: 'Qaytarish  ', contentRu: doc('') }, base)).toEqual({});
    expect(pageInput({ ...base, titleRu: 'Возврат', showInFooter: true }, base)).toEqual({
      titleRu: 'Возврат',
      showInFooter: true,
    });
    // Matn o'chirildi — null (API ham bo'sh matnni null saqlaydi)
    expect(pageInput({ ...base, contentUz: doc('') }, base)).toEqual({ contentUz: null });
  });

  it('doimiy sahifaning manzili yuborilmaydi', () => {
    const base = pageValues(page({ slug: 'aloqa', isSystem: true }));
    expect(pageInput({ ...base, slug: 'boshqa', titleUz: 'Bogʻlanish' }, base, true)).toEqual({
      titleUz: 'Bogʻlanish',
    });
    expect(pageInput({ ...base, slug: 'boshqa' }, base, false)).toEqual({ slug: 'boshqa' });
  });

  it('mavjud sahifada manzil tozalansa — sarlavhadan olinadi (API bo‘sh manzilni o‘zgartirmaydi)', () => {
    const base = pageValues(page());
    // Sarlavha o'sha — manzil ham o'sha: o'zgarish yo'q
    expect(effectiveSlug({ slug: '', titleUz: 'Qaytarish' })).toBe('qaytarish');
    expect(changedFields({ ...base, slug: '' }, base)).toEqual([]);
    expect(pageInput({ ...base, slug: '' }, base)).toEqual({});
    // Sarlavha o'zgardi — yangi manzil yuboriladi
    const renamed = { ...base, slug: '', titleUz: 'Qaytarish shartlari' };
    expect(changedFields(renamed, base).sort()).toEqual(['slug', 'titleUz']);
    expect(pageInput(renamed, base)).toEqual({ titleUz: 'Qaytarish shartlari', slug: 'qaytarish-shartlari' });
  });
});

describe('o‘zgarishni aniqlash', () => {
  it('JSONB kalitlar tartibi o‘zgarishi — o‘zgarish emas, matn o‘zgarishi — o‘zgarish', () => {
    const base = pageValues(page());
    const reordered = { content: doc('Matn').content, type: 'doc' } as unknown as PageFormValues['contentUz'];
    expect(changedFields({ ...base, contentUz: reordered }, base)).toEqual([]);
    expect(changedFields({ ...base, contentUz: doc('Matn 2') }, base)).toEqual(['contentUz']);
    expect(changedFields({ ...base, slug: 'QAYTARISH ' }, base)).toEqual([]);
  });
});

describe('uch tomonlama birlashtirish (409)', () => {
  it('boshqa admin o‘zgartirgani olinadi, bizniki qoladi; ikkalasi o‘zgartirgani — bizniki va ro‘yxatda', () => {
    const from = pageValues(page());
    const ours = { ...from, contentUz: doc('Bizning matn'), titleUz: 'Biz' };
    const theirs = { ...from, titleUz: 'Ular', showInFooter: true };
    const merged = mergeChanges(from, ours, theirs);
    expect(merged.contentUz).toEqual(doc('Bizning matn'));
    expect(merged.titleUz).toBe('Biz');
    expect(merged.showInFooter).toBe(true);
    expect(conflictingFields(from, ours, theirs)).toEqual(['titleUz']);
    // Bir xil qiymatga o'zgartirgan bo'lsa — to'qnashuv emas
    expect(conflictingFields(from, ours, { ...theirs, titleUz: 'Biz' })).toEqual([]);
  });
});

describe('avtosaqlangan qoralama', () => {
  const admin = { id: 1, fullName: 'Administrator' };

  it('saqlanadigan shakl → o‘qish: qiymatlar, o‘zgargan maydonlar, meta', () => {
    const base = pageValues(page());
    const values = { ...base, contentUz: doc('Yangi') };
    const payload = draftPayload(values, base, admin, 3);
    expect(payload.contentUz).toEqual(doc('Yangi'));
    const draft = parseDraft(payload, '2026-12-01T10:00:00.000Z');
    expect(draft).toEqual({
      values,
      changed: ['contentUz'],
      meta: { adminId: 1, adminName: 'Administrator', version: 3, savedAt: '2026-12-01T10:00:00.000Z' },
    });
  });

  it('eskirgan qoralama: faqat unda o‘zgargan maydonlar joriy holat ustiga qo‘yiladi', () => {
    const base = pageValues(page());
    const draft = parseDraft(
      draftPayload({ ...base, contentUz: doc('Yangi') }, base, admin, 3),
      '2026-12-01T10:00:00Z',
    )!;
    const current = { ...base, titleUz: 'Boshqa admin nomi', showInFooter: true };
    expect(applyDraft(draft, current)).toEqual({ ...current, contentUz: doc('Yangi') });
  });

  it('buzilgan yoki begona yozuv e‘tiborsiz qoladi', () => {
    expect(parseDraft(null)).toBeNull();
    expect(parseDraft({})).toBeNull();
    expect(parseDraft({ titleUz: 'x' })).toBeNull();
    expect(
      parseDraft({ _draft: { v: 2, meta: { adminId: 1, version: 1, savedAt: '2026-12-01T10:00:00Z' } } }),
    ).toBeNull();
    // Vaqt yo'q
    expect(parseDraft({ _draft: { v: 1, meta: { adminId: 1, version: 1 } } })).toBeNull();
    // Noma'lum maydon nomi tashlanadi
    const parsed = parseDraft(
      { titleUz: 'x', _draft: { v: 1, changed: ['titleUz', 'hack'], meta: { adminId: 1, version: 1 } } },
      '2026-12-01T10:00:00Z',
    );
    expect(parsed?.changed).toEqual(['titleUz']);
  });
});

describe('manzil', () => {
  let apiSlugify: (text: string) => string;
  beforeAll(async () => {
    // API qoidasi bilan bir xilmi — API manbasidan. Yo'l o'zgaruvchida: admin `tsc` uni tekshirmasin, Vite esa
    // `new URL('…', import.meta.url)` ni asset manziliga aylantirmasin
    const api = (file: string) => new URL(`../../../../api/src/common/${file}`, import.meta.url).pathname;
    ({ slugify: apiSlugify } = (await import(/* @vite-ignore */ api('slug.ts'))) as {
      slugify: (text: string) => string;
    });
  });

  it('sarlavhadan manzil API `slugify` bilan bir xil', () => {
    for (const title of [
      'Qaytarish shartlari',
      'Toʻlov va yetkazib berish',
      'Oʻg‘il bolalar uchun: 3–7 yosh!',
      'Доставка и оплата',
      'ADM11 Test',
      '  ',
      'a'.repeat(120) + ' ' + 'b'.repeat(120),
    ]) {
      expect(slugFromTitle(title)).toBe(apiSlugify(title));
    }
  });

  it('uzunlik chegarasi bazadagi ustun bilan bir xil (`pages.slug VARCHAR(n)`)', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const schema = readFileSync(resolve(here, '../../../../api/prisma/schema.prisma'), 'utf8');
    const model = /model Page \{([\s\S]*?)\n\}/.exec(schema)?.[1] ?? '';
    const column = /^\s*slug\s+String\b.*@db\.VarChar\((\d+)\)/m.exec(model);
    expect(Number(column?.[1])).toBe(PAGE_SLUG_MAX);
  });

  it('tekshiruv: API qoidasi (kichik lotin, raqam, bitta tire)', () => {
    const check = (slug: string) => slugError(slug, PAGE_SLUG_PATTERN, PAGE_SLUG_MAX);
    expect(check('')).toBeNull();
    expect(check('qaytarish-shartlari')).toBeNull();
    expect(check('Qaytarish')).toBeNull();
    expect(check('qaytarish shartlari')).toMatch(/kichik lotin/);
    expect(check('qaytarish--shartlari')).toMatch(/kichik lotin/);
    expect(check('-qaytarish')).toMatch(/kichik lotin/);
    expect(check('oʻzbek')).toMatch(/kichik lotin/);
    // Bazadagi ustun — VARCHAR(120) (API sxemasi 200 ni o'tkazadi, Postgres rad etadi)
    expect(PAGE_SLUG_MAX).toBe(120);
    expect(check('a'.repeat(PAGE_SLUG_MAX))).toBeNull();
    expect(check('a'.repeat(PAGE_SLUG_MAX + 1))).toBe('Koʻpi bilan 120 belgi');
  });
});

describe('«Oxirgi oʻzgarish»', () => {
  /** Bugungi Toshkent kunining 12:00 i (real soatdan) — kun chegarasiga yaqin vaqtda ham barqaror */
  const noonToday = () =>
    new Date(`${new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Tashkent' })}T12:00:00+05:00`);

  it('bugun, kecha, shu yil va boshqa yil', () => {
    const now = noonToday();
    const at = (hoursAgo: number) => new Date(now.getTime() - hoursAgo * 3_600_000).toISOString();
    expect(updatedLabel(at(1), now)).toBe('Bugun, 11:00');
    expect(updatedLabel(at(24 + 3), now)).toBe('Kecha, 09:00');
    const year = now.getUTCFullYear();
    const lastYear = new Date(`${year - 1}-11-12T14:20:00+05:00`).toISOString();
    expect(updatedLabel(lastYear, now)).toBe(`12-noyabr ${year - 1}, 14:20`);
    // Shu yilning boshqa kuni (bugun yoki kecha bo'lmasa) — yilsiz
    const sameYear = new Date(`${year}-01-01T08:05:00+05:00`);
    if (now.getTime() - sameYear.getTime() > 2 * 86_400_000) {
      expect(updatedLabel(sameYear.toISOString(), now)).toBe('1-yanvar, 08:05');
    }
    expect(updatedLabel('yaroqsiz', now)).toBe('—');
  });
});
