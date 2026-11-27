import { z } from 'zod';
import { toFieldErrors } from './validation.js';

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
});
