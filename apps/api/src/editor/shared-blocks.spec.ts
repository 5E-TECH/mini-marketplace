import { filledBlock, plainText, replaceSharedBlocks, sharedTemplateIds } from './shared-blocks.js';

const p = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const block = (templateId: number, text = 'eski') => ({ type: 'sharedBlock', attrs: { templateId }, content: [p(text)] });
const doc = (...content: unknown[]) => ({ type: 'doc', content });

describe('Umumiy bloklar', () => {
  it('hujjatdagi umumiy bloklar topiladi', () => {
    expect(sharedTemplateIds(doc(p('a'), block(3), block(5)))).toEqual([3, 5]);
    expect(sharedTemplateIds(null)).toEqual([]);
    expect(sharedTemplateIds({ type: 'doc' })).toEqual([]);
  });

  it('almashtirish: shablon matni qo‘yiladi; o‘chirilsa — hujjat bo‘sh qolsa null', () => {
    const template = { contentUz: doc(p('Kafolat 24 oy')), contentRu: null };
    expect(replaceSharedBlocks(doc(p('Tavsif'), block(3)), (id) => [filledBlock(id, template, 'uz')])).toEqual(doc(p('Tavsif'), block(3, 'Kafolat 24 oy')));
    expect(replaceSharedBlocks(doc(block(3)), () => [])).toBeNull();
  });

  it('ruscha matn yo‘q bo‘lsa — o‘zbekchasi; bo‘sh shablon — bo‘sh paragraf', () => {
    expect(filledBlock(3, { contentUz: doc(p('uz')), contentRu: null }, 'ru').content).toEqual([p('uz')]);
    expect(filledBlock(3, { contentUz: doc(p('uz')), contentRu: doc(p('ru')) }, 'ru').content).toEqual([p('ru')]);
    expect(filledBlock(3, { contentUz: doc(), contentRu: null }, 'uz').content).toEqual([{ type: 'paragraph' }]);
  });

  it('qisqa ko‘rinish (ro‘yxat uchun)', () => {
    expect(plainText(doc(p('Kafolat'), p('12 oy')))).toBe('Kafolat 12 oy');
    expect(plainText(doc(p('x'.repeat(200))), 10)).toBe(`${'x'.repeat(9)}…`);
  });
});
