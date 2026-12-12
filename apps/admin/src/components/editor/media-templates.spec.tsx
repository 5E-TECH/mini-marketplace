import type { Editor } from '@tiptap/core';
import { Slice } from '@tiptap/pm/model';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EditorDoc, EditorNode } from './doc';
import { uploadEditorMedia, type EditorMedia, type Template } from './editor-api';
import { refreshTemplates, templatesStore } from './templates/store';
import { mediaUrl, mockFetch, renderEditor } from './test-utils';

vi.mock('./editor-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./editor-api')>()),
  uploadEditorMedia: vi.fn(),
}));

const upload = vi.mocked(uploadEditorMedia);

beforeEach(() => {
  upload.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const text = (value: string) => ({ type: 'text', text: value });
const p = (value: string) => ({ type: 'paragraph', content: [text(value)] });
const doc = (...content: unknown[]) => ({ type: 'doc', content }) as EditorDoc;

function walk(node: EditorNode | null | undefined, out: EditorNode[] = []): EditorNode[] {
  if (!node) return out;
  out.push(node);
  for (const child of node.content ?? []) walk(child, out);
  return out;
}

function paste(editor: Editor, files: File[]) {
  const event = {
    clipboardData: { getData: () => '', files },
    preventDefault: vi.fn(),
  } as unknown as ClipboardEvent;
  act(() => {
    editor.view.someProp('handlePaste', (handler) => handler(editor.view, event, Slice.empty));
  });
}

const png = (name: string) => new File(['x'], name, { type: 'image/png' });
const media = (id: number, name: string): EditorMedia => ({
  id,
  kind: 'image',
  mimeType: 'image/png',
  originalName: name,
  width: 800,
  height: 600,
  url: mediaUrl(name),
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe('TC4–TC5: rasm nusxalash, o‘lcham, galereya', () => {
  it('skrinshot nusxasi yuklanadi va o‘sha joyga qo‘yiladi; o‘lchami va joyi o‘zgaradi', async () => {
    mockFetch({});
    const user = userEvent.setup();
    const pending = deferred<EditorMedia[]>();
    upload.mockReturnValue(pending.promise);
    const { editor, settle, lastValue } = renderEditor({ value: doc(p('Boshi'), p('Oxiri')) });
    // Kursor «Boshi» qatorining oxirida
    act(() => {
      editor.commands.setTextSelection(6);
    });
    paste(editor, [png('ekran.png')]);
    expect(upload).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Rasm yuklanmoqda…')).toBeInTheDocument();
    // Yuklanayotganda yozishda davom etish mumkin
    act(() => {
      editor.commands.insertContentAt(1, 'Yangi ');
    });
    await act(async () => {
      pending.resolve([media(41, 'ekran.png')]);
      await pending.promise;
    });
    await settle();
    expect(lastValue()?.content.map((node) => node.type)).toEqual(['paragraph', 'image', 'paragraph']);
    const image = lastValue()?.content[1];
    expect(image?.attrs).toMatchObject({ src: mediaUrl('ekran.png'), mediaId: 41 });
    expect(screen.queryByText('Rasm yuklanmoqda…')).not.toBeInTheDocument();

    // Rasm belgilanganda — joylashuv va kenglik
    let imagePos = -1;
    editor.state.doc.forEach((node, offset) => {
      if (node.type.name === 'image') imagePos = offset;
    });
    act(() => {
      editor.commands.setNodeSelection(imagePos);
    });
    const bar = await screen.findByRole('toolbar', { name: 'Rasm' });
    await user.click(within(bar).getByRole('button', { name: 'Markazda' }));
    await user.click(within(bar).getByRole('button', { name: '50%' }));
    await settle();
    expect(lastValue()?.content[1]?.attrs).toMatchObject({ align: 'center', width: '50%' });
  });

  it('5 ta rasm — galereyalar 3 + 2; galereyada alt va izoh', async () => {
    mockFetch({});
    const user = userEvent.setup();
    upload.mockImplementation(async (files: File[]) => files.map((file, index) => media(index + 1, file.name)));
    const { editor, settle, lastValue } = renderEditor();
    act(() => {
      editor.commands.focus();
    });
    paste(editor, ['a.png', 'b.png', 'c.png', 'd.png', 'e.png'].map(png));
    await waitFor(() =>
      expect(walk(editor.getJSON() as EditorNode).some((node) => node.type === 'gallery')).toBe(true),
    );
    await settle();
    const galleries = (lastValue()?.content ?? []).filter((node) => node.type === 'gallery');
    expect(galleries.map((node) => node.content?.length)).toEqual([3, 2]);

    let galleryPos = -1;
    editor.state.doc.forEach((node, offset) => {
      if (galleryPos < 0 && node.type.name === 'gallery') galleryPos = offset;
    });
    act(() => {
      editor.commands.setNodeSelection(galleryPos);
    });
    const firstGallery = document.querySelector<HTMLElement>('.adm-re-gallery')!;
    await user.click(within(firstGallery).getByRole('button', { name: '1-rasm: alt-matn va izoh' }));
    await user.type(await screen.findByLabelText('Rasmda nima bor (alt)'), 'Old tomoni');
    await user.type(screen.getByLabelText('Rasm ostidagi yozuv'), 'Paxta, 180 g');
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await settle();
    const first = (lastValue()?.content ?? []).find((node) => node.type === 'gallery')?.content?.[0];
    expect(first?.attrs).toMatchObject({ alt: 'Old tomoni', caption: 'Paxta, 180 g' });

    // Birinchi rasmni chapga surish — hech narsa o'zgarmaydi; ikkinchisini — birinchi bo'ladi
    const order = () =>
      ((lastValue()?.content ?? []).find((node) => node.type === 'gallery')?.content ?? []).map((node) =>
        String(node.attrs?.src).split('/').at(-1),
      );
    expect(order()).toEqual(['a.png', 'b.png', 'c.png']);
    await user.click(within(firstGallery).getAllByRole('button', { name: 'Chapga surish' })[0]!);
    await settle();
    expect(order()).toEqual(['a.png', 'b.png', 'c.png']);
    await user.click(within(firstGallery).getAllByRole('button', { name: 'Chapga surish' })[1]!);
    await settle();
    expect(order()).toEqual(['b.png', 'a.png', 'c.png']);
  });

  it('yuklanayotganda yozilgan matn rasmdan keyin qoladi', async () => {
    mockFetch({});
    const pending = deferred<EditorMedia[]>();
    upload.mockReturnValueOnce(pending.promise);
    const { editor, settle, lastValue } = renderEditor({ value: doc(p('Futbolka')) });
    act(() => {
      editor.commands.focus('end');
    });
    paste(editor, [png('a.png')]);
    act(() => {
      editor.commands.insertContent(' oq rangda');
    });
    await act(async () => {
      pending.resolve([media(1, 'a.png')]);
      await pending.promise;
    });
    await settle();
    const content = lastValue()?.content ?? [];
    expect(content.map((node) => node.type)).toEqual(['paragraph', 'image', 'paragraph']);
    expect(content[0]?.content?.[0]?.text).toBe('Futbolka');
    expect(content[2]?.content?.[0]?.text?.trim()).toBe('oq rangda');
  });

  it('juda katta yoki noto‘g‘ri fayl — yuklanmaydi, sababi aytiladi', async () => {
    mockFetch({});
    const { editor } = renderEditor();
    act(() => {
      editor.commands.focus();
    });
    const huge = new File([new Uint8Array(16 * 1024 * 1024)], 'katta.png', { type: 'image/png' });
    paste(editor, [huge]);
    expect(upload).not.toHaveBeenCalled();
    expect(await screen.findByText(/katta\.png/)).toBeInTheDocument();
  });
});

describe('TC6: videoni fayl bilan almashtirish', () => {
  const video = (id: number, name: string): EditorMedia => ({
    ...media(id, name),
    kind: 'video',
    mimeType: 'video/mp4',
    width: null,
    height: null,
  });

  it('fayl tekshiruvdan oʻtmasa yoki yuklanmasa — eski video joyida; yuklansa — almashtiriladi', async () => {
    mockFetch({});
    const user = userEvent.setup();
    const youtube = { type: 'youtube', attrs: { src: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', start: 0 } };
    const { editor, settle, lastValue } = renderEditor({ value: doc(p('Video:'), youtube, p('Oxiri')) });
    const kinds = () => ((editor.getJSON() as EditorNode).content ?? []).map((node) => node.type);
    const pick = async (file: File) => {
      let at = -1;
      editor.state.doc.forEach((node, offset) => {
        if (['youtube', 'video'].includes(node.type.name)) at = offset;
      });
      act(() => {
        editor.commands.setNodeSelection(at);
      });
      await user.click(await screen.findByRole('button', { name: 'Almashtirish' }));
      await user.click(await screen.findByText('Video fayl'));
      const input = document.querySelector<HTMLInputElement>('input[type=file][accept^="video"]')!;
      fireEvent.change(input, { target: { files: [file] } });
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    };

    const big = new File(['x'], 'katta.mp4', { type: 'video/mp4' });
    Object.defineProperty(big, 'size', { value: 120 * 1024 * 1024 });
    await pick(big);
    expect(upload).not.toHaveBeenCalled();
    expect(kinds()).toEqual(['paragraph', 'youtube', 'paragraph']);

    upload.mockRejectedValueOnce(new Error('Server javob bermadi'));
    await pick(new File(['x'], 'video.mp4', { type: 'video/mp4' }));
    await waitFor(() => expect(upload).toHaveBeenCalledTimes(1));
    await act(async () => {
      await Promise.resolve();
    });
    expect(kinds()).toEqual(['paragraph', 'youtube', 'paragraph']);

    upload.mockResolvedValueOnce([video(7, 'video.mp4')]);
    await pick(new File(['x'], 'video.mp4', { type: 'video/mp4' }));
    await waitFor(() => expect(kinds()).toEqual(['paragraph', 'video', 'paragraph']));
    await settle();
    expect(lastValue()?.content?.[1]?.attrs).toMatchObject({ src: mediaUrl('video.mp4') });
  });
});

describe('TC8: shablonlar va umumiy blok', () => {
  const shared: Template = {
    id: 3,
    name: 'Kafolat',
    isShared: true,
    contentUz: doc(p('Kafolat 12 oy')),
    contentRu: doc(p('Гарантия 12 месяцев')),
    usageCount: 2,
    products: [],
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
  };
  const plain: Template = {
    ...shared,
    id: 4,
    name: 'Yuvish',
    isShared: false,
    contentUz: doc(p('30° da yuving')),
    contentRu: null,
    usageCount: null,
  };
  const summary = (template: Template) => ({
    id: template.id,
    name: template.name,
    isShared: template.isShared,
    usageCount: template.usageCount,
    preview: '',
    updatedAt: template.updatedAt,
  });
  const routes = () =>
    mockFetch({
      'GET /admin/editor/templates': () => ({ body: { items: [summary(shared), summary(plain)] } }),
      'GET /admin/editor/templates/3': () => ({ body: shared }),
      'GET /admin/editor/templates/4': () => ({ body: plain }),
      'POST /admin/editor/templates': (body) => ({
        status: 201,
        body: { ...plain, id: 9, ...(body as object), usageCount: null },
      }),
    });

  it('«/» ro‘yxatida shablon: umumiy blok bir butun qo‘yiladi, oddiy shablon — matn bo‘lib', async () => {
    routes();
    const { editor, settle, lastValue } = renderEditor({ sharedBlocks: true });
    act(() => {
      editor.chain().focus().insertContent('/kafolat').run();
    });
    await waitFor(() => expect(screen.getAllByRole('option')[0]).toHaveTextContent('Shablon: Kafolat'));
    act(() => {
      editor.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    await waitFor(() =>
      expect(walk(editor.getJSON() as EditorNode).some((node) => node.type === 'sharedBlock')).toBe(true),
    );

    act(() => {
      editor.chain().focus('end').insertContent('/yuvish').run();
    });
    await waitFor(() => expect(screen.getAllByRole('option')[0]).toHaveTextContent('Shablon: Yuvish'));
    act(() => {
      editor.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    await waitFor(() => expect(editor.getText()).toContain('30° da yuving'));
    await settle();
    const types = (lastValue()?.content ?? []).map((node) => node.type);
    expect(types).toContain('sharedBlock');
    const block = lastValue()?.content.find((node) => node.type === 'sharedBlock');
    expect(block).toEqual({
      type: 'sharedBlock',
      attrs: { templateId: 3 },
      content: [expect.objectContaining({ type: 'paragraph' })],
    });
    expect(JSON.stringify(lastValue())).not.toContain('/kafolat');
  });

  it('umumiy blok tahrirlansa — ochiq muharrirda ham yangilanadi (formani «o‘zgardi» qilmaydi); o‘chirilsa — matni qoladi', async () => {
    routes();
    const { editor, onChange, settle, lastValue } = renderEditor({
      sharedBlocks: true,
      value: doc(p('Tavsif'), { type: 'sharedBlock', attrs: { templateId: 3 }, content: [p('Kafolat 12 oy')] }),
    });
    expect(await screen.findByText('Kafolat 12 oy')).toBeInTheDocument();
    act(() => {
      templatesStore.emit({ type: 'saved', template: { ...shared, contentUz: doc(p('Kafolat 24 oy')) } });
    });
    await waitFor(() => expect(screen.getByText('Kafolat 24 oy')).toBeInTheDocument());
    await settle();
    expect(onChange).not.toHaveBeenCalled();
    // Tarixga ham yozilmaydi: Ctrl+Z admin matnini emas, shablonni qaytarib qo'ymaydi
    expect(editor.can().undo()).toBe(false);

    act(() => {
      templatesStore.emit({ type: 'removed', id: 3, content: 'keep' });
    });
    await settle();
    expect(lastValue()).toEqual(
      doc(
        { type: 'paragraph', attrs: { textAlign: null }, content: [text('Tavsif')] },
        {
          type: 'paragraph',
          attrs: { textAlign: null },
          content: [text('Kafolat 24 oy')],
        }, // Oxirgi bo'sh qator (TipTap qo'yadi) — sayt boshidagi/oxiridagi bo'sh qatorni chizmaydi
        { type: 'paragraph', attrs: { textAlign: null } },
      ),
    );
  });

  it('shablon sahifadan tashqarida (umumiy blok yo‘q joyda) — matn bo‘lib qo‘yiladi', async () => {
    routes();
    const { editor, settle, lastValue } = renderEditor({ sharedBlocks: false });
    act(() => {
      editor.chain().focus().insertContent('/kafolat').run();
    });
    await waitFor(() => expect(screen.getAllByRole('option')[0]).toHaveTextContent('Shablon: Kafolat'));
    act(() => {
      editor.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    await waitFor(() => expect(editor.getText()).toContain('Kafolat 12 oy'));
    await settle();
    expect(walk(lastValue()).some((node) => node.type === 'sharedBlock')).toBe(false);
    expect(JSON.stringify(lastValue())).toContain('Kafolat 12 oy');
  });

  it('a2-04: «Shablonlar» oynasi har ochilganda va mahsulot saqlangach yangi son — blokdagi «N ta mahsulotda» ham', async () => {
    let usage = 1;
    const { calls } = mockFetch({
      'GET /admin/editor/templates': () => ({
        body: { items: [{ ...summary(shared), usageCount: usage }, summary(plain)] },
      }),
    });
    const lists = () => calls.filter((call) => call.method === 'GET' && call.path === '/admin/editor/templates').length;
    const user = userEvent.setup();
    renderEditor({
      sharedBlocks: true,
      value: doc(p('Tavsif'), { type: 'sharedBlock', attrs: { templateId: 3 }, content: [p('Kafolat 12 oy')] }),
    });
    expect(await screen.findByText('1 ta mahsulotda')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Shablonlar' }));
    expect(await screen.findByText('Umumiy blok · 1 ta mahsulotda')).toBeInTheDocument();
    await user.keyboard('{Escape}');

    // Boshqa mahsulotga ham qo'yilib saqlandi — serverda 2 ta; mahsulot formasi saqlangach `refreshTemplates()`
    usage = 2;
    const before = lists();
    act(() => refreshTemplates());
    expect(await screen.findByText('2 ta mahsulotda')).toBeInTheDocument();
    expect(lists()).toBe(before + 1);

    // Oyna qayta ochilganda ham serverdan (sahifani yangilamasdan)
    usage = 3;
    await user.click(screen.getByRole('button', { name: 'Shablonlar' }));
    expect(await screen.findByText('Umumiy blok · 3 ta mahsulotda')).toBeInTheDocument();
    expect(screen.getByText('3 ta mahsulotda')).toBeInTheDocument();
  });

  it('belgilangan matn shablon sifatida saqlanadi', async () => {
    const { calls } = routes();
    const user = userEvent.setup();
    const { editor } = renderEditor({ sharedBlocks: true, value: doc(p('Birinchi'), p('Shablon boʻladigan qism')) });
    act(() => {
      editor.commands.setTextSelection({ from: 11, to: 34 });
    });
    await user.click(screen.getByRole('button', { name: 'Shablonlar' }));
    await user.click(await screen.findByRole('button', { name: 'Yangi' }));
    await user.type(await screen.findByLabelText('Nomi'), 'Tayyor matn');
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));
    await waitFor(() => expect(calls.some((call) => call.method === 'POST')).toBe(true));
    const body = calls.find((call) => call.method === 'POST')?.body as {
      name: string;
      contentUz: EditorDoc;
      isShared: boolean;
    };
    expect(body.name).toBe('Tayyor matn');
    expect(body.isShared).toBe(false);
    expect(JSON.stringify(body.contentUz)).toContain('Shablon boʻladigan qism');
    expect(JSON.stringify(body.contentUz)).not.toContain('Birinchi');
    expect(await screen.findByText('Shablon saqlandi')).toBeInTheDocument();
  });

  it('saqlash davomida oyna yopilsa — javob kelganda fokus boshqa maydondan muharrirga sakramaydi', async () => {
    const gate = deferred<void>();
    const { calls } = mockFetch({
      'GET /admin/editor/templates': () => ({ body: { items: [summary(shared), summary(plain)] } }),
      'POST /admin/editor/templates': async (body) => {
        await gate.promise;
        return { status: 201, body: { ...plain, id: 9, ...(body as object), usageCount: null } };
      },
    });
    // Sahifadagi boshqa maydon (masalan, «Narx»)
    const other = document.createElement('input');
    other.setAttribute('aria-label', 'Narx');
    document.body.append(other);
    try {
      const user = userEvent.setup();
      const { editor } = renderEditor({ sharedBlocks: true, value: doc(p('Birinchi'), p('Shablon boʻladigan qism')) });
      act(() => {
        editor.commands.setTextSelection({ from: 11, to: 34 });
      });
      await user.click(screen.getByRole('button', { name: 'Shablonlar' }));
      await user.click(await screen.findByRole('button', { name: 'Yangi' }));
      await user.type(await screen.findByLabelText('Nomi'), 'Tayyor matn');
      await user.click(screen.getByRole('button', { name: 'Saqlash' }));
      await waitFor(() => expect(calls.some((call) => call.method === 'POST')).toBe(true));
      // Javob kelguncha «Bekor qilish» — oyna yopiladi, fokus muharrirga qaytadi
      const dialog = screen.getByLabelText('Nomi').closest('[role="dialog"]') as HTMLElement;
      const footer = dialog.querySelector('.adm-re-dialog__footer') as HTMLElement;
      await user.click(within(footer).getByRole('button', { name: 'Bekor qilish' }));
      await waitFor(() => expect(screen.queryByLabelText('Nomi')).toBeNull());
      // Admin boshqa maydonga o'tib yozmoqda
      await user.click(other);
      await user.keyboard('120');

      await act(async () => gate.resolve());
      expect(await screen.findByText('Shablon saqlandi')).toBeInTheDocument();
      // Shablonlar ro'yxati qayta yuklanib muharrir qayta chiziladi; TipTap fokusi kadr oxirida — biroz kutiladi
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 300));
      });
      expect(document.activeElement).toBe(other);
      expect(other.value).toBe('120');
      expect(editor.isFocused).toBe(false);
    } finally {
      other.remove();
    }
  });
});
