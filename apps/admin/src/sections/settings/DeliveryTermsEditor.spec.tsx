import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Editor } from '@tiptap/core';
import { Slice } from '@tiptap/pm/model';
import { act, configure, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetApiStateForTests } from '@/api/client';
import type { EditorDoc, EditorNode } from '@/components/editor';
import { EMIT_DELAY_MS } from '@/components/editor/controller';
import { fromEditorDoc } from '@/components/editor/convert';
import { leaveConfirmed } from '@/hooks/leave-guard';
import { ADMIN, installFakeApi } from '@/test/fake-api';
import { defaultSettings, installFakeSettings } from '@/test/fake-settings';
import { renderApp } from '@/test/render-app';

/*
 * ADM-06 muharriri ADM-13 «To'lov va yetkazish shartlari · umumiy matn» maydonida (`RichTextField`): matn saqlanadi,
 * qayta ochilganda o'sha holat chiqadi, saqlangan hujjat sayt (FE-12) formatida — API tozalagichi uni o'zgartirmaydi
 * va saytdagi `RichText` hamma tugun/belgisini taniydi.
 */

vi.setConfig({ testTimeout: 30_000 });
configure({ asyncUtilTimeout: 5_000 });

const SAVE = 'Oʻzgarishlarni saqlash';
const TERMS = 'Toʻlov va yetkazish shartlari · umumiy matn';
const UZ = 'Toʻlov va yetkazish matni (oʻzbekcha)';
const RU = 'Toʻlov va yetkazish matni (ruscha)';

type Sanitize = (
  input: unknown,
  options: { mediaBase: string; sharedBlocks?: boolean },
) => { doc: EditorDoc | null; removed: Array<{ code: string; count: number }> };

let sanitizeDoc: Sanitize;
/** Saytdagi `RichText` (FE-12) chizadigan tugun va belgi turlari — uning manba kodidan */
let siteTypes: Set<string>;

beforeAll(async () => {
  // Yo'l o'zgaruvchida: admin `tsc` API va sayt fayllarini tekshirmasin
  const api = (file: string) => new URL(`../../../../api/src/editor/${file}`, import.meta.url).pathname;
  ({ sanitizeDoc } = (await import(/* @vite-ignore */ api('sanitize-doc.ts'))) as { sanitizeDoc: Sanitize });
  const here = dirname(fileURLToPath(import.meta.url));
  const source = readFileSync(resolve(here, '../../../../web/src/components/rich-text/RichText.tsx'), 'utf8');
  siteTypes = new Set([...source.matchAll(/(?:case |type === )'(\w+)'/g)].map((match) => match[1]!));
  // `doc` — ildiz; `tableCell` — sarlavha bo'lmagan katak (`tableHeader` dan boshqasi <td>)
  siteTypes.add('doc');
  siteTypes.add('tableCell');
});

beforeEach(() => {
  resetApiStateForTests();
  sessionStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function setup(settings = defaultSettings()) {
  const api = installFakeApi({ me: ADMIN });
  const fake = installFakeSettings(api, { settings });
  return { fake };
}

async function openTerms() {
  const utils = renderApp('/settings');
  await screen.findByRole('textbox', { name: 'Telefon' }, { timeout: 8_000 });
  const card = screen.getByRole('region', { name: TERMS });
  // Muharrir alohida bo'lakda — yuklanguncha skelet
  const uz = await within(card).findByRole('textbox', { name: UZ }, { timeout: 8_000 });
  return { ...utils, card, uz };
}

const editorOf = (element: HTMLElement) => (element as HTMLElement & { editor: Editor }).editor;
const patches = (fake: { calls: string[] }) => fake.calls.filter((call) => call.startsWith('PATCH '));

const text = (value: string, marks?: EditorNode['marks']): EditorNode => ({
  type: 'text',
  text: value,
  ...(marks ? { marks } : {}),
});

/** Formatlangan matn: sarlavha, qalin, havola, ro'yxat, rang */
const RICH = {
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level: 3 }, content: [text('Toʻlov')] },
    {
      type: 'paragraph',
      content: [
        text('Naqd yoki '),
        text('karta orqali', [{ type: 'bold' }]),
        text(', '),
        text('shartlar', [{ type: 'link', attrs: { href: 'https://nafis.uz/yetkazish' } }]),
      ],
    },
    {
      type: 'bulletList',
      content: ['Toshkent — 1 kun', 'Viloyatlar — 2–3 kun'].map((item) => ({
        type: 'listItem',
        content: [{ type: 'paragraph', content: [text(item)] }],
      })),
    },
    {
      type: 'paragraph',
      content: [text('Qabul qilganda tekshiring', [{ type: 'textStyle', attrs: { color: '#c73e15' } }])],
    },
  ],
};

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, EMIT_DELAY_MS + 50));
  });

/** Admin muharrirda matn yozgandek: hujjat muharrir orqali (tarixga yoziladi, formaga beriladi) */
async function write(element: HTMLElement) {
  const editor = editorOf(element);
  act(() => {
    editor.chain().focus().setContent(RICH, { emitUpdate: true }).run();
  });
  act(() => {
    editor
      .chain()
      .setTextSelection(editor.state.doc.content.size - 1)
      .wrapIn('callout')
      .run();
  });
  await settle();
  return fromEditorDoc(editor.getJSON());
}

function walk(node: EditorNode | null | undefined, out: EditorNode[] = []): EditorNode[] {
  if (!node) return out;
  out.push(node);
  for (const child of node.content ?? []) walk(child, out);
  return out;
}

describe('ADM-13 «Toʻlov va yetkazish» matni — ADM-06 muharriri', () => {
  it('formatlangan matn saqlanadi; qayta ochilganda oʻsha holat chiqadi va hech narsa «oʻzgardi» boʻlmaydi', async () => {
    const user = userEvent.setup();
    const { fake } = setup();
    const { uz, unmount } = await openTerms();
    expect(uz).toHaveTextContent('Toʻlov qabul qilinganda');

    const written = await write(uz);
    await user.click(screen.getByRole('button', { name: SAVE }));
    await screen.findByText('Saqlandi. Saytda 1 daqiqa ichida yangilanadi');

    // Faqat o'zbekcha yuborildi — muharrir bergan hujjat aynan
    expect(patches(fake)).toHaveLength(1);
    expect(patches(fake)[0]).toMatch(/^PATCH \/admin\/settings\/deliveryTerms \{"uz":/);
    expect(patches(fake)[0]).not.toContain('"ru"');
    expect(fake.settings.deliveryTerms.uz).toEqual(written);
    expect(fake.settings.deliveryTerms.ru).toBeNull();

    // Qayta ochish: server saqlaganini muharrir o'zgarishsiz ko'rsatadi
    unmount();
    resetApiStateForTests();
    const reopened = await openTerms();
    expect(fromEditorDoc(editorOf(reopened.uz).getJSON())).toEqual(fake.settings.deliveryTerms.uz);
    expect(reopened.uz.querySelector('h3')).toHaveTextContent('Toʻlov');
    expect(reopened.uz.querySelector('strong')).toHaveTextContent('karta orqali');
    expect(reopened.uz.querySelector('a')).toHaveAttribute('href', 'https://nafis.uz/yetkazish');
    expect(reopened.uz.querySelectorAll('li')).toHaveLength(2);
    expect(reopened.uz.querySelector('.adm-re-callout')).toHaveTextContent('Qabul qilganda tekshiring');

    await settle();
    await user.click(screen.getByRole('button', { name: SAVE }));
    await screen.findByText('Oʻzgarish yoʻq — hammasi saqlangan');
    expect(patches(fake)).toHaveLength(1);
  });

  it('saytdagi format (FE-12): saqlangan hujjat API tozalagichidan oʻzgarishsiz oʻtadi, saytdagi RichText hammasini taniydi', async () => {
    const user = userEvent.setup();
    const { fake } = setup();
    const { card } = await openTerms();
    await user.click(within(card).getByText('RU'));
    const ru = await within(card).findByRole('textbox', { name: RU });
    await write(ru);
    await user.click(screen.getByRole('button', { name: SAVE }));
    await screen.findByText('Saqlandi. Saytda 1 daqiqa ichida yangilanadi');

    const saved = fake.settings.deliveryTerms.ru as EditorDoc;
    // Sozlamadagi umumiy matnda umumiy blok yo'q (`sharedBlocks: false`) — API shunday tozalaydi
    const { doc, removed } = sanitizeDoc(saved, { mediaBase: 'http://api.test/files/', sharedBlocks: false });
    expect(removed).toEqual([]);
    expect(doc).toEqual(saved);

    const types = new Set(walk(saved).flatMap((node) => [node.type, ...(node.marks ?? []).map((mark) => mark.type)]));
    expect([...types].filter((type) => !siteTypes.has(type))).toEqual([]);
    expect(types).toEqual(
      new Set([
        'doc',
        'heading',
        'paragraph',
        'text',
        'bold',
        'link',
        'bulletList',
        'listItem',
        'textStyle',
        'callout',
      ]),
    );
  });

  it('«Saytda koʻrish» — saytdagi «Toʻlov va yetkazish» bloki koʻrinishida', async () => {
    const user = userEvent.setup();
    setup();
    const { card, uz } = await openTerms();
    await write(uz);
    await user.click(within(card).getByRole('button', { name: `Saytda koʻrish — ${UZ}` }));
    const preview = await screen.findByTestId('site-preview');
    expect(preview.querySelector('.nf-rt--delivery')).not.toBeNull();
    expect(preview).toHaveTextContent('karta orqali');
    await waitFor(() => expect(preview.querySelector('.nf-rt--delivery li')).not.toBeNull());
  });
});

describe('mustaqil review tuzatishlari (ADM-06)', () => {
  it('nusxa serverda tozalanayotganda: chiqishda soʻraladi; saqlash kutadi va matn qoʻyilgach oʻzi saqlaydi', async () => {
    const user = userEvent.setup();
    const { fake } = setup();
    // Word nusxasi API'da tozalanadi — javobni test o'zi beradi
    let release = () => {};
    const inner = globalThis.fetch;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      if (new URL(String(input)).pathname !== '/admin/editor/clean') return inner(input, init);
      await new Promise((resolve) => {
        release = () => resolve(undefined);
      });
      const doc = { type: 'doc', content: [{ type: 'paragraph', content: [text('Word matni')] }] };
      return new Response(JSON.stringify({ doc, removed: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    const { uz, location } = await openTerms();
    const editor = editorOf(uz);
    act(() => void editor.commands.focus('end'));
    const event = {
      clipboardData: { getData: (type: string) => (type === 'text/html' ? '<p>Word matni</p>' : ''), files: [] },
      preventDefault: vi.fn(),
    } as unknown as ClipboardEvent;
    act(() => {
      editor.view.someProp('handlePaste', (handler) => handler(editor.view, event, Slice.empty));
    });
    expect(within(uz).getByText('Matn tozalanmoqda…')).toBeInTheDocument();

    // Matn hali hujjatda yo'q (forma o'zgarmagan), lekin chiqib ketilsa yo'qolardi — so'raladi
    await user.click(
      within(screen.getByRole('navigation', { name: 'Admin menyusi' })).getByRole('link', { name: 'Dashboard' }),
    );
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Saqlanmagan oʻzgarishlar bor');
    await user.click(within(dialog).getByRole('button', { name: 'Qolish' }));
    expect(location()).toBe('/settings');

    await user.click(screen.getByRole('button', { name: SAVE }));
    expect(await screen.findByText('Rasm yoki nusxa hali yuklanmoqda — tugashi bilan saqlanadi')).toBeInTheDocument();
    expect(patches(fake)).toEqual([]);

    act(() => release());
    await screen.findByText('Saqlandi. Saytda 1 daqiqa ichida yangilanadi');
    expect(patches(fake)).toHaveLength(1);
    expect(JSON.stringify(fake.settings.deliveryTerms.uz)).toContain('Word matni');
  });

  /** Matn yozilgan, Word nusxasi serverda tozalanmoqda va «Saqlash» navbatda — xato bo'lsa shu matn orqadan saqlanardi */
  async function queueSaveBehindClean() {
    const user = userEvent.setup();
    const { fake } = setup();
    let release = () => {};
    const inner = globalThis.fetch;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      if (new URL(String(input)).pathname !== '/admin/editor/clean') return inner(input, init);
      await new Promise((resolve) => {
        release = () => resolve(undefined);
      });
      const doc = { type: 'doc', content: [{ type: 'paragraph', content: [text('Word matni')] }] };
      return new Response(JSON.stringify({ doc, removed: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    const utils = await openTerms();
    await write(utils.uz);
    const editor = editorOf(utils.uz);
    act(() => void editor.commands.focus('end'));
    const event = {
      clipboardData: { getData: (type: string) => (type === 'text/html' ? '<p>Word matni</p>' : ''), files: [] },
      preventDefault: vi.fn(),
    } as unknown as ClipboardEvent;
    act(() => {
      editor.view.someProp('handlePaste', (handler) => handler(editor.view, event, Slice.empty));
    });
    expect(within(utils.uz).getByText('Matn tozalanmoqda…')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: SAVE }));
    expect(await screen.findByText('Rasm yoki nusxa hali yuklanmoqda — tugashi bilan saqlanadi')).toBeInTheDocument();
    return { user, fake, release: () => release(), ...utils };
  }
  const sleep = (ms: number) =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, ms));
    });

  it('nusxa tozalanayotganda saqlash bosilib, keyin «Chiqish» tanlansa — sozlamalar saqlanmaydi', async () => {
    const { user, fake, release, location } = await queueSaveBehindClean();
    await user.click(
      within(screen.getByRole('navigation', { name: 'Admin menyusi' })).getByRole('link', { name: 'Dashboard' }),
    );
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Saqlanmagan oʻzgarishlar bor');
    await user.click(within(dialog).getByRole('button', { name: 'Chiqish' }));
    await waitFor(() => expect(location()).not.toBe('/settings'));
    // Javob qachon kelsa ham (sahifa hali ochiq yoki yopilgan) — kutilgan saqlash bajarilmaydi
    act(() => release());
    await sleep(400);
    expect(patches(fake)).toEqual([]);
    expect(screen.queryByText('Saqlandi. Saytda 1 daqiqa ichida yangilanadi')).toBeNull();
  });

  it('«Chiqish» tasdiqlangan zahoti (sahifa hali ochiq) nusxa tozalanib boʻlsa ham — sozlamalar saqlanmaydi', async () => {
    const { fake, release } = await queueSaveBehindClean();
    act(() => leaveConfirmed());
    act(() => release());
    await sleep(400);
    expect(patches(fake)).toEqual([]);
  });

  it('sahifa yopilsa (unmount) — tozalash bekor, kutilgan saqlash bajarilmaydi, kech javob ham hech narsa qilmaydi', async () => {
    const { fake, release, unmount } = await queueSaveBehindClean();
    unmount();
    act(() => release());
    await sleep(400);
    expect(patches(fake)).toEqual([]);
  });
});
