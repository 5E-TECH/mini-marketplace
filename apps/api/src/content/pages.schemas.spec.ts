import { createPageSchema, updatePageSchema } from './pages.schemas.js';

describe('Sahifa manzili (slug)', () => {
  it('bo‘sh yoki faqat bo‘sh joy — berilmagan deb olinadi (sarlavhadan yaratiladi / o‘zgarmaydi)', () => {
    expect(createPageSchema.parse({ titleUz: 'Qaytarish shartlari', slug: '' }).slug).toBeUndefined();
    expect(createPageSchema.parse({ titleUz: 'Qaytarish shartlari', slug: '   ' }).slug).toBeUndefined();
    expect(updatePageSchema.parse({ version: 1, slug: '' }).slug).toBeUndefined();
  });

  it('kiritilgani — kichik harfga, noto‘g‘risi rad', () => {
    expect(createPageSchema.parse({ titleUz: 'X', slug: ' Qaytarish-Shartlari ' }).slug).toBe('qaytarish-shartlari');
    const result = createPageSchema.safeParse({ titleUz: 'X', slug: 'yomon manzil!' });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['slug']);
  });
});
