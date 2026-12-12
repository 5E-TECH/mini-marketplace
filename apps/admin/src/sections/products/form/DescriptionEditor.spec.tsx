import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Editor } from '@tiptap/core';
import { act, configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetApiStateForTests } from '@/api/client';
import type { ProductFull, ProductPatch } from '@/api/products';
import type { EditorDoc, EditorNode } from '@/components/editor';
import { EMIT_DELAY_MS } from '@/components/editor/controller';
import { fromEditorDoc } from '@/components/editor/convert';
import { templatesStore } from '@/components/editor/templates/store';
import { leaveConfirmed } from '@/hooks/leave-guard';
import { ADMIN, installFakeApi } from '@/test/fake-api';
import { installFakeProductForm, makeFullProduct } from '@/test/fake-product-form';
import { renderApp } from '@/test/render-app';

/*
 * ADM-05 mahsulot formasidagi «To'liq tavsif» va «To'lov va yetkazish» matni — ADM-06 muharriri (`DescriptionField`).
 * Forma o'zi (avtosaqlash, «o'zgardi» solishtirish, ikki admin birlashtirishi, server xatolari) o'zgarmagan —
 * bu yerda muharrir bilan birga ishlashi tekshiriladi.
 */

vi.setConfig({ testTimeout: 30_000 });
configure({ asyncUtilTimeout: 5_000 });

const DESC_UZ = 'Toʻliq tavsif';
const DESC_RU = 'Toʻliq tavsif (ruscha)';
const DIRTY = 'Saqlanmagan oʻzgarishlar bor';

type Sanitize = (
  input: unknown,
  options: { mediaBase: string; sharedBlocks?: boolean },
) => { doc: EditorDoc | null; removed: Array<{ code: string; count: number }> };

let sanitizeDoc: Sanitize;
/** Saytdagi `RichText` (FE-12) chizadigan tugun va belgi turlari — uning manba kodidan */
let siteTypes: Set<string>;

beforeAll(async () => {
  // Yo'l o'zgaruvchida: admin `tsc` API va sayt fayllarini tekshirmasin
  const api = (file: string) => new URL(`../../../../../api/src/editor/${file}`, import.meta.url).pathname;
  ({ sanitizeDoc } = (await import(/* @vite-ignore */ api('sanitize-doc.ts'))) as { sanitizeDoc: Sanitize });
  const here = dirname(fileURLToPath(import.meta.url));
  const source = readFileSync(resolve(here, '../../../../../web/src/components/rich-text/RichText.tsx'), 'utf8');
  siteTypes = new Set([...source.matchAll(/(?:case |type === )'(\w+)'/g)].map((match) => match[1]!));
  siteTypes.add('doc');
  siteTypes.add('tableCell');
});

beforeEach(() => {
  resetApiStateForTests();
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  // Shablonlar ro'yxati modul darajasida: keyingi test formasi ochilganda uni qayta so'ramasin (a2-04)
  templatesStore.reset();
});

const text = (value: string, marks?: EditorNode['marks']): EditorNode => ({
  type: 'text',
  text: value,
  ...(marks ? { marks } : {}),
});

/** ADM-05 oddiy maydoni yozgan tavsif: xatboshilar, xatboshi ichida yangi qator — `hardBreak` */
const PLAIN: EditorDoc = {
  type: 'doc',
  content: [
    { type: 'paragraph', content: [text('Birinchi qator'), { type: 'hardBreak' }, text('ikkinchi qator')] },
    { type: 'paragraph', content: [text('Yangi xatboshi')] },
  ],
};

/** Formatlangan tavsif: sarlavha, qalin, havola, ro'yxat, rang */
const RICH = {
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level: 2 }, content: [text('Material')] },
    {
      type: 'paragraph',
      content: [
        text('100% '),
        text('paxta', [{ type: 'bold' }]),
        text(', '),
        text('parvarish', [{ type: 'link', attrs: { href: 'https://nafis.uz/parvarish' } }]),
      ],
    },
    {
      type: 'bulletList',
      content: ['30° da yuving', 'Dazmollash mumkin'].map((item) => ({
        type: 'listItem',
        content: [{ type: 'paragraph', content: [text(item)] }],
      })),
    },
    {
      type: 'paragraph',
      content: [text('Oq rangda ham bor', [{ type: 'textStyle', attrs: { color: '#c73e15' } }])],
    },
  ],
};

function setup(products: ProductFull[] = [makeFullProduct(5, { nameUz: 'Paxta futbolka' })]) {
  const api = installFakeApi({ me: ADMIN });
  const fake = installFakeProductForm(api, products);
  return { fake };
}

/**
 * Postgres JSONB kabi: saqlangan hujjatdagi kalitlar boshqa tartibda qaytadi (faqat muharrir maydonlari — qolganlari
 * oddiy ustunlar). Forma va muharrir buni «o'zgarish» deb bilmasligi kerak.
 */
function jsonbResponses() {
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
  const inner = globalThis.fetch;
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const response = await inner(input, init);
    if (!/^\/admin\/products\/\d+$/.test(new URL(String(input)).pathname) || !response.ok) return response;
    const body = (await response.json()) as Record<string, unknown>;
    for (const key of ['descriptionUz', 'descriptionRu', 'deliveryTermsUz', 'deliveryTermsRu']) {
      body[key] = reorder(body[key]);
    }
    return new Response(JSON.stringify(body), { status: response.status, headers: response.headers });
  });
}

const waitForm = () => screen.findByRole('textbox', { name: 'Mahsulot nomi' });
/** Muharrir alohida bo'lakda — yuklanguncha skelet */
const editorBox = (name: string) => screen.findByRole('textbox', { name }, { timeout: 8_000 });
const editorOf = (element: HTMLElement) => (element as HTMLElement & { editor: Editor }).editor;
const docOf = (element: HTMLElement) => fromEditorDoc(editorOf(element).getJSON());
const saveButton = () => screen.getByRole('button', { name: /^(loading )?Saqlash$/ });
const patches = (fake: { bodies: { method: string; body: unknown }[] }) =>
  fake.bodies.filter((item) => item.method === 'PATCH').map((item) => item.body as ProductPatch);
const drafts = (fake: { bodies: { method: string; body: unknown }[] }) =>
  fake.bodies.filter((item) => item.method === 'PUT').map((item) => item.body as { data: Record<string, unknown> });

/** JSON kalitlar tartibisiz */
const canon = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(canon)
    : value && typeof value === 'object'
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((key) => [key, canon((value as Record<string, unknown>)[key])]),
        )
      : value;

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, EMIT_DELAY_MS + 50));
  });

/** Admin muharrirda formatlangan matn yozgandek (tarixga yoziladi, formaga beriladi) */
async function writeRich(element: HTMLElement) {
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

describe('ADM-05 formasi — ADM-06 muharriri (toʻliq tavsif, toʻlov va yetkazish)', () => {
  it('oddiy matnli tavsif va eski HTML buzilmaydi: oʻzgarishsiz ochiladi, tegilmasa yuborilmaydi; davom ettirilsa — xatboshi va qator koʻchishi qoladi', async () => {
    const user = userEvent.setup();
    const { fake } = setup([
      makeFullProduct(5, {
        nameUz: 'Paxta futbolka',
        descriptionUz: PLAIN,
        // Eski yozuv (import) — HTML matn
        descriptionRu: '<p>Старое <b>описание</b></p>' as unknown as EditorDoc,
      }),
    ]);
    renderApp('/products/5');
    await waitForm();
    const uz = await editorBox(DESC_UZ);
    expect(uz.querySelectorAll('p')).toHaveLength(2);
    expect(uz.querySelector('p br')).not.toBeNull();
    expect(uz).toHaveTextContent('Birinchi qatorikkinchi qatorYangi xatboshi');

    // Fokus kirib chiqdi — forma «o'zgardi» bo'lmaydi
    act(() => void editorOf(uz).commands.focus('end'));
    act(() => void editorOf(uz).commands.blur());
    await settle();
    await user.click(screen.getByRole('tab', { name: 'Русский' }));
    const ru = await editorBox(DESC_RU);
    expect(ru.querySelector('strong')).toHaveTextContent('описание');
    await user.click(screen.getByRole('tab', { name: 'Oʻzbekcha' }));
    expect(screen.queryByText(DIRTY)).not.toBeInTheDocument();

    // Boshqa maydon saqlanadi — tavsiflar yuborilmaydi, serverdagisi o'sha
    fireEvent.change(screen.getByRole('textbox', { name: 'Mahsulot nomi' }), {
      target: { value: 'Paxta futbolka oq' },
    });
    await user.click(saveButton());
    await waitFor(() => expect(patches(fake)).toEqual([{ version: 1, nameUz: 'Paxta futbolka oq' }]));
    expect(fake.products[0]!.descriptionUz).toEqual(PLAIN);

    // Matn davom ettirildi — avvalgi tuzilma (2 xatboshi, hardBreak) saqlanadi
    act(() => void editorOf(uz).chain().focus('end').insertContent(' va davomi').run());
    await settle();
    await user.click(saveButton());
    await waitFor(() => expect(patches(fake)).toHaveLength(2));
    const sent = patches(fake)[1]!;
    expect(Object.keys(sent).sort()).toEqual(['descriptionUz', 'version']);
    const paragraphs = (sent.descriptionUz as EditorDoc).content!;
    expect(paragraphs.map((node) => node.type)).toEqual(['paragraph', 'paragraph']);
    expect(paragraphs[0]!.content!.map((node) => node.type)).toEqual(['text', 'hardBreak', 'text']);
    expect(paragraphs[1]!.content).toEqual([text('Yangi xatboshi va davomi')]);
    // API uni o'zgartirmaydi
    const { doc, removed } = sanitizeDoc(sent.descriptionUz, {
      mediaBase: 'http://api.test/files/',
      sharedBlocks: true,
    });
    expect(removed).toEqual([]);
    expect(doc).toEqual(sent.descriptionUz);
  });

  it('formatlangan tavsif saqlanadi; server (JSONB) kalitlar tartibini oʻzgartirsa ham forma toza; qayta ochilganda oʻsha holat; sayt (FE-12) formati', async () => {
    const user = userEvent.setup();
    const { fake } = setup();
    jsonbResponses();
    const first = renderApp('/products/5');
    await waitForm();
    const uz = await editorBox(DESC_UZ);
    const written = await writeRich(uz);
    expect(screen.getByText(DIRTY)).toBeInTheDocument();

    await user.click(saveButton());
    await waitFor(() => expect(patches(fake)).toEqual([{ version: 1, descriptionUz: written }]));
    expect(fake.products[0]!.descriptionUz).toEqual(written);
    // Qaytgan hujjat kalitlari boshqa tartibda — «o'zgardi» yo'q, muharrir qayta yuklanmadi, qoralama yozilmaydi
    await waitFor(() => expect(screen.queryByText(DIRTY)).not.toBeInTheDocument());
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 3_000));
    });
    expect(drafts(fake)).toEqual([]);
    await user.click(saveButton());
    expect(await screen.findByText('Oʻzgarish yoʻq — mahsulot saqlangan holatda')).toBeInTheDocument();
    expect(patches(fake)).toHaveLength(1);

    // Saytdagi format: API tozalagichidan o'zgarishsiz, saytdagi RichText hamma tugun/belgini taniydi
    const { doc, removed } = sanitizeDoc(written, { mediaBase: 'http://api.test/files/', sharedBlocks: true });
    expect(removed).toEqual([]);
    expect(doc).toEqual(written);
    const types = new Set(walk(written).flatMap((node) => [node.type, ...(node.marks ?? []).map((mark) => mark.type)]));
    expect([...types].filter((type) => !siteTypes.has(type))).toEqual([]);

    // Qayta ochish: server saqlagani (boshqa kalit tartibida) muharrirda o'sha holatda
    first.unmount();
    resetApiStateForTests();
    renderApp('/products/5');
    await waitForm();
    const reopened = await editorBox(DESC_UZ);
    expect(canon(docOf(reopened))).toEqual(canon(written));
    expect(reopened.querySelector('h2')).toHaveTextContent('Material');
    expect(reopened.querySelector('strong')).toHaveTextContent('paxta');
    expect(reopened.querySelector('a')).toHaveAttribute('href', 'https://nafis.uz/parvarish');
    expect(reopened.querySelectorAll('li')).toHaveLength(2);
    expect(reopened.querySelector('.adm-re-callout')).toHaveTextContent('Oq rangda ham bor');
    await settle();
    expect(screen.queryByText(DIRTY)).not.toBeInTheDocument();
  });

  it('qoralama: tavsif serverga avtosaqlanadi va qayta ochilganda muharrirda tiklanadi', async () => {
    const user = userEvent.setup();
    const { fake } = setup();
    const first = renderApp('/products/5');
    await waitForm();
    const written = await writeRich(await editorBox(DESC_UZ));
    await waitFor(() => expect(screen.getByText(/^Avtosaqlandi · \d\d:\d\d$/)).toBeInTheDocument(), {
      timeout: 6000,
    });
    expect(drafts(fake).at(-1)!.data.descriptionUz).toEqual(written);
    expect(fake.products[0]!.descriptionUz).toBeNull();

    first.unmount();
    localStorage.clear(); // brauzer xotirasi tozalangan bo'lsa ham — serverdagisi
    resetApiStateForTests();
    renderApp('/products/5');
    await waitForm();
    expect(screen.getByText(/^Saqlanmagan qoralama tiklandi/)).toBeInTheDocument();
    const restored = await editorBox(DESC_UZ);
    expect(docOf(restored)).toEqual(written);
    await user.click(screen.getByRole('button', { name: 'Qoralamani bekor qilish' }));
    await waitFor(() => expect(restored).not.toHaveTextContent('Material'));
  });

  it('ikki admin: boshqa admin narxni oʻzgartirgan, bu formada tavsif yozilgan — birlashtiriladi, tavsif yoʻqolmaydi', async () => {
    const user = userEvent.setup();
    const { fake } = setup();
    renderApp('/products/5');
    await waitForm();
    const uz = await editorBox(DESC_UZ);
    const written = await writeRich(uz);
    // Boshqa admin narxni o'zgartirib saqladi
    Object.assign(fake.products[0]!, { price: 199_000, version: 2, updatedAt: '2026-12-08T09:30:00.000Z' });
    await user.click(saveButton());

    expect(await screen.findByText(/boshqa joyda saqlangan$/)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Narx, soʻm' })).toHaveValue('199 000');
    expect(docOf(uz)).toEqual(written);
    await user.click(saveButton());
    await waitFor(() => expect(patches(fake).at(-1)).toEqual({ version: 2, descriptionUz: written }));
    expect(fake.products[0]).toMatchObject({ price: 199_000, descriptionUz: written, version: 3 });
  });

  it('a2-04: saqlangach umumiy blokdagi «N ta mahsulotda» serverdan qayta oʻqiladi (sahifani yangilamasdan)', async () => {
    const user = userEvent.setup();
    const shared: EditorNode = {
      type: 'sharedBlock',
      attrs: { templateId: 3 },
      content: [{ type: 'paragraph', content: [text('Kafolat 12 oy')] }],
    };
    const { fake } = setup([
      makeFullProduct(5, {
        nameUz: 'Paxta futbolka',
        descriptionUz: { type: 'doc', content: [{ type: 'paragraph', content: [text('Tavsif')] }, shared] },
      }),
    ]);
    templatesStore.reset();
    // Shablonlar ro'yxati (API): boshqa mahsulot ham saqlangach — soni ortadi
    let usage = 1;
    let lists = 0;
    const inner = globalThis.fetch;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      if (new URL(String(input)).pathname !== '/admin/editor/templates') return inner(input, init);
      lists += 1;
      const items = [
        {
          id: 3,
          name: 'Kafolat',
          isShared: true,
          usageCount: usage,
          preview: '',
          updatedAt: '2026-12-01T10:00:00.000Z',
        },
      ];
      return new Response(JSON.stringify({ items }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    renderApp('/products/5');
    await waitForm();
    await editorBox(DESC_UZ);
    expect(await screen.findByText('1 ta mahsulotda')).toBeInTheDocument();

    usage = 2;
    const before = lists;
    await user.type(screen.getByRole('textbox', { name: 'Mahsulot nomi' }), ' oq');
    await user.click(saveButton());
    await waitFor(() => expect(patches(fake).at(-1)).toMatchObject({ version: 1, nameUz: 'Paxta futbolka oq' }));
    expect(await screen.findByText('2 ta mahsulotda')).toBeInTheDocument();
    expect(lists).toBeGreaterThan(before);
  });

  it('a2-04: roʻyxatdagi amal (nusxa olish, oʻchirish) sonni oʻzgartirgach boshqa mahsulot ochilsa — yangi son', async () => {
    const shared: EditorNode = {
      type: 'sharedBlock',
      attrs: { templateId: 3 },
      content: [{ type: 'paragraph', content: [text('Kafolat 12 oy')] }],
    };
    const description: EditorDoc = { type: 'doc', content: [{ type: 'paragraph', content: [text('Tavsif')] }, shared] };
    setup([
      makeFullProduct(5, { nameUz: 'Paxta futbolka', descriptionUz: description }),
      makeFullProduct(6, { nameUz: 'Paxta futbolka (nusxa)', descriptionUz: description }),
    ]);
    templatesStore.reset();
    let usage = 1;
    let lists = 0;
    const inner = globalThis.fetch;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      if (new URL(String(input)).pathname !== '/admin/editor/templates') return inner(input, init);
      lists += 1;
      const items = [
        {
          id: 3,
          name: 'Kafolat',
          isShared: true,
          usageCount: usage,
          preview: '',
          updatedAt: '2026-12-01T10:00:00.000Z',
        },
      ];
      return new Response(JSON.stringify({ items }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    const { router } = renderApp('/products/5');
    await waitForm();
    await editorBox(DESC_UZ);
    expect(await screen.findByText('1 ta mahsulotda')).toBeInTheDocument();

    // Ro'yxatga qaytib «Nusxa olish» bosildi — serverda endi 2 ta (forma saqlanmadi, «Shablonlar» oynasi ochilmadi)
    await act(() => router.navigate('/products'));
    usage = 2;
    const before = lists;
    await act(() => router.navigate('/products/6'));
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: 'Mahsulot nomi' })).toHaveValue('Paxta futbolka (nusxa)'),
    );
    expect(await screen.findByText('2 ta mahsulotda')).toBeInTheDocument();
    expect(screen.queryByText('1 ta mahsulotda')).not.toBeInTheDocument();
    expect(lists).toBe(before + 1);
  });

  it('server xatosi ruscha tavsifda — «Русский» tab ochiladi, muharrir qizil, xato oʻqiladi, fokus muharrirda', async () => {
    const user = userEvent.setup();
    const { fake } = setup();
    renderApp('/products/5');
    await waitForm();
    await user.click(screen.getByRole('tab', { name: 'Русский' }));
    const ru = await editorBox(DESC_RU);
    act(() => void editorOf(ru).chain().focus().insertContent('Описание').run());
    await settle();
    await user.click(screen.getByRole('tab', { name: 'Oʻzbekcha' }));
    fake.nextFieldErrors = [{ field: 'descriptionRu', message: 'Tavsif juda uzun' }];
    await user.click(saveButton());

    await waitFor(() => expect(ru).toHaveAttribute('aria-invalid', 'true'));
    expect(ru).toHaveAccessibleDescription(/Tavsif juda uzun/);
    expect(ru.closest('.adm-re')).toHaveClass('is-invalid');
    expect(screen.getByRole('tab', { name: 'Русский' })).toHaveAttribute('aria-selected', 'true');
    await waitFor(() => expect(ru).toHaveFocus());
  });

  it('«Shu mahsulot uchun alohida» toʻlov matni — muharrir (yetkazish bloki koʻrinishida), saqlanadi', async () => {
    const user = userEvent.setup();
    const { fake } = setup();
    renderApp('/products/5');
    await waitForm();
    await user.click(screen.getByRole('radio', { name: /Shu mahsulot uchun alohida/ }));
    const terms = await editorBox('Toʻlov va yetkazish matni');
    expect(terms.closest('.adm-re')).toHaveAttribute('data-variant', 'delivery');
    act(() => void editorOf(terms).chain().focus().insertContent('Toshkent boʻylab 1 kun').run());
    await settle();
    await user.click(saveButton());
    await waitFor(() => expect(patches(fake)).toHaveLength(1));
    expect(patches(fake)[0]!.deliveryTermsUz).toEqual({
      type: 'doc',
      content: [{ type: 'paragraph', attrs: { textAlign: null }, content: [text('Toshkent boʻylab 1 kun')] }],
    });
    // «Saytda koʻrish» — saytdagi «To'lov va yetkazish» bloki
    const card = terms.closest('.adm-re') as HTMLElement;
    await user.click(within(card).getByRole('button', { name: 'Saytda koʻrish — Toʻlov va yetkazish matni' }));
    const preview = await screen.findByTestId('site-preview');
    expect(preview.querySelector('.nf-rt--delivery')).toHaveTextContent('Toshkent boʻylab 1 kun');
  });

  it('TC5: «Oʻzbekchadan nusxalash» — tavsif ruscha muharrirga oʻtadi va saqlanadi', async () => {
    const user = userEvent.setup();
    const { fake } = setup([makeFullProduct(5, { nameUz: 'Paxta futbolka', descriptionUz: PLAIN })]);
    renderApp('/products/5');
    await waitForm();
    await user.click(screen.getByRole('tab', { name: 'Русский' }));
    const ru = await editorBox(DESC_RU);
    await user.click(screen.getByRole('button', { name: 'Oʻzbekchadan nusxalash' }));
    await waitFor(() => expect(ru).toHaveTextContent('Birinchi qatorikkinchi qatorYangi xatboshi'));
    await user.click(saveButton());
    await waitFor(() => expect(patches(fake)).toHaveLength(1));
    expect(patches(fake)[0]!.descriptionRu).toEqual(PLAIN);
  });
});

describe('mustaqil review tuzatishlari (ADM-06)', () => {
  const sleep = (ms: number) =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, ms));
    });

  it('Ctrl+S yozib boʻlishi bilan bosilsa — oxirgi yozilgan harflar ham saqlanadi', async () => {
    const { fake } = setup();
    renderApp('/products/5');
    await waitForm();
    const uz = await editorBox(DESC_UZ);
    act(() => void editorOf(uz).chain().focus().insertContent('Paxta 100%').run());
    // Muharrir formaga 150 ms dan keyin beradi — kutilmaydi, darhol Ctrl+S (fokus muharrirda, blur yo'q)
    fireEvent.keyDown(editorOf(uz).view.dom, { key: 's', code: 'KeyS', keyCode: 83, ctrlKey: true });
    await waitFor(() => expect(patches(fake)).toHaveLength(1));
    expect(JSON.stringify(patches(fake)[0]!.descriptionUz)).toContain('Paxta 100%');
  });

  it('Ctrl+Shift+S muharrirda — faqat ustidan chizadi, formani saqlamaydi', async () => {
    const { fake } = setup();
    renderApp('/products/5');
    await waitForm();
    const uz = await editorBox(DESC_UZ);
    const editor = editorOf(uz);
    act(() => void editor.chain().focus().insertContent('Eski narx').selectAll().run());
    await settle();
    expect(screen.getByText(DIRTY)).toBeInTheDocument();

    fireEvent.keyDown(editor.view.dom, { key: 'S', code: 'KeyS', keyCode: 83, ctrlKey: true, shiftKey: true });
    expect(editor.isActive('strike')).toBe(true);
    await sleep(400);
    expect(patches(fake)).toEqual([]);
    expect(screen.getByText(DIRTY)).toBeInTheDocument();
  });

  it('muharrirda rasm yuklanayotganda: chiqishda soʻraladi; saqlash kutadi va rasm qoʻyilgach oʻzi saqlaydi', async () => {
    const user = userEvent.setup();
    const { fake } = setup();
    fake.autoUpload = false;
    const { location } = renderApp('/products/5');
    await waitForm();
    const uz = await editorBox(DESC_UZ);
    act(() => void editorOf(uz).commands.focus('end'));
    const box = uz.closest('.adm-re') as HTMLElement;
    fireEvent.change(within(box).getByTestId('rich-editor-image-input'), {
      target: { files: [new File(['x'], 'tavsif.jpg', { type: 'image/jpeg' })] },
    });
    await waitFor(() => expect(fake.uploads).toHaveLength(1));
    expect(within(box).getByText('Rasm yuklanmoqda…')).toBeInTheDocument();
    // Rasm hali hujjatda yo'q (forma o'zgarmagan), lekin chiqib ketilsa yuklash bekor bo'lardi — so'raladi
    const crumbs = screen.getByRole('navigation', { name: 'Joylashuv' });
    await user.click(within(crumbs).getByRole('link', { name: 'Mahsulotlar' }));
    const leave = await screen.findByRole('dialog', { name: 'Saqlanmagan oʻzgarishlar bor' });
    await user.click(within(leave).getByRole('button', { name: 'Qolish' }));
    expect(location()).toBe('/products/5');
    expect(fake.uploads[0]!.aborted).toBe(false);

    await user.click(saveButton());
    expect(await screen.findByText('Rasm yoki nusxa hali yuklanmoqda — tugashi bilan saqlanadi')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Yuklanmoqda…/ })).toBeInTheDocument();
    expect(patches(fake)).toEqual([]);

    act(() => void fake.uploads[0]!.succeed());
    await waitFor(() => expect(patches(fake)).toHaveLength(1));
    const sent = patches(fake)[0]!.descriptionUz as EditorDoc;
    expect(walk(sent).filter((node) => node.type === 'image')).toHaveLength(1);
    expect(fake.products[0]!.descriptionUz).toEqual(sent);
  });

  /** Tavsifga yozilgan, rasm yuklanmoqda va «Saqlash» navbatda — xato bo'lsa shu matn (rasmsiz) orqadan saqlanib ketardi */
  async function queueSaveBehindUpload() {
    const user = userEvent.setup();
    const { fake } = setup();
    fake.autoUpload = false;
    const utils = renderApp('/products/5');
    await waitForm();
    const uz = await editorBox(DESC_UZ);
    act(() => void editorOf(uz).chain().focus('end').insertContent(' Yangi jumla').run());
    await settle();
    expect(screen.getByText(DIRTY)).toBeInTheDocument();
    const box = uz.closest('.adm-re') as HTMLElement;
    fireEvent.change(within(box).getByTestId('rich-editor-image-input'), {
      target: { files: [new File(['x'], 'tavsif.jpg', { type: 'image/jpeg' })] },
    });
    await waitFor(() => expect(fake.uploads).toHaveLength(1));
    await user.click(saveButton());
    expect(await screen.findByText('Rasm yoki nusxa hali yuklanmoqda — tugashi bilan saqlanadi')).toBeInTheDocument();
    return { user, fake, ...utils };
  }

  it('rasm yuklanayotganda saqlash bosilib, keyin «Chiqish» tanlansa — mahsulot saqlanmaydi, yuklash bekor', async () => {
    const { user, fake, location } = await queueSaveBehindUpload();
    const crumbs = screen.getByRole('navigation', { name: 'Joylashuv' });
    await user.click(within(crumbs).getByRole('link', { name: 'Mahsulotlar' }));
    const leave = await screen.findByRole('dialog', { name: 'Saqlanmagan oʻzgarishlar bor' });
    await user.click(within(leave).getByRole('button', { name: 'Chiqish' }));
    await waitFor(() => expect(location()).not.toBe('/products/5'));
    await waitFor(() => expect(fake.uploads[0]!.aborted).toBe(true));
    await sleep(400);
    expect(patches(fake)).toEqual([]);
    expect(JSON.stringify(fake.products[0]!.descriptionUz ?? null)).not.toContain('Yangi jumla');
  });

  it('«Chiqish» tasdiqlangan zahoti (sahifa hali ochiq) rasm yuklanib boʻlsa ham — mahsulot saqlanmaydi', async () => {
    const { fake } = await queueSaveBehindUpload();
    // O'tish oynasi yoki logout'da «Chiqish»: yangi sahifa chizilguncha shu sahifa bir lahza ochiq — shu payt yuklash tugaydi
    act(() => leaveConfirmed());
    act(() => void fake.uploads[0]!.succeed());
    await sleep(400);
    expect(patches(fake)).toEqual([]);
    // Saqlash endi kutmayapti
    expect(saveButton()).toBeInTheDocument();
  });

  it('sahifa yopilsa (unmount) — muharrirdagi yuklash bekor, kutilgan saqlash bajarilmaydi', async () => {
    const { fake, unmount } = await queueSaveBehindUpload();
    unmount();
    expect(fake.uploads[0]!.aborted).toBe(true);
    await sleep(400);
    expect(patches(fake)).toEqual([]);
  });

  it('roʻyxat bilan tugagan tavsif va HTML — fokus kirib chiqsa (TrailingNode) forma toza, qoralama yozilmaydi', async () => {
    const user = userEvent.setup();
    const listEnd: EditorDoc = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [text('Tarkibi:')] },
        {
          type: 'bulletList',
          content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [text('paxta')] }] }],
        },
      ],
    };
    const { fake } = setup([
      makeFullProduct(5, {
        nameUz: 'Paxta futbolka',
        descriptionUz: listEnd,
        descriptionRu: '<p>Состав:</p><ul><li>хлопок</li></ul>' as unknown as EditorDoc,
      }),
    ]);
    renderApp('/products/5');
    await waitForm();
    const uz = await editorBox(DESC_UZ);
    act(() => void editorOf(uz).commands.focus('end'));
    // TipTap ro'yxatdan keyin bo'sh xatboshi qo'shdi (hujjat o'zgardi)
    expect(editorOf(uz).state.doc.lastChild?.type.name).toBe('paragraph');
    act(() => void editorOf(uz).commands.blur());
    await settle();

    await user.click(screen.getByRole('tab', { name: 'Русский' }));
    const ru = await editorBox(DESC_RU);
    act(() => void editorOf(ru).commands.focus('end'));
    expect(editorOf(ru).state.doc.lastChild?.type.name).toBe('paragraph');
    act(() => void editorOf(ru).commands.blur());
    await settle();

    expect(screen.queryByText(DIRTY)).not.toBeInTheDocument();
    // Avtosaqlash (2,5 s) qoralama yozmaydi
    await sleep(3_000);
    expect(drafts(fake)).toEqual([]);
    await user.click(saveButton());
    expect(await screen.findByText('Oʻzgarish yoʻq — mahsulot saqlangan holatda')).toBeInTheDocument();
    expect(patches(fake)).toEqual([]);
  });

  it('yozib, bekor qilinsa (Ctrl+Z) — forma yana toza, saqlash «Oʻzgarish yoʻq»', async () => {
    const user = userEvent.setup();
    const { fake } = setup([makeFullProduct(5, { nameUz: 'Paxta futbolka', descriptionUz: PLAIN })]);
    renderApp('/products/5');
    await waitForm();
    const uz = await editorBox(DESC_UZ);
    const editor = editorOf(uz);
    act(() => void editor.chain().focus('end').insertContent(' va yana').run());
    await settle();
    expect(screen.getByText(DIRTY)).toBeInTheDocument();

    act(() => void editor.commands.undo());
    await settle();
    expect(uz).toHaveTextContent('Birinchi qatorikkinchi qatorYangi xatboshi');
    await waitFor(() => expect(screen.queryByText(DIRTY)).not.toBeInTheDocument());
    await user.click(saveButton());
    expect(await screen.findByText('Oʻzgarish yoʻq — mahsulot saqlangan holatda')).toBeInTheDocument();
    expect(patches(fake)).toEqual([]);
  });
});
