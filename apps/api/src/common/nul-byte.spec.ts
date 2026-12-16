import type { Request, Response } from 'express';
import { ValidationException } from './errors.js';
import { NUL_PATH_MESSAGE, NUL_TEXT_MESSAGE, nulFields, rejectNulInUrl } from './nul-byte.js';

describe('nulFields', () => {
  it('NUL bor satrlar yo‘li: ichma-ich obyekt va ro‘yxat, kalit ham', () => {
    const body = {
      customerName: 'Aziz\u0000',
      phone: '901234567',
      attributes: [{ valueUz: 'qora' }, { valueUz: '4\u00002' }],
      data: { nameUz: 'Futbolka\u0000', ['ra\u0000ng']: 'qora' },
    };
    expect(nulFields(body)).toEqual(['customerName', 'attributes.1.valueUz', 'data.nameUz', 'data.rang']);
  });

  it('NUL yo‘q — bo‘sh; ildizdagi satr — (body)', () => {
    expect(nulFields({ a: 'oddiy', b: ['x', 1, null, true], c: { d: '%00 matn' } })).toEqual([]);
    expect(nulFields('a\u0000')).toEqual(['(body)']);
    expect(nulFields(undefined)).toEqual([]);
  });

  it('muharrir hujjati (type: doc) tekshirilmaydi — uni EditorService tozalaydi', () => {
    const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Paxta\u0000' }] }] };
    expect(nulFields({ descriptionUz: doc, data: { descriptionRu: doc } })).toEqual([]);
    // HTML ko'rinishidagi matn esa oddiy satr
    expect(nulFields({ contentUz: '<p>a\u0000</p>' })).toEqual(['contentUz']);
  });

  it('oddiy bo‘lmagan obyektlar ichiga kirilmaydi; juda chuqur JSON stekni to‘ldirmaydi', () => {
    expect(nulFields({ at: new Date(0), buffer: Buffer.from('a\u0000') })).toEqual([]);
    // 2 MB JSON chegarasida ~1 mln daraja bo'lishi mumkin
    let deep: unknown = 'x\u0000';
    for (let i = 0; i < 1_000_000; i++) deep = [deep];
    expect(nulFields(deep)).toEqual([Array(1_000_000).fill('0').join('.')]);
  });

  it('javobga ko‘pi bilan 20 ta maydon', () => {
    expect(nulFields(Array.from({ length: 500 }, () => '\u0000'))).toHaveLength(20);
  });
});

describe('rejectNulInUrl', () => {
  const run = (originalUrl: string) => {
    const next = vi.fn<(error?: unknown) => void>();
    rejectNulInUrl({ originalUrl, url: originalUrl } as Request, {} as Response, next);
    expect(next).toHaveBeenCalledOnce();
    return next.mock.calls[0]?.[0] as unknown;
  };

  it('%00 yo‘q — o‘tkazadi (%2500 — oddiy «%00» matni)', () => {
    expect(run('/catalog/categories/kiyim?lang=uz')).toBeUndefined();
    expect(run('/catalog/products/abc%2500?q=100%25')).toBeUndefined();
  });

  it('yo‘lda %00 — 400 (path)', () => {
    const error = run('/catalog/categories/abc%00');
    expect(error).toBeInstanceOf(ValidationException);
    expect((error as ValidationException).fields).toEqual([{ field: '(path)', message: NUL_PATH_MESSAGE }]);
  });

  it('so‘rov satrida — maydon nomi kalit; yo‘l va so‘rov birga', () => {
    expect((run('/catalog/search?q=abc%00&sort=new') as ValidationException).fields).toEqual([{ field: 'q', message: NUL_TEXT_MESSAGE }]);
    expect((run('/catalog/products/a%00?category=b%00&page=2&x%00=1') as ValidationException).fields).toEqual([
      { field: '(path)', message: NUL_PATH_MESSAGE },
      { field: 'category', message: NUL_TEXT_MESSAGE },
      { field: 'x', message: NUL_TEXT_MESSAGE },
    ]);
    expect((run('/health?%00') as ValidationException).fields).toEqual([{ field: '(query)', message: NUL_TEXT_MESSAGE }]);
  });
});
