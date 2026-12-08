import { act, configure, createEvent, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetApiStateForTests } from '@/api/client';
import { ADMIN, installFakeApi } from '@/test/fake-api';
import { apiError, installFakeCategories, makeCategories } from '@/test/fake-categories';
import { renderApp } from '@/test/render-app';
import { setCoarsePointer, setReducedMotion, setViewportWidth } from '@/test/viewport';

vi.setConfig({ testTimeout: 30_000 });
configure({ asyncUtilTimeout: 4_000 });

function setup(rows = makeCategories()) {
  const api = installFakeApi({ me: ADMIN });
  const fake = installFakeCategories(api, rows);
  return { api, fake };
}

const treeRegion = () => screen.getByRole('region', { name: 'Kategoriyalar daraxti' });
/** Daraxtdagi kategoriya nomlari tartib bilan */
const names = () => [...treeRegion().querySelectorAll('.adm-cat-name')].map((node) => node.textContent);
const rowOf = (name: string) => {
  const row = [...treeRegion().querySelectorAll<HTMLElement>('.adm-cat-row')].find(
    (element) => element.querySelector('.adm-cat-name')?.textContent === name,
  );
  if (!row) throw new Error(`Qator yo'q: ${name}`);
  return row;
};
const pick = (name: string) => within(rowOf(name)).getByRole('button', { name: new RegExp(`^${name}`) });
const panel = () => {
  const element = document.querySelector<HTMLElement>('.adm-cat-panel');
  if (!element) throw new Error('Panel yoʻq');
  return element;
};
const mutations = (fake: { calls: string[] }) => fake.calls.filter((call) => !call.startsWith('GET '));

async function openPage(path = '/categories') {
  const utils = renderApp(path);
  // Birinchi ochilishda bo'lim sahifasi (lazy) va antd uslublari yuklanadi — band mashinada sekin
  await waitFor(() => expect(names().length).toBeGreaterThan(0), { timeout: 8000 });
  return utils;
}

/** Sarlavhasi shu matn bo'lgan ochiq oyna */
async function dialogWith(text: string) {
  let found: HTMLElement | undefined;
  await waitFor(() => {
    found = screen.getAllByRole('dialog').find((dialog) => dialog.textContent?.includes(text));
    expect(found).toBeDefined();
  });
  return found!;
}

// --- sudrash (jsdom'da DragEvent yo'q: hodisa qo'lda, joy — qator o'lchami va kursor) ----------------------
const dataTransfer = { setData() {}, setDragImage() {}, effectAllowed: '', dropEffect: '' };
const ROW_HEIGHT = 50;

function dragEvent(type: 'dragStart' | 'dragOver' | 'drop' | 'dragEnd', element: Element, y = 25, x = 200) {
  const event = createEvent[type](element, { dataTransfer });
  Object.defineProperties(event, { clientX: { value: x }, clientY: { value: y } });
  fireEvent(element, event);
}

/** `from` qatorini `to` qatorining `zone` qismiga sudrash */
function dragTo(
  from: string,
  to: string,
  zone: 'before' | 'into' | 'after',
  options: { rootLevel?: boolean; drop?: boolean } = {},
) {
  const grip = rowOf(from).querySelector('.adm-cat-grip')!;
  const target = rowOf(to);
  const y = zone === 'before' ? 5 : zone === 'after' ? ROW_HEIGHT - 5 : ROW_HEIGHT / 2;
  dragEvent('dragStart', grip);
  dragEvent('dragOver', target, y, options.rootLevel ? 10 : 200);
  if (options.drop !== false) dragEvent('drop', target, y);
  dragEvent('dragEnd', grip);
}

beforeEach(() => {
  resetApiStateForTests();
  setReducedMotion(true);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    bottom: ROW_HEIGHT,
    right: 800,
    width: 800,
    height: ROW_HEIGHT,
    toJSON: () => ({}),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('daraxt', () => {
  it('ota va bolalar, mahsulotlar soni, holat, standart ikonka; birinchi kategoriya panelda', async () => {
    setup();
    const { container } = await openPage();
    expect(names()).toEqual([
      'Kiyim',
      'Futbolkalar',
      'Shimlar',
      'Sviterlar',
      'Kurtkalar',
      'Koʻylaklar',
      'Hudilar',
      'Poyabzal',
      'Krossovkalar',
      'Tuflilar',
      'Sumkalar',
      'Aksessuarlar',
      'Soatlar',
      'Sharflar',
      'Uy uchun',
    ]);
    expect(screen.getByText('5 ta asosiy, 10 ta ichki · tartibni sudrab oʻzgartiring')).toBeInTheDocument();
    expect(rowOf('Kiyim')).toHaveTextContent('28 ta');
    expect(rowOf('Futbolkalar')).toHaveTextContent('8 ta');
    expect(within(rowOf('Hudilar')).getByText('Yashirin')).toBeInTheDocument();
    expect(within(rowOf('Kiyim')).getByText('Koʻrinadi')).toBeInTheDocument();
    // Ikonkasiz — standart ikonka; rasmlisi — rasm
    expect(rowOf('Kiyim').querySelector('[data-default-icon]')).not.toBeNull();
    expect(rowOf('Sumkalar').querySelector('img')).toHaveAttribute('src', 'http://media.test/sumka.png');
    // Kompyuterda panel bo'sh turmaydi
    await waitFor(() => expect(within(panel()).getByRole('heading', { level: 2 })).toHaveTextContent('Kiyim'));
    expect(pick('Kiyim')).toHaveAttribute('aria-pressed', 'true');
    expect(within(panel()).getByText('28 ta mahsulot · 28 tasi saytda')).toBeInTheDocument();
    expect(container.querySelector('.adm-cat-row.is-selected')).toBe(rowOf('Kiyim'));
  });

  it('API xatosi — «Qayta yuklash»', async () => {
    const { fake } = setup();
    fake.failNext = { match: (method) => method === 'GET', response: () => apiError(500, 'INTERNAL', 'Serverda xato') };
    renderApp('/categories');
    expect(
      await screen.findByText(/Kategoriyalar yuklanmadi: Serverda xato/, {}, { timeout: 6000 }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Qayta yuklash' }));
    await waitFor(() => expect(names()).toHaveLength(15));
  });
});

describe('TC1: qo‘shish', () => {
  it('ota va bola qo‘shiladi — daraxtda chiqadi, havola nomdan', async () => {
    const { fake } = setup();
    const user = userEvent.setup();
    await openPage();

    await user.click(screen.getByRole('button', { name: 'Kategoriya qoʻshish' }));
    await waitFor(() =>
      expect(within(panel()).getByRole('heading', { level: 2 })).toHaveTextContent('Asosiy kategoriya'),
    );
    await user.type(within(panel()).getByLabelText('Nomi (UZ)'), 'Bolalar uchun');
    await user.type(within(panel()).getByLabelText('Nomi (RU)'), 'Для детей');
    expect(within(panel()).getByLabelText('Havola (URL)')).toHaveValue('bolalar-uchun');
    await user.click(within(panel()).getByRole('button', { name: 'Qoʻshish' }));

    await waitFor(() => expect(names()).toContain('Bolalar uchun'));
    expect(names().at(-1)).toBe('Bolalar uchun');
    expect(fake.calls).toContain(
      'POST /admin/categories {"nameUz":"Bolalar uchun","nameRu":"Для детей","slug":"bolalar-uchun","parentId":null,"iconId":null,"isVisible":true,"showOnHome":true}',
    );
    // Yangisi panelda ochildi — ichiga bola qo'shish
    await waitFor(() => expect(within(panel()).getByRole('heading', { level: 2 })).toHaveTextContent('Bolalar uchun'));
    await user.click(within(panel()).getByRole('button', { name: 'Ichki kategoriya qoʻshish' }));
    await waitFor(() =>
      expect(within(panel()).getByRole('heading', { level: 2 })).toHaveTextContent('«Bolalar uchun» ichida'),
    );
    await user.type(within(panel()).getByLabelText('Nomi (UZ)'), 'Oʻyinchoqlar');
    expect(within(panel()).getByLabelText('Havola (URL)')).toHaveValue('oyinchoqlar');
    await user.click(within(panel()).getByRole('button', { name: 'Qoʻshish' }));

    await waitFor(() => expect(names().at(-1)).toBe('Oʻyinchoqlar'));
    expect(rowOf('Oʻyinchoqlar')).toHaveClass('adm-cat-row--child');
    const created = fake.rows.find((row) => row.nameUz === 'Oʻyinchoqlar')!;
    expect(created.parentId).toBe(fake.rows.find((row) => row.nameUz === 'Bolalar uchun')!.id);
    expect(screen.getByText('6 ta asosiy, 11 ta ichki · tartibni sudrab oʻzgartiring')).toBeInTheDocument();
  });

  it('C: bo‘sh nom — xabar, so‘rov ketmaydi', async () => {
    const { fake } = setup();
    const user = userEvent.setup();
    await openPage('/categories?new=root');
    await user.type(within(panel()).getByLabelText('Nomi (UZ)'), '   ');
    await user.click(within(panel()).getByRole('button', { name: 'Qoʻshish' }));
    expect(await within(panel()).findByText('Nomini kiriting')).toBeInTheDocument();
    expect(await within(panel()).findByText('Havolani kiriting')).toBeInTheDocument();
    expect(mutations(fake)).toEqual([]);
  });
});

describe('TC5: havola band', () => {
  it('daraxtdagi band havola — darhol maydonda; server 409 — ham maydonda', async () => {
    const { fake } = setup();
    const user = userEvent.setup();
    await openPage('/categories?id=7');
    const slug = await within(panel()).findByLabelText('Havola (URL)');
    await user.clear(slug);
    await user.type(slug, 'futbolkalar');
    expect(await within(panel()).findByText('Bu havola band: «Futbolkalar» kategoriyasida')).toBeInTheDocument();
    await user.click(within(panel()).getByRole('button', { name: 'Saqlash' }));
    expect(mutations(fake)).toEqual([]);

    // Boshqa admin orada shu havolani olgan — API 409
    await user.clear(slug);
    await user.type(slug, 'Yangi Shimlar');
    expect(slug).toHaveValue('yangi-shimlar');
    fake.failNext = {
      match: (method) => method === 'PATCH',
      response: () =>
        apiError(409, 'SLUG_TAKEN', 'Bu havola band', [
          { field: 'slug', message: 'Bu havola boshqa kategoriyada bor' },
        ]),
    };
    await user.click(within(panel()).getByRole('button', { name: 'Saqlash' }));
    expect(await within(panel()).findByText('Bu havola boshqa kategoriyada bor')).toBeInTheDocument();
    expect(slug).toHaveFocus();
  });
});

describe('TC6 va tahrirlash', () => {
  it('ruscha nom, havola, ko‘rinish — faqat o‘zgarganlar yuboriladi', async () => {
    const { fake } = setup();
    const user = userEvent.setup();
    await openPage('/categories?id=7');
    const ru = await within(panel()).findByLabelText('Nomi (RU)');
    await user.clear(ru);
    await user.type(ru, 'Брюки и джинсы');
    await user.click(within(panel()).getByRole('checkbox', { name: 'Saytda koʻrsatish' }));
    // Bola — «Bosh sahifada» yo'q
    expect(within(panel()).queryByRole('checkbox', { name: 'Bosh sahifadagi kategoriyalar qatorida' })).toBeNull();
    await user.click(within(panel()).getByRole('button', { name: 'Saqlash' }));
    await waitFor(() =>
      expect(fake.calls).toContain('PATCH /admin/categories/7 {"nameRu":"Брюки и джинсы","isVisible":false}'),
    );
    await waitFor(() => expect(within(rowOf('Shimlar')).getByText('Yashirin')).toBeInTheDocument());
    expect(fake.rows.find((row) => row.id === 7)!.nameRu).toBe('Брюки и джинсы');
    // O'zgarish yo'q — so'rov ham yo'q
    const before = mutations(fake).length;
    await user.click(within(panel()).getByRole('button', { name: 'Saqlash' }));
    expect(await screen.findByText('Oʻzgarish yoʻq')).toBeInTheDocument();
    expect(mutations(fake)).toHaveLength(before);
  });

  it('ota kategoriyani almashtirish (panel orqali) — bola boshqa otaga, sonlar yangilanadi', async () => {
    const { fake } = setup();
    const user = userEvent.setup();
    await openPage('/categories?id=6');
    await within(panel()).findByLabelText('Havola (URL)');
    fireEvent.mouseDown(within(panel()).getByRole('combobox', { name: 'Ota kategoriya' }));
    await user.click(await screen.findByTitle('Poyabzal'));
    await user.click(within(panel()).getByRole('button', { name: 'Saqlash' }));
    await waitFor(() => expect(fake.calls).toContain('PATCH /admin/categories/6 {"parentId":2}'));
    await waitFor(() => expect(rowOf('Kiyim')).toHaveTextContent('20 ta'));
    expect(rowOf('Poyabzal')).toHaveTextContent('14 ta');
    expect(names().indexOf('Futbolkalar')).toBe(names().indexOf('Tuflilar') + 1);
  });

  it('ichida bolasi bor kategoriyaning otasi o‘zgarmaydi (2 daraja)', async () => {
    setup();
    await openPage('/categories?id=1');
    await within(panel()).findByLabelText('Havola (URL)');
    expect(
      within(panel()).getByText('Ichida kategoriyalar bor — faqat asosiy boʻla oladi (2 daraja)'),
    ).toBeInTheDocument();
    expect(within(panel()).getByRole('combobox', { name: 'Ota kategoriya' })).toBeDisabled();
  });

  it('rasm yuklanadi va «Saqlash» bilan biriktiriladi; olib tashlansa — standart ikonka', async () => {
    const { fake } = setup();
    const user = userEvent.setup();
    await openPage('/categories?id=2');
    await within(panel()).findByLabelText('Havola (URL)');
    expect(within(panel()).getByRole('img', { name: 'Standart ikonka (rasm yuklanmagan)' })).toBeInTheDocument();
    const file = new File([new Uint8Array([137, 80, 78, 71])], 'poyabzal.png', { type: 'image/png' });
    await user.upload(screen.getByTestId('category-icon-input'), file);
    await waitFor(() => expect(within(panel()).getByRole('img', { name: 'Poyabzal rasmi' })).toBeInTheDocument());
    expect(fake.uploads).toEqual(['poyabzal.png']);
    await user.click(within(panel()).getByRole('button', { name: 'Saqlash' }));
    await waitFor(() => expect(fake.calls).toContain('PATCH /admin/categories/2 {"iconId":900}'));
    await waitFor(() =>
      expect(rowOf('Poyabzal').querySelector('img')).toHaveAttribute('src', 'http://media.test/900.png'),
    );

    await user.click(within(panel()).getByRole('button', { name: 'Olib tashlash' }));
    await user.click(within(panel()).getByRole('button', { name: 'Saqlash' }));
    await waitFor(() => expect(fake.calls).toContain('PATCH /admin/categories/2 {"iconId":null}'));
    await waitFor(() => expect(rowOf('Poyabzal').querySelector('[data-default-icon]')).not.toBeNull());
  });

  it('rasm bo‘lmagan fayl — yuklanmaydi, xabar', async () => {
    const { fake } = setup();
    await openPage('/categories?id=2');
    await within(panel()).findByLabelText('Havola (URL)');
    const file = new File(['x'], 'hujjat.pdf', { type: 'application/pdf' });
    fireEvent.change(screen.getByTestId('category-icon-input'), { target: { files: [file] } });
    expect(await within(panel()).findByRole('alert')).toHaveTextContent('Faqat rasm: JPG, PNG, WebP, AVIF yoki SVG');
    expect(fake.uploads).toEqual([]);
  });

  it('saqlanmagan o‘zgarish: boshqa kategoriyaga o‘tishda so‘raladi', async () => {
    setup();
    const user = userEvent.setup();
    await openPage('/categories?id=6');
    const name = await within(panel()).findByLabelText('Nomi (UZ)');
    await user.type(name, ' (yozgi)');
    await user.click(pick('Shimlar'));
    const dialog = await dialogWith('Saqlanmagan oʻzgarishlar bor');
    await user.click(within(dialog).getByRole('button', { name: 'Qolish' }));
    await waitFor(() => expect(screen.queryByText('Saqlanmagan oʻzgarishlar bor')).toBeNull());
    expect(within(panel()).getByLabelText('Nomi (UZ)')).toHaveValue('Futbolkalar (yozgi)');

    await user.click(pick('Shimlar'));
    await user.click(within(await dialogWith('Saqlanmagan oʻzgarishlar bor')).getByRole('button', { name: 'Chiqish' }));
    await waitFor(() => expect(within(panel()).getByLabelText('Nomi (UZ)')).toHaveValue('Shimlar'));
  });

  it('saqlanmagan o‘zgarish: oyna telefon kengligiga torayganda ham yozilgan matn qoladi', async () => {
    const { fake } = setup();
    const user = userEvent.setup();
    await openPage('/categories?id=6');
    await user.type(await within(panel()).findByLabelText('Nomi (RU)'), ' летние');
    setViewportWidth(390);
    // Sahifa qayta chiziladi (testdagi matchMedia `change` chiqarmaydi — tartib o'zgarishi bilan)
    await user.click(within(rowOf('Tuflilar')).getByRole('button', { name: 'Yuqoriga: Tuflilar' }));
    await waitFor(() => expect(fake.calls).toContain('PUT /admin/categories/order {"parentId":2,"ids":[13,12]}'));
    expect(within(panel()).getByLabelText('Nomi (RU)')).toHaveValue('Футболки летние');
    expect(screen.queryByRole('dialog')).toBeNull();
    // Saqlangach — telefon ko'rinishi (pastki oyna)
    await user.click(within(panel()).getByRole('button', { name: 'Saqlash' }));
    await waitFor(() => expect(fake.calls).toContain('PATCH /admin/categories/6 {"nameRu":"Футболки летние"}'));
    await waitFor(() => expect(document.querySelector('.adm-cat-panel')).toBeNull());
    expect(await screen.findByRole('dialog', { name: 'Futbolkalar' })).toBeInTheDocument();
  });

  it('«Bekor qilish» (yangi) — ichki bo‘lsa otasiga, asosiy bo‘lsa oldin ochilgan kategoriyaga qaytadi', async () => {
    setup();
    const user = userEvent.setup();
    await openPage('/categories?id=4');
    await user.click(await within(panel()).findByRole('button', { name: 'Ichki kategoriya qoʻshish' }));
    await waitFor(() =>
      expect(within(panel()).getByRole('heading', { level: 2 })).toHaveTextContent('«Aksessuarlar» ichida'),
    );
    await user.click(within(panel()).getByRole('button', { name: 'Bekor qilish' }));
    await waitFor(() => expect(within(panel()).getByRole('heading', { level: 2 })).toHaveTextContent(/^Aksessuarlar$/));

    await user.click(pick('Sumkalar'));
    await user.click(screen.getByRole('button', { name: 'Kategoriya qoʻshish' }));
    await waitFor(() =>
      expect(within(panel()).getByRole('heading', { level: 2 })).toHaveTextContent('Asosiy kategoriya'),
    );
    await user.click(within(panel()).getByRole('button', { name: 'Bekor qilish' }));
    await waitFor(() => expect(within(panel()).getByRole('heading', { level: 2 })).toHaveTextContent(/^Sumkalar$/));
  });

  it('yangi ichki kategoriya yozilayotganda otasi boshqasining ichiga sudralsa — yozilgan qoladi, ota maydonida xabar', async () => {
    const { fake } = setup();
    const user = userEvent.setup();
    await openPage('/categories?id=5');
    await user.click(await within(panel()).findByRole('button', { name: 'Ichki kategoriya qoʻshish' }));
    await waitFor(() =>
      expect(within(panel()).getByRole('heading', { level: 2 })).toHaveTextContent('«Uy uchun» ichida'),
    );
    await user.type(within(panel()).getByLabelText('Nomi (UZ)'), 'Choyshablar');
    dragTo('Uy uchun', 'Sumkalar', 'into');
    await waitFor(() => expect(fake.calls).toContain('PATCH /admin/categories/5 {"parentId":3}'));
    expect(within(panel()).getByLabelText('Nomi (UZ)')).toHaveValue('Choyshablar');
    expect(
      await within(panel()).findByText('«Uy uchun» endi asosiy kategoriya emas — boshqa otani tanlang'),
    ).toBeInTheDocument();
    await user.click(within(panel()).getByRole('button', { name: 'Qoʻshish' }));
    await act(async () => {});
    expect(fake.calls.filter((call) => call.startsWith('POST'))).toEqual([]);
  });
});

describe('TC2: tartib — tugmalar va klaviatura', () => {
  it('↓ bosilsa — tartib saqlanadi, fokus tugmada qoladi; qayta ochilganda ham shu tartib', async () => {
    const { fake } = setup();
    const user = userEvent.setup();
    const { unmount } = await openPage();
    const down = within(rowOf('Futbolkalar')).getByRole('button', { name: 'Pastga: Futbolkalar' });
    expect(within(rowOf('Futbolkalar')).getByRole('button', { name: 'Yuqoriga: Futbolkalar' })).toBeDisabled();
    down.focus();
    await user.keyboard('{Enter}');
    expect(names().slice(1, 3)).toEqual(['Shimlar', 'Futbolkalar']);
    await waitFor(() =>
      expect(fake.calls).toContain('PUT /admin/categories/order {"parentId":1,"ids":[7,6,8,9,10,11]}'),
    );
    expect(within(rowOf('Futbolkalar')).getByRole('button', { name: 'Pastga: Futbolkalar' })).toHaveFocus();
    expect(await screen.findByText('Tartib saqlandi')).toBeInTheDocument();
    expect(screen.getByText(/«Futbolkalar» surildi: «Kiyim» ichida, 2-oʻrin \(6 tadan\)/)).toBeInTheDocument();

    // Asosiylar ham
    await user.click(within(rowOf('Uy uchun')).getByRole('button', { name: 'Yuqoriga: Uy uchun' }));
    await waitFor(() =>
      expect(fake.calls).toContain('PUT /admin/categories/order {"parentId":null,"ids":[1,2,3,5,4]}'),
    );

    // Sahifa qayta ochiladi — serverdagi tartib
    unmount();
    await openPage();
    expect(names().slice(1, 3)).toEqual(['Shimlar', 'Futbolkalar']);
    expect(names().slice(-4)).toEqual(['Uy uchun', 'Aksessuarlar', 'Soatlar', 'Sharflar']);
  });

  it('oxirgi joyga yetganda fokus qarama-qarshi tugmaga o‘tadi', async () => {
    setup();
    const user = userEvent.setup();
    await openPage();
    await user.click(within(rowOf('Koʻylaklar')).getByRole('button', { name: 'Pastga: Koʻylaklar' }));
    const up = within(rowOf('Koʻylaklar')).getByRole('button', { name: 'Yuqoriga: Koʻylaklar' });
    await waitFor(() => expect(up).toHaveFocus());
    expect(within(rowOf('Koʻylaklar')).getByRole('button', { name: 'Pastga: Koʻylaklar' })).toBeDisabled();
  });

  it('saqlanmasa — xabar va serverdagi tartib qaytadi', async () => {
    const { fake } = setup();
    const user = userEvent.setup();
    await openPage();
    fake.failNext = { match: (method) => method === 'PUT', response: () => apiError(500, 'INTERNAL', 'Serverda xato') };
    await user.click(within(rowOf('Futbolkalar')).getByRole('button', { name: 'Pastga: Futbolkalar' }));
    expect(await screen.findByText('Tartib saqlanmadi: Serverda xato')).toBeInTheDocument();
    await waitFor(() => expect(names().slice(1, 3)).toEqual(['Futbolkalar', 'Shimlar']));
  });
});

describe('sudrab tartiblash', () => {
  it('bir ota ichida yuqoriga', async () => {
    const { fake } = setup();
    await openPage();
    dragTo('Sviterlar', 'Futbolkalar', 'before');
    expect(names().slice(1, 4)).toEqual(['Sviterlar', 'Futbolkalar', 'Shimlar']);
    await waitFor(() =>
      expect(fake.calls).toContain('PUT /admin/categories/order {"parentId":1,"ids":[8,6,7,9,10,11]}'),
    );
  });

  it('TC3: boshqa otaga — ota o‘zgaradi, joyi saqlanadi, sonlar yangilanadi', async () => {
    const { fake } = setup();
    await openPage();
    dragTo('Futbolkalar', 'Poyabzal', 'after');
    // Darhol (server javobidan oldin) — yangi joyda, sonlar ham
    expect(names().slice(6, 9)).toEqual(['Poyabzal', 'Futbolkalar', 'Krossovkalar']);
    expect(rowOf('Kiyim')).toHaveTextContent('20 ta');
    await waitFor(() =>
      expect(mutations(fake)).toEqual([
        'PATCH /admin/categories/6 {"parentId":2}',
        'PUT /admin/categories/order {"parentId":2,"ids":[6,12,13]}',
      ]),
    );
    // Serverdan qayta o'qildi
    await waitFor(() => expect(fake.calls.filter((call) => call === 'GET /admin/categories')).toHaveLength(2));
    expect(rowOf('Poyabzal')).toHaveTextContent('14 ta');
    expect(rowOf('Kiyim')).toHaveTextContent('20 ta');
    expect(names().slice(6, 9)).toEqual(['Poyabzal', 'Futbolkalar', 'Krossovkalar']);
  });

  it('bola — asosiylar orasiga (chap chetda), bolasiz asosiy — boshqasining ichiga', async () => {
    const { fake } = setup();
    await openPage();
    dragTo('Hudilar', 'Hudilar', 'after');
    expect(mutations(fake)).toEqual([]);
    dragTo('Futbolkalar', 'Hudilar', 'after', { rootLevel: true });
    await waitFor(() => expect(fake.calls).toContain('PATCH /admin/categories/6 {"parentId":null}'));
    expect(rowOf('Futbolkalar')).toHaveClass('adm-cat-row--parent');
    dragTo('Uy uchun', 'Sumkalar', 'into');
    await waitFor(() => expect(fake.calls).toContain('PATCH /admin/categories/5 {"parentId":3}'));
    await waitFor(() => expect(rowOf('Uy uchun')).toHaveClass('adm-cat-row--child'));
  });

  it('C: 3-darajaga sudrash — ruxsat yo‘q, ko‘rsatiladi va xabar chiqadi', async () => {
    const { fake } = setup();
    await openPage();
    // Bola ichiga
    const grip = rowOf('Krossovkalar').querySelector('.adm-cat-grip')!;
    dragEvent('dragStart', grip);
    dragEvent('dragOver', rowOf('Futbolkalar'), 25);
    expect(rowOf('Futbolkalar')).toHaveClass('is-drop-into', 'is-drop-denied');
    expect(within(rowOf('Futbolkalar')).getByText('Faqat 2 daraja')).toBeInTheDocument();
    dragEvent('dragEnd', grip);
    expect(
      await screen.findByText('Faqat 2 daraja: ichki kategoriya ichiga kategoriya qoʻyib boʻlmaydi'),
    ).toBeInTheDocument();
    expect(rowOf('Futbolkalar')).not.toHaveClass('is-drop-into');

    // Bolalari bor ota — boshqa ota ichiga
    dragTo('Kiyim', 'Poyabzal', 'into');
    expect(
      await screen.findByText(
        'Faqat 2 daraja: «Kiyim» ichida kategoriyalar bor — uni boshqa kategoriya ichiga qoʻyib boʻlmaydi',
      ),
    ).toBeInTheDocument();
    expect(mutations(fake)).toEqual([]);
    expect(rowOf('Kiyim')).toHaveClass('adm-cat-row--parent');
  });

  it('ruxsat etilgan joy — chiziq bilan ko‘rsatiladi', async () => {
    setup();
    await openPage();
    const grip = rowOf('Shimlar').querySelector('.adm-cat-grip')!;
    dragEvent('dragStart', grip);
    expect(rowOf('Shimlar')).toHaveClass('is-dragging');
    dragEvent('dragOver', rowOf('Poyabzal'), 25);
    expect(rowOf('Poyabzal')).toHaveClass('is-drop-into');
    expect(rowOf('Poyabzal')).not.toHaveClass('is-drop-denied');
    dragEvent('dragOver', rowOf('Krossovkalar'), ROW_HEIGHT - 5);
    expect(rowOf('Krossovkalar')).toHaveClass('is-drop-after');
    expect(rowOf('Poyabzal')).not.toHaveClass('is-drop-into');
    dragEvent('dragEnd', grip);
    expect(rowOf('Krossovkalar')).not.toHaveClass('is-drop-after');
  });

  it('ota darajasi chizig‘i faqat oxirgi bola pastida; o‘rtadagi bola pastiga — o‘sha guruh ichiga', async () => {
    const { fake } = setup();
    await openPage();
    const grip = rowOf('Uy uchun').querySelector('.adm-cat-grip')!;
    dragEvent('dragStart', grip);
    dragEvent('dragOver', rowOf('Hudilar'), ROW_HEIGHT - 5, 10);
    expect(rowOf('Hudilar')).toHaveClass('is-drop-after', 'is-drop-root');
    dragEvent('dragOver', rowOf('Shimlar'), ROW_HEIGHT - 5, 10);
    expect(rowOf('Shimlar')).toHaveClass('is-drop-after');
    expect(rowOf('Shimlar')).not.toHaveClass('is-drop-root');
    dragEvent('drop', rowOf('Shimlar'), ROW_HEIGHT - 5, 10);
    dragEvent('dragEnd', grip);
    await waitFor(() => expect(fake.calls).toContain('PATCH /admin/categories/5 {"parentId":1}'));
    await waitFor(() =>
      expect(names().slice(0, 5)).toEqual(['Kiyim', 'Futbolkalar', 'Shimlar', 'Uy uchun', 'Sviterlar']),
    );
    expect(rowOf('Uy uchun')).toHaveClass('adm-cat-row--child');
  });
});

describe('TC4: o‘chirish', () => {
  it('mahsulotli kategoriya — ogohlantirish va ko‘chirish taklifi; ko‘chirib o‘chiriladi', async () => {
    const { fake } = setup();
    const user = userEvent.setup();
    await openPage('/categories?id=6');
    await within(panel()).findByLabelText('Havola (URL)');
    await user.click(within(panel()).getByRole('button', { name: 'Kategoriyani oʻchirish' }));
    const dialog = await dialogWith('«Futbolkalar» ni oʻchirish');
    expect(dialog).toHaveTextContent('Kategoriyada 8 ta mahsulot bor');
    // Taklif: otasi
    expect(within(dialog).getByText('Kiyim (oʻzi)')).toBeInTheDocument();
    fireEvent.mouseDown(within(dialog).getByRole('combobox', { name: 'Mahsulotlar qaysi kategoriyaga koʻchirilsin?' }));
    await user.click(await screen.findByTitle('Shimlar'));
    await user.click(within(dialog).getByRole('button', { name: 'Koʻchirib, oʻchirish' }));

    await waitFor(() => expect(fake.calls).toContain('DELETE /admin/categories/6?moveProductsTo=7'));
    expect(fake.moved).toEqual([{ from: 6, to: 7, count: 8 }]);
    expect(
      await screen.findByText('«Futbolkalar» oʻchirildi, 8 ta mahsulot «Shimlar» ga koʻchirildi'),
    ).toBeInTheDocument();
    await waitFor(() => expect(names()).not.toContain('Futbolkalar'));
    expect(rowOf('Shimlar')).toHaveTextContent('14 ta');
    // Otasi ochildi
    await waitFor(() => expect(within(panel()).getByRole('heading', { level: 2 })).toHaveTextContent('Kiyim'));
  });

  it('ichida kategoriya bor — o‘chirilmaydi, sababi aytiladi', async () => {
    const { fake } = setup();
    const user = userEvent.setup();
    await openPage('/categories?id=2');
    await within(panel()).findByLabelText('Havola (URL)');
    await user.click(within(panel()).getByRole('button', { name: 'Kategoriyani oʻchirish' }));
    const dialog = await dialogWith('«Poyabzal» ni oʻchirib boʻlmaydi');
    expect(dialog).toHaveTextContent(
      'Ichida 2 ta kategoriya bor. Avval ularni oʻchiring yoki boshqa otaga koʻchiring.',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Tushunarli' }));
    expect(mutations(fake)).toEqual([]);
  });

  it('bo‘sh kategoriya — tasdiq bilan o‘chiriladi; orada mahsulot qo‘shilgan bo‘lsa — ko‘chirish so‘raladi', async () => {
    const { fake } = setup();
    const user = userEvent.setup();
    await openPage('/categories?id=5');
    await within(panel()).findByLabelText('Havola (URL)');
    // Boshqa oynada «Uy uchun» ga mahsulot qo'shildi
    fake.rows.find((row) => row.id === 5)!.own = { all: 2, published: 1 };
    await user.click(within(panel()).getByRole('button', { name: 'Kategoriyani oʻchirish' }));
    const confirm = await dialogWith('«Uy uchun» oʻchirilsinmi?');
    await user.click(within(confirm).getByRole('button', { name: 'Oʻchirish' }));
    const move = await dialogWith('«Uy uchun» ni oʻchirish');
    expect(move).toHaveTextContent('Kategoriyada 2 ta mahsulot bor');
    await user.click(within(move).getByRole('button', { name: 'Bekor qilish' }));
    await waitFor(() => expect(screen.queryByText('Kategoriyada 2 ta mahsulot bor')).toBeNull());
    expect(names()).toContain('Uy uchun');

    fake.rows.find((row) => row.id === 5)!.own = { all: 0, published: 0 };
    await user.click(within(panel()).getByRole('button', { name: 'Kategoriyani oʻchirish' }));
    await user.click(within(await dialogWith('«Uy uchun» oʻchirilsinmi?')).getByRole('button', { name: 'Oʻchirish' }));
    await waitFor(() => expect(names()).not.toContain('Uy uchun'));
    expect(fake.calls).toContain('DELETE /admin/categories/5');
    // Asosiy o'chdi — birinchisi ochiladi
    await waitFor(() => expect(within(panel()).getByRole('heading', { level: 2 })).toHaveTextContent('Kiyim'));
  });

  it('boshqa oynada ichiga kategoriya qo‘shilgan yoki o‘chirilgan — ro‘yxat yangilanadi', async () => {
    const { fake } = setup();
    const user = userEvent.setup();
    await openPage('/categories?id=5');
    await within(panel()).findByLabelText('Havola (URL)');
    fake.rows.push({
      id: 50,
      parentId: 5,
      slug: 'choyshablar',
      nameUz: 'Choyshablar',
      nameRu: null,
      position: 0,
      isVisible: true,
      showOnHome: true,
      icon: null,
      oldSlugs: [],
      own: { all: 0, published: 0 },
    });
    await user.click(within(panel()).getByRole('button', { name: 'Kategoriyani oʻchirish' }));
    await user.click(within(await dialogWith('«Uy uchun» oʻchirilsinmi?')).getByRole('button', { name: 'Oʻchirish' }));
    const refuse = await dialogWith('«Uy uchun» ni oʻchirib boʻlmaydi');
    expect(refuse).toHaveTextContent('Ichida 1 ta kategoriya bor.');
    await waitFor(() => expect(names()).toContain('Choyshablar'));
    await user.click(within(refuse).getByRole('button', { name: 'Tushunarli' }));
    expect(within(panel()).getByRole('heading', { level: 2 })).toHaveTextContent('Uy uchun');

    await user.click(pick('Sharflar'));
    await waitFor(() => expect(within(panel()).getByRole('heading', { level: 2 })).toHaveTextContent('Sharflar'));
    fake.rows = fake.rows.filter((row) => row.id !== 15);
    await user.click(within(panel()).getByRole('button', { name: 'Kategoriyani oʻchirish' }));
    const move = await dialogWith('«Sharflar» ni oʻchirish');
    await user.click(within(move).getByRole('button', { name: 'Koʻchirib, oʻchirish' }));
    expect(await screen.findByText('«Sharflar» boshqa oynada oʻchirilgan — roʻyxat yangilandi')).toBeInTheDocument();
    await waitFor(() => expect(names()).not.toContain('Sharflar'));
    await waitFor(() => expect(within(panel()).getByRole('heading', { level: 2 })).toHaveTextContent(/^Aksessuarlar$/));
  });
});

describe('S: telefon', () => {
  beforeEach(() => {
    setViewportWidth(390);
    setCoarsePointer(true);
  });

  it('kategoriya bosilsa panel ochiladi, tartib ↑/↓ bilan; sudrash dastasi yo‘q', async () => {
    const { fake } = setup();
    const user = userEvent.setup();
    const { location } = await openPage();
    expect(
      screen.getByText('5 ta asosiy, 10 ta ichki · tartibni ↑ ↓ tugmalari bilan oʻzgartiring'),
    ).toBeInTheDocument();
    expect(treeRegion().querySelector('.adm-cat-grip')).toBeNull();
    expect(document.querySelector('.adm-cat-panel')).toBeNull();
    expect(location()).toBe('/categories');

    await user.click(within(rowOf('Tuflilar')).getByRole('button', { name: 'Yuqoriga: Tuflilar' }));
    await waitFor(() => expect(fake.calls).toContain('PUT /admin/categories/order {"parentId":2,"ids":[13,12]}'));

    await user.click(pick('Shimlar'));
    const sheet = await screen.findByRole('dialog', { name: 'Shimlar' });
    expect(within(sheet).getByLabelText('Nomi (UZ)')).toHaveValue('Shimlar');
    expect(location()).toBe('/categories?id=7');
    await user.click(within(sheet).getByRole('button', { name: 'Yopish' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Shimlar' })).toBeNull());
    expect(location()).toBe('/categories');
  });

  it('telefonda qo‘shish — panelda, saqlangach daraxtda', async () => {
    const { fake } = setup();
    const user = userEvent.setup();
    await openPage();
    await user.click(screen.getByRole('button', { name: 'Kategoriya qoʻshish' }));
    const sheet = await screen.findByRole('dialog', { name: 'Asosiy kategoriya' });
    await user.type(within(sheet).getByLabelText('Nomi (UZ)'), 'Sport');
    await user.click(within(sheet).getByRole('button', { name: 'Qoʻshish' }));
    await waitFor(() => expect(names()).toContain('Sport'));
    expect(fake.rows.some((row) => row.slug === 'sport')).toBe(true);
    await act(async () => {});
  });
});
