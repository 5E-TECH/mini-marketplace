import { z } from 'zod';
import { ValidationException } from './errors.js';
import { NUL_TEXT_MESSAGE } from './nul-byte.js';
import { createValidationPipe, toFieldErrors } from './validation.js';

describe('toFieldErrors', () => {
  it("ichma-ich maydon yo'lini nuqta bilan birlashtiradi", () => {
    const schema = z.object({ items: z.array(z.object({ qty: z.number().min(1) })), name: z.string() });
    const result = schema.safeParse({ items: [{ qty: 0 }], name: 5 });
    expect(result.success).toBe(false);
    const fields = toFieldErrors(result.error!.issues).map((issue) => issue.field);
    expect(fields.sort()).toEqual(['items.0.qty', 'name']);
  });

  it("ortiqcha kalitlarni alohida maydon sifatida ko'rsatadi", () => {
    const result = z.strictObject({ a: z.string() }).safeParse({ a: 'x', extra: 1, other: 2 });
    expect(toFieldErrors(result.error!.issues)).toEqual([
      { field: 'extra', message: 'Bunday maydon yoʻq' },
      { field: 'other', message: 'Bunday maydon yoʻq' },
    ]);
  });

  it("butun body noto'g'ri bo'lsa (body) deb belgilaydi", () => {
    const result = z.object({ a: z.string() }).safeParse('text');
    expect(toFieldErrors(result.error!.issues)[0]?.field).toBe('(body)');
  });

  it('nomli path parametri — maydon nomi o‘sha parametr (`(body)` emas)', async () => {
    const pipe = createValidationPipe();
    const error = await pipe.transform('1001', { type: 'param', data: 'token', schema: z.uuid({ error: 'Havola noto‘g‘ri' }) }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ValidationException);
    expect((error as ValidationException).fields).toEqual([{ field: 'token', message: 'Havola noto‘g‘ri' }]);
  });

  it('nomsiz body va query — maydon nomlari o‘zgarmaydi; to‘g‘ri qiymat o‘tadi', async () => {
    const pipe = createValidationPipe();
    const error = await pipe.transform({ a: 5 }, { type: 'body', schema: z.object({ a: z.string() }) }).catch((e: unknown) => e);
    expect((error as ValidationException).fields?.map((field) => field.field)).toEqual(['a']);
    await expect(pipe.transform('0b8e3d6c-2f1a-4c5e-9d7b-1a2b3c4d5e6f', { type: 'param', data: 'token', schema: z.uuid() })).resolves.toBe(
      '0b8e3d6c-2f1a-4c5e-9d7b-1a2b3c4d5e6f',
    );
  });

  it('body (sxemadan keyin) NUL bo‘lsa — 400 maydon yo‘li bilan; sxema tozalasa — o‘tadi', async () => {
    const pipe = createValidationPipe();
    const schema = z.strictObject({
      customerName: z.string().trim().min(2),
      comment: z.string().transform((value) => value.replaceAll('\u0000', '')),
      items: z.array(z.object({ note: z.string() })),
    });
    const error = await pipe
      .transform({ customerName: 'Aziz\u0000', comment: 'ok', items: [{ note: 'a' }, { note: 'b\u0000' }] }, { type: 'body', schema })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ValidationException);
    expect((error as ValidationException).fields).toEqual([
      { field: 'customerName', message: NUL_TEXT_MESSAGE },
      { field: 'items.1.note', message: NUL_TEXT_MESSAGE },
    ]);
    await expect(pipe.transform({ customerName: 'Aziz', comment: 'a\u0000b', items: [] }, { type: 'body', schema })).resolves.toEqual({
      customerName: 'Aziz',
      comment: 'ab',
      items: [],
    });
  });

  it('sxemasiz body (`@Body() body: unknown`) ham tekshiriladi; nomli body — nom bilan', async () => {
    const pipe = createValidationPipe();
    const plain = await pipe.transform({ name: 'Tarvuz\u0000' }, { type: 'body' }).catch((e: unknown) => e);
    expect((plain as ValidationException).fields).toEqual([{ field: 'name', message: NUL_TEXT_MESSAGE }]);
    const named = await pipe.transform('a\u0000', { type: 'body', data: 'note' }).catch((e: unknown) => e);
    expect((named as ValidationException).fields).toEqual([{ field: 'note', message: NUL_TEXT_MESSAGE }]);
    // Maxsus dekorator (`@CurrentAdmin()`) va manzil qiymatlari bu yerda emas (manzil — `rejectNulInUrl`)
    await expect(pipe.transform({ login: 'a\u0000' }, { type: 'custom' })).resolves.toEqual({ login: 'a\u0000' });
  });
});
