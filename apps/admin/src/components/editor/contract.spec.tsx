import { CellSelection } from '@tiptap/pm/tables';
import { act } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { EditorDoc, EditorMark, EditorNode } from './doc';
import * as links from './links';
import { MEDIA_BASE, mediaUrl, mockFetch, renderEditor } from './test-utils';

/*
 * Shartnoma (BE-13): muharrir beradigan hujjat — API tozalagichining «qo'zg'almas nuqtasi». Ya'ni server uni
 * o'zgartirmasdan saqlaydi va qayta ochganda muharrirga aynan shu qaytadi (Q: «saqlab qayta ochish → o'zgarmaydi»).
 * API kodi to'g'ridan-to'g'ri ishlatiladi (`apps/api/src/editor/sanitize-doc.ts` — tashqi kutubxonasiz).
 */

type Sanitize = (
  input: unknown,
  options: { mediaBase: string; sharedBlocks?: boolean },
) => {
  doc: EditorDoc | null;
  removed: Array<{ code: string; count: number }>;
};
type ApiLinks = typeof links & { mediaSrc: unknown };

let sanitizeDoc: Sanitize;
let apiLinks: ApiLinks;

beforeAll(async () => {
  // Yo'l o'zgaruvchida: admin `tsc` API fayllarini tekshirmasin (ular o'z tsconfig'i bilan tekshiriladi)
  const api = (file: string) => new URL(`../../../../api/src/editor/${file}`, import.meta.url).pathname;
  ({ sanitizeDoc } = (await import(/* @vite-ignore */ api('sanitize-doc.ts'))) as { sanitizeDoc: Sanitize });
  apiLinks = (await import(/* @vite-ignore */ api('editor-links.ts'))) as ApiLinks;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const text = (value: string, marks?: EditorMark[]): EditorNode => ({
  type: 'text',
  text: value,
  ...(marks ? { marks } : {}),
});
const p = (...content: EditorNode[]): EditorNode => ({ type: 'paragraph', content });

/** Hamma tugun va belgi: TZ 6.1 guruhlari */
const RICH: EditorDoc = {
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level: 2 }, content: [text('Har kuni kiyishga qulay')] },
    { type: 'heading', attrs: { level: 3, textAlign: 'center' }, content: [text('Kichik')] },
    { type: 'heading', attrs: { level: 4 }, content: [text('Eng kichik')] },
    {
      type: 'paragraph',
      attrs: { textAlign: 'right' },
      content: [
        text('Zich '),
        text('paxta', [{ type: 'bold' }, { type: 'italic' }]),
        text(' ', []),
        text('tagiga', [{ type: 'underline' }]),
        text(' ustidan', [{ type: 'strike' }]),
        text(' qizil', [{ type: 'textStyle', attrs: { color: '#c73e15' } }]),
        text(' fon', [{ type: 'highlight', attrs: { color: '#fff1b8' } }]),
        { type: 'hardBreak' },
        text('havola', [{ type: 'link', attrs: { href: 'https://nafis.uz/katalog' } }]),
        text(' tel', [{ type: 'link', attrs: { href: 'tel:+998901234567' } }]),
      ],
    },
    {
      type: 'bulletList',
      content: [
        { type: 'listItem', content: [p(text('Bir'))] },
        {
          type: 'listItem',
          content: [
            p(text('Ikki')),
            { type: 'orderedList', attrs: { start: 3 }, content: [{ type: 'listItem', content: [p(text('Uch'))] }] },
          ],
        },
      ],
    },
    { type: 'blockquote', content: [p(text('Juda yoqdi'))] },
    { type: 'horizontalRule' },
    { type: 'callout', attrs: { variant: 'success' }, content: [p(text('Oldindan toʻlov yoʻq'))] },
    {
      type: 'details',
      content: [
        { type: 'detailsSummary', content: [text('Qachon yetkaziladi?')] },
        { type: 'detailsContent', content: [p(text('1–3 kunda'))] },
      ],
    },
    {
      type: 'table',
      content: [
        {
          type: 'tableRow',
          content: [
            { type: 'tableHeader', content: [p(text('Oʻlcham'))] },
            { type: 'tableHeader', content: [p(text('Koʻkrak'))] },
          ],
        },
        {
          type: 'tableRow',
          content: [{ type: 'tableCell', attrs: { colspan: 2 }, content: [p(text('M — 96 sm'))] }],
        },
      ],
    },
    {
      type: 'image',
      attrs: {
        src: mediaUrl('a.jpg'),
        alt: 'Futbolka',
        caption: 'Old tomoni',
        width: '50%',
        align: 'center',
        mediaId: 7,
      },
    },
    {
      type: 'gallery',
      content: [
        { type: 'image', attrs: { src: mediaUrl('b.webp') } },
        { type: 'image', attrs: { src: mediaUrl('c.png'), alt: 'Orqa' } },
        { type: 'image', attrs: { src: mediaUrl('d.jpg') } },
      ],
    },
    { type: 'youtube', attrs: { src: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', start: 30 } },
    { type: 'instagram', attrs: { src: 'https://www.instagram.com/reel/C9abcDEF123/' } },
    { type: 'video', attrs: { src: mediaUrl('v.mp4') } },
    { type: 'button', attrs: { kind: 'telegram', text: 'Telegramda yozish', href: 'https://t.me/nafis_uz' } },
    { type: 'button', attrs: { kind: 'phone', text: 'Qoʻngʻiroq', href: 'tel:+998901234567', align: 'center' } },
    { type: 'button', attrs: { kind: 'whatsapp', text: 'WhatsApp', href: 'https://wa.me/998901234567' } },
    { type: 'button', attrs: { kind: 'link', text: 'Batafsil', href: '/sahifa/yetkazish' } },
    { type: 'sharedBlock', attrs: { templateId: 3 }, content: [p(text('Kafolat 12 oy'))] },
    p(),
  ],
};

describe('muharrir ↔ API tozalagichi', () => {
  it('saqlangan hujjat muharrirdan oʻzgarishsiz qaytadi va API uni oʻzgartirmaydi', async () => {
    mockFetch({ 'GET /admin/editor/templates': () => ({ body: { items: [] } }) });
    const { editor, settle, lastValue } = renderEditor({ value: RICH, sharedBlocks: true });
    // Admin bitta harf yozdi — muharrir o'z ko'rinishidagi hujjatni beradi (yozib o'chirsa — hech narsa bermaydi,
    // forma toza qoladi: RichEditor.spec)
    act(() => {
      editor.commands.insertContentAt(1, 'x');
    });
    await settle();
    const emitted = lastValue();
    expect(emitted).not.toBeNull();
    expect(JSON.stringify(emitted)).toContain('"xHar kuni');

    const { doc, removed } = sanitizeDoc(emitted, { mediaBase: MEDIA_BASE, sharedBlocks: true });
    expect(removed).toEqual([]);
    expect(doc).toEqual(emitted);

    // Hamma blok joyida (hech biri yo'qolmagan)
    const types = (emitted?.content ?? []).map((node) => node.type);
    expect(types).toEqual(RICH.content.map((node) => node.type));
  });

  it('asboblar bilan yaratilgan tugunlar ham API qoidasiga mos', async () => {
    mockFetch({});
    const { editor, settle, lastValue } = renderEditor();
    act(() => {
      editor
        .chain()
        .insertContent('Salom')
        .setTextSelection({ from: 1, to: 6 })
        .toggleBold()
        .setTextColor('#1F3A2E')
        .setHighlight('#e6f2eb')
        .setLink({ href: 'https://nafis.uz' })
        .setTextAlign('center')
        .run();
    });
    act(() => {
      editor
        .chain()
        .setTextSelection(editor.state.doc.content.size - 1)
        .insertTable({ rows: 2, cols: 2, withHeaderRow: true })
        .run();
    });
    act(() => {
      editor
        .chain()
        .setTextSelection(editor.state.doc.content.size - 1)
        .setDetails()
        .run();
    });
    act(() => {
      editor
        .chain()
        .setTextSelection(editor.state.doc.content.size - 1)
        .wrapIn('callout')
        .run();
    });
    act(() => {
      editor
        .chain()
        .setTextSelection(editor.state.doc.content.size - 1)
        .toggleOrderedList()
        .run();
    });
    await settle();
    const emitted = lastValue();
    const { doc, removed } = sanitizeDoc(emitted, { mediaBase: MEDIA_BASE });
    expect(removed).toEqual([]);
    expect(doc).toEqual(emitted);
    expect(JSON.stringify(emitted)).toContain('"color":"#1f3a2e"');
  });
});

describe('jadval: butun qatorlarni birlashtirish', () => {
  it('katakchasiz qator qolmaydi — API jadvalni oʻzgartirmaydi', async () => {
    mockFetch({});
    const cell = (type: string, value: string): EditorNode => ({ type, content: [p(text(value))] });
    const row = (type: string, ...values: string[]): EditorNode => ({
      type: 'tableRow',
      content: values.map((value) => cell(type, value)),
    });
    const { editor, settle, lastValue } = renderEditor({
      value: {
        type: 'doc',
        content: [
          {
            type: 'table',
            content: [
              row('tableHeader', 'Oʻlcham', 'Koʻkrak'),
              row('tableCell', 'S', '96'),
              row('tableCell', 'M', '100'),
              row('tableCell', 'L', '104'),
            ],
          },
        ],
      },
    });
    act(() => {
      const cells: number[] = [];
      editor.state.doc.descendants((node, pos) => {
        if (node.type.name === 'tableCell') cells.push(pos);
        return true;
      });
      // 2- va 3-qator (ikkala ustun) — bitta katak
      editor.view.dispatch(editor.state.tr.setSelection(CellSelection.create(editor.state.doc, cells[0]!, cells[3]!)));
      editor.commands.mergeCells();
    });
    await settle();
    const emitted = lastValue()!;
    const rows = emitted.content?.[0]?.content ?? [];
    expect(rows.every((item) => (item.content ?? []).length > 0)).toBe(true);
    expect(rows.map((item) => item.content?.length)).toEqual([2, 1, 2]);
    expect(rows[1]?.content?.[0]?.attrs).toMatchObject({ colspan: 2, rowspan: 1 });
    const { doc, removed } = sanitizeDoc(emitted, { mediaBase: MEDIA_BASE });
    expect(removed).toEqual([]);
    expect(doc).toEqual(emitted);
  });
});

describe('havola qoidalari API bilan bir xil', () => {
  const samples = [
    'https://nafis.uz/katalog',
    'http://nafis.uz',
    '/sahifa/yetkazish',
    '//evil.uz',
    'javascript:alert(1)',
    ' data:text/html,x',
    'tel:+998 90 123-45-67',
    'mailto:a@b.uz',
    'https://user:pass@nafis.uz',
    '/\\evil.uz',
    'https://nafis.uz/a b',
    '',
  ];

  it.each(samples)('contentLink(%j)', (value) => {
    expect(links.contentLink(value)).toBe(apiLinks.contentLink(value));
  });

  const buttons: Array<[links.ButtonKind, string]> = [
    ['telegram', '@nafis_uz'],
    ['telegram', 't.me/nafis_uz'],
    ['telegram', 'https://t.me/+AbCdEf123'],
    ['telegram', '@ab'],
    ['phone', '+998 90 123 45 67'],
    ['phone', '90 123 45 67'],
    ['phone', '+7 999 123 45 67'],
    ['phone', 'qoʻngʻiroq'],
    ['whatsapp', '+998901234567'],
    ['whatsapp', 'https://wa.me/998901234567'],
    ['link', 'nafis.uz/katalog'],
    ['link', 'http://nafis.uz'],
    ['link', '/katalog'],
  ];

  // Muharrir yumshoqroq qabul qiladi («nafis.uz/katalog» → https://…), lekin natijani API o'zgartirmaydi
  it.each(buttons)('buttonHref(%s, %j)', (kind, value) => {
    const ours = links.buttonHref(kind, value);
    const theirs = apiLinks.buttonHref(kind, value);
    if (theirs !== null) expect(ours).toBe(theirs);
    if (ours !== null) expect(apiLinks.buttonHref(kind, ours)).toBe(ours);
  });

  it.each([
    'https://youtu.be/dQw4w9WgXcQ?t=42',
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m5s',
    'https://www.youtube.com/shorts/dQw4w9WgXcQ',
    'https://youtube.com/embed/dQw4w9WgXcQ',
    'https://vimeo.com/123',
  ])('youtubeVideo(%j)', (value) => {
    expect(links.youtubeVideo(value)).toEqual(apiLinks.youtubeVideo(value));
  });

  it.each([
    'https://www.instagram.com/reel/C9abcDEF123/',
    'https://instagram.com/p/C9abc/?igsh=1',
    'https://instagram.com/nafis',
  ])('instagramVideo(%j)', (value) => {
    expect(links.instagramVideo(value)).toEqual(apiLinks.instagramVideo(value));
  });

  it.each(['#C73E15', '#abc', 'rgb(31, 58, 46)', 'red', 'var(--x)', 'rgba(0,0,0,0)'])('cssColor(%j)', (value) => {
    expect(links.cssColor(value)).toBe(apiLinks.cssColor(value));
  });
});
