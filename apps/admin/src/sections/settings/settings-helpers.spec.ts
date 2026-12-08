import { describe, expect, it } from 'vitest';
import { makeAudit } from '@/test/fake-settings';
import { defaultSettings, defaultTelegram } from '@/test/fake-settings';
import { deviceLabel, entityText, fieldLabel, formatValue, rowSummary, splitChanges } from './audit-format';
import { apiFilter, apiQuery, logSearchParams, parseLogFilter } from './audit-query';
import { docToPlainText, isPlainDoc, plainTextToDoc, sameJson } from './editor-doc';
import { fullTime, logTime, shiftDay, tashkentDay } from './format';
import { formatPhone, formValues, settingsPatches, validHttpsUrl, validPhone } from './settings-form';

const NOW = new Date('2026-12-08T09:00:00.000Z'); // Toshkentda 14:00

describe('settings-form', () => {
  const saved = formValues(defaultSettings(), defaultTelegram());

  it('telefon: API bilan bir xil qoidalar', () => {
    for (const ok of ['901234567', '+998 90 123-45-67', '998901234567', '8 90 123 45 67', '(90) 123 45 67']) {
      expect(validPhone(ok), ok).toBe(true);
    }
    for (const bad of ['12345', '+7 900 123 45 67', '90 123 45 6a', '+998 90 123 45 678']) {
      expect(validPhone(bad), bad).toBe(false);
    }
    expect(formatPhone('+998712000000')).toBe('+998 71 200 00 00');
  });

  it('https havola', () => {
    expect(validHttpsUrl('https://facebook.com/nafis')).toBe(true);
    expect(validHttpsUrl('http://facebook.com/nafis')).toBe(false);
    expect(validHttpsUrl('facebook.com')).toBe(false);
    expect(validHttpsUrl('https://a.uz/ b')).toBe(false);
  });

  it('oʻzgarmagan forma — boʻsh; bir xil raqam boshqa yozuvda — oʻzgarish emas', () => {
    expect(settingsPatches(saved, saved)).toEqual({});
    const samePhone = { ...saved, shop: { ...saved.shop, phone: '712000000', telegram: '@nafis_uz' } };
    expect(settingsPatches(samePhone, saved)).toEqual({});
  });

  it('faqat oʻzgargan maydon va boʻlim; boʻsh — null', () => {
    const current = {
      ...saved,
      shop: { ...saved.shop, instagram: '' },
      delivery: { ...saved.delivery, tashkentRegion: null, otherRegions: 40_000 },
      languages: { ruEnabled: false },
    };
    expect(settingsPatches(current, saved)).toEqual({
      shop: { instagram: null },
      delivery: { tashkentRegion: null, otherRegions: 40_000 },
      languages: { ruEnabled: false },
    });
  });

  it('manzil oʻchirilmaydi — boʻsh uz bilan yuboriladi (API xatosi maydon ostida)', () => {
    const current = { ...saved, shop: { ...saved.shop, address: { uz: ' ', ru: '' } } };
    expect(settingsPatches(current, saved).shop).toEqual({ address: { uz: '', ru: null } });
  });

  it('token — faqat yangisi kiritilganda', () => {
    expect(settingsPatches({ ...saved, meta: { ...saved.meta, capiToken: '  ' } }, saved)).toEqual({});
    expect(
      settingsPatches({ ...saved, telegram: { ...saved.telegram, botToken: ' 123:abc ' } }, saved).telegram,
    ).toEqual({ botToken: '123:abc' });
  });
});

describe('editor-doc', () => {
  it('oddiy matn ↔ hujjat', () => {
    const doc = plainTextToDoc('Birinchi qator\nikkinchi\n\nYangi xatboshi');
    expect(doc).toEqual({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Birinchi qator' },
            { type: 'hardBreak' },
            { type: 'text', text: 'ikkinchi' },
          ],
        },
        { type: 'paragraph', content: [{ type: 'text', text: 'Yangi xatboshi' }] },
      ],
    });
    expect(docToPlainText(doc)).toBe('Birinchi qator\nikkinchi\n\nYangi xatboshi');
    expect(plainTextToDoc('  \n\n ')).toBeNull();
  });

  it('formatlangan hujjat — oddiy emas', () => {
    expect(isPlainDoc(plainTextToDoc('Matn'))).toBe(true);
    expect(isPlainDoc(null)).toBe(true);
    expect(
      isPlainDoc({
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a', marks: [{ type: 'bold' }] }] }],
      }),
    ).toBe(false);
    expect(isPlainDoc({ type: 'doc', content: [{ type: 'bulletList', content: [] }] })).toBe(false);
  });

  it('kalitlar tartibiga bogʻliq emas', () => {
    expect(sameJson({ a: 1, b: [{ c: 2, d: 3 }] }, { b: [{ d: 3, c: 2 }], a: 1 })).toBe(true);
    expect(sameJson({ a: 1 }, { a: 2 })).toBe(false);
  });
});

describe('format', () => {
  it('Toshkent vaqti', () => {
    expect(tashkentDay(new Date('2026-12-07T19:30:00.000Z'))).toBe('2026-12-08');
    expect(shiftDay('2026-12-01', -1)).toBe('2026-11-30');
    expect(logTime('2026-12-08T06:02:00.000Z', NOW)).toBe('Bugun, 11:02');
    expect(logTime('2026-12-07T11:20:00.000Z', NOW)).toBe('Kecha, 16:20');
    expect(logTime('2026-11-21T13:40:00.000Z', NOW)).toBe('21-noyabr, 18:40');
    expect(logTime('2025-11-21T13:40:00.000Z', NOW)).toBe('21-noyabr 2025, 18:40');
    expect(fullTime('2026-12-08T09:05:00.000Z')).toBe('08.12.2026, 14:05');
  });
});

describe('audit-format', () => {
  it('maydon va qiymat nomlari', () => {
    expect(fieldLabel('address.uz')).toBe('Manzil › UZ');
    expect(formatValue('role', 'MANAGER')).toBe('Menejer');
    expect(formatValue('isActive', false)).toBe('yoʻq');
    expect(formatValue('price', 189_000)).toBe('189 000');
    expect(formatValue('capiToken', '[yashirilgan]')).toBe('yashirilgan');
    expect(formatValue('phone', null)).toBe('—');
    expect(formatValue('phone', '+998901234567')).toBe('+998 90 123 45 67');
  });

  it('oʻzgarishlar va qoʻshimcha maʼlumot ajratiladi', () => {
    expect(splitChanges({ role: { old: 'MANAGER', new: 'ADMIN' }, reason: 'Sabab' })).toEqual({
      changes: [{ field: 'role', label: 'Rol', old: 'Menejer', new: 'Administrator' }],
      info: [{ field: 'reason', label: 'Sabab', value: 'Sabab' }],
    });
    expect(splitChanges(null)).toEqual({ changes: [], info: [] });
  });

  it('qurilma va obyekt', () => {
    expect(deviceLabel('Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/131.0 Safari/537.36 Edg/131.0')).toBe(
      'Edge, Windows',
    );
    expect(deviceLabel(null)).toBeNull();
    expect(entityText(makeAudit(1, { entity: { id: '12', label: 'Paxta futbolka' } }))).toBe('Paxta futbolka · #12');
    expect(entityText(makeAudit(1, { entity: { id: '1045', label: '#1045 · Sardor A.' } }))).toBe('#1045 · Sardor A.');
  });

  it('qator tafsiloti — oʻzbekcha nomlar, maxfiy qiymat, qisqartirish', () => {
    const row = (changes: Record<string, unknown> | null, summary = 'api summary') =>
      rowSummary(makeAudit(1, { changes, summary }));
    expect(row({ role: { old: 'MANAGER', new: 'ADMIN' } })).toBe('Rol: Menejer → Administrator');
    expect(row({ capiToken: { old: '[yashirilgan]', new: '[yashirilgan]' } })).toBe(
      'Conversions API tokeni: almashtirildi',
    );
    expect(row({ botToken: { old: null, new: '[yashirilgan]' } })).toBe('Bot tokeni: kiritildi');
    expect(row({ capiToken: { old: '[yashirilgan]', new: null } })).toBe('Conversions API tokeni: oʻchirildi');
    const long = 'a'.repeat(80);
    expect(row({ 'address.uz': { old: long, new: 'Qisqa' } })).toBe(`Manzil › UZ: ${'a'.repeat(59)}… → Qisqa`);
    expect(
      row({
        phone: { old: '+998712000001', new: '+998712000000' },
        role: { old: 'MANAGER', new: 'ADMIN' },
        isActive: { old: true, new: false },
        price: { old: 1, new: 2 },
        fullName: { old: 'A', new: 'B' },
      }),
    ).toMatch(/; yana 2 ta$/);
    // Katta matn — API faqat belgisini yozadi (#sha1); belgi ko'rsatilmaydi
    expect(row({ uz: { old: '#3f9ba6c6', new: '#c78e5eef' } })).toBe('UZ: oʻzgartirildi');
    expect(row({ ru: { old: null, new: '#c78e5eef' } })).toBe('RU: kiritildi');
    expect(row({ ru: { old: '#3f9ba6c6', new: null } })).toBe('RU: oʻchirildi');
    expect(row({ faq: { old: '3 ta #3f9ba6c6', new: '4 ta #c78e5eef' } })).toBe('Savol-javob: 3 ta → 4 ta');
    expect(splitChanges({ uz: { old: '#3f9ba6c6', new: '#c78e5eef' } }).changes[0]).toMatchObject({
      old: 'avvalgi matn',
      new: 'yangi matn',
    });
    expect(row({ reason: 'Sabab' })).toBe('api summary');
    expect(row({ reason: 'Sabab' }, '')).toBe('Sabab: Sabab');
    expect(row(null, '')).toBe('—');
    expect(entityText(makeAudit(1, { entity: { id: 'meta', label: 'Meta' } }))).toBe('Meta');
  });
});

describe('audit-query', () => {
  it('manzil ↔ filtr ↔ API', () => {
    const filter = parseLogFilter(
      new URLSearchParams('who=admin:2&section=setting&from=2026-12-08&to=2026-12-01&page=3'),
    );
    // Teskari oraliq almashtiriladi
    expect(filter).toEqual({ who: 'admin:2', section: 'setting', from: '2026-12-01', to: '2026-12-08', page: 3 });
    expect(apiQuery(filter)).toEqual({
      actorId: 2,
      section: 'setting',
      from: '2026-12-01',
      to: '2026-12-08',
      page: 3,
      pageSize: 50,
    });
    expect(logSearchParams(filter).toString()).toBe(
      'who=admin%3A2&section=setting&from=2026-12-01&to=2026-12-08&page=3',
    );
    expect(apiFilter(parseLogFilter(new URLSearchParams('who=guest')))).toEqual({ actorType: 'GUEST' });
  });

  it('notoʻgʻri qiymatlar tashlanadi', () => {
    expect(parseLogFilter(new URLSearchParams('who=x&section=a.b&from=08.12.2026&page=-1'))).toEqual({
      who: 'all',
      section: '',
      from: '',
      to: '',
      page: 1,
    });
  });
});
