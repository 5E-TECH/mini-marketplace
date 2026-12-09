import type { Editor } from '@tiptap/core';
import { Slice } from '@tiptap/pm/model';
import { closeHistory } from '@tiptap/pm/history';
import { CellSelection } from '@tiptap/pm/tables';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App, Form, Modal } from 'antd';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EMIT_DELAY_MS } from './controller';
import type { EditorContent, EditorDoc, EditorNode } from './doc';
import { RichEditorImpl } from './RichEditorImpl';
import { RichEditorTabs } from './RichEditorTabs';
import { editorOf, mockFetch, renderEditor } from './test-utils';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const text = (value: string) => ({ type: 'text', text: value });
const p = (value: string) => ({ type: 'paragraph', content: [text(value)] });
/** Muharrir beradigan paragraf (TipTap `textAlign: null` ni ham yozadi — API shunday saqlaydi) */
const para = (...content: unknown[]) => ({ type: 'paragraph', attrs: { textAlign: null }, content });
const doc = (...content: unknown[]) => ({ type: 'doc', content }) as EditorDoc;

/** Hujjatdagi hamma tugunlar (ichma-ich) */
function walk(node: EditorNode | null | undefined, out: EditorNode[] = []): EditorNode[] {
  if (!node) return out;
  out.push(node);
  for (const child of node.content ?? []) walk(child, out);
  return out;
}

/** Tashqi dasturdan nusxa: muharrirning `handlePaste` zanjiri orqali (brauzer `paste` hodisasidagidek) */
function paste(editor: Editor, data: Record<string, string>, files: File[] = []) {
  const event = {
    clipboardData: { getData: (type: string) => data[type] ?? '', files },
    preventDefault: vi.fn(),
  } as unknown as ClipboardEvent;
  let handled = false;
  act(() => {
    handled = Boolean(editor.view.someProp('handlePaste', (handler) => handler(editor.view, event, Slice.empty)));
  });
  return handled;
}

function offline() {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
}

const key = (editor: Editor, init: KeyboardEventInit) => {
  act(() => {
    fireEvent.keyDown(editor.view.dom, init);
  });
};

describe('RichEditor', () => {
  it('asboblar paneli: qalin matn formaga hujjat bo‘lib boradi, belgilar soni yangilanadi', async () => {
    mockFetch({});
    const user = userEvent.setup();
    const { editor, settle, lastValue, onChange } = renderEditor();
    act(() => {
      editor.chain().focus().insertContent('Zich paxta').setTextSelection({ from: 6, to: 11 }).run();
    });
    await user.click(screen.getByRole('button', { name: 'Qalin' }));
    await settle();
    expect(lastValue()).toEqual(doc(para(text('Zich '), { type: 'text', text: 'paxta', marks: [{ type: 'bold' }] })));
    // Har tugmada emas — yozish to'xtagach bir marta
    expect(onChange.mock.calls.length).toBeLessThanOrEqual(2);
    expect(screen.getByText(/10 belgi/)).toBeInTheDocument();
  });

  it('bo‘sh muharrir formaga null beradi', async () => {
    mockFetch({});
    const { editor, settle, lastValue } = renderEditor({ value: doc(p('A')) });
    act(() => {
      editor.commands.clearContent(true);
    });
    await settle();
    expect(lastValue()).toBeNull();
  });

  it('TC9: «/jad» — jadval birinchi taklif, Enter qo‘shadi', async () => {
    mockFetch({ 'GET /admin/editor/templates': () => ({ body: { items: [] } }) });
    const { editor, settle, lastValue } = renderEditor();
    act(() => {
      editor.chain().focus().insertContent('/jad').run();
    });
    const options = await screen.findAllByRole('option');
    expect(options[0]).toHaveTextContent('Jadval');
    key(editor, { key: 'Enter' });
    // Bo'sh jadval saytda ko'rinmaydi — forma qiymati o'zgarmaydi (bo'sh); muharrirda jadval bor
    const nodes = walk(editor.getJSON() as EditorNode);
    expect(nodes.some((node) => node.type === 'table')).toBe(true);
    expect(nodes.filter((node) => node.type === 'tableHeader')).toHaveLength(3);
    // «/jad» matni qolmadi
    expect(editor.getText()).not.toContain('/jad');
    await settle();
    expect(lastValue() ?? null).toBeNull();
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('«/» — Esc yopadi, matn qoladi', async () => {
    mockFetch({ 'GET /admin/editor/templates': () => ({ body: { items: [] } }) });
    const { editor } = renderEditor();
    act(() => {
      editor.chain().focus().insertContent('/sar').run();
    });
    expect(await screen.findByRole('listbox')).toBeInTheDocument();
    key(editor, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(editor.getText()).toBe('/sar');
  });

  it('TC11: 20 marta Ctrl+Z hammasini qaytaradi, Ctrl+Shift+Z — to‘liq tiklaydi', async () => {
    mockFetch({});
    const { editor, settle, lastValue } = renderEditor({ value: doc(p('Boshi')) });
    act(() => {
      editor.commands.focus('end');
    });
    for (let index = 0; index < 20; index += 1) {
      act(() => {
        editor.view.dispatch(closeHistory(editor.state.tr.insertText(String.fromCharCode(97 + index))));
      });
    }
    const full = 'Boshiabcdefghijklmnopqrst';
    expect(editor.getText()).toBe(full);

    for (let index = 0; index < 20; index += 1) key(editor, { key: 'z', ctrlKey: true });
    expect(editor.getText()).toBe('Boshi');
    // Yuklangan boshlang'ich matn tarixga kirmagan: undo uni o'chirmaydi
    key(editor, { key: 'z', ctrlKey: true });
    expect(editor.getText()).toBe('Boshi');

    for (let index = 0; index < 20; index += 1) key(editor, { key: 'z', ctrlKey: true, shiftKey: true });
    expect(editor.getText()).toBe(full);
    await settle();
    expect(lastValue()).toEqual(doc(para(text(full))));
  });

  it('TC3: jadval — qator/ustun qo‘shish va o‘chirish, birlashtirish va ajratish', async () => {
    mockFetch({});
    const user = userEvent.setup();
    const { editor } = renderEditor();
    act(() => {
      editor.commands.focus();
    });
    await user.click(screen.getByRole('button', { name: 'Jadval' }));
    const table = screen.getByRole('toolbar', { name: 'Jadval' });
    const tool = (name: string) => within(table).getByRole('button', { name });
    await user.click(tool('Qator qoʻshish'));
    await user.click(tool('Ustun qoʻshish'));
    const rows = () => walk(editor.getJSON() as EditorNode).filter((node) => node.type === 'tableRow');
    expect(rows()).toHaveLength(4);
    expect(rows()[0]?.content).toHaveLength(4);

    // Kursor sarlavha qatorida edi — o'sha qator va ustun o'chadi
    await user.click(tool('Qatorni oʻchirish'));
    await user.click(tool('Ustunni oʻchirish'));
    expect(rows()).toHaveLength(3);
    expect(rows()[0]?.content).toHaveLength(3);
    expect(walk(editor.getJSON() as EditorNode).some((node) => node.type === 'tableHeader')).toBe(false);

    // Birinchi qatorning ikki katagini birlashtirish
    act(() => {
      const cells: number[] = [];
      editor.state.doc.descendants((node, pos) => {
        if (node.type.name === 'tableCell') cells.push(pos);
        return true;
      });
      editor.view.dispatch(editor.state.tr.setSelection(CellSelection.create(editor.state.doc, cells[0]!, cells[1]!)));
    });
    await user.click(tool('Birlashtirish'));
    expect(rows()[0]?.content).toHaveLength(2);
    expect(rows()[0]?.content?.[0]?.attrs).toMatchObject({ colspan: 2 });
    await user.click(tool('Ajratish'));
    expect(rows()[0]?.content).toHaveLength(3);
    expect(rows()[0]?.content?.every((cell) => cell.attrs?.colspan === 1)).toBe(true);

    await user.click(tool('Sarlavha qatori'));
    expect(rows()[0]?.content?.every((cell) => cell.type === 'tableHeader')).toBe(true);

    await user.click(tool('Jadvalni oʻchirish'));
    expect(rows()).toHaveLength(0);
    expect(screen.queryByRole('toolbar', { name: 'Jadval' })).not.toBeInTheDocument();
  });

  it('TC10: Word jadvali (internet yo‘q) — tuzilishi qoladi, begona shrift yo‘q', async () => {
    mockFetch({});
    offline();
    const { editor, settle, lastValue } = renderEditor();
    act(() => {
      editor.commands.focus();
    });
    const word = `<html xmlns:o="urn:schemas-microsoft-com:office:office"><head><meta charset="utf-8"><style>p.MsoNormal{font-family:"Times New Roman"}</style></head><body>
<p class=MsoNormal style='font-family:"Times New Roman";font-size:14pt'><b><span lang=UZ style='font-family:Calibri'>Oʻlchamlar</span></b></p>
<table class=MsoTableGrid border=1 cellspacing=0 style='font-family:Calibri;border-collapse:collapse'>
<tr><td width=200 style='font-family:Calibri'><p class=MsoNormal><span style='font-family:Calibri;color:#C73E15'>S</span></p></td><td><p class=MsoNormal>90 sm</p></td></tr>
<tr><td colspan=2><p class=MsoNormal>M<o:p></o:p></p></td></tr>
</table>
<p class=MsoListParagraph style='mso-list:l0 level1 lfo1'><span style='mso-list:Ignore'>·<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;</span></span>Paxta</p>
</body></html>`;
    expect(paste(editor, { 'text/html': word, 'text/plain': 'Oʻlchamlar S 90 sm M Paxta' })).toBe(true);
    await settle();
    const value = lastValue();
    const json = JSON.stringify(value);
    const rows = walk(value).filter((node) => node.type === 'tableRow');
    expect(rows).toHaveLength(2);
    expect(rows[0]?.content).toHaveLength(2);
    expect(rows[1]?.content?.[0]?.attrs).toMatchObject({ colspan: 2 });
    expect(json).toContain('"color":"#c73e15"');
    expect(json).toContain('"type":"bold"');
    expect(json).not.toMatch(/Calibri|Times|font|Mso|lang/);
    expect(json).not.toContain('·');
    expect(await screen.findByText('Internet yoʻq — nusxa shu yerda tozalandi')).toBeInTheDocument();
  });

  it('C: zararli HTML (internet yo‘q) — skript, javascript: havola, begona rasm va iframe kirmaydi', async () => {
    mockFetch({});
    offline();
    const { editor, settle, lastValue } = renderEditor();
    act(() => {
      editor.commands.focus();
    });
    paste(editor, {
      'text/html':
        '<p onclick="alert(1)">Salom<img src="x" onerror="alert(1)"><a href="javascript:alert(1)">bos</a><script>alert(2)</script></p>' +
        '<iframe src="https://evil.uz/x"></iframe><svg><script>alert(3)</script></svg><a href=" data:text/html,x">yana</a>',
    });
    await settle();
    const json = JSON.stringify(lastValue());
    expect(json).toContain('Salom');
    expect(json).toContain('bos');
    expect(json).not.toMatch(/alert|javascript|onerror|onclick|evil|data:|"image"|"link"/);
    expect(document.querySelector('.ProseMirror script, .ProseMirror iframe')).toBeNull();
  });

  it('TC10 (internet bor): nusxa API’da tozalanadi, olib tashlangan narsa aytiladi', async () => {
    const cleaned = doc(
      { type: 'heading', attrs: { level: 2 }, content: [text('Oʻlchamlar')] },
      {
        type: 'table',
        content: [
          {
            type: 'tableRow',
            content: [
              { type: 'tableHeader', content: [p('S')] },
              { type: 'tableHeader', content: [p('M')] },
            ],
          },
        ],
      },
    );
    const { calls } = mockFetch({
      'POST /admin/editor/clean': () => ({
        body: { doc: cleaned, removed: [{ code: 'FORMAT', message: 'shrift va oʻlchamlar', count: 3 }] },
      }),
    });
    const { editor, settle, lastValue } = renderEditor();
    act(() => {
      editor.commands.focus();
    });
    paste(editor, {
      'text/html':
        '<meta charset="utf-8"><style>.x{font-family:Arial}</style><h2>Oʻlchamlar</h2><table><tr><th>S</th><th>M</th></tr></table>' +
        '<img class="emoji" alt="👍" src="https://web.telegram.org/emoji.png">',
    });
    // Javob kelguncha — o'sha joyda «tozalanmoqda» belgisi
    expect(screen.getByText('Matn tozalanmoqda…')).toBeInTheDocument();
    expect(await screen.findByText('Nusxadan olib tashlandi: shrift va oʻlchamlar')).toBeInTheDocument();
    await settle();
    const sent = calls.find((call) => call.path === '/admin/editor/clean')?.body as { content: string };
    expect(sent.content).not.toMatch(/<style|<meta/);
    // Telegram emojisi — matn
    expect(sent.content).toContain('👍');
    expect(sent.content).not.toContain('<img');
    expect(walk(lastValue()).map((node) => node.type)).toEqual(
      expect.arrayContaining(['heading', 'table', 'tableRow', 'tableHeader']),
    );
    expect(screen.queryByText('Matn tozalanmoqda…')).not.toBeInTheDocument();
  });

  it('server javob bermasa — nusxa shu yerda tozalanadi', async () => {
    mockFetch({ 'POST /admin/editor/clean': () => ({ status: 503, body: { message: 'Xizmat band' } }) });
    const { editor, settle, lastValue } = renderEditor();
    act(() => {
      editor.commands.focus();
    });
    paste(editor, { 'text/html': '<p style="font-family:Arial"><b>Qalin</b> matn</p>' });
    expect(await screen.findByText('Server javob bermadi — nusxa shu yerda tozalandi')).toBeInTheDocument();
    await settle();
    expect(lastValue()).toEqual(doc(para({ type: 'text', text: 'Qalin', marks: [{ type: 'bold' }] }, text(' matn'))));
  });

  it('bo‘sh qatorga yolg‘iz YouTube havolasi — video bloki', async () => {
    mockFetch({});
    const { editor, settle, lastValue } = renderEditor();
    act(() => {
      editor.commands.focus();
    });
    paste(editor, { 'text/plain': 'https://youtu.be/dQw4w9WgXcQ?t=42' });
    await settle();
    expect(walk(lastValue()).find((node) => node.type === 'youtube')?.attrs).toMatchObject({
      src: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      start: 42,
    });
  });

  it('TC6: noto‘g‘ri video havolasi — xabar; YouTube — blok qo‘shiladi', async () => {
    mockFetch({});
    const user = userEvent.setup();
    const { editor, settle, lastValue } = renderEditor();
    act(() => {
      editor.commands.focus();
    });
    await user.click(screen.getByRole('button', { name: 'Video' }));
    const input = await screen.findByRole('textbox', { name: 'Havola' });
    await user.type(input, 'https://vimeo.com/123');
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));
    expect(await screen.findByText(/Bu YouTube yoki Instagram Reels havolasi emas/)).toBeInTheDocument();
    expect(walk(editor.getJSON() as EditorNode).some((node) => node.type === 'youtube')).toBe(false);

    await user.clear(input);
    await user.type(input, 'https://www.instagram.com/reel/C9abcDEF123/');
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await settle();
    expect(walk(lastValue()).find((node) => node.type === 'instagram')?.attrs).toEqual({
      src: 'https://www.instagram.com/reel/C9abcDEF123/',
    });
  });

  it('TC7: tugmalar — Telegram, qo‘ng‘iroq; noto‘g‘ri raqamga xabar', async () => {
    mockFetch({});
    const user = userEvent.setup();
    const { editor, settle, lastValue } = renderEditor();
    act(() => {
      editor.commands.focus();
    });
    await user.click(screen.getByRole('button', { name: 'Tugma' }));
    await user.type(await screen.findByLabelText(/Telegram foydalanuvchi/), '@nafis_uz');
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Tugma' }));
    await user.click(await screen.findByText('Qoʻngʻiroq'));
    const phone = await screen.findByLabelText('Telefon raqami');
    await user.type(phone, '12');
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent('Telefon raqami notoʻgʻri');
    await user.clear(phone);
    await user.type(phone, '90 123 45 67');
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await settle();
    const buttons = walk(lastValue()).filter((node) => node.type === 'button');
    expect(buttons.map((node) => node.attrs)).toEqual([
      expect.objectContaining({ kind: 'telegram', href: 'https://t.me/nafis_uz' }),
      expect.objectContaining({ kind: 'phone', href: 'tel:+998901234567' }),
    ]);
  });

  it('havola: javascript: qabul qilinmaydi, oddiy manzil https bo‘ladi', async () => {
    mockFetch({});
    const user = userEvent.setup();
    const { editor, settle, lastValue } = renderEditor({ value: doc(p('Katalog')) });
    act(() => {
      editor.chain().focus().setTextSelection({ from: 1, to: 8 }).run();
    });
    await user.click(screen.getByRole('button', { name: 'Havola' }));
    const address = await screen.findByRole('textbox', { name: 'Manzil' });
    await user.type(address, 'javascript:alert(1)');
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent('Manzil notoʻgʻri');
    await user.clear(address);
    await user.type(address, 'nafis.uz/katalog');
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await settle();
    expect(JSON.stringify(lastValue())).toContain('"href":"https://nafis.uz/katalog"');
    expect(JSON.stringify(lastValue())).not.toContain('javascript');
  });

  it('tashqaridan kelgan qiymat (forma tiklandi) muharrirga qo‘yiladi, formaga qaytib berilmaydi, tarixga yozilmaydi', async () => {
    mockFetch({});
    function Host() {
      const [value, setValue] = useState<EditorDoc | null>(doc(p('Birinchi')));
      return (
        <App>
          <button type="button" onClick={() => setValue(doc(p('Qoralamadan')))}>
            tiklash
          </button>
          <RichEditorImpl label="Tavsif" lang="uz" value={value} onChange={onChange} />
        </App>
      );
    }
    const onChange = vi.fn();
    const user = userEvent.setup();
    const { container } = render(<Host />);
    const editor = editorOf(container);
    await user.click(screen.getByRole('button', { name: 'tiklash' }));
    expect(editor.getText()).toBe('Qoralamadan');
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 200));
    });
    expect(onChange).not.toHaveBeenCalled();
    expect(editor.can().undo()).toBe(false);
  });

  it('boshqa tildan nusxa: bo‘sh bo‘lsa darhol, matn bo‘lsa — so‘rab', async () => {
    mockFetch({});
    const user = userEvent.setup();
    const source = doc(p('Удобная футболка'));
    const { editor, lastValue } = renderEditor({ lang: 'ru', copyFrom: { lang: 'uz', get: () => source } });
    await user.click(screen.getByRole('button', { name: /Oʻzbekchadan nusxa/ }));
    expect(lastValue()).toEqual(doc(para(text('Удобная футболка'))));
    expect(editor.getText()).toBe('Удобная футболка');
  });

  it('kiritilgan eski HTML qiymat ham ochiladi', async () => {
    mockFetch({});
    const { editor } = renderEditor({ value: '<p>Eski <strong>tavsif</strong></p>' });
    expect(editor.getText()).toBe('Eski tavsif');
  });

  it('o‘chirilgan (disabled) holat — asboblar yo‘q, yozib bo‘lmaydi', () => {
    mockFetch({});
    const { editor } = renderEditor({ value: doc(p('Faqat oʻqish')), disabled: true });
    expect(screen.queryByRole('toolbar')).not.toBeInTheDocument();
    expect(editor.isEditable).toBe(false);
  });

  it('saytda ko‘rish: kompyuter va telefon kengligi', async () => {
    mockFetch({});
    const user = userEvent.setup();
    renderEditor({ value: doc({ type: 'heading', attrs: { level: 2 }, content: [text('Sarlavha')] }, p('Matn')) });
    await user.click(screen.getByRole('button', { name: 'Saytda koʻrish — Toʻliq tavsif' }));
    const preview = await screen.findByTestId('site-preview');
    expect(preview).toHaveTextContent('Sarlavha');
    expect(preview.querySelector('h2')).not.toBeNull();
    await user.click(screen.getByText('Telefon'));
    await waitFor(() =>
      expect(screen.getByTestId('site-preview').querySelector('.nf-site')).toHaveAttribute('data-mode', 'mobile'),
    );
  });
});

describe('review tuzatishlari', () => {
  const wait = (ms: number) =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, ms));
    });

  it('tugma: yaroqsiz havola (javascript:, boshqa turdagi manzil) tugma boʻlmaydi, matni qoladi', () => {
    mockFetch({});
    const { editor } = renderEditor({
      value:
        '<p>Matn</p>' +
        '<a data-type="button" data-kind="link" href="javascript:alert(1)">Sotib olish</a>' +
        '<a data-type="button" data-kind="telegram" href="https://evil.example">Begona</a>' +
        '<a data-type="button" data-kind="telegram" href="https://t.me/nafis_uz">Yozish</a>',
    });
    const nodes = walk(editor.getJSON() as EditorNode);
    const buttons = nodes.filter((node) => node.type === 'button');
    expect(buttons.map((node) => node.attrs?.href)).toEqual(['https://t.me/nafis_uz']);
    expect(editor.getText()).toContain('Sotib olish');
    expect(JSON.stringify(editor.getJSON())).not.toContain('javascript:');
  });

  it('nusxadagi havola `class`/`target` olinmaydi', () => {
    mockFetch({});
    const { editor } = renderEditor({
      value: '<p><a class="ant-modal-wrap" target="_top" rel="opener" href="https://nafis.uz">Katalog</a></p>',
    });
    const link = walk(editor.getJSON() as EditorNode)
      .flatMap((node) => node.marks ?? [])
      .find((mark) => mark.type === 'link');
    expect(link?.attrs).toMatchObject({ href: 'https://nafis.uz', class: null, target: null, rel: null });
  });

  it('`disabled` oʻzgarsa formaga qiymat yuborilmaydi', async () => {
    mockFetch({});
    const onChange = vi.fn();
    const view = (disabled: boolean) => (
      <App>
        <RichEditorImpl label="Tavsif" lang="uz" value={doc(p('Matn'))} onChange={onChange} disabled={disabled} />
      </App>
    );
    const { rerender } = render(view(true));
    rerender(view(false));
    rerender(view(true));
    await wait(EMIT_DELAY_MS + 50);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('ikki tilli: bir tilni tahrirlash ikkinchi tildagi eski HTML matnni oʻchirmaydi', async () => {
    mockFetch({});
    const changes: Array<{ uz: EditorContent | null; ru: EditorContent | null }> = [];
    function Form() {
      const [value, setValue] = useState<{ uz: EditorContent | null; ru: EditorContent | null }>({
        uz: doc(p('Salom')),
        ru: '<p>Привет</p>',
      });
      return (
        <App>
          <RichEditorTabs
            label="Tavsif"
            value={value}
            onChange={(next) => {
              changes.push(next);
              setValue(next);
            }}
          />
        </App>
      );
    }
    const { container } = render(<Form />);
    await waitFor(() => expect(container.querySelectorAll('.ProseMirror')).toHaveLength(2));
    const [uz, ru] = [...container.querySelectorAll('.ProseMirror')].map(
      (dom) => (dom as HTMLElement & { editor: Editor }).editor,
    );
    act(() => {
      uz!.chain().focus('end').insertContent('!').run();
    });
    await wait(EMIT_DELAY_MS + 50);
    expect(changes.at(-1)?.ru).toBe('<p>Привет</p>');
    expect(changes.at(-1)?.uz).toEqual(doc(para(text('Salom!'))));
    expect(ru!.getText()).toBe('Привет');
  });
});

describe('forma bilan ulanish', () => {
  const wait = (ms: number) =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, ms));
    });

  it('Form.Item `aria-invalid`/`aria-describedby` — muharrir ramkasi va matn maydoniga', () => {
    mockFetch({});
    const view = (invalid: boolean) => (
      <App>
        <RichEditorImpl
          label="Tavsif"
          lang="uz"
          value={doc(p('Matn'))}
          aria-invalid={invalid}
          aria-describedby={invalid ? 'tavsif-help' : undefined}
        />
      </App>
    );
    const { container, rerender } = render(view(true));
    const content = container.querySelector('.ProseMirror')!;
    expect(container.querySelector('.adm-re')).toHaveClass('is-invalid');
    expect(content).toHaveAttribute('aria-invalid', 'true');
    expect(content).toHaveAttribute('aria-describedby', 'tavsif-help');
    rerender(view(false));
    expect(container.querySelector('.adm-re')).not.toHaveClass('is-invalid');
    expect(content).toHaveAttribute('aria-invalid', 'false');
    expect(content).not.toHaveAttribute('aria-describedby');
  });

  it('forma maydonida (sarlavhasiz): boʻsh bosh qator yoʻq, koʻrinish almashtirgich asboblar panelida, fayl maydoni yashirin', async () => {
    mockFetch({});
    const user = userEvent.setup();
    const { container } = render(
      <App>
        <Form>
          <Form.Item name="terms" label="Matn">
            <RichEditorImpl label="Matn" lang="uz" />
          </Form.Item>
        </Form>
      </App>,
    );
    expect(container.querySelector('.adm-re-head')).toBeNull();
    const toolbar = screen.getByRole('toolbar', { name: 'Matn muharriri asboblari' });
    const view = within(toolbar).getByRole('group', { name: 'Oldindan koʻrish' });
    await user.click(within(view).getByRole('button', { name: 'Telefon koʻrinishi' }));
    expect(container.querySelector('.adm-re-canvas')).toHaveAttribute('data-mode', 'mobile');
    // antd Form.Item `input[type=file] { display: block }` qoidasi `hidden` ni bosib ketmasin
    expect(screen.getByTestId('rich-editor-image-input')).toHaveStyle({ display: 'none' });
  });

  it('sarlavha bilan — almashtirgich bosh qatorda, asboblar panelida emas', () => {
    mockFetch({});
    render(
      <App>
        <RichEditorImpl label="Tavsif" title="Toʻliq tavsif" lang="uz" />
      </App>,
    );
    const toolbar = screen.getByRole('toolbar', { name: 'Matn muharriri asboblari' });
    expect(within(toolbar).queryByRole('group', { name: 'Oldindan koʻrish' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Toʻliq tavsif' }).closest('.adm-re-head')).not.toBeNull();
    expect(screen.getByRole('group', { name: 'Oldindan koʻrish' }).closest('.adm-re-head')).not.toBeNull();
  });

  it('server kalitlar tartibini oʻzgartirib qaytarsa — muharrir qayta yuklanmaydi (kursor joyida)', async () => {
    mockFetch({});
    const onChange = vi.fn<(value: EditorDoc | null) => void>();
    const view = (value: EditorDoc | null) => (
      <App>
        <RichEditorImpl label="Tavsif" lang="uz" value={value} onChange={onChange} />
      </App>
    );
    const { container, rerender } = render(view(null));
    const editor = editorOf(container);
    act(() => {
      editor.chain().focus().insertContent('Salom dunyo').run();
    });
    await wait(EMIT_DELAY_MS + 50);
    const emitted = onChange.mock.calls.at(-1)?.[0];
    expect(emitted).not.toBeNull();
    act(() => {
      editor.commands.setTextSelection(3);
    });
    // Postgres JSONB kabi: kalitlar boshqa tartibda
    const reorder = (value: unknown): unknown =>
      Array.isArray(value)
        ? value.map(reorder)
        : value && typeof value === 'object'
          ? Object.fromEntries(
              Object.entries(value)
                .reverse()
                .map(([key, item]) => [key, reorder(item)]),
            )
          : value;
    rerender(view(reorder(emitted) as EditorDoc));
    expect(editor.state.selection.from).toBe(3);
    expect(editor.getText()).toBe('Salom dunyo');
  });
});

describe('mustaqil review tuzatishlari (ADM-06)', () => {
  it('oynadagi muharrir (shablon): «/» menyusida Esc faqat menyuni yopadi; menyu yoʻq boʻlsa — oyna yopiladi', async () => {
    mockFetch({ 'GET /admin/editor/templates': () => ({ body: { items: [] } }) });
    const onCancel = vi.fn();
    render(
      <App>
        <Modal open title="Yangi shablon" onCancel={onCancel}>
          <RichEditorImpl label="Shablon matni" lang="uz" allowTemplates={false} />
        </Modal>
      </App>,
    );
    const editor = editorOf(document);
    act(() => void editor.chain().focus().insertContent('/sar').run());
    expect(await screen.findByRole('listbox')).toBeInTheDocument();
    fireEvent.keyDown(editor.view.dom, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(onCancel).not.toHaveBeenCalled();
    expect(editor.getText()).toBe('/sar');

    fireEvent.keyDown(editor.view.dom, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('`<Form disabled>` (masalan, oʻchirilgan mahsulot) — muharrir ham faqat koʻrish uchun', () => {
    mockFetch({});
    render(
      <App>
        <Form disabled initialValues={{ text: doc(p('Mahsulot oʻchirilgan')) }}>
          <Form.Item name="text">
            <RichEditorImpl label="Toʻliq tavsif" lang="uz" />
          </Form.Item>
        </Form>
      </App>,
    );
    expect(screen.queryByRole('toolbar')).not.toBeInTheDocument();
    expect(editorOf(document).isEditable).toBe(false);
    expect(screen.getByRole('textbox', { name: 'Toʻliq tavsif' })).toHaveAttribute('contenteditable', 'false');
  });

  it('oyna yopilgach (Esc) klaviatura fokusi muharrirga, «Saytda koʻrish» dan keyin — tugmaga qaytadi', async () => {
    mockFetch({});
    const user = userEvent.setup();
    const { editor } = renderEditor({ value: doc(p('Salom dunyo')) });
    act(() => void editor.commands.focus('end'));
    key(editor, { key: 'k', code: 'KeyK', keyCode: 75, ctrlKey: true });
    const link = await screen.findByRole('dialog', { name: 'Havola qoʻshish' });
    // Fokus oynada (maydonda) — oyna yopilganda o'sha maydon yo'qoladi
    await user.click(within(link).getByRole('textbox', { name: 'Manzil' }));
    expect(editor.view.dom).not.toHaveFocus();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(editor.view.dom).toHaveFocus());

    const previewButton = screen.getByRole('button', { name: 'Saytda koʻrish — Toʻliq tavsif' });
    await user.click(previewButton);
    await screen.findByTestId('site-preview');
    await user.click(screen.getByText('Telefon'));
    expect(previewButton).not.toHaveFocus();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByTestId('site-preview')).not.toBeInTheDocument());
    await waitFor(() => expect(previewButton).toHaveFocus());
  });

  it('belgilar soni jonli hududda emas (ekran oʻquvchi har toʻxtashda oʻqimaydi), saqlash holati — jonli hududda', () => {
    mockFetch({});
    renderEditor({ value: doc(p('Salom')), status: { kind: 'saving' } });
    expect(screen.getByText('5 belgi').closest('[aria-live]')).toBeNull();
    expect(screen.getByText('Saqlanmoqda…').closest('[aria-live]')).toHaveAttribute('aria-live', 'polite');
  });
});
