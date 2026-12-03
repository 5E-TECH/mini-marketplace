import { z } from 'zod';
import { ValidationException } from './errors.js';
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
      { field: 'extra', message: "Bunday maydon yo'q" },
      { field: 'other', message: "Bunday maydon yo'q" },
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
});
