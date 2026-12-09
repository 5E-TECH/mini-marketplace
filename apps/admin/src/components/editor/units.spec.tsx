import { Slice } from '@tiptap/pm/model';
import type { EditorView } from '@tiptap/pm/view';
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { EditorController } from './controller';
import type { EditorDoc } from './doc';
import { cleanHtmlOffline, cleanPastedText, createDropHandler, prepareHtml } from './extensions/clipboard';
import { filterSlashItems } from './extensions/slash';
import { groupSizes, mediaNodes } from './operations';
import { hasSiteContent, SiteRichText } from './preview/SiteRichText';
import { buildSlashItems } from './slash-items';
import { mediaUrl } from './test-utils';

const noop = () => {};
const actions = {
  pickImages: noop,
  openVideo: noop,
  openButton: noop,
  openTemplates: noop,
  insertTemplate: noop,
};

describe('galereyaga bo‘lish', () => {
  it.each([
    [0, []],
    [1, [1]],
    [2, [2]],
    [4, [4]],
    [5, [3, 2]],
    [7, [4, 3]],
    [9, [3, 3, 3]],
    [10, [4, 3, 3]],
  ])('%i ta rasm → %j', (count, sizes) => {
    expect(groupSizes(count)).toEqual(sizes);
  });

  it('yuklangan fayllar → rasm, galereya va video bloklari', () => {
    const image = (id: number) => ({
      id,
      kind: 'image' as const,
      mimeType: 'image/png',
      originalName: `${id}.png`,
      width: 1,
      height: 1,
      url: mediaUrl(`${id}.png`),
    });
    const video = { ...image(9), kind: 'video' as const, mimeType: 'video/mp4', url: mediaUrl('v.mp4') };
    const nodes = mediaNodes([image(1), video, image(2), image(3)]);
    expect(nodes.map((node) => node.type)).toEqual(['gallery', 'video']);
    expect(nodes[0]?.attrs?.images).toHaveLength(3);
    expect(mediaNodes([image(5)])[0]).toMatchObject({ type: 'image', attrs: { src: mediaUrl('5.png'), mediaId: 5 } });
  });
});

describe('«/» qidiruvi', () => {
  const items = buildSlashItems([], actions);
  it.each([
    ['jad', 'table'],
    ['таб', 'table'],
    ['sar', 'h2'],
    ['savol', 'faq'],
    ['tugma', 'button'],
    ['rasm', 'image'],
    ['youtube', 'video'],
    ['eslat', 'callout'],
  ])('«/%s» → birinchi %s', (query, id) => {
    expect(filterSlashItems(items, query)[0]?.id).toBe(id);
  });

  it('topilmasa — bo‘sh', () => {
    expect(filterSlashItems(items, 'qwerty')).toEqual([]);
  });
});

describe('nusxani tayyorlash', () => {
  it('Telegram emojisi matnga aylanadi, uslublar bloki va meta olib tashlanadi', () => {
    const html = prepareHtml(
      '<meta charset="utf-8"><style>p{color:red}</style><p>Zoʻr <img class="emoji" alt="🔥" src="https://web.telegram.org/e.png"> ' +
        `<img src="${mediaUrl('a.png')}" alt="😀"></p>`,
    );
    expect(html).toBe(`<p>Zoʻr 🔥 <img src="${mediaUrl('a.png')}" alt="😀"></p>`);
  });

  it('internetsiz tozalash: Word ro‘yxat belgisi, shrift, class, hodisalar ketadi; rang va qalinlik qoladi', () => {
    const html = cleanHtmlOffline(
      `<p class="MsoListParagraph" style="mso-list:l0 level1 lfo1;font-family:Calibri"><span style="mso-list:Ignore">1.<span style="font:7pt 'Times'">&nbsp;</span></span>` +
        `<span style="font-family:Arial;color:#c73e15;font-weight:bold" onclick="alert(1)">Bir</span><o:p></o:p></p>` +
        '<div style="display:none">yashirin</div><font face="Arial" size="5">Katta</font>',
    );
    expect(html).not.toMatch(/Mso|Calibri|Arial|Times|onclick|yashirin|face|size|1\./);
    expect(html).toContain('color: rgb(199, 62, 21)');
    expect(html).toContain('font-weight: bold');
    expect(html).toContain('Bir');
    expect(html).toContain('Katta');
  });
});

describe('oddiy matn va sudrab tashlash', () => {
  it('oddiy matn nusxasi: tab → probel, boshqaruv belgisi yoʻq, qator koʻchishi qoladi', () => {
    expect(cleanPastedText('S\t96\t70\u000b\nM\u2028L')).toBe('S 96 70\nM\nL');
  });

  it('boshqa oynadan sudralgan HTML — nusxa kabi tozalashga; muharrirning oʻz nusxasi va ichki surish — oddiy', () => {
    const handlers = { uploadFiles: vi.fn(), pasteHtml: vi.fn(), insertEmbed: vi.fn() };
    const drop = createDropHandler(handlers);
    const view = { posAtCoords: () => ({ pos: 3 }), state: { selection: { from: 1 } } } as unknown as EditorView;
    const event = (html: string) =>
      ({
        dataTransfer: { files: [], getData: (type: string) => (type === 'text/html' ? html : '') },
        preventDefault: vi.fn(),
        clientX: 0,
        clientY: 0,
      }) as unknown as DragEvent;
    const foreign = '<p style="display:none">yashirin</p><p class="MsoNormal">Matn</p>';
    expect(drop(view, event(foreign), Slice.empty, false)).toBe(true);
    expect(handlers.pasteHtml).toHaveBeenCalledWith(foreign, 3);
    expect(drop(view, event('<p data-pm-slice="1 1 []">Matn</p>'), Slice.empty, false)).toBe(false);
    expect(drop(view, event(foreign), Slice.empty, true)).toBe(false);
    expect(handlers.pasteHtml).toHaveBeenCalledTimes(1);
  });
});

describe('sayt ko‘rinishi (oldindan ko‘rish)', () => {
  const view = (doc: EditorDoc | null) =>
    render(<SiteRichText doc={doc} lang="uz" mode="desktop" variant="page" />).container;

  it('bo‘sh jadval va bo‘sh galereya — joy qoldirmaydi', () => {
    const doc: EditorDoc = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Matn' }] },
        {
          type: 'table',
          content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [{ type: 'paragraph' }] }] }],
        },
        { type: 'gallery', content: [] },
        { type: 'paragraph' },
      ],
    };
    const container = view(doc);
    expect(container.querySelector('table')).toBeNull();
    expect(container.querySelector('.nf-blank')).toBeNull();
    expect(container.textContent).toBe('Matn');
  });

  it('faqat bo‘sh bloklar — bo‘lim chiqmaydi', () => {
    const doc: EditorDoc = { type: 'doc', content: [{ type: 'paragraph' }, { type: 'gallery', content: [] }] };
    expect(hasSiteContent(doc)).toBe(false);
  });

  // Begona rasm manzilini API saqlamaydi; ko'rinish (saytdagidek) faqat havola va matnni tekshiradi
  it('xavfli havola chizilmaydi, HTML matn bo‘lib qoladi', () => {
    const doc: EditorDoc = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'bos', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] },
            { type: 'text', text: ' <script>alert(1)</script>' },
          ],
        },
      ],
    };
    const container = view(doc);
    expect(container.querySelector('a')).toBeNull();
    expect(container.querySelector('script')).toBeNull();
    expect(container.textContent).toContain('<script>');
  });
});

describe('kutilayotgan soʻrovlar soni (onPendingChange)', () => {
  it('soʻrov tugasa — son kamayadi; muharrir yopilsa — 0 «bekor qilindi» belgisi bilan, soʻrov abort qilinadi', () => {
    const onPendingChange = vi.fn();
    const ctl = new EditorController(null, {
      lang: 'uz',
      sharedBlocks: false,
      allowTemplates: false,
      placeholder: '',
      onPendingChange,
    });
    const done = ctl.track(new AbortController());
    expect(onPendingChange).toHaveBeenLastCalledWith(1, { cancelled: false });
    done();
    expect(onPendingChange).toHaveBeenLastCalledWith(0, { cancelled: false });

    const request = new AbortController();
    ctl.track(request);
    ctl.dispose();
    expect(request.signal.aborted).toBe(true);
    // «Tugadi» emas: forma kutib turgan saqlashni bajarmasligi kerak
    expect(onPendingChange).toHaveBeenLastCalledWith(0, { cancelled: true });
    expect(onPendingChange).toHaveBeenCalledTimes(4);
  });
});
