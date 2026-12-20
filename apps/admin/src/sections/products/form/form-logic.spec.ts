import { afterEach, describe, expect, it } from 'vitest';
import type { Admin } from '@/api/types';
import { adPagePath, buildAdLink, normalizeCampaign } from './ad-link';
import {
  applyDraft,
  chooseDraft,
  conflictingFields,
  draftToJson,
  localDraftKey,
  makeDraft,
  mergeChanges,
  nextEditor,
  otherEditor,
  parseDraft,
  readLocalDraft,
  savedAtLabel,
  writeLocalDraft,
} from './drafts';
import { docToPlainText, hasDocContent, isPlainDoc, plainTextToDoc } from './editor-doc';
import { sharePreview } from './share-preview';
import {
  comparable,
  copyUzToRu,
  emptyValues,
  fieldLabel,
  fieldLang,
  numberProblem,
  parseNumberInput,
  PRICE_RULES,
  STOCK_RULES,
  toInput,
  toPatch,
  withDefaults,
  type ProductFormValues,
} from './values';

const ADMIN: Admin = { id: 1, login: 'admin', fullName: 'Administrator', role: 'ADMIN' };
const OTHER: Admin = { id: 2, login: 'aziz', fullName: 'Aziz Karimov', role: 'MANAGER' };

const values = (patch: Partial<ProductFormValues> = {}): ProductFormValues => ({
  ...emptyValues(),
  nameUz: 'Paxta futbolka',
  price: 239_000,
  ...patch,
});

describe('son maydonlari (C: narxga harf, manfiy, 0 → xabar)', () => {
  it('yozilgan matn → son', () => {
    expect(parseNumberInput('239 000')).toBe(239_000);
    expect(parseNumberInput('239.000')).toBe(239_000);
    expect(parseNumberInput('1,250,000')).toBe(1_250_000);
    expect(parseNumberInput('  ')).toBeNull();
    expect(parseNumberInput('12a')).toBe('12a');
    expect(parseNumberInput('-5')).toBe('-5');
  });

  it('xato xabarlari', () => {
    expect(numberProblem('abc', PRICE_RULES)).toBe('Faqat raqam kiriting');
    expect(numberProblem('-100', PRICE_RULES)).toBe('Manfiy boʻlmasligi kerak');
    expect(numberProblem('99,5', PRICE_RULES)).toBe('Butun son kiriting');
    expect(numberProblem(0, PRICE_RULES)).toBe('Narx 0 dan katta boʻlishi kerak');
    expect(numberProblem(0, STOCK_RULES)).toBeNull();
    expect(numberProblem(3_000_000_000, PRICE_RULES)).toBe('Juda katta qiymat');
    expect(numberProblem(239_000, PRICE_RULES)).toBeNull();
  });
});

describe('API tanasi', () => {
  it('yangi mahsulot: bo‘sh matn → null, bo‘sh artikul yuborilmaydi, bo‘sh xususiyat qatori tashlanadi', () => {
    const body = toInput(
      values({
        nameRu: '  ',
        sku: ' nf-77 ',
        attributes: [
          { nameUz: 'Material', nameRu: '', valueUz: '100% paxta', valueRu: '' },
          { nameUz: '', nameRu: '', valueUz: '', valueRu: '' },
        ],
        images: [{ mediaId: 5, url: '/m/5.jpg', thumbnailUrl: null, altUz: null, altRu: null }],
        costPrice: 120_000,
      }),
      { withCost: true },
    );
    expect(body).toMatchObject({
      nameUz: 'Paxta futbolka',
      nameRu: null,
      sku: 'NF-77',
      price: 239_000,
      costPrice: 120_000,
      attributes: [{ nameUz: 'Material', nameRu: null, valueUz: '100% paxta', valueRu: null }],
      images: [{ mediaId: 5, altUz: null, altRu: null }],
      deliveryTermsUz: null,
    });
    expect(body).not.toHaveProperty('slug');
  });

  it('qidiruv soʻzlari: yangi mahsulotda doim (boʻsh — null), tahrirlashda faqat oʻzgarsa', () => {
    expect(toInput(values(), { withCost: true })).toHaveProperty('searchKeywords', null);
    expect(toInput(values({ searchKeywords: ' духи, aromat ' }), { withCost: true })).toHaveProperty(
      'searchKeywords',
      'духи, aromat',
    );
    const base = values({ searchKeywords: 'духи' });
    expect(toPatch(base, { ...base, searchKeywords: 'духи, hid' }, 2, { withCost: true })).toEqual({
      version: 2,
      searchKeywords: 'духи, hid',
    });
    expect(toPatch(base, { ...base, searchKeywords: '  ' }, 2, { withCost: true })).toEqual({
      version: 2,
      searchKeywords: null,
    });
    expect(comparable({ ...base, searchKeywords: ' духи ' })).toBe(comparable(base));
    expect(withDefaults({ searchKeywords: 'gel' }).searchKeywords).toBe('gel');
    expect(withDefaults({ searchKeywords: 5 }).searchKeywords).toBe('');
  });

  it('menejer tannarxni yubormaydi (o‘chirib ham yubormaydi)', () => {
    expect(toInput(values({ costPrice: 1 }), { withCost: false })).not.toHaveProperty('costPrice');
  });

  it('tahrirlash: faqat o‘zgargan maydonlar va versiya', () => {
    const base = values({ stock: 5 });
    const patch = toPatch(base, { ...base, price: 199_000, nameRu: 'Футболка' }, 3, { withCost: true });
    expect(patch).toEqual({ version: 3, price: 199_000, nameRu: 'Футболка' });
  });

  it('«Umumiy matn» tanlansa — alohida matn tozalanadi', () => {
    const doc = plainTextToDoc('Toshkent boʻylab 1 kun');
    const base = values({ deliveryMode: 'custom', deliveryTermsUz: doc });
    const patch = toPatch(base, { ...base, deliveryMode: 'default' }, 1, { withCost: true });
    expect(patch).toEqual({ version: 1, deliveryTermsUz: null });
  });

  it('o‘zgarish bormi: bo‘shliqlar va yashirin matn hisobga olinmaydi', () => {
    const base = values();
    expect(comparable({ ...base, nameUz: 'Paxta futbolka  ' })).toBe(comparable(base));
    expect(comparable({ ...base, deliveryTermsUz: plainTextToDoc('x') })).toBe(comparable(base));
    expect(comparable({ ...base, nameUz: 'Boshqa' })).not.toBe(comparable(base));
  });
});

describe('ruscha nusxa (TC5)', () => {
  it('o‘zbekcha matnlar ruscha maydonlarga', () => {
    const doc = plainTextToDoc('Batafsil');
    const copied = copyUzToRu(
      values({
        shortDescriptionUz: 'Qisqa',
        descriptionUz: doc,
        seoTitleUz: 'SEO',
        attributes: [{ nameUz: 'Rang', nameRu: '', valueUz: 'Oq', valueRu: '' }],
      }),
    );
    expect(copied).toMatchObject({
      nameRu: 'Paxta futbolka',
      shortDescriptionRu: 'Qisqa',
      descriptionRu: doc,
      seoTitleRu: 'SEO',
      attributes: [{ nameUz: 'Rang', nameRu: 'Rang', valueUz: 'Oq', valueRu: 'Oq' }],
    });
    // Qidiruv so'zlari tilga bog'liq emas — nusxalashga kirmaydi
    expect(copyUzToRu(values({ searchKeywords: 'духи' }))).not.toHaveProperty('searchKeywords');
  });
});

describe('xato maydon nomlari (TC2)', () => {
  it('ro‘yxatdagi nom va til', () => {
    expect(fieldLabel(['attributes', 2, 'valueUz'])).toBe('Xususiyatlar, 3-qator: qiymati');
    expect(fieldLabel(['price'])).toBe('Narx');
    expect(fieldLang(['nameRu'])).toBe('ru');
    expect(fieldLang(['attributes', 0, 'nameUz'])).toBe('uz');
    expect(fieldLang(['price'])).toBeNull();
    // Tilga bog'liq emas: xato bo'lsa uz/ru tabi almashmaydi
    expect(fieldLang(['searchKeywords'])).toBeNull();
    expect(fieldLabel(['searchKeywords'])).toBe('Qidiruv soʻzlari');
  });
});

describe('to‘liq tavsif (oddiy matn ↔ hujjat)', () => {
  it('xatboshi va qator ko‘chishi', () => {
    const doc = plainTextToDoc('Birinchi qator\nikkinchi\n\nYangi xatboshi')!;
    expect(isPlainDoc(doc)).toBe(true);
    expect(docToPlainText(doc)).toBe('Birinchi qator\nikkinchi\n\nYangi xatboshi');
    expect(plainTextToDoc('   ')).toBeNull();
    expect(hasDocContent({ type: 'doc', content: [{ type: 'paragraph' }] })).toBe(false);
  });

  it('formatlangan hujjat oddiy emas', () => {
    const doc = {
      type: 'doc' as const,
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Qalin', marks: [{ type: 'bold' }] }] }],
    };
    expect(isPlainDoc(doc)).toBe(false);
    expect(docToPlainText(doc)).toBe('Qalin');
  });
});

describe('reklama havolasi (TC8)', () => {
  it('buyurtma va mahsulot sahifasi, UTM', () => {
    expect(
      buildAdLink({
        siteUrl: 'https://nafis.uz/',
        path: '/uz/order/paxta',
        source: 'instagram',
        campaign: 'Kuzgi aksiya',
      }),
    ).toBe(
      'https://nafis.uz/uz/order/paxta?utm_source=instagram&utm_medium=paid_social&utm_campaign=kuzgi_aksiya&utm_content={{ad.name}}',
    );
    expect(
      buildAdLink({ siteUrl: 'https://nafis.uz', path: '/uz/product/paxta', source: 'telegram', campaign: 'yangi' }),
    ).toBe('https://nafis.uz/uz/product/paxta?utm_source=telegram&utm_medium=social&utm_campaign=yangi');
    expect(
      buildAdLink({ siteUrl: 'https://nafis.uz', path: '/uz/order/x', source: 'facebook', campaign: '!!' }),
    ).toBeNull();
    expect(normalizeCampaign('Осенняя акция')).toBe('osennyaya_aktsiya');
  });

  it('eʼlon nomi oʻchirilsa — utm_content yoʻq; Telegram uchun hech qachon', () => {
    const input = { siteUrl: 'https://nafis.uz', path: '/uz/order/x', campaign: 'k' } as const;
    expect(buildAdLink({ ...input, source: 'facebook', adName: false })).toBe(
      'https://nafis.uz/uz/order/x?utm_source=facebook&utm_medium=paid_social&utm_campaign=k',
    );
    expect(buildAdLink({ ...input, source: 'telegram', adName: true })).toBe(
      'https://nafis.uz/uz/order/x?utm_source=telegram&utm_medium=social&utm_campaign=k',
    );
  });

  it('sahifa yoʻli API bilan bir xil (ad-links.service `resolveTarget`, `adLinkUrl`)', () => {
    expect(adPagePath({ type: 'ORDER_PAGE', slug: 'paxta' })).toBe('/uz/order/paxta');
    expect(adPagePath({ type: 'PRODUCT_PAGE', slug: 'paxta' }, 'ru')).toBe('/ru/product/paxta');
    expect(adPagePath({ type: 'CATEGORY', slug: 'kiyim' })).toBe('/uz/catalog/kiyim');
    expect(adPagePath({ type: 'PROMOTION', id: 3 })).toBe('/uz/promotions?promotion=3');
    expect(adPagePath({ type: 'HOME' })).toBe('/uz');
    expect(
      buildAdLink({
        siteUrl: 'https://nafis.uz',
        path: adPagePath({ type: 'PROMOTION', id: 3 }),
        source: 'telegram',
        campaign: 'k',
      }),
    ).toBe('https://nafis.uz/uz/promotions?promotion=3&utm_source=telegram&utm_medium=social&utm_campaign=k');
    expect(
      buildAdLink({
        siteUrl: 'https://nafis.uz',
        path: adPagePath({ type: 'HOME' }),
        source: 'telegram',
        campaign: 'k',
      }),
    ).toBe('https://nafis.uz/uz?utm_source=telegram&utm_medium=social&utm_campaign=k');
  });
});

describe('ulashishdagi ko‘rinish (TC10 — saytdagi OG bilan bir xil)', () => {
  const image = { mediaId: 1, url: 'https://cdn/1.jpg', thumbnailUrl: null, altUz: null, altRu: null };

  it('aksiyada — chegirmali narx, tavsif — SEO, bo‘lmasa qisqa tavsif', () => {
    const preview = sharePreview(values({ shortDescriptionUz: 'Qisqa', images: [image] }), 'uz', {
      savedPrice: 239_000,
      salePrice: 189_000,
    });
    expect(preview).toEqual({
      title: 'Paxta futbolka — 189\u00A0000\u00A0soʻm',
      description: 'Qisqa',
      imageUrl: 'https://cdn/1.jpg',
      searchTitle: 'Paxta futbolka — Tarvuz market',
    });
  });

  it('ruscha bo‘sh — o‘zbekchasi; tavsif yo‘q — sayt tavsifi', () => {
    const preview = sharePreview(values({ seoTitleUz: 'Futbolka' }), 'ru', { savedPrice: null, salePrice: null });
    expect(preview.title).toBe('Paxta futbolka — 239\u00A0000\u00A0сум');
    expect(preview.description).toMatch(/^Paxta futbolka\. Качественные товары/);
    expect(preview.searchTitle).toBe('Futbolka — Tarvuz market');
  });
});

describe('qoralama (TC9, C: ikki admin)', () => {
  afterEach(() => localStorage.clear());

  it('saqlash va o‘qish: forma qiymatlari yuqori darajada (API muharrir maydonini tozalaydi)', () => {
    const draft = makeDraft(values({ nameRu: 'Футболка' }), values(), ADMIN, 4);
    const json = draftToJson(draft);
    expect(json).toMatchObject({ nameUz: 'Paxta futbolka', nameRu: 'Футболка', _draft: { v: 1 } });
    expect(parseDraft(JSON.parse(JSON.stringify(json)))).toEqual(draft);
    const key = localDraftKey(null, ADMIN.id);
    expect(writeLocalDraft(key, draft)).toBe(true);
    expect(readLocalDraft(key)).toEqual(draft);
  });

  it('buzilgan yoki eski qoralama — e’tiborsiz; noto‘g‘ri tur — standart qiymat', () => {
    expect(parseDraft({ nameUz: 'x' })).toBeNull();
    expect(parseDraft('matn')).toBeNull();
    const parsed = parseDraft({
      nameUz: 5,
      status: 'FOO',
      images: [{ mediaId: 'x' }, { mediaId: 3, url: '/3.jpg' }],
      _draft: { v: 1, meta: { adminId: 1, savedAt: '2026-12-08T09:00:00.000Z' } },
    })!;
    expect(parsed.values.nameUz).toBe('');
    expect(parsed.values.status).toBe('DRAFT');
    expect(parsed.values.images).toEqual([{ mediaId: 3, url: '/3.jpg', thumbnailUrl: null, altUz: null, altRu: null }]);
  });

  it('qaysi qoralama: avval o‘ziniki; eski versiya yoki boshqa adminniki o‘zi tiklanmaydi', () => {
    const mine = makeDraft(values(), values(), ADMIN, 3);
    const theirs = {
      ...makeDraft(values(), values(), OTHER, 3),
      meta: { ...mine.meta, adminId: 2, savedAt: '2099-01-01T00:00:00.000Z' },
    };
    expect(
      chooseDraft(
        [
          { draft: mine, source: 'local' },
          { draft: theirs, source: 'server' },
        ],
        { adminId: 1, version: 3 },
      ),
    ).toMatchObject({ source: 'local', automatic: true, reason: null });
    expect(chooseDraft([{ draft: mine, source: 'local' }], { adminId: 1, version: 4 })).toMatchObject({
      automatic: false,
      reason: 'outdated',
    });
    expect(chooseDraft([{ draft: theirs, source: 'server' }], { adminId: 1, version: 3 })).toMatchObject({
      automatic: false,
      reason: 'other-admin',
    });
  });

  it('birlashtirish: o‘zgartirgan maydonlar qoladi, boshqalari yangi holatdan; ikkalasi o‘zgartirgani — ro‘yxat', () => {
    const from = values({ stock: 5 });
    const ours = { ...from, nameUz: 'Yangi nom', price: 199_000 };
    const theirs = { ...from, stock: 2, price: 209_000 };
    expect(mergeChanges(from, ours, theirs)).toEqual({ ...from, nameUz: 'Yangi nom', price: 199_000, stock: 2 });
    expect(conflictingFields(from, ours, theirs)).toEqual(['price']);
    const draft = makeDraft(ours, from, ADMIN, 1);
    expect(applyDraft(draft, theirs)).toEqual({ ...from, nameUz: 'Yangi nom', price: 199_000, stock: 2 });
  });

  it('birlashtirish forma qoidasi bilan: bo‘shliq, bo‘sh qator va yashirin matn — o‘zgarish emas (boshqa admin qiymati olinadi)', () => {
    const row = { nameUz: 'Material', nameRu: '', valueUz: 'Paxta', valueRu: '' };
    const from = values({ nameUz: 'Futbolka', attributes: [row] });
    const empty = { nameUz: '', nameRu: '', valueUz: '', valueRu: '' };
    const hidden = {
      type: 'doc' as const,
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Ertaga' }] }],
    };
    // Forma «toza»: nom oxirida bo'shliq, bo'sh qator, «Umumiy matn» tanlangan holda yozilgan alohida matn
    const ours = { ...from, nameUz: 'Futbolka ', attributes: [row, empty], deliveryTermsUz: hidden };
    const theirs = { ...from, nameUz: 'Oq futbolka', attributes: [{ ...row, valueUz: 'Zigʻir' }] };
    expect(comparable(ours)).toBe(comparable(from));
    expect(mergeChanges(from, ours, theirs)).toEqual(theirs);
    expect(conflictingFields(from, ours, theirs)).toEqual([]);
    // Haqiqiy o'zgarish baribir qoladi va ro'yxatga tushadi
    const edited = { ...ours, nameUz: 'Qora futbolka' };
    expect(mergeChanges(from, edited, theirs).nameUz).toBe('Qora futbolka');
    expect(conflictingFields(from, edited, theirs)).toEqual(['nameUz']);
  });

  it('boshqa admin hozir tahrirlayapti (15 daqiqa ichida avtosaqlagan)', () => {
    const now = Date.parse('2026-12-08T10:00:00.000Z');
    const json = (savedAt: string, admin: Admin) =>
      draftToJson({
        ...makeDraft(values(), values(), admin, 1),
        meta: { adminId: admin.id, adminName: admin.fullName, version: 1, savedAt },
      });
    expect(otherEditor(json('2026-12-08T09:50:00.000Z', OTHER), ADMIN.id, now)).toMatchObject({
      adminName: 'Aziz Karimov',
    });
    expect(otherEditor(json('2026-12-08T09:30:00.000Z', OTHER), ADMIN.id, now)).toBeNull();
    expect(otherEditor(json('2026-12-08T09:59:00.000Z', ADMIN), ADMIN.id, now)).toBeNull();

    // Serverdagi qoralama endi o'zimizniki bo'lsa ham, boshqa admin 15 daqiqa eslab qolinadi (mahsulot saqlanmagan)
    const seen = otherEditor(json('2026-12-08T09:50:00.000Z', OTHER), ADMIN.id, now);
    const own = json('2026-12-08T09:59:00.000Z', ADMIN);
    expect(nextEditor(seen, own, ADMIN.id, true, now)).toBe(seen);
    expect(nextEditor(seen, own, ADMIN.id, false, now)).toBeNull();
    expect(nextEditor(seen, own, ADMIN.id, true, Date.parse('2026-12-08T10:06:00.000Z'))).toBeNull();
    expect(nextEditor(null, json('2026-12-08T09:55:00.000Z', OTHER), ADMIN.id, true, now)).toMatchObject({
      savedAt: '2026-12-08T09:55:00.000Z',
    });
  });

  it('vaqt yorlig‘i (Toshkent)', () => {
    const now = new Date('2026-12-08T10:00:00.000Z');
    expect(savedAtLabel('2026-12-08T07:04:00.000Z', now)).toBe('12:04');
    expect(savedAtLabel('2026-12-03T09:04:00.000Z', now)).toBe('3-dekabr, 14:04');
  });

  it('withDefaults: noma’lum kalitlar tashlanadi', () => {
    expect(withDefaults({ nameUz: 'A', extra: 1 } as Record<string, unknown>)).toEqual({
      ...emptyValues(),
      nameUz: 'A',
    });
  });
});
