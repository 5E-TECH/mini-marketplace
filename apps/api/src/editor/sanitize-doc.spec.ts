import { EditorContentError, type EditorNode } from './editor.schema.js';
import { sanitizeDoc } from './sanitize-doc.js';

const BASE = 'http://localhost:9100/nafis-media/';
const media = (n: number, ext = 'jpg') => `${BASE}media/2026/12/0b6f3a4e-1c2d-4e5f-8a9b-${String(n).padStart(12, '0')}/original.${ext}`;
const opts = { mediaBase: BASE };
const text = (value: string, marks?: EditorNode['marks']): EditorNode => (marks ? { type: 'text', text: value, marks } : { type: 'text', text: value });
const p = (...content: EditorNode[]): EditorNode => ({ type: 'paragraph', content });
const doc = (...content: unknown[]) => ({ type: 'doc', content });
const cell = (type: 'tableCell' | 'tableHeader', value: string, attrs: Record<string, unknown> = {}): EditorNode => ({
  type,
  attrs: { colspan: 1, rowspan: 1, colwidth: null, ...attrs },
  content: [p(text(value))],
});
const image = (n: number, attrs: Record<string, unknown> = {}): EditorNode => ({ type: 'image', attrs: { src: media(n), alt: `Rasm ${n}`, ...attrs } });
const codes = (result: ReturnType<typeof sanitizeDoc>) => Object.fromEntries(result.removed.map((item) => [item.code, item.count]));

/** TipTap getJSON() beradigan ko'rinishdagi to'liq hujjat — 6.1 dagi hamma blok */
const rich = doc(
  { type: 'heading', attrs: { textAlign: 'center', level: 2 }, content: [text('Oʻlchamlar va parvarish')] },
  {
    type: 'paragraph',
    attrs: { textAlign: 'left' },
    content: [
      text('Qalin', [{ type: 'bold' }]),
      text(' '),
      text('kursiv', [{ type: 'italic' }]),
      text(', '),
      text('tagi chizilgan', [{ type: 'underline' }]),
      text(', '),
      text('ustidan', [{ type: 'strike' }]),
      text(', '),
      text('qizil', [{ type: 'textStyle', attrs: { color: '#e03e2d' } }]),
      text(' va '),
      text('sariq fon', [{ type: 'highlight', attrs: { color: '#fbeeb8' } }]),
      { type: 'hardBreak' },
      text('Telegram', [{ type: 'link', attrs: { href: 'https://t.me/nafis_uz', target: '_blank', rel: 'noopener noreferrer nofollow', class: null } }]),
    ],
  },
  { type: 'bulletList', content: [{ type: 'listItem', content: [p(text('Paxta 100%')), { type: 'orderedList', attrs: { start: 1, type: null }, content: [{ type: 'listItem', content: [p(text('Ichki'))] }] }] }] },
  { type: 'blockquote', content: [p(text('Juda qulay — mijoz fikri'))] },
  { type: 'horizontalRule' },
  { type: 'callout', attrs: { variant: 'warning' }, content: [p(text('Oldindan toʻlov — 50%', [{ type: 'bold' }]))] },
  {
    type: 'details',
    content: [
      { type: 'detailsSummary', content: [text('Qaytarsa boʻladimi?')] },
      { type: 'detailsContent', content: [p(text('Ha, 14 kun ichida.'))] },
    ],
  },
  {
    type: 'table',
    content: [
      { type: 'tableRow', content: [cell('tableHeader', 'Oʻlcham'), cell('tableHeader', 'Koʻkrak'), cell('tableHeader', 'Boʻy')] },
      { type: 'tableRow', content: [cell('tableCell', 'S/M', { rowspan: 2 }), cell('tableCell', '88–100', { colspan: 2, colwidth: [120, 140] })] },
      { type: 'tableRow', content: [cell('tableCell', '96'), cell('tableCell', '176')] },
    ],
  },
  image(1, { title: null, caption: 'Old tomoni', width: 640, align: 'center' }),
  { type: 'gallery', content: [image(2), image(3), image(4)] },
  { type: 'youtube', attrs: { src: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', start: 0, width: 640, height: 480 } },
  { type: 'instagram', attrs: { src: 'https://www.instagram.com/reel/C9abcDEF123/' } },
  { type: 'video', attrs: { src: media(5, 'mp4'), poster: media(6) } },
  { type: 'button', attrs: { kind: 'telegram', text: 'Telegramda yozish', href: 'https://t.me/nafis_uz', align: 'center' } },
  { type: 'button', attrs: { kind: 'phone', text: 'Qoʻngʻiroq qilish', href: 'tel:+998712000000' } },
  { type: 'button', attrs: { kind: 'whatsapp', text: 'WhatsApp', href: 'https://wa.me/998901234567' } },
  { type: 'button', attrs: { kind: 'link', text: 'Aksiyalar', href: '/promotions' } },
);

describe('To‘g‘ri hujjat (TC4)', () => {
  it('jadval (birlashgan katak), galereya, eslatma, savol-javob, tugma, video — saqlanib qayta ochilganda o‘zgarmaydi', () => {
    const result = sanitizeDoc(structuredClone(rich), opts);
    expect(result.doc).toEqual(rich);
    expect(result.removed).toEqual([]);
  });

  it('ikki marta tozalash — bir xil natija (idempotent)', () => {
    const messy = doc({ type: 'paragraph', content: [text('a'), { type: 'image', attrs: { src: media(1) } }, text('b')] }, text('ochiq matn'), { type: 'gallery', content: [image(1)] });
    const once = sanitizeDoc(messy, opts).doc;
    expect(sanitizeDoc(once, opts).doc).toEqual(once);
  });

  it('bo‘sh hujjat (bo‘sh paragraflar) → null (saytda bo‘sh joy qolmaydi, umumiy matn qaytadi)', () => {
    expect(sanitizeDoc(doc({ type: 'paragraph' }, p(text('   '))), opts).doc).toBeNull();
    expect(sanitizeDoc(doc(), opts).doc).toBeNull();
  });
});

describe('Xavfli kontent (TC1–TC3)', () => {
  it('script/iframe/html tugunlari — ichidagi matn bilan birga o‘chiriladi', () => {
    const result = sanitizeDoc(doc(p(text('Salom')), { type: 'script', content: [text('alert(1)')] }, { type: 'iframe', attrs: { src: 'https://evil.example' } }, { type: 'rawHtml', attrs: { html: '<img onerror=alert(1)>' } }), opts);
    expect(result.doc).toEqual(doc(p(text('Salom'))));
    expect(JSON.stringify(result.doc)).not.toMatch(/alert|evil|onerror/);
    expect(codes(result).SCRIPT).toBe(3);
  });

  it('javascript: havola — belgi olib tashlanadi, matn qoladi; ruxsat etilmagan atributlar (onerror, style) — yo‘q', () => {
    const result = sanitizeDoc(
      doc(
        p(text('bos', [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }])),
        { type: 'image', attrs: { src: media(1), alt: 'x', onerror: 'alert(1)', style: 'position:fixed' } },
        { type: 'paragraph', attrs: { textAlign: 'center', style: 'background:url(javascript:alert(1))', onclick: 'x()' }, content: [text('t')] },
      ),
      opts,
    );
    expect(result.doc!.content).toEqual([p(text('bos')), { type: 'image', attrs: { src: media(1), alt: 'x' } }, { type: 'paragraph', attrs: { textAlign: 'center' }, content: [text('t')] }]);
    expect(codes(result).UNSAFE_LINK).toBe(1);
  });

  it('tashqi rasm va video fayl, begona video saytlari — o‘chiriladi; YouTube/Instagram — bir ko‘rinishga', () => {
    const result = sanitizeDoc(
      doc(
        { type: 'image', attrs: { src: 'https://evil.example/pixel.gif' } },
        { type: 'image', attrs: { src: 'javascript:alert(1)' } },
        { type: 'video', attrs: { src: 'https://evil.example/v.mp4' } },
        { type: 'youtube', attrs: { src: 'https://youtu.be/dQw4w9WgXcQ' } },
        { type: 'youtube', attrs: { src: 'https://vimeo.com/123456' } },
        { type: 'instagram', attrs: { src: 'https://www.instagram.com/reel/C9abcDEF123/embed' } },
        { type: 'instagram', attrs: { src: 'https://evil.example/reel/C9abcDEF123/' } },
      ),
      opts,
    );
    expect(result.doc!.content).toEqual([
      { type: 'youtube', attrs: { src: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' } },
      { type: 'instagram', attrs: { src: 'https://www.instagram.com/reel/C9abcDEF123/' } },
    ]);
    expect(codes(result)).toEqual({ EXTERNAL_IMAGE: 2, EXTERNAL_VIDEO: 1, EMBED: 2 });
  });

  it('tugma: xavfli havola — o‘chiriladi; turi berilmasa havoladan aniqlanadi; matnsiz — standart matn', () => {
    const result = sanitizeDoc(
      doc(
        { type: 'button', attrs: { kind: 'link', text: 'Bos', href: 'javascript:alert(1)' } },
        { type: 'button', attrs: { href: 'tel:+998712000000' } },
        { type: 'button', attrs: { kind: 'telegram', text: '  ', href: '@nafis_uz' } },
      ),
      opts,
    );
    expect(result.doc!.content).toEqual([
      { type: 'button', attrs: { kind: 'phone', text: 'Qoʻngʻiroq qilish', href: 'tel:+998712000000' } },
      { type: 'button', attrs: { kind: 'telegram', text: 'Telegramda yozish', href: 'https://t.me/nafis_uz' } },
    ]);
    expect(codes(result).BUTTON).toBe(1);
  });
});

describe('Buzilgan tuzilma tuzatiladi', () => {
  it('hujjat darajasidagi matn — paragrafga; paragraf ichidagi rasm — yoniga chiqadi', () => {
    const result = sanitizeDoc(doc(text('ochiq'), { type: 'paragraph', content: [text('oldin '), { type: 'image', attrs: { src: media(1) } }, text(' keyin')] }), opts);
    expect(result.doc!.content).toEqual([p(text('ochiq')), p(text('oldin ')), { type: 'image', attrs: { src: media(1) } }, p(text(' keyin'))]);
  });

  it('noma’lum tugun (codeBlock, div) — o‘zi olib tashlanadi, matni qoladi; noma’lum belgi (code, fontSize) — olib tashlanadi', () => {
    const result = sanitizeDoc(
      doc({ type: 'codeBlock', content: [text('npm i')] }, { type: 'div', content: [p(text('ichida', [{ type: 'code' }, { type: 'bold' }, { type: 'bold' }, { type: 'textStyle', attrs: { color: 'RGB(0, 128, 0)', fontSize: '22px', fontFamily: 'Calibri' } }]))] }),
      opts,
    );
    expect(result.doc!.content).toEqual([p(text('npm i')), p(text('ichida', [{ type: 'bold' }, { type: 'textStyle', attrs: { color: '#008000' } }]))]);
    expect(codes(result)).toMatchObject({ UNKNOWN_NODE: 2, FORMAT: 2 });
  });

  it('ro‘yxat: band emas element — bandga o‘raladi, ichki ro‘yxat oldingi bandga; sarlavha bilan boshlangan band — paragraf', () => {
    const result = sanitizeDoc(
      doc({
        type: 'bulletList',
        content: [
          { type: 'listItem', content: [{ type: 'heading', attrs: { level: 3 }, content: [text('A')] }] },
          { type: 'bulletList', content: [{ type: 'listItem', content: [p(text('A.1'))] }] },
          p(text('B')),
          text('C'),
        ],
      }),
      opts,
    );
    expect(result.doc!.content).toEqual([
      {
        type: 'bulletList',
        content: [
          { type: 'listItem', content: [p(text('A')), { type: 'bulletList', content: [{ type: 'listItem', content: [p(text('A.1'))] }] }] },
          { type: 'listItem', content: [p(text('B'))] },
          { type: 'listItem', content: [p(text('C'))] },
        ],
      },
    ]);
  });

  it('sarlavha: H1 → H2, H6 → H4 (TZ: H2–H4)', () => {
    const result = sanitizeDoc(doc({ type: 'heading', attrs: { level: 1 }, content: [text('a')] }, { type: 'heading', attrs: { level: 6 }, content: [text('b')] }), opts);
    expect(result.doc!.content.map((node) => node.attrs?.level)).toEqual([2, 4]);
  });

  it('jadval: qatorlar teng emas — bo‘sh katak qo‘shiladi; jadvaldan chiqib ketgan rowspan qisqartiriladi; bo‘sh katak — paragraf', () => {
    const result = sanitizeDoc(
      doc({
        type: 'table',
        content: [
          { type: 'tableRow', content: [cell('tableCell', '1', { rowspan: 5 }), cell('tableCell', '2'), cell('tableCell', '3')] },
          { type: 'tableRow', content: [{ type: 'tableCell', content: [] }] },
          { type: 'tableRow', content: [] },
        ],
      }),
      opts,
    );
    const rows = result.doc!.content[0].content!;
    expect(rows).toHaveLength(2);
    expect(rows[0].content![0].attrs!.rowspan).toBe(2);
    // 2-qator: 1 ustun yuqoridan (rowspan) + 1 katak + 1 qo'shilgan = 3
    expect(rows[1].content).toHaveLength(2);
    expect(rows[1].content![0].content).toEqual([{ type: 'paragraph' }]);
    expect(codes(result).STRUCTURE).toBeGreaterThan(0);
  });

  it('galereya: 1 ta rasm — oddiy rasm; 5 ta — 4 + 1; tashqi rasmlar tashlanadi; bo‘sh — yo‘q', () => {
    const result = sanitizeDoc(
      doc(
        { type: 'gallery', content: [image(1)] },
        { type: 'gallery', content: [image(1), image(2), image(3), image(4), image(5)] },
        { type: 'gallery', content: [{ type: 'image', attrs: { src: 'https://evil.example/a.jpg' } }] },
      ),
      opts,
    );
    expect(result.doc!.content.map((node) => node.type)).toEqual(['image', 'gallery', 'image']);
    expect(result.doc!.content[1].content).toHaveLength(4);
  });

  it('savol-javob: sarlavhasiz yoki ortiqcha qismlar — tuzatiladi; sarlavhada faqat matn', () => {
    const result = sanitizeDoc(doc({ type: 'details', content: [p(text('javob')), { type: 'detailsSummary', content: [p(text('savol', [{ type: 'bold' }]))] }] }), opts);
    expect(result.doc!.content[0]).toEqual({
      type: 'details',
      content: [
        { type: 'detailsSummary', content: [text('savol', [{ type: 'bold' }])] },
        { type: 'detailsContent', content: [p(text('javob'))] },
      ],
    });
  });
});

describe('Umumiy blok', () => {
  const block = { type: 'sharedBlock', attrs: { templateId: 7 }, content: [p(text('Kafolat'))] };

  it('mahsulot matnida (sharedBlocks) yuqori qavatda — qoladi; ichma-ich yoki boshqa joyda — oddiy matnga aylanadi', () => {
    expect(sanitizeDoc(doc(block), { ...opts, sharedBlocks: true }).doc!.content).toEqual([block]);
    expect(sanitizeDoc(doc(block), opts).doc!.content).toEqual([p(text('Kafolat'))]);
    expect(sanitizeDoc(doc({ type: 'blockquote', content: [block] }), { ...opts, sharedBlocks: true }).doc!.content).toEqual([{ type: 'blockquote', content: [p(text('Kafolat'))] }]);
    expect(sanitizeDoc(doc({ ...block, attrs: { templateId: 'x' } }), { ...opts, sharedBlocks: true }).doc!.content).toEqual([p(text('Kafolat'))]);
  });
});

describe('Chegaralar', () => {
  it('hujjat emas — xato (400 bo‘ladi)', () => {
    for (const input of [null, 'matn', [], { type: 'paragraph' }, 42]) {
      expect(() => sanitizeDoc(input, opts)).toThrow(EditorContentError);
    }
  });

  it('juda chuqur ichma-ich joylashuv — xato, stek to‘lmaydi', () => {
    let node: unknown = text('chuqur');
    for (let i = 0; i < 5000; i++) node = { type: 'blockquote', content: [node] };
    expect(() => sanitizeDoc(doc(node), opts)).toThrow(/chuqur/);
  });

  it('juda ko‘p element — xato', () => {
    const many = Array.from({ length: 60_000 }, () => ({ type: 'horizontalRule' }));
    expect(() => sanitizeDoc(doc(...many), opts)).toThrow(/juda katta/);
  });

  it('katta kontent (50 rasm + 100 000 belgi) — tez tozalanadi', () => {
    const paragraphs = Array.from({ length: 2000 }, (_, i) => p(text(`${i}. ${'Paxtali futbolka, yumshoq va qulay. '.slice(0, 44)}`, i % 3 ? undefined : [{ type: 'bold' }])));
    const images = Array.from({ length: 50 }, (_, i) => image(i + 1));
    const big = doc(...paragraphs.flatMap((paragraph, i) => (i % 40 === 0 ? [paragraph, images[i / 40]] : [paragraph])));
    expect(JSON.stringify(big).length).toBeGreaterThan(100_000);
    const started = performance.now();
    const result = sanitizeDoc(big, opts);
    const elapsed = performance.now() - started;
    expect(result.doc!.content.filter((node) => node.type === 'image')).toHaveLength(50);
    expect(result.removed).toEqual([]);
    expect(elapsed).toBeLessThan(250);
  });
});
