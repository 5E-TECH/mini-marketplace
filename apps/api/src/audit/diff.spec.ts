import { diffChanges, redact, REDACTED } from './diff.js';

describe('diffChanges', () => {
  it('TC1 shakli: narx 239 000 → 189 000 — eski va yangi qiymat', () => {
    expect(diffChanges({ price: 239_000, nameUz: 'Kurtka' }, { price: 189_000, nameUz: 'Kurtka' })).toEqual({
      price: { old: 239_000, new: 189_000 },
    });
  });

  it('o‘zgarishsiz saqlash → null (jurnalga yozilmaydi)', () => {
    const product = { price: 239_000, attributes: [{ name: 'Material' }], seo: { title: 'X' } };
    expect(diffChanges(product, structuredClone(product))).toBeNull();
  });

  it('har doim o‘zgaradigan ustunlar (updatedAt, version, effectivePrice…) e‘tiborga olinmaydi', () => {
    expect(
      diffChanges(
        { price: 1, updatedAt: new Date('2026-12-01'), version: 1, effectivePrice: 1 },
        { price: 1, updatedAt: new Date('2026-12-02'), version: 2, effectivePrice: 2 },
      ),
    ).toBeNull();
  });

  it('ichki obyektlar nuqta bilan, JSON kalitlar tartibi farq qilmaydi', () => {
    expect(diffChanges({ meta: { pixelId: '1', catalog: true } }, { meta: { catalog: true, pixelId: '2' } })).toEqual({
      'meta.pixelId': { old: '1', new: '2' },
    });
    expect(diffChanges({ doc: { a: 1, b: [1, { c: 2 }] } }, { doc: { b: [1, { c: 2 }], a: 1 } })).toBeNull();
  });

  it('TC7 shakli: token almashtirilsa — yozuv bor, qiymat yo‘q', () => {
    const changes = diffChanges({ meta: { pixelId: '1', capiToken: 'EAAG-eski' } }, { meta: { pixelId: '1', capiToken: 'EAAG-yangi' } });
    expect(changes).toEqual({ 'meta.capiToken': { old: REDACTED, new: REDACTED } });
    expect(JSON.stringify(changes)).not.toContain('EAAG');
  });

  it('parol hash‘i ham yashiriladi', () => {
    expect(diffChanges({ passwordHash: '$argon2id$a' }, { passwordHash: '$argon2id$b' })).toEqual({
      passwordHash: { old: REDACTED, new: REDACTED },
    });
  });

  it('only — faqat kerakli maydonlar; yangi va yo‘qolgan maydon null bilan', () => {
    expect(diffChanges({ role: 'MANAGER', secretNote: 1 }, { role: 'ADMIN', fullName: 'Ali' }, { only: ['role', 'fullName'] })).toEqual({
      role: { old: 'MANAGER', new: 'ADMIN' },
      fullName: { old: null, new: 'Ali' },
    });
  });

  it('sana ISO ko‘rinishda', () => {
    expect(diffChanges({ endsAt: new Date('2026-12-31T18:59:00Z') }, { endsAt: new Date('2027-01-31T18:59:00Z') })).toEqual({
      endsAt: { old: '2026-12-31T18:59:00.000Z', new: '2027-01-31T18:59:00.000Z' },
    });
  });
});

describe('redact', () => {
  it('diff natijasini qayta yashirganda «eski → yangi» shakli saqlanadi', () => {
    const changes = diffChanges({ meta: { capiToken: 'a' } }, { meta: { capiToken: 'b' } });
    expect(redact(changes)).toEqual({ 'meta.capiToken': { old: REDACTED, new: REDACTED } });
  });

  it('ichma-ich maxfiy kalitlarni yashiradi, qolganiga tegmaydi', () => {
    expect(
      redact({ reason: 'Noto‘g‘ri parol', telegram: { botToken: '123:ABC', chatId: '-100' }, list: [{ apiKey: 'x' }], password: 'p' }),
    ).toEqual({ reason: 'Noto‘g‘ri parol', telegram: { botToken: REDACTED, chatId: '-100' }, list: [{ apiKey: REDACTED }], password: REDACTED });
  });
});
