import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Editor } from '@tiptap/core';
import { Slice } from '@tiptap/pm/model';
import { act, configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetApiStateForTests } from '@/api/client';
import type { EditorDoc, EditorNode } from '@/components/editor';
import { EMIT_DELAY_MS } from '@/components/editor/controller';
import { fromEditorDoc } from '@/components/editor/convert';
import { ADMIN, installFakeApi } from '@/test/fake-api';
import {
  apiError,
  installFakePages,
  makePage,
  minutesAgo,
  pageDoc,
  seedPages,
  siteFooter,
  sitePage,
  type FakePagesState,
} from '@/test/fake-pages';
import { renderApp } from '@/test/render-app';
import { setViewportWidth } from '@/test/viewport';
import { draftPayload, localDraftKey, pageValues } from './page-form';

/*
 * ADM-11 sahifa muharriri: ADM-06 muharriri (mahsulot tavsifidagi bilan bir xil), nashr qilish va saytdagi natija,
 * avtosaqlash (saytda eski matn), qoralama holati, «Saytda koʻrish», yangi sahifa, band manzil, doimiy sahifa
 * himoyasi, saqlanmagan o'zgarish bilan chiqish, boshqa admin bilan to'qnashuv, telefon (390 px).
 */

vi.setConfig({ testTimeout: 30_000 });
configure({ asyncUtilTimeout: 5_000 });

const FIRST_LOAD = { timeout: 10_000 };
const SITE = 'http://localhost:3000';
const SAVE = 'Saqlash';
const UZ_TEXT = 'Sahifa matni (oʻzbekcha)';
const RU_TEXT = 'Sahifa matni (ruscha)';
const SAVED_PUBLISHED = 'Saqlandi. Saytda 1 daqiqa ichida yangilanadi';

type Sanitize = (
  input: unknown,
  options: { mediaBase: string; sharedBlocks?: boolean },
) => { doc: EditorDoc | null; removed: Array<{ code: string; count: number }> };

let sanitizeDoc: Sanitize;
/** Saytdagi `RichText` (FE-11/FE-12) chizadigan tugun va belgi turlari — uning manba kodidan */
let siteTypes: Set<string>;

beforeAll(async () => {
  // Yo'l o'zgaruvchida: admin `tsc` API va sayt fayllarini tekshirmasin
  const api = (file: string) => new URL(`../../../../api/src/editor/${file}`, import.meta.url).pathname;
  ({ sanitizeDoc } = (await import(/* @vite-ignore */ api('sanitize-doc.ts'))) as { sanitizeDoc: Sanitize });
  const here = dirname(fileURLToPath(import.meta.url));
  const source = readFileSync(resolve(here, '../../../../web/src/components/rich-text/RichText.tsx'), 'utf8');
  siteTypes = new Set([...source.matchAll(/(?:case |type === )'(\w+)'/g)].map((match) => match[1]!));
  siteTypes.add('doc');
  siteTypes.add('tableCell');
});

beforeEach(() => {
  resetApiStateForTests();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function setup(path: string, initial: Parameters<typeof installFakePages>[0] = {}) {
  installFakeApi({ me: ADMIN });
  const fake = installFakePages(initial);
  const user = userEvent.setup({ delay: null });
  const app = renderApp(path);
  return { fake, user, ...app };
}

/** Muharrir ochilguncha (sahifa va TipTap bo'lagi lazy) */
async function openEditor(title: string) {
  await screen.findByRole('heading', { name: title, level: 1 }, FIRST_LOAD);
  return screen.findByRole('textbox', { name: UZ_TEXT }, FIRST_LOAD);
}

/** antd radio/segmented: input `pointer-events: none`, bosiladigani — label */
const radio = (name: string | RegExp) => screen.getByRole('radio', { name }).closest('label')!;

/**
 * Ochiq tasdiq oynalari. jsdom'da `transitionend` bo'lmagani uchun muharrirli sahifada yopilgan antd oynasi
 * «ant-zoom-leave» holatida DOM'da qolishi mumkin — yopilayotganini shu klass bildiradi
 */
const openDialogs = () =>
  screen.queryAllByRole('dialog').filter((dialog) => !dialog.classList.contains('ant-zoom-leave'));
async function nextDialog() {
  await waitFor(() => expect(openDialogs()).toHaveLength(1));
  return openDialogs()[0]!;
}
const dialogClosed = () => waitFor(() => expect(openDialogs()).toEqual([]));

const editorOf = (element: HTMLElement) => (element as HTMLElement & { editor: Editor }).editor;
const calls = (fake: FakePagesState, prefix: string) => fake.calls.filter((call) => call.startsWith(prefix));
const bodyOf = (call: string | undefined) =>
  JSON.parse(call!.slice(call!.indexOf(' {') + 1)) as Record<string, unknown>;

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, EMIT_DELAY_MS + 50));
  });

const text = (value: string, marks?: EditorNode['marks']): EditorNode => ({
  type: 'text',
  text: value,
  ...(marks ? { marks } : {}),
});
const para = (value: string): EditorNode => ({ type: 'paragraph', content: [text(value)] });

/** «Yetkazib berish» sahifasi uchun formatlangan matn: sarlavha, belgilar, ro'yxatlar, jadval, savol-javob, eslatma */
const RICH: EditorDoc = {
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level: 2 }, content: [text('Yetkazib berish')] },
    {
      type: 'paragraph',
      content: [
        text('Toshkent boʻylab '),
        text('1 kunda', [{ type: 'bold' }]),
        text(', '),
        text('viloyatlarga', [{ type: 'italic' }]),
        text(' 2–4 kunda. '),
        text('Narxlar', [{ type: 'link', attrs: { href: '/page/aloqa' } }]),
      ],
    },
    {
      type: 'bulletList',
      content: ['Naqd', 'Karta'].map((item) => ({ type: 'listItem', content: [para(item)] })),
    },
    {
      type: 'orderedList',
      content: ['Buyurtma', 'Qoʻngʻiroq', 'Yetkazish'].map((item) => ({ type: 'listItem', content: [para(item)] })),
    },
    {
      type: 'table',
      content: [
        {
          type: 'tableRow',
          content: ['Hudud', 'Muddat'].map((cell) => ({ type: 'tableHeader', content: [para(cell)] })),
        },
        {
          type: 'tableRow',
          content: ['Toshkent', '1 kun'].map((cell) => ({ type: 'tableCell', content: [para(cell)] })),
        },
      ],
    },
    {
      type: 'details',
      content: [
        { type: 'detailsSummary', content: [text('Qaytarish mumkinmi?')] },
        { type: 'detailsContent', content: [para('Ha, 14 kun ichida.')] },
      ],
    },
    { type: 'callout', attrs: { variant: 'warning' }, content: [para('Qabul qilganda tekshiring')] },
  ],
};

/** Admin muharrirda yozgandek: hujjat muharrir orqali (tarixga yoziladi, formaga beriladi) */
async function write(element: HTMLElement, doc: EditorDoc | EditorNode = RICH) {
  const editor = editorOf(element);
  act(() => {
    editor.chain().focus().setContent(doc, { emitUpdate: true }).run();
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

const menuLink = (name: string) =>
  within(screen.getByRole('navigation', { name: 'Admin menyusi' })).getByRole('link', { name });

/** «Saytda koʻrish» (target=_blank) bosilganda jsdom sahifani almashtirmasin */
function blockAnchorNavigation() {
  const stop = (event: MouseEvent) => event.preventDefault();
  document.addEventListener('click', stop);
  return () => document.removeEventListener('click', stop);
}

describe('TC1/TC2: nashr qilish va avtosaqlash', () => {
  it('TC1: «Yetkazib berish»ni o‘zgartirib saqlash → saytda yangi matn; qayta ochilganda o‘sha, «o‘zgarish yo‘q»', async () => {
    const { fake, user, unmount } = setup('/pages/2');
    const uz = await openEditor('Yetkazib berish va toʻlov');
    expect(uz).toHaveTextContent('Toshkent boʻylab 1 kunda');
    expect(screen.getByText('Hammasi saqlangan')).toBeInTheDocument();

    const written = await write(uz);
    expect(screen.getByText('Saqlanmagan oʻzgarishlar bor')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: SAVE }));
    expect(await screen.findByText(SAVED_PUBLISHED)).toBeInTheDocument();

    // Faqat matn va versiya yuborildi
    const patch = bodyOf(calls(fake, 'PATCH ')[0]);
    expect(Object.keys(patch).sort()).toEqual(['contentUz', 'version']);
    expect(patch.version).toBe(1);
    // Saytda — yangi matn
    expect(sitePage(fake, 'yetkazib-berish-va-tolov')?.content).toEqual(written);
    expect(screen.getByText('Hammasi saqlangan')).toBeInTheDocument();

    unmount();
    resetApiStateForTests();
    renderApp('/pages/2');
    const reopened = await openEditor('Yetkazib berish va toʻlov');
    expect(fromEditorDoc(editorOf(reopened).getJSON())).toEqual(fake.rows[1]!.contentUz);
    expect(reopened.querySelector('h2')).toHaveTextContent('Yetkazib berish');
    expect(reopened.querySelector('strong')).toHaveTextContent('1 kunda');
    expect(reopened.querySelectorAll('table th')).toHaveLength(2);
    await settle();
    await user.click(screen.getByRole('button', { name: SAVE }));
    expect(await screen.findByText('Oʻzgarish yoʻq — hammasi saqlangan')).toBeInTheDocument();
    expect(calls(fake, 'PATCH ')).toHaveLength(1);
  });

  it('FE-12: saqlangan hujjat API tozalagichidan o‘zgarishsiz o‘tadi, saytdagi RichText hamma tugunni taniydi', async () => {
    const { fake, user } = setup('/pages/2');
    const uz = await openEditor('Yetkazib berish va toʻlov');
    await write(uz);
    await user.click(screen.getByRole('button', { name: SAVE }));
    await screen.findByText(SAVED_PUBLISHED);

    const saved = fake.rows[1]!.contentUz as EditorDoc;
    // Sahifa matnida umumiy blok yo'q (API `PAGE_DOC_FIELDS` — `sharedBlocks` siz)
    const { doc, removed } = sanitizeDoc(saved, { mediaBase: 'http://api.test/files/', sharedBlocks: false });
    expect(removed).toEqual([]);
    expect(doc).toEqual(saved);
    const types = new Set(walk(saved).flatMap((node) => [node.type, ...(node.marks ?? []).map((mark) => mark.type)]));
    expect([...types].filter((type) => !siteTypes.has(type))).toEqual([]);
    for (const type of ['heading', 'bold', 'link', 'orderedList', 'table', 'tableHeader', 'details', 'callout']) {
      expect(types).toContain(type);
    }
  });

  it('TC2: avtosaqlash — o‘zgarish serverga qoralama bo‘lib boradi, saytda eski matn qoladi', async () => {
    const { fake } = setup('/pages/2');
    const uz = await openEditor('Yetkazib berish va toʻlov');
    const before = sitePage(fake, 'yetkazib-berish-va-tolov');
    const written = await write(uz, { type: 'doc', content: [para('Yangi shartlar — hali tayyor emas')] });

    await waitFor(() => expect(calls(fake, 'PUT /admin/pages/2/draft')).toHaveLength(1), { timeout: 8_000 });
    const data = bodyOf(calls(fake, 'PUT ')[0]).data as Record<string, unknown>;
    expect(data.contentUz).toEqual(written);
    expect(JSON.stringify(written)).toContain('Yangi shartlar — hali tayyor emas');
    expect(data._draft).toMatchObject({ v: 1, changed: ['contentUz'], meta: { adminId: 1, version: 1 } });
    expect(await screen.findByText(/^Avtosaqlandi .* — saytda hali eski matn$/)).toBeInTheDocument();
    // Nashr etilgan matn va versiya o'zgarmadi
    expect(calls(fake, 'PATCH ')).toEqual([]);
    expect(fake.rows[1]!.version).toBe(1);
    expect(sitePage(fake, 'yetkazib-berish-va-tolov')).toEqual(before);
  });

  it('TC2: «Qoralama» holatida saqlash → saytda 404, footer va menyudan yo‘qoladi; «Saytda koʻrish» tushuntiradi', async () => {
    const { fake, user } = setup('/pages/3');
    await openEditor('Aloqa');
    await user.click(radio('Qoralama'));
    expect(screen.getByText('Saytda ochilmaydi (404) — havolalar ham koʻrinmaydi.')).toBeInTheDocument();
    expect(screen.getByText('Qoralama — nashr etilgach footerda koʻrinadi.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: SAVE }));
    expect(await screen.findByText('Saqlandi. Sahifa qoralamada — saytda koʻrinmaydi')).toBeInTheDocument();
    expect(bodyOf(calls(fake, 'PATCH ')[0])).toEqual({ status: 'DRAFT', version: 1 });
    expect(sitePage(fake, 'aloqa')).toBeNull();
    expect(siteFooter(fake).map((item) => item.slug)).not.toContain('aloqa');
    const header = screen.getByRole('heading', { name: 'Aloqa', level: 1 }).parentElement!;
    expect(within(header).getByText('Qoralama')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Saytda koʻrish' }));
    expect(await screen.findByText(/^Sahifa qoralamada — saytda koʻrinmaydi \(404\)/)).toBeInTheDocument();
  });
});

describe('saqlanmagan o‘zgarishlarni tiklash', () => {
  /** Avtosaqlangan qoralama (muharrir yozadigan shaklda); `admin` — kim yozgan */
  const own = (
    row: ReturnType<typeof seedPages>[number],
    content: EditorDoc,
    version: number,
    savedAt: string,
    admin: { id: number; fullName: string } = ADMIN,
  ) => {
    const base = pageValues({
      ...row,
      statusLabel: '',
      isSystem: true,
      languages: { uz: true, ru: true },
      warnings: [],
    });
    const payload = draftPayload({ ...base, contentUz: content }, base, admin, version);
    return {
      ...payload,
      _draft: { ...(payload._draft as object), meta: { ...(payload._draft as { meta: object }).meta, savedAt } },
    };
  };

  it('o‘z qoralamasi (o‘sha versiya) o‘zi tiklanadi; «Bekor qilish» — serverdagi matn, qoralama tozalanadi', async () => {
    const rows = seedPages();
    const savedAt = minutesAgo(10);
    rows[2] = { ...rows[2]!, draft: own(rows[2]!, pageDoc('Tiklangan matn'), 1, savedAt), draftSavedAt: savedAt };
    const { fake, user } = setup('/pages/3', { rows });
    const uz = await openEditor('Aloqa');
    expect(await screen.findByText(/^Saqlanmagan oʻzgarishlar tiklandi/)).toBeInTheDocument();
    await waitFor(() => expect(uz).toHaveTextContent('Tiklangan matn'));
    expect(screen.getByText('Saytda hali eski matn. Tekshirib, «Saqlash» ni bosing.')).toBeInTheDocument();

    const restored = screen.getByText(/^Saqlanmagan oʻzgarishlar tiklandi/).closest('.ant-alert') as HTMLElement;
    await user.click(within(restored).getByRole('button', { name: 'Bekor qilish' }));
    await waitFor(() => expect(uz).toHaveTextContent('Telefon: +998 90 123 45 67'));
    await waitFor(() => expect(fake.rows[2]!.draft).toEqual({}));
    expect(screen.queryByText(/^Saqlanmagan oʻzgarishlar tiklandi/)).toBeNull();
    expect(screen.getByText('Hammasi saqlangan')).toBeInTheDocument();
  });

  it('eskirgan qoralama (sahifa orada saqlangan) — taklif; «Tiklash» faqat o‘zgartirilgan maydonni qo‘yadi', async () => {
    const rows = seedPages();
    const savedAt = minutesAgo(30);
    const draft = own(rows[2]!, pageDoc('Eski qoralama matni'), 1, savedAt);
    rows[2] = { ...rows[2]!, titleUz: 'Aloqa markazi', version: 2, draft, draftSavedAt: savedAt };
    const { fake, user } = setup('/pages/3', { rows });
    const uz = await openEditor('Aloqa markazi');
    expect(await screen.findByText(/dagi saqlanmagan oʻzgarishlaringiz bor$/)).toBeInTheDocument();
    expect(uz).toHaveTextContent('Telefon: +998 90 123 45 67');

    await user.click(screen.getByRole('button', { name: 'Tiklash' }));
    await waitFor(() => expect(uz).toHaveTextContent('Eski qoralama matni'));
    // Sarlavha — serverdagi (boshqa admin o'zgartirgani) qoldi
    expect(screen.getByRole('textbox', { name: 'Sarlavha (oʻzbekcha)' })).toHaveValue('Aloqa markazi');
    await settle();
    await user.click(screen.getByRole('button', { name: SAVE }));
    await screen.findByText(SAVED_PUBLISHED);
    expect(Object.keys(bodyOf(calls(fake, 'PATCH ')[0])).sort()).toEqual(['contentUz', 'version']);
  });

  it('shu qurilmadagi nusxa serverdagidan yangi bo‘lsa — u tiklanadi (internet uzilgan holat)', async () => {
    const rows = seedPages();
    const local = own(rows[2]!, pageDoc('Qurilmadagi matn'), 1, minutesAgo(1));
    localStorage.setItem(localDraftKey(3, ADMIN.id), JSON.stringify({ value: local, savedAt: minutesAgo(1) }));
    rows[2] = {
      ...rows[2]!,
      draft: own(rows[2]!, pageDoc('Serverdagi eski'), 1, minutesAgo(20)),
      draftSavedAt: minutesAgo(20),
    };
    setup('/pages/3', { rows });
    const uz = await openEditor('Aloqa');
    await waitFor(() => expect(uz).toHaveTextContent('Qurilmadagi matn'));
  });

  it('boshqa adminning qoralamasi — ogohlantirish, xohlasa uning o‘zgarishlarini oladi', async () => {
    const rows = seedPages();
    const theirs = own(rows[2]!, pageDoc('Boshqa admin matni'), 1, minutesAgo(4), { id: 9, fullName: 'Dilnoza' });
    rows[2] = { ...rows[2]!, draft: theirs, draftSavedAt: minutesAgo(4) };
    const { user } = setup('/pages/3', { rows });
    const uz = await openEditor('Aloqa');
    expect(await screen.findByText(/^Dilnozaning saqlanmagan oʻzgarishlari bor \(/)).toBeInTheDocument();
    // Joy bitta: bizning avtosaqlash uni almashtiradi — shuni aytadi, «birlashtiraman» demaydi
    expect(
      screen.getByText(/^Avtosaqlash joyi sahifaga bitta: siz oʻzgartirsangiz yoki saqlasangiz, ular oʻchadi/),
    ).toBeInTheDocument();
    expect(uz).toHaveTextContent('Telefon: +998 90 123 45 67');
    await user.click(screen.getByRole('button', { name: 'Uning oʻzgarishlarini olish' }));
    await waitFor(() => expect(uz).toHaveTextContent('Boshqa admin matni'));
  });

  it('«Bekor qilish» faqat tiklangan maydonni qaytaradi — keyin yozilganlar qoladi', async () => {
    const rows = seedPages();
    const savedAt = minutesAgo(10);
    rows[2] = { ...rows[2]!, draft: own(rows[2]!, pageDoc('Tiklangan matn'), 1, savedAt), draftSavedAt: savedAt };
    const { user } = setup('/pages/3', { rows });
    const uz = await openEditor('Aloqa');
    await waitFor(() => expect(uz).toHaveTextContent('Tiklangan matn'));
    const title = screen.getByRole('textbox', { name: 'Sarlavha (oʻzbekcha)' });
    await user.type(title, ' markazi');

    const restored = screen.getByText(/^Saqlanmagan oʻzgarishlar tiklandi/).closest('.ant-alert') as HTMLElement;
    await user.click(within(restored).getByRole('button', { name: 'Bekor qilish' }));
    await waitFor(() => expect(uz).toHaveTextContent('Telefon: +998 90 123 45 67'));
    expect(title).toHaveValue('Aloqa markazi');
    expect(screen.getByText('Saqlanmagan oʻzgarishlar bor')).toBeInTheDocument();
  });

  it('«Kerak emas»: ochilgandan beri yozilganlar o‘chmaydi — serverdagi qoralama qoladi', async () => {
    const rows = seedPages();
    const savedAt = minutesAgo(30);
    const draft = own(rows[2]!, pageDoc('Eski qoralama matni'), 1, savedAt);
    rows[2] = { ...rows[2]!, titleUz: 'Aloqa markazi', version: 2, draft, draftSavedAt: savedAt };
    const { fake, user } = setup('/pages/3', { rows });
    await openEditor('Aloqa markazi');
    await screen.findByText(/dagi saqlanmagan oʻzgarishlaringiz bor$/);
    const title = screen.getByRole('textbox', { name: 'Sarlavha (oʻzbekcha)' });
    await user.type(title, ' (yangi)');
    await waitFor(() => expect(calls(fake, 'PUT /admin/pages/3/draft')).toHaveLength(1), { timeout: 8_000 });

    await user.click(screen.getByRole('button', { name: 'Kerak emas' }));
    expect(screen.queryByText(/dagi saqlanmagan oʻzgarishlaringiz bor$/)).toBeNull();
    await settle();
    expect(title).toHaveValue('Aloqa markazi (yangi)');
    expect(calls(fake, 'PUT ')).toHaveLength(1);
    expect((fake.rows[2]!.draft as Record<string, unknown>).titleUz).toBe('Aloqa markazi (yangi)');
    // Qurilmadagi nusxani avtosaqlash serverga yetkazgach o'zi o'chiradi (ADM-06) — serverdagisi asosiy
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 2_600));
    });
    expect(calls(fake, 'PUT ')).toHaveLength(1);
    expect((fake.rows[2]!.draft as Record<string, unknown>).titleUz).toBe('Aloqa markazi (yangi)');
  });

  it('«Kerak emas» (hech narsa yozilmagan) — eskirgan qoralama serverdan o‘chadi', async () => {
    const rows = seedPages();
    const savedAt = minutesAgo(30);
    const draft = own(rows[2]!, pageDoc('Eski qoralama matni'), 1, savedAt);
    rows[2] = { ...rows[2]!, version: 2, draft, draftSavedAt: savedAt };
    const { fake, user } = setup('/pages/3', { rows });
    await openEditor('Aloqa');
    await user.click(await screen.findByRole('button', { name: 'Kerak emas' }));
    await waitFor(() => expect(fake.rows[2]!.draft).toEqual({}));
  });

  it('o‘zgarish qo‘lda bekor qilinsa — qurilmadagi va serverdagi nusxa o‘chadi, qayta ochilganda tiklanmaydi', async () => {
    const { fake, user, unmount } = setup('/pages/3');
    await openEditor('Aloqa');
    const title = screen.getByRole('textbox', { name: 'Sarlavha (oʻzbekcha)' });
    await user.type(title, ' markazi');
    await waitFor(() => expect(calls(fake, 'PUT /admin/pages/3/draft')).toHaveLength(1), { timeout: 8_000 });
    expect((fake.rows[2]!.draft as Record<string, unknown>).titleUz).toBe('Aloqa markazi');

    // Qo'lda qaytarildi — forma toza
    await user.clear(title);
    await user.type(title, 'Aloqa');
    expect(screen.getByText('Hammasi saqlangan')).toBeInTheDocument();
    await waitFor(() => expect(fake.rows[2]!.draft).toEqual({}));
    expect(localStorage.getItem(localDraftKey(3, ADMIN.id))).toBeNull();

    unmount();
    resetApiStateForTests();
    renderApp('/pages/3');
    await openEditor('Aloqa');
    await settle();
    expect(screen.queryByText(/^Saqlanmagan oʻzgarishlar tiklandi/)).toBeNull();
    expect(screen.queryByText(/saqlanmagan oʻzgarishlaringiz bor$/)).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Sarlavha (oʻzbekcha)' })).toHaveValue('Aloqa');
  });
});

describe('TC3, TC5: tillar va «Saytda koʻrish»', () => {
  it('TC3: ruschasi yo‘q sahifa — «RU yoʻq» belgisi va ogohlantirish; ruscha yozilib saqlangach yo‘qoladi', async () => {
    const { fake, user } = setup('/pages/4');
    await openEditor('Ommaviy oferta');
    expect(
      screen.getByText('«Ommaviy oferta» sahifasining ruscha matni yoʻq — rus tilidagi saytda oʻzbekcha matn chiqadi'),
    ).toBeInTheDocument();
    const ruTab = screen.getByRole('radio', { name: /^Русский/ });
    expect(ruTab.closest('label')).toHaveTextContent('RU yoʻq');

    await user.click(ruTab.closest('label')!);
    expect(
      screen.getByText('Ruscha sarlavha yoki matn boʻlmasa, rus tilidagi saytda oʻzbekchasi chiqadi.'),
    ).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: 'Sarlavha (ruscha)' }), 'Публичная оферта');
    const ru = await screen.findByRole('textbox', { name: RU_TEXT });
    await write(ru, { type: 'doc', content: [para('Настоящая оферта определяет условия.')] });
    await waitFor(() =>
      expect(screen.getByRole('radio', { name: /^Русский/ }).closest('label')).not.toHaveTextContent('RU yoʻq'),
    );

    await user.click(screen.getByRole('button', { name: SAVE }));
    await screen.findByText(SAVED_PUBLISHED);
    expect(bodyOf(calls(fake, 'PATCH ')[0])).toMatchObject({ titleRu: 'Публичная оферта', version: 1 });
    expect(screen.queryByText(/sahifasining ruscha matni yoʻq/)).toBeNull();
    expect(sitePage(fake, 'ommaviy-oferta', 'ru')).toMatchObject({ title: 'Публичная оферта', fallback: false });
  });

  it('TC5: «Saytda koʻrish» — to‘g‘ri sahifa yangi oynada, tanlangan tilda; saqlanmagan bo‘lsa — eslatma', async () => {
    const { user } = setup('/pages/3');
    const uz = await openEditor('Aloqa');
    const header = screen.getByRole('heading', { name: 'Aloqa', level: 1 }).closest('header')!;
    const view = within(header).getByRole('link', { name: 'Saytda koʻrish' });
    expect(view).toHaveAttribute('href', `${SITE}/uz/page/aloqa`);
    expect(view).toHaveAttribute('target', '_blank');
    expect(view.getAttribute('rel')).toContain('noopener');

    await user.click(radio(/^Русский/));
    expect(within(header).getByRole('link', { name: 'Saytda koʻrish' })).toHaveAttribute(
      'href',
      `${SITE}/ru/page/aloqa`,
    );

    await user.click(radio('Oʻzbekcha'));
    await write(uz, { type: 'doc', content: [para('Yangi telefon')] });
    const release = blockAnchorNavigation();
    await user.click(within(header).getByRole('link', { name: 'Saytda koʻrish' }));
    release();
    expect(
      await screen.findByText('Saytda oxirgi saqlangan holat ochildi — yangi oʻzgarishlar «Saqlash» dan keyin chiqadi'),
    ).toBeInTheDocument();

    // Muharrirning o'z ko'rinishi — saqlanmagan matn saytdagi «sahifa» ko'rinishida
    await user.click(screen.getByRole('button', { name: `Saytda koʻrish — ${UZ_TEXT}` }));
    const preview = await screen.findByTestId('site-preview');
    expect(preview.querySelector('.nf-rt--page')).not.toBeNull();
    expect(preview).toHaveTextContent('Yangi telefon');
  });

  it('rus tili sozlamalarda o‘chirilgan — yangi sahifada «RU yoʻq» chiqmaydi, izoh shuni aytadi', async () => {
    const { user } = setup('/pages/new', { ruEnabled: false });
    await screen.findByRole('heading', { name: 'Yangi sahifa', level: 1 }, FIRST_LOAD);
    await waitFor(() =>
      expect(screen.getByRole('radio', { name: /^Русский/ }).closest('label')).not.toHaveTextContent('RU yoʻq'),
    );
    await user.click(radio(/^Русский/));
    expect(screen.getByText(/^Rus tili sozlamalarda oʻchirilgan — saytda faqat oʻzbekcha chiqadi/)).toBeInTheDocument();
    expect(screen.queryByText(/rus tilidagi saytda oʻzbekchasi chiqadi/)).toBeNull();
  });

  it('rus tili o‘chirilgan — ruschasi bor sahifada ruscha sarlavha o‘chirilsa ham «RU yoʻq» chiqmaydi', async () => {
    const { user } = setup('/pages/3', { ruEnabled: false });
    await openEditor('Aloqa');
    await user.click(radio(/^Русский/));
    await user.clear(screen.getByRole('textbox', { name: 'Sarlavha (ruscha)' }));
    await settle();
    expect(screen.getByRole('radio', { name: /^Русский/ }).closest('label')).not.toHaveTextContent('RU yoʻq');
  });
});

describe('TC6, C: yangi sahifa, band manzil, himoya', () => {
  it('TC6: yangi sahifa — manzil sarlavhadan, saqlangach /pages/:id, saytda va footer/menyuda chiqadi', async () => {
    const { fake, user, location } = setup('/pages/new');
    await screen.findByRole('heading', { name: 'Yangi sahifa', level: 1 }, FIRST_LOAD);
    expect(screen.getByRole('button', { name: 'Saytda koʻrish' })).toBeDisabled();
    await user.type(screen.getByRole('textbox', { name: 'Sarlavha (oʻzbekcha)' }), 'ADM11 Test');
    expect(screen.getByText('Boʻsh qoldirsangiz — sarlavhadan: /page/adm11-test')).toBeInTheDocument();
    const uz = await screen.findByRole('textbox', { name: UZ_TEXT }, FIRST_LOAD);
    await write(uz, { type: 'doc', content: [para('Sinov sahifasi matni')] });
    await user.click(radio('Nashr etilgan'));
    await user.click(screen.getByRole('checkbox', { name: 'Footerda va telefon menyusida koʻrsatish' }));
    await user.click(screen.getByRole('button', { name: SAVE }));

    expect(await screen.findByText(SAVED_PUBLISHED)).toBeInTheDocument();
    const post = bodyOf(calls(fake, 'POST ')[0]);
    expect(post).toMatchObject({ titleUz: 'ADM11 Test', status: 'PUBLISHED', showInFooter: true });
    expect(post).not.toHaveProperty('slug');
    await waitFor(() => expect(location()).toBe('/pages/6'));
    // Chiqish so'ralmadi (saqlangan)
    expect(screen.queryByText('Saqlanmagan oʻzgarishlar bor')).toBeNull();
    expect(await screen.findByRole('heading', { name: 'ADM11 Test', level: 1 })).toBeInTheDocument();
    expect(screen.getByText('localhost:3000/uz/page/adm11-test')).toBeInTheDocument();
    expect(sitePage(fake, 'adm11-test')?.title).toBe('ADM11 Test');
    expect(siteFooter(fake).at(-1)).toEqual({ slug: 'adm11-test', title: 'ADM11 Test' });

    // Forma o'sha qoladi: keyingi saqlash — PATCH (versiya bilan)
    await user.click(radio(/^Русский/));
    await user.type(screen.getByRole('textbox', { name: 'Sarlavha (ruscha)' }), 'Тест');
    await user.click(screen.getByRole('button', { name: SAVE }));
    await waitFor(() => expect(calls(fake, 'PATCH ')).toHaveLength(1));
    expect(bodyOf(calls(fake, 'PATCH ')[0])).toEqual({ titleRu: 'Тест', version: 1 });
  });

  it('C: band manzil → maydon ostida xabar (sarlavhadan olingani ham); tuzatilgach saqlanadi', async () => {
    const { fake, user, location } = setup('/pages/new');
    await screen.findByRole('heading', { name: 'Yangi sahifa', level: 1 }, FIRST_LOAD);
    await user.type(screen.getByRole('textbox', { name: 'Sarlavha (oʻzbekcha)' }), 'Aloqa');
    await user.click(screen.getByRole('button', { name: SAVE }));
    expect(
      await screen.findByText('Sarlavhadan olingan manzil (aloqa) band — boshqa manzil yozing'),
    ).toBeInTheDocument();
    expect(location()).toBe('/pages/new');

    const slug = screen.getByRole('textbox', { name: 'Saytdagi manzil' });
    await user.type(slug, 'Yangi aloqa!');
    await user.click(screen.getByRole('button', { name: SAVE }));
    expect(
      await screen.findByText('Manzil: kichik lotin harflari, raqam va «-» (masalan, qaytarish-shartlari)'),
    ).toBeInTheDocument();
    expect(calls(fake, 'POST ')).toHaveLength(1);

    await user.clear(slug);
    await user.type(slug, 'biz-haqimizda');
    await user.click(screen.getByRole('button', { name: SAVE }));
    expect(await screen.findByText('Bu manzil boshqa sahifada ishlatilgan')).toBeInTheDocument();

    await user.clear(slug);
    await user.type(slug, 'aloqa-2');
    await user.click(screen.getByRole('button', { name: SAVE }));
    await screen.findByText('Saqlandi. Sahifa qoralamada — saytda koʻrinmaydi');
    expect(bodyOf(calls(fake, 'POST ').at(-1))).toMatchObject({ slug: 'aloqa-2' });
    await waitFor(() => expect(location()).toBe('/pages/6'));
  });

  it('sarlavhasiz saqlanmaydi; o‘zgargan manzil — eski havola ogohlantirishi', async () => {
    const rows = [...seedPages(), makePage(6, { slug: 'qaytarish', titleUz: 'Qaytarish' })];
    const { fake, user } = setup('/pages/6', { rows });
    await openEditor('Qaytarish');
    const title = screen.getByRole('textbox', { name: 'Sarlavha (oʻzbekcha)' });
    await user.clear(title);
    await user.click(screen.getByRole('button', { name: SAVE }));
    expect(await screen.findByText('Sarlavhani kiriting')).toBeInTheDocument();
    expect(calls(fake, 'PATCH ')).toEqual([]);

    await user.type(title, 'Qaytarish');
    const slug = screen.getByRole('textbox', { name: 'Saytdagi manzil' });
    await user.clear(slug);
    await user.type(slug, 'qaytarish-shartlari');
    expect(
      screen.getByText('Eski havola (/page/qaytarish) ishlamay qoladi — footer va menyu yangisini oladi.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: SAVE }));
    await screen.findByText(SAVED_PUBLISHED);
    expect(bodyOf(calls(fake, 'PATCH ')[0])).toEqual({ slug: 'qaytarish-shartlari', version: 1 });
    expect(siteFooter(fake).map((item) => item.slug)).toContain('qaytarish-shartlari');
  });

  it('mavjud sahifada manzil tozalansa — sarlavhadan olinadi; sarlavha o‘sha bo‘lsa o‘zgarish yo‘q', async () => {
    const rows = [...seedPages(), makePage(6, { slug: 'qaytarish', titleUz: 'Qaytarish' })];
    const { fake, user } = setup('/pages/6', { rows });
    await openEditor('Qaytarish');
    const slug = screen.getByRole('textbox', { name: 'Saytdagi manzil' });
    await user.clear(slug);
    expect(screen.getByText('Boʻsh qoldirsangiz — sarlavhadan: /page/qaytarish')).toBeInTheDocument();
    expect(screen.getByText('Hammasi saqlangan')).toBeInTheDocument();
    expect(screen.queryByText(/^Eski havola/)).toBeNull();

    await user.type(screen.getByRole('textbox', { name: 'Sarlavha (oʻzbekcha)' }), ' shartlari');
    expect(screen.getByText('Boʻsh qoldirsangiz — sarlavhadan: /page/qaytarish-shartlari')).toBeInTheDocument();
    expect(
      screen.getByText('Eski havola (/page/qaytarish) ishlamay qoladi — footer va menyu yangisini oladi.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: SAVE }));
    await screen.findByText(SAVED_PUBLISHED);
    expect(bodyOf(calls(fake, 'PATCH ')[0])).toEqual({
      titleUz: 'Qaytarish shartlari',
      slug: 'qaytarish-shartlari',
      version: 1,
    });
    expect(slug).toHaveValue('qaytarish-shartlari');
    expect(screen.getByText('Hammasi saqlangan')).toBeInTheDocument();
    expect(siteFooter(fake).map((item) => item.slug)).toContain('qaytarish-shartlari');
  });

  it('manzil 120 belgidan oshmaydi (bazadagi ustun) — sarlavhadan olingani ham tekshiriladi', async () => {
    const { fake, user, location } = setup('/pages/new');
    await screen.findByRole('heading', { name: 'Yangi sahifa', level: 1 }, FIRST_LOAD);
    // «qaytarish» + 13 × «-shartlari» = 139 belgi
    await user.click(screen.getByRole('textbox', { name: 'Sarlavha (oʻzbekcha)' }));
    await user.paste(`Qaytarish ${'shartlari '.repeat(13)}`.trim());
    await user.click(screen.getByRole('button', { name: SAVE }));
    expect(
      await screen.findByText('Sarlavhadan olingan manzil 120 belgidan uzun — qisqaroq manzil yozing'),
    ).toBeInTheDocument();
    expect(calls(fake, 'POST ')).toEqual([]);

    // Maydonga 120 dan ortig'i yozilmaydi
    const slug = screen.getByRole('textbox', { name: 'Saytdagi manzil' });
    await user.click(slug);
    await user.paste('a'.repeat(125));
    expect(slug).toHaveValue('a'.repeat(120));
    await user.click(screen.getByRole('button', { name: SAVE }));
    await screen.findByText('Saqlandi. Sahifa qoralamada — saytda koʻrinmaydi');
    expect(bodyOf(calls(fake, 'POST ')[0]).slug).toBe('a'.repeat(120));
    await waitFor(() => expect(location()).toBe('/pages/6'));
  });

  it('C: doimiy (oferta) sahifa o‘chirilmaydi, manzili qulflangan; qoralamaga o‘tkazish — tasdiq bilan', async () => {
    const { fake, user } = setup('/pages/4');
    await openEditor('Ommaviy oferta');
    expect(screen.queryByRole('button', { name: 'Sahifani oʻchirish' })).toBeNull();
    expect(screen.getByText(/^Doimiy sahifani oʻchirib boʻlmaydi/)).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Saytdagi manzil' })).toBeNull();
    expect(screen.getByText('/page/ommaviy-oferta')).toBeInTheDocument();

    await user.click(radio('Qoralama'));
    await user.click(screen.getByRole('button', { name: SAVE }));
    let dialog = await nextDialog();
    expect(dialog).toHaveTextContent('«Ommaviy oferta» qoralamaga oʻtkazilsinmi?');
    expect(dialog).toHaveTextContent('buyurtma formasidagi va footerdagi havola koʻrinmaydi');
    await user.click(within(dialog).getByRole('button', { name: 'Bekor qilish' }));
    await dialogClosed();
    expect(calls(fake, 'PATCH ')).toEqual([]);

    await user.click(screen.getByRole('button', { name: SAVE }));
    dialog = await nextDialog();
    await user.click(within(dialog).getByRole('button', { name: 'Qoralamaga oʻtkazish' }));
    await screen.findByText('Saqlandi. Sahifa qoralamada — saytda koʻrinmaydi');
    expect(bodyOf(calls(fake, 'PATCH ')[0])).toEqual({ status: 'DRAFT', version: 1 });
    expect(
      screen.getByText("Sahifa qoralamada — buyurtma formasidagi va footerdagi havola ko'rinmaydi"),
    ).toBeInTheDocument();
  });

  it('C: oddiy sahifani o‘chirish — tasdiq; bekor qilinsa o‘chmaydi', async () => {
    const rows = [...seedPages(), makePage(6, { slug: 'adm11-test', titleUz: 'ADM11 Test' })];
    const { fake, user, location } = setup('/pages/6', { rows });
    await openEditor('ADM11 Test');
    await user.click(screen.getByRole('button', { name: 'Sahifani oʻchirish' }));
    let dialog = await nextDialog();
    expect(dialog).toHaveTextContent('«ADM11 Test» oʻchirilsinmi?');
    expect(dialog).toHaveTextContent('Saytdagi /page/adm11-test manzili ochilmay qoladi (404)');
    await user.click(within(dialog).getByRole('button', { name: 'Bekor qilish' }));
    await dialogClosed();
    expect(calls(fake, 'DELETE ')).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'Sahifani oʻchirish' }));
    dialog = await nextDialog();
    await user.click(within(dialog).getByRole('button', { name: 'Oʻchirish' }));
    expect(await screen.findByText('«ADM11 Test» oʻchirildi')).toBeInTheDocument();
    expect(calls(fake, 'DELETE ')).toEqual(['DELETE /admin/pages/6']);
    await waitFor(() => expect(location()).toBe('/pages'));
    expect(fake.rows.map((row) => row.slug)).not.toContain('adm11-test');
  });

  it('C: saqlanmagan o‘zgarish bilan chiqish → ogohlantirish; saqlangach so‘ralmaydi', async () => {
    const { user, location } = setup('/pages/3');
    await openEditor('Aloqa');
    await user.type(screen.getByRole('textbox', { name: 'Sarlavha (oʻzbekcha)' }), ' markazi');

    await user.click(menuLink('Dashboard'));
    let dialog = await nextDialog();
    expect(dialog).toHaveTextContent('Saqlanmagan oʻzgarishlar bor');
    await user.click(within(dialog).getByRole('button', { name: 'Qolish' }));
    await dialogClosed();
    expect(location()).toBe('/pages/3');

    // «← Sahifalar» ham
    await user.click(document.querySelector<HTMLElement>('a.adm-pg-back')!);
    dialog = await nextDialog();
    await user.click(within(dialog).getByRole('button', { name: 'Qolish' }));
    await dialogClosed();
    expect(location()).toBe('/pages/3');

    await user.click(screen.getByRole('button', { name: SAVE }));
    await screen.findByText(SAVED_PUBLISHED);
    await user.click(menuLink('Dashboard'));
    await waitFor(() => expect(location()).toBe('/'));
    expect(openDialogs()).toEqual([]);
  });
});

describe('to‘qnashuv, yuklash, xatolar', () => {
  it('409: boshqa admin orada saqlagan — uning o‘zgarishi olinadi, bizniki qoladi, qayta saqlanadi', async () => {
    const { fake, user } = setup('/pages/3');
    const uz = await openEditor('Aloqa');
    // Boshqa admin sarlavhani o'zgartirdi
    Object.assign(fake.rows[2]!, { titleUz: 'Aloqa markazi', version: 2, updatedAt: new Date().toISOString() });
    const ours = await write(uz, { type: 'doc', content: [para('Bizning yangi matn')] });
    await user.click(screen.getByRole('button', { name: SAVE }));

    expect(await screen.findByText(/^Bu sahifani boshqa admin oʻzgartirdi/)).toBeInTheDocument();
    // Telefonda ogohlantirish tepada qolishi mumkin — qisqa xabar ham
    expect(
      await screen.findByText('Sahifani boshqa admin oʻzgartirgan — tekshirib, qayta saqlang'),
    ).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Sarlavha (oʻzbekcha)' })).toHaveValue('Aloqa markazi');
    expect(uz).toHaveTextContent('Bizning yangi matn');
    expect(fake.rows[2]!.contentUz).toEqual(pageDoc('Telefon: +998 90 123 45 67. Har kuni 9:00–21:00.'));

    await user.click(screen.getByRole('button', { name: SAVE }));
    await screen.findByText(SAVED_PUBLISHED);
    expect(bodyOf(calls(fake, 'PATCH ').at(-1))).toMatchObject({ version: 2 });
    expect(bodyOf(calls(fake, 'PATCH ').at(-1))).not.toHaveProperty('titleUz');
    expect(fake.rows[2]!.titleUz).toBe('Aloqa markazi');
    expect(fake.rows[2]!.contentUz).toEqual(ours);
  });

  it('409: ikkalasi bir maydonni o‘zgartirgan — bizniki qoladi va aytiladi', async () => {
    const { fake, user } = setup('/pages/3');
    await openEditor('Aloqa');
    Object.assign(fake.rows[2]!, { titleUz: 'Aloqa markazi', version: 2 });
    const title = screen.getByRole('textbox', { name: 'Sarlavha (oʻzbekcha)' });
    await user.clear(title);
    await user.type(title, 'Bogʻlanish');
    await user.click(screen.getByRole('button', { name: SAVE }));
    expect(
      await screen.findByText(/Ikkalangiz oʻzgartirgan maydonlarda sizniki qoldi: Sarlavha \(oʻzbekcha\)\./),
    ).toBeInTheDocument();
    expect(title).toHaveValue('Bogʻlanish');
  });

  it('muharrirda nusxa tozalanayotganda: chiqishda so‘raladi; saqlash kutadi va tugagach o‘zi saqlaydi', async () => {
    const { fake, user, location } = setup('/pages/3');
    let release = () => {};
    const inner = globalThis.fetch;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      if (new URL(String(input)).pathname !== '/admin/editor/clean') return inner(input, init);
      await new Promise((resolve) => {
        release = () => resolve(undefined);
      });
      return new Response(JSON.stringify({ doc: { type: 'doc', content: [para('Word matni')] }, removed: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    const uz = await openEditor('Aloqa');
    const editor = editorOf(uz);
    act(() => void editor.commands.focus('end'));
    const event = {
      clipboardData: { getData: (type: string) => (type === 'text/html' ? '<p>Word matni</p>' : ''), files: [] },
      preventDefault: vi.fn(),
    } as unknown as ClipboardEvent;
    act(() => {
      editor.view.someProp('handlePaste', (handler) => handler(editor.view, event, Slice.empty));
    });
    expect(within(uz.closest('.adm-re')!).getByText('Matn tozalanmoqda…')).toBeInTheDocument();

    await user.click(menuLink('Dashboard'));
    const dialog = await nextDialog();
    expect(dialog).toHaveTextContent('Saqlanmagan oʻzgarishlar bor');
    await user.click(within(dialog).getByRole('button', { name: 'Qolish' }));
    await dialogClosed();
    expect(location()).toBe('/pages/3');

    await user.click(screen.getByRole('button', { name: SAVE }));
    expect(await screen.findByText('Rasm yoki nusxa hali yuklanmoqda — tugashi bilan saqlanadi')).toBeInTheDocument();
    expect(calls(fake, 'PATCH ')).toEqual([]);
    act(() => release());
    await screen.findByText(SAVED_PUBLISHED);
    expect(JSON.stringify(fake.rows[2]!.contentUz)).toContain('Word matni');
  });

  it('Ctrl+S — saqlaydi', async () => {
    const { fake, user } = setup('/pages/3');
    await openEditor('Aloqa');
    await user.type(screen.getByRole('textbox', { name: 'Sarlavha (oʻzbekcha)' }), ' markazi');
    fireEvent.keyDown(window, { key: 's', ctrlKey: true });
    await screen.findByText(SAVED_PUBLISHED);
    expect(bodyOf(calls(fake, 'PATCH ')[0])).toEqual({ titleUz: 'Aloqa markazi', version: 1 });

    // Ruscha klaviatura tartibi: `key` — «ы», `code` — KeyS; brauzerning «Sahifani saqlash» oynasi ochilmaydi
    await user.type(screen.getByRole('textbox', { name: 'Sarlavha (oʻzbekcha)' }), ' 2');
    expect(fireEvent.keyDown(window, { key: 'ы', code: 'KeyS', ctrlKey: true })).toBe(false);
    await waitFor(() => expect(calls(fake, 'PATCH ')).toHaveLength(2));
    expect(bodyOf(calls(fake, 'PATCH ')[1])).toEqual({ titleUz: 'Aloqa markazi 2', version: 2 });
  });

  it('oferta qoralamaga: ikki marta Ctrl+S — bitta tasdiq oynasi, bitta so‘rov', async () => {
    const { fake, user } = setup('/pages/4');
    await openEditor('Ommaviy oferta');
    await user.click(radio('Qoralama'));
    fireEvent.keyDown(window, { key: 's', code: 'KeyS', ctrlKey: true });
    const dialog = await nextDialog();
    fireEvent.keyDown(window, { key: 's', code: 'KeyS', ctrlKey: true });
    await settle();
    expect(openDialogs()).toHaveLength(1);
    await user.click(within(dialog).getByRole('button', { name: 'Qoralamaga oʻtkazish' }));
    await screen.findByText('Saqlandi. Sahifa qoralamada — saytda koʻrinmaydi');
    await settle();
    expect(calls(fake, 'PATCH ')).toHaveLength(1);
    expect(screen.queryByText(/^Bu sahifani boshqa admin oʻzgartirdi/)).toBeNull();
  });

  it('avtosaqlash «Saqlash» bilan bir vaqtda: PATCH tugagach eski qoralama serverga qaytib yozilmaydi', async () => {
    const { fake, user } = setup('/pages/3');
    const uz = await openEditor('Aloqa');
    let release = () => {};
    fake.hold = {
      match: (method) => method === 'PATCH',
      wait: new Promise<void>((resolve) => {
        release = resolve;
      }),
    };
    await write(uz, { type: 'doc', content: [para('Sekin internetda yozildi')] });
    await user.click(screen.getByRole('button', { name: SAVE }));
    await waitFor(() => expect(calls(fake, 'PATCH ')).toHaveLength(1));
    // Avtosaqlash vaqti (2 s) PATCH javobini kutayotganda o'tadi
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 2_600));
    });
    act(() => release());
    await screen.findByText(SAVED_PUBLISHED);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 2_600));
    });
    expect(calls(fake, 'PUT ')).toEqual([]);
    expect(fake.rows[2]!.draft).toBeNull();
    expect(fake.rows[2]!.version).toBe(2);
    expect(screen.getByText('Hammasi saqlangan')).toBeInTheDocument();
  });

  it('server xatosi — xabar, o‘zgarishlar joyida; sahifa o‘chirilgan bo‘lsa — saqlash yopiladi', async () => {
    const { fake, user } = setup('/pages/3');
    await openEditor('Aloqa');
    const title = screen.getByRole('textbox', { name: 'Sarlavha (oʻzbekcha)' });
    await user.type(title, ' markazi');
    fake.failNext = {
      match: (method) => method === 'PATCH',
      response: () => apiError(500, 'INTERNAL_ERROR', 'Kutilmagan xato yuz berdi'),
    };
    await user.click(screen.getByRole('button', { name: SAVE }));
    expect(await screen.findByText('Saqlanmadi')).toBeInTheDocument();
    expect(screen.getByText('Kutilmagan xato yuz berdi')).toBeInTheDocument();
    // Telefonda ogohlantirish tepada qolishi mumkin — qisqa xabar ham
    expect(await screen.findByText('Saqlanmadi: Kutilmagan xato yuz berdi')).toBeInTheDocument();
    expect(title).toHaveValue('Aloqa markazi');

    fake.rows = fake.rows.filter((row) => row.id !== 3);
    await user.click(screen.getByRole('button', { name: SAVE }));
    expect(await screen.findByText('Bu sahifa oʻchirilgan')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: SAVE })).toBeDisabled();
  });

  it('yangi sahifa saqlanmasa (aloqa yoʻq) — «hech qayerda saqlanmagan» deyiladi, qurilmada saqlandi demaydi', async () => {
    const { fake, user, location } = setup('/pages/new');
    await screen.findByRole('heading', { name: 'Yangi sahifa', level: 1 }, FIRST_LOAD);
    await user.type(screen.getByRole('textbox', { name: 'Sarlavha (oʻzbekcha)' }), 'ADM11 Test');
    fake.failNext = {
      match: (method) => method === 'POST',
      response: () => apiError(503, 'SERVICE_UNAVAILABLE', 'Server vaqtincha ishlamayapti'),
    };
    await user.click(screen.getByRole('button', { name: SAVE }));
    expect(await screen.findByText(/Sahifa hali yaratilmadi va hech qayerda saqlanmagan/)).toBeInTheDocument();
    expect(screen.queryByText(/shu qurilmada saqlanib turadi/)).toBeNull();
    expect(location()).toBe('/pages/new');
    expect(fake.rows).toHaveLength(5);
  });

  it('S (390 px): muharrir ishlaydi — pastki qatorda holat va «Saqlash», saqlanadi', async () => {
    setViewportWidth(390);
    const { fake, user } = setup('/pages/2');
    const uz = await openEditor('Yetkazib berish va toʻlov');
    expect(screen.getAllByRole('button', { name: SAVE })).toHaveLength(1);
    const bar = screen.getByRole('button', { name: SAVE }).closest('.adm-pg-savebar')!;
    expect(bar).not.toBeNull();
    expect(within(bar as HTMLElement).getByText('Hammasi saqlangan')).toBeInTheDocument();
    const written = await write(uz, { type: 'doc', content: [para('Telefondan yozildi')] });
    expect(within(bar as HTMLElement).getByText('Saqlanmagan oʻzgarishlar bor')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: SAVE }));
    await screen.findByText(SAVED_PUBLISHED);
    expect(sitePage(fake, 'yetkazib-berish-va-tolov')?.content).toEqual(written);
    expect(JSON.stringify(written)).toContain('Telefondan yozildi');
  });
});
