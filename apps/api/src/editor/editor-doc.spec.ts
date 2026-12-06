import { docHasContent } from './editor-doc.js';

describe('Muharrir hujjatida matn bormi', () => {
  it('matn, rasm yoki jadval bor — ha', () => {
    expect(docHasContent({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Salom' }] }] })).toBe(true);
    expect(docHasContent({ type: 'doc', content: [{ type: 'image', attrs: { src: '/x.jpg' } }] })).toBe(true);
    expect(docHasContent({ type: 'doc', content: [{ type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'S' }] }] }] }] }] })).toBe(true);
  });

  it('matnsiz bloklar (galereya, video, tugma, ajratuvchi) — ha; bo‘sh jadval — yo‘q', () => {
    for (const type of ['gallery', 'video', 'youtube', 'instagram', 'button', 'horizontalRule']) {
      expect(docHasContent({ type: 'doc', content: [{ type }] })).toBe(true);
    }
    expect(docHasContent({ type: 'doc', content: [{ type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [{ type: 'paragraph' }] }] }] }] })).toBe(false);
  });

  it('bo‘sh hujjat, bo‘sh paragraflar, faqat bo‘sh joy, null — yo‘q', () => {
    expect(docHasContent(null)).toBe(false);
    expect(docHasContent({ type: 'doc', content: [] })).toBe(false);
    expect(docHasContent({ type: 'doc', content: [{ type: 'paragraph' }, { type: 'paragraph', content: [{ type: 'text', text: '   ' }] }] })).toBe(false);
  });
});
