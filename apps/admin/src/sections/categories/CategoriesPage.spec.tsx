import { act, configure, createEvent, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CategoryBanner } from '@/api/categories';
import { resetApiStateForTests } from '@/api/client';
import { ADMIN, installFakeApi } from '@/test/fake-api';
import { apiError, holdNext, installFakeCategories, makeCategories } from '@/test/fake-categories';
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

function dragEvent(
  type: 'dragStart' | 'dragOver' | 'dragLeave' | 'drop' | 'dragEnd',
  element: Element,
  y = 25,
  x = 200,
) {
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
      'POST /admin/categories {"nameUz":"Bolalar uchun","nameRu":"Для детей","slug":"bolalar-uchun","parentId":null,"iconId":null,"isVisible":true,"showOnHome":true,"searchKeywords":null,"seoTitleUz":null,"seoTitleRu":null,"seoDescriptionUz":null,"seoDescriptionRu":null}',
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

  it('qidiruv soʻzlari va Google matnlari: tegilmasa — toza; faqat oʻzgarganlari, boʻshatilgani — null', async () => {
    const rows = makeCategories();
    Object.assign(
      rows.find((row) => row.id === 3)!,
      { searchKeywords: 'sumka', seoDescriptionRu: 'Сумки' },
    );
    const { fake } = setup(rows);
    const user = userEvent.setup();
    await openPage('/categories?id=3');
    const keywords = await within(panel()).findByLabelText('Qidiruv soʻzlari');
    expect(keywords).toHaveValue('sumka');
    expect(keywords).toHaveAttribute('placeholder', 'Masalan: духи, aromat, hid, parfyum');
    expect(within(panel()).getByRole('heading', { level: 3, name: 'Qidiruv va Google' })).toBeInTheDocument();
    expect(within(panel()).getByLabelText('SEO sarlavha (UZ)')).toHaveValue('');
    expect(within(panel()).getByLabelText('SEO tavsif (RU)')).toHaveValue('Сумки');

    // Tegilmagan forma toza: boshqa kategoriyaga so'ramasdan o'tadi
    await user.click(pick('Aksessuarlar'));
    await waitFor(() => expect(within(panel()).getByRole('heading', { level: 2 })).toHaveTextContent(/^Aksessuarlar$/));
    expect(screen.queryByText('Saqlanmagan oʻzgarishlar bor')).toBeNull();
    await user.click(pick('Sumkalar'));
    await waitFor(() => expect(within(panel()).getByLabelText('Qidiruv soʻzlari')).toHaveValue('sumka'));

    await user.type(within(panel()).getByLabelText('Qidiruv soʻzlari'), ', ryukzak');
    await user.type(within(panel()).getByLabelText('SEO sarlavha (RU)'), ' Сумки и рюкзаки ');
    await user.clear(within(panel()).getByLabelText('SEO tavsif (RU)'));
    await user.click(within(panel()).getByRole('button', { name: 'Saqlash' }));
    await waitFor(() =>
      expect(mutations(fake)).toEqual([
        'PATCH /admin/categories/3 {"searchKeywords":"sumka, ryukzak","seoTitleRu":"Сумки и рюкзаки","seoDescriptionRu":null}',
      ]),
    );
    expect(fake.rows.find((row) => row.id === 3)).toMatchObject({
      searchKeywords: 'sumka, ryukzak',
      seoTitleUz: null,
      seoTitleRu: 'Сумки и рюкзаки',
      seoDescriptionRu: null,
    });
    // Saqlangach ham toza: qayta saqlash — so'rov yo'q
    await waitFor(() => expect(within(panel()).getByRole('button', { name: 'Saqlash' })).toBeEnabled());
    await user.click(within(panel()).getByRole('button', { name: 'Saqlash' }));
    expect(await screen.findByText('Oʻzgarish yoʻq')).toBeInTheDocument();
    expect(mutations(fake)).toHaveLength(1);
    expect(within(panel()).getByLabelText('SEO sarlavha (RU)')).toHaveValue('Сумки и рюкзаки');
  });

  it('qidiruv soʻzlari va Google matnlari: yangi kategoriyada yuboriladi; server xatosi maydon ostida', async () => {
    const { fake } = setup();
    const user = userEvent.setup();
    await openPage('/categories?new=root');
    await user.type(within(panel()).getByLabelText('Nomi (UZ)'), 'Atirlar');
    await user.type(within(panel()).getByLabelText('Qidiruv soʻzlari'), 'духи, aromat');
    await user.type(within(panel()).getByLabelText('SEO tavsif (UZ)'), 'Erkak va ayollar uchun atirlar');
    fake.failNext = {
      match: (method) => method === 'POST',
      response: () =>
        apiError(400, 'VALIDATION_ERROR', 'Maʼlumotlar notoʻgʻri toʻldirilgan', [
          { field: 'seoDescriptionUz', message: 'Koʻpi bilan 500 belgi' },
        ]),
    };
    await user.click(within(panel()).getByRole('button', { name: 'Qoʻshish' }));
    expect(await within(panel()).findByText('Koʻpi bilan 500 belgi')).toBeInTheDocument();
    expect(within(panel()).getByLabelText('SEO tavsif (UZ)')).toHaveFocus();

    await user.click(within(panel()).getByRole('button', { name: 'Qoʻshish' }));
    await waitFor(() => expect(names()).toContain('Atirlar'));
    expect(fake.calls.filter((call) => call.startsWith('POST /admin/categories')).at(-1)).toBe(
      'POST /admin/categories {"nameUz":"Atirlar","nameRu":null,"slug":"atirlar","parentId":null,"iconId":null,"isVisible":true,"showOnHome":true,"searchKeywords":"духи, aromat","seoTitleUz":null,"seoTitleRu":null,"seoDescriptionUz":"Erkak va ayollar uchun atirlar","seoDescriptionRu":null}',
    );
    // Yangisi panelda ochildi — matnlar serverdan
    await waitFor(() => expect(within(panel()).getByRole('heading', { level: 2 })).toHaveTextContent('Atirlar'));
    expect(within(panel()).getByLabelText('Qidiruv soʻzlari')).toHaveValue('духи, aromat');
    expect(within(panel()).getByLabelText('SEO tavsif (UZ)')).toHaveValue('Erkak va ayollar uchun atirlar');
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
      searchKeywords: null,
      seoTitleUz: null,
      seoTitleRu: null,
      seoDescriptionUz: null,
      seoDescriptionRu: null,
      banners: [],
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

describe('a3-03: banner olib boradigan kategoriya', () => {
  const banner = (id: number, title: string, extra: Partial<CategoryBanner> = {}): CategoryBanner => ({
    id,
    title,
    targetType: 'CATEGORY',
    url: null,
    state: 'ACTIVE',
    stateLabel: 'Faol',
    ...extra,
  });

  it('o‘chirilmaydi: qaysi bannerlar ekani (tahrirlashga havola, turi, holati) ko‘rsatiladi, so‘rov ketmaydi', async () => {
    const rows = makeCategories();
    rows.find((row) => row.id === 13)!.banners = [
      banner(7, 'Yozgi tuflilar'),
      banner(9, 'Kuzgi chegirma', {
        targetType: 'URL',
        url: '/catalog/tuflilar?sort=new',
        state: 'SCHEDULED',
        stateLabel: 'Rejalashtirilgan',
      }),
    ];
    const { fake } = setup(rows);
    const user = userEvent.setup();
    await openPage('/categories?id=13');
    await within(panel()).findByLabelText('Havola (URL)');
    await user.click(within(panel()).getByRole('button', { name: 'Kategoriyani oʻchirish' }));

    const dialog = await dialogWith('«Tuflilar» ni oʻchirib boʻlmaydi');
    expect(dialog).toHaveTextContent('Bosh sahifadagi 2 ta banner shu kategoriyaga olib boradi');
    expect(dialog).toHaveTextContent('Avval bannerni boshqa sahifaga yoʻnaltiring yoki oʻchiring.');
    const list = within(dialog).getByRole('list', { name: 'Kategoriyaga olib boradigan bannerlar' });
    const items = within(list).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      'Yozgi tuflilarKategoriya · Faol',
      'Kuzgi chegirmaBoshqa havola: /catalog/tuflilar?sort=new · Rejalashtirilgan',
    ]);
    expect(within(list).getByRole('link', { name: 'Yozgi tuflilar' })).toHaveAttribute('href', '/banners?id=7');
    expect(within(list).getByRole('link', { name: 'Kuzgi chegirma' })).toHaveAttribute('href', '/banners?id=9');
    // Mahsulotlarni ko'chirish so'ralmaydi — avval banner
    expect(dialog).not.toHaveTextContent('Mahsulotlar qaysi kategoriyaga');

    await user.click(within(dialog).getByRole('button', { name: 'Tushunarli' }));
    await waitFor(() =>
      expect(screen.queryByText('Bosh sahifadagi 2 ta banner shu kategoriyaga olib boradi')).toBeNull(),
    );
    expect(mutations(fake)).toEqual([]);
    expect(names()).toContain('Tuflilar');
  });

  it('banner boshqa oynada yo‘naltirilgan — server 409: tasdiqdan ham, ko‘chirish oynasidan ham bannerlar ko‘rsatiladi', async () => {
    const { fake } = setup();
    const user = userEvent.setup();
    await openPage('/categories?id=5');
    await within(panel()).findByLabelText('Havola (URL)');
    fake.rows.find((row) => row.id === 5)!.banners = [banner(3, 'Uy uchun hammasi')];
    await user.click(within(panel()).getByRole('button', { name: 'Kategoriyani oʻchirish' }));
    await user.click(within(await dialogWith('«Uy uchun» oʻchirilsinmi?')).getByRole('button', { name: 'Oʻchirish' }));
    const refuse = await dialogWith('«Uy uchun» ni oʻchirib boʻlmaydi');
    expect(within(refuse).getByRole('link', { name: 'Uy uchun hammasi' })).toHaveAttribute('href', '/banners?id=3');
    await user.click(within(refuse).getByRole('button', { name: 'Tushunarli' }));
    expect(names()).toContain('Uy uchun');

    // Mahsulotli kategoriya: ko'chirish oynasi ochilgandan keyin banner qo'shildi
    await user.click(pick('Shimlar'));
    await waitFor(() => expect(within(panel()).getByRole('heading', { level: 2 })).toHaveTextContent('Shimlar'));
    fake.rows.find((row) => row.id === 7)!.banners = [banner(4, 'Shimlar haftaligi')];
    await user.click(within(panel()).getByRole('button', { name: 'Kategoriyani oʻchirish' }));
    const move = await dialogWith('«Shimlar» ni oʻchirish');
    await user.click(within(move).getByRole('button', { name: 'Koʻchirib, oʻchirish' }));
    const blocked = await dialogWith('«Shimlar» ni oʻchirib boʻlmaydi');
    expect(within(blocked).getByRole('link', { name: 'Shimlar haftaligi' })).toHaveAttribute('href', '/banners?id=4');
    await waitFor(() => expect(screen.queryByText('Kategoriyada 6 ta mahsulot bor')).toBeNull());
    expect(fake.moved).toEqual([]);
    expect(names()).toContain('Shimlar');
  });

  it('a3-rv-R2: yashirishdan oldin — saytdan olib qoʻyiladigan bannerlar va tasdiq; «Bekor qilish» — soʻrov yoʻq', async () => {
    const rows = makeCategories();
    rows.find((row) => row.id === 13)!.banners = [
      banner(7, 'Yozgi tuflilar'),
      banner(9, 'Kuzgi chegirma', {
        targetType: 'URL',
        url: '/catalog/tuflilar?sort=new',
        state: 'SCHEDULED',
        stateLabel: 'Rejalashtirilgan',
      }),
      // O'chirilgan banner saytda baribir yo'q — aytilmaydi
      banner(11, 'Eski banner', { state: 'DISABLED', stateLabel: 'Oʻchirilgan' }),
    ];
    const { fake } = setup(rows);
    const user = userEvent.setup();
    await openPage('/categories?id=13');
    await within(panel()).findByLabelText('Havola (URL)');
    await user.click(within(panel()).getByRole('checkbox', { name: 'Saytda koʻrsatish' }));
    await user.click(within(panel()).getByRole('button', { name: 'Saqlash' }));

    let dialog = await dialogWith('«Tuflilar» saytda yashirilsinmi?');
    expect(dialog).toHaveTextContent('Bosh sahifadagi 2 ta banner shu kategoriyaga olib boradi');
    expect(dialog).toHaveTextContent(
      'bu bannerlar saytda chiqmaydi. Kategoriya qayta koʻrsatilsa, bannerlar oʻzi qaytadi',
    );
    const list = within(dialog).getByRole('list', { name: 'Saytdan olib qoʻyiladigan bannerlar' });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      'Yozgi tuflilarKategoriya · Faol',
      'Kuzgi chegirmaBoshqa havola: /catalog/tuflilar?sort=new · Rejalashtirilgan',
    ]);
    await user.click(within(dialog).getByRole('button', { name: 'Bekor qilish' }));
    await waitFor(() => expect(screen.queryByText('«Tuflilar» saytda yashirilsinmi?')).toBeNull());
    expect(mutations(fake)).toEqual([]);
    expect(within(panel()).getByRole('checkbox', { name: 'Saytda koʻrsatish' })).not.toBeChecked();

    // Tasdiqlansa — yashiriladi, xabarda ham aytiladi
    await user.click(within(panel()).getByRole('button', { name: 'Saqlash' }));
    dialog = await dialogWith('«Tuflilar» saytda yashirilsinmi?');
    await user.click(within(dialog).getByRole('button', { name: 'Yashirish' }));
    await waitFor(() => expect(mutations(fake)).toEqual(['PATCH /admin/categories/13 {"isVisible":false}']));
    expect(
      await screen.findByText('Saqlandi. 2 ta banner saytda chiqmaydi — kategoriya koʻrsatilsa, qaytadi'),
    ).toBeInTheDocument();
    await waitFor(() => expect(within(rowOf('Tuflilar')).getByText('Yashirin')).toBeInTheDocument());

    // Qayta ko'rsatish — so'ralmaydi (bannerlar saytga qaytadi)
    await user.click(within(panel()).getByRole('checkbox', { name: 'Saytda koʻrsatish' }));
    await user.click(within(panel()).getByRole('button', { name: 'Saqlash' }));
    await waitFor(() =>
      expect(mutations(fake)).toEqual([
        'PATCH /admin/categories/13 {"isVisible":false}',
        'PATCH /admin/categories/13 {"isVisible":true}',
      ]),
    );
    expect(screen.queryByText('«Tuflilar» saytda yashirilsinmi?')).toBeNull();
  });

  it('a3-rv-R2: ota yashirilsa — ichki kategoriyalariga olib boradigan bannerlar ham; yashirin otaga ko‘chirilsa — ham', async () => {
    const rows = makeCategories();
    rows.find((row) => row.id === 13)!.banners = [banner(7, 'Yozgi tuflilar')];
    rows.find((row) => row.id === 5)!.isVisible = false;
    const { fake } = setup(rows);
    const user = userEvent.setup();
    await openPage('/categories?id=2');
    await within(panel()).findByLabelText('Havola (URL)');
    await user.click(within(panel()).getByRole('checkbox', { name: 'Saytda koʻrsatish' }));
    await user.click(within(panel()).getByRole('button', { name: 'Saqlash' }));
    const dialog = await dialogWith('«Poyabzal» saytda yashirilsinmi?');
    expect(dialog).toHaveTextContent(
      'Bosh sahifadagi 1 ta banner shu kategoriyaga yoki uning ichki kategoriyalariga olib boradi',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Bekor qilish' }));
    await waitFor(() => expect(screen.queryByText('«Poyabzal» saytda yashirilsinmi?')).toBeNull());
    expect(mutations(fake)).toEqual([]);
  });

  it('a3-rv-R2: yashirin otaga sudralsa — formadagidek oldin bannerlar va tasdiq; «Bekor qilish» — joyida, soʻrov yoʻq', async () => {
    const rows = makeCategories();
    rows.find((row) => row.id === 13)!.banners = [
      banner(7, 'Yozgi tuflilar'),
      banner(9, 'Kuzgi chegirma', { targetType: 'URL', url: '/catalog/tuflilar' }),
    ];
    rows.find((row) => row.id === 5)!.isVisible = false;
    const { fake } = setup(rows);
    const user = userEvent.setup();
    await openPage('/categories?id=2');
    const order = names();

    dragTo('Tuflilar', 'Uy uchun', 'into');
    let dialog = await dialogWith('«Tuflilar» saytda yashirilsinmi?');
    expect(dialog).toHaveTextContent('Bosh sahifadagi 2 ta banner shu kategoriyaga olib boradi');
    expect(
      within(within(dialog).getByRole('list', { name: 'Saytdan olib qoʻyiladigan bannerlar' }))
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['Yozgi tuflilarKategoriya · Faol', 'Kuzgi chegirmaBoshqa havola: /catalog/tuflilar · Faol']);
    // Tasdiqlanmaguncha daraxt o'zgarmaydi va hech narsa saqlanmaydi
    expect(names()).toEqual(order);
    await user.click(within(dialog).getByRole('button', { name: 'Bekor qilish' }));
    await waitFor(() => expect(screen.queryByText('«Tuflilar» saytda yashirilsinmi?')).toBeNull());
    expect(mutations(fake)).toEqual([]);
    expect(names()).toEqual(order);

    // Tasdiqlansa — ko'chiriladi, xabarda bannerlar ham aytiladi
    dragTo('Tuflilar', 'Uy uchun', 'into');
    dialog = await dialogWith('«Tuflilar» saytda yashirilsinmi?');
    await user.click(within(dialog).getByRole('button', { name: 'Yashirish' }));
    await waitFor(() => expect(mutations(fake)).toEqual(['PATCH /admin/categories/13 {"parentId":5}']));
    expect(
      await screen.findByText('Tartib saqlandi. 2 ta banner saytda chiqmaydi — kategoriya koʻrsatilsa, qaytadi'),
    ).toBeInTheDocument();
    expect(names().slice(-2)).toEqual(['Uy uchun', 'Tuflilar']);

    // Ko'rinadigan otaga qaytarish — so'ralmaydi (bannerlar saytga qaytadi)
    dragTo('Tuflilar', 'Krossovkalar', 'after');
    await waitFor(() => expect(mutations(fake)).toContain('PATCH /admin/categories/13 {"parentId":2}'));
    expect(screen.queryByText('«Tuflilar» saytda yashirilsinmi?')).toBeNull();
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

describe('chekka holatlar (mustaqil review)', () => {
  const treeGet = (method: string, path: string) => method === 'GET' && path === '/admin/categories';
  const stepButton = (name: string, dir: 'Yuqoriga' | 'Pastga') =>
    within(rowOf(name)).getByRole('button', { name: `${dir}: ${name}` });

  it('900–1175 px: panel daraxt yonida sig‘maydi — o‘ngdan oynada ochiladi, sudrash qoladi', async () => {
    setViewportWidth(1024);
    setup();
    const user = userEvent.setup();
    const { location } = await openPage();
    expect(document.querySelector('.adm-cat-panel')).toBeNull();
    expect(rowOf('Kiyim').querySelector('.adm-cat-grip')).not.toBeNull();
    expect(screen.getByText('5 ta asosiy, 10 ta ichki · tartibni sudrab oʻzgartiring')).toBeInTheDocument();
    // O'zi hech narsa ochmaydi — oyna daraxtni yopib qo'yardi
    expect(location()).toBe('/categories');

    await user.click(pick('Shimlar'));
    const sheet = await screen.findByRole('dialog', { name: 'Shimlar' });
    expect(sheet.closest('.adm-cat-sheet--side')).not.toBeNull();
    expect(location()).toBe('/categories?id=7');
    await user.click(within(sheet).getByRole('button', { name: 'Yopish' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Shimlar' })).toBeNull());
    expect(location()).toBe('/categories');
  });

  it('kompyuterda o‘zi ochilgan kategoriya — oyna torayganda oynada ochilib qolmaydi', async () => {
    const { fake } = setup();
    const user = userEvent.setup();
    const { location } = await openPage();
    await waitFor(() => expect(location()).toBe('/categories?id=1'));
    setViewportWidth(390);
    // Sahifa qayta chiziladi (testdagi matchMedia `change` chiqarmaydi — tartib o'zgarishi bilan)
    await user.click(stepButton('Tuflilar', 'Yuqoriga'));
    await waitFor(() => expect(fake.calls).toContain('PUT /admin/categories/order {"parentId":2,"ids":[13,12]}'));
    await waitFor(() => expect(location()).toBe('/categories'));
    expect(screen.queryByRole('dialog')).toBeNull();
    // Foydalanuvchi tanlagani — oynada
    await user.click(pick('Shimlar'));
    expect(await screen.findByRole('dialog', { name: 'Shimlar' })).toBeInTheDocument();
  });

  it('↑/↓ sichqoncha yoki barmoq bilan — qator barmoq ostida qoladi (sahifa suriladi), klaviaturada — yo‘q', async () => {
    const { fake } = setup();
    await openPage();
    // Qator balandligi bir xil, tepasi — ro'yxatdagi o'rniga qarab
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const rows = [...document.querySelectorAll('.adm-cat-row')];
      const top = Math.max(rows.indexOf(this.closest('.adm-cat-row') ?? this), 0) * ROW_HEIGHT;
      return {
        x: 0,
        y: top,
        top,
        left: 0,
        bottom: top + ROW_HEIGHT,
        right: 800,
        width: 800,
        height: ROW_HEIGHT,
      } as DOMRect;
    });
    const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => undefined);
    fireEvent.click(stepButton('Futbolkalar', 'Pastga'), { detail: 1 });
    expect(names().slice(1, 3)).toEqual(['Shimlar', 'Futbolkalar']);
    expect(scrollBy).toHaveBeenCalledWith({ top: ROW_HEIGHT, behavior: 'instant' });

    scrollBy.mockClear();
    fireEvent.click(stepButton('Futbolkalar', 'Pastga'), { detail: 0 });
    expect(names().slice(1, 4)).toEqual(['Shimlar', 'Sviterlar', 'Futbolkalar']);
    expect(scrollBy).not.toHaveBeenCalled();
    await waitFor(() => expect(mutations(fake)).toHaveLength(2));
  });

  it('↓ dan keyin o‘sha joy (endi qo‘shni qator) darhol yana bosilsa — e’tiborsiz; biroz o‘tib — ishlaydi', async () => {
    const { fake } = setup();
    await openPage();
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    fireEvent.click(stepButton('Futbolkalar', 'Pastga'), { detail: 1 });
    expect(names().slice(1, 4)).toEqual(['Shimlar', 'Futbolkalar', 'Sviterlar']);
    // Barmoq o'sha joyda — u yerda endi «Shimlar» ning xuddi shu tugmasi
    fireEvent.click(stepButton('Shimlar', 'Pastga'), { detail: 1 });
    expect(names().slice(1, 4)).toEqual(['Shimlar', 'Futbolkalar', 'Sviterlar']);
    now.mockReturnValue(1_000_800);
    fireEvent.click(stepButton('Shimlar', 'Pastga'), { detail: 1 });
    expect(names().slice(1, 4)).toEqual(['Futbolkalar', 'Shimlar', 'Sviterlar']);
    now.mockRestore();
    await waitFor(() => expect(mutations(fake)).toHaveLength(2));
  });

  it('↑/↓ klaviaturada — ko‘chgan qator ko‘rinishga olib kelinadi; sichqonchada — yo‘q (sahifa o‘zi suriladi)', async () => {
    const { fake } = setup();
    await openPage();
    const original = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView');
    const scrollIntoView = vi.fn();
    Object.defineProperty(Element.prototype, 'scrollIntoView', { value: scrollIntoView, configurable: true });
    vi.spyOn(window, 'scrollBy').mockImplementation(() => undefined);
    try {
      // «Kiyim» 6 ta bolasi bilan «Poyabzal» guruhidan keyinga — qator ekrandan chiqib ketishi mumkin
      fireEvent.click(stepButton('Kiyim', 'Pastga'), { detail: 0 });
      expect(names()[0]).toBe('Poyabzal');
      expect(stepButton('Kiyim', 'Pastga')).toHaveFocus();
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
      expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
      expect(scrollIntoView.mock.contexts[0]).toBe(rowOf('Kiyim'));

      scrollIntoView.mockClear();
      fireEvent.click(stepButton('Kiyim', 'Pastga'), { detail: 1 });
      expect(names().indexOf('Kiyim')).toBeGreaterThan(names().indexOf('Sumkalar'));
      expect(scrollIntoView).not.toHaveBeenCalled();
    } finally {
      if (original) Object.defineProperty(Element.prototype, 'scrollIntoView', original);
      else Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
    }
    await waitFor(() => expect(mutations(fake)).toHaveLength(2));
  });

  it('tartib saqlanmasa va ro‘yxat ham o‘qilmasa — oxirgi saqlangan tartib qaytadi, aytiladi, fokus tugmada', async () => {
    const { fake } = setup();
    const user = userEvent.setup();
    await openPage();
    fake.failNext = {
      match: (method, path) => method === 'PUT' || treeGet(method, path),
      response: () => apiError(503, 'UNAVAILABLE', 'Tarmoq yoʻq'),
      times: 2,
    };
    await user.click(stepButton('Shimlar', 'Yuqoriga'));
    expect(await screen.findByText('Tartib saqlanmadi: Tarmoq yoʻq')).toBeInTheDocument();
    expect(await screen.findByText('Roʻyxat yangilanmadi: Tarmoq yoʻq')).toBeInTheDocument();
    expect(names().slice(1, 3)).toEqual(['Futbolkalar', 'Shimlar']);
    expect(screen.getByText('«Shimlar» tartibi saqlanmadi — oldingi joyiga qaytdi')).toBeInTheDocument();
    expect(stepButton('Shimlar', 'Yuqoriga')).toHaveFocus();
  });

  it('ro‘yxat o‘qilayotganda tartib saqlansa — eski javob yangi tartibni bosib ketmaydi', async () => {
    const { fake } = setup();
    const user = userEvent.setup();
    await openPage('/categories?id=6');
    await user.type(await within(panel()).findByLabelText('Nomi (RU)'), ' летние');
    const release = holdNext(fake, treeGet);
    await user.click(within(panel()).getByRole('button', { name: 'Saqlash' }));
    // Saqlangach ro'yxat o'qilyapti (javob — hozirgi holat, kechikib keladi)
    await waitFor(() => expect(fake.hold).toBeNull());
    await user.click(stepButton('Uy uchun', 'Yuqoriga'));
    expect(await screen.findByText('Tartib saqlandi')).toBeInTheDocument();
    await act(async () => {});
    release();
    await waitFor(() => expect(fake.calls.filter((call) => call === 'GET /admin/categories')).toHaveLength(3));
    await act(async () => {});
    expect(names().slice(-4)).toEqual(['Uy uchun', 'Aksessuarlar', 'Soatlar', 'Sharflar']);
  });

  it('qo‘shilgach ro‘yxat o‘qilayotganda boshqa kategoriya tanlansa — tanlov o‘zgarmaydi', async () => {
    const { fake } = setup();
    const user = userEvent.setup();
    const { location } = await openPage('/categories?new=root');
    await user.type(await within(panel()).findByLabelText('Nomi (UZ)'), 'Sport');
    const release = holdNext(fake, treeGet);
    await user.click(within(panel()).getByRole('button', { name: 'Qoʻshish' }));
    await waitFor(() => expect(fake.hold).toBeNull());
    await user.click(pick('Shimlar'));
    await waitFor(() => expect(location()).toBe('/categories?id=7'));
    release();
    await waitFor(() => expect(names()).toContain('Sport'));
    await act(async () => {});
    expect(location()).toBe('/categories?id=7');
  });

  it('yozilayotganda oyna toraysa va saqlashda panel oynaga ko‘chsa — yaratilgan kategoriya ochiladi, bo‘sh forma qolmaydi', async () => {
    const { fake } = setup();
    const user = userEvent.setup();
    const { location } = await openPage('/categories?new=root');
    await user.type(await within(panel()).findByLabelText('Nomi (UZ)'), 'Sport');
    // Yozilgan paytda ko'rinish almashmaydi; saqlash boshlanib forma «toza» bo'lgach — oynaga o'tadi (panel qayta yaratiladi)
    setViewportWidth(1024);
    const release = holdNext(fake, treeGet);
    await user.click(within(panel()).getByRole('button', { name: 'Qoʻshish' }));
    expect(await screen.findByRole('dialog', { name: 'Asosiy kategoriya' })).toBeInTheDocument();
    release();
    const id = await waitFor(() => {
      const row = fake.rows.find((item) => item.slug === 'sport');
      expect(row).toBeDefined();
      return row!.id;
    });
    await waitFor(() => expect(location()).toBe(`/categories?id=${id}`));
    const sheet = await screen.findByRole('dialog', { name: 'Sport' });
    expect(fake.calls.filter((call) => call.startsWith('POST'))).toHaveLength(1);
    // Yopilganda — ro'yxatga; saqlangan yangi kategoriyaning bo'sh formasi qaytib ochilmaydi
    await user.click(within(sheet).getByRole('button', { name: 'Yopish' }));
    await waitFor(() => expect(location()).toBe('/categories'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('panel oynaga ko‘chgach boshqa kategoriya tanlansa — yopilganda oldingisi qaytib ochilmaydi', async () => {
    const { fake } = setup();
    const user = userEvent.setup();
    const { location } = await openPage('/categories?id=5');
    await within(panel()).findByRole('heading', { level: 2, name: 'Uy uchun' });
    setViewportWidth(1024);
    // Sahifa qayta chiziladi (testdagi matchMedia `change` chiqarmaydi — tartib o'zgarishi bilan)
    await user.click(stepButton('Tuflilar', 'Yuqoriga'));
    await waitFor(() => expect(fake.calls).toContain('PUT /admin/categories/order {"parentId":2,"ids":[13,12]}'));
    expect(await screen.findByRole('dialog', { name: 'Uy uchun' })).toBeInTheDocument();
    await user.click(pick('Shimlar'));
    const sheet = await screen.findByRole('dialog', { name: 'Shimlar' });
    await user.click(within(sheet).getByRole('button', { name: 'Yopish' }));
    await waitFor(() => expect(location()).toBe('/categories'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('telefonda ro‘yxat yuklanmagan paytda «Kategoriya qoʻshish» qayta bosilsa — tarixga bitta yozuv, «Yopish» bir bosishda', async () => {
    setViewportWidth(390);
    setCoarsePointer(true);
    const { fake } = setup();
    const user = userEvent.setup();
    fake.failNext = { match: treeGet, response: () => apiError(500, 'INTERNAL', 'Serverda xato') };
    const { location } = renderApp('/categories');
    await screen.findByText(/Kategoriyalar yuklanmadi/, {}, { timeout: 8000 });
    // Xato holatida oyna ochilmaydi — foydalanuvchi yana bosadi
    await user.click(screen.getByRole('button', { name: 'Kategoriya qoʻshish' }));
    await user.click(screen.getByRole('button', { name: 'Kategoriya qoʻshish' }));
    expect(location()).toBe('/categories?new=root');
    await user.click(screen.getByRole('button', { name: 'Qayta yuklash' }));
    const sheet = await screen.findByRole('dialog', { name: 'Asosiy kategoriya' });
    await user.click(within(sheet).getByRole('button', { name: 'Yopish' }));
    await waitFor(() => expect(location()).toBe('/categories'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('telefonda ro‘yxat yuklanayotganda ikki marta bosilsa — «Orqaga» bir bosishda ro‘yxatga qaytaradi', async () => {
    setViewportWidth(390);
    setCoarsePointer(true);
    const { fake } = setup();
    const user = userEvent.setup();
    const release = holdNext(fake, treeGet);
    const { location, router } = renderApp('/categories');
    const add = await screen.findByRole('button', { name: 'Kategoriya qoʻshish' }, { timeout: 8000 });
    await user.click(add);
    await user.click(add);
    release();
    expect(await screen.findByRole('dialog', { name: 'Asosiy kategoriya' })).toBeInTheDocument();
    await act(() => router.navigate(-1));
    await waitFor(() => expect(location()).toBe('/categories'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('panel qayta yaratilganda fokus yo‘qolmaydi: yangisida — nomga, qo‘shilgach, bekor qilinganda, o‘chirilganda — sarlavhaga', async () => {
    setup();
    const user = userEvent.setup();
    await openPage('/categories?id=4');
    await user.click(await within(panel()).findByRole('button', { name: 'Ichki kategoriya qoʻshish' }));
    await waitFor(() => expect(within(panel()).getByLabelText('Nomi (UZ)')).toHaveFocus());
    await user.click(within(panel()).getByRole('button', { name: 'Bekor qilish' }));
    await waitFor(() => expect(within(panel()).getByRole('heading', { level: 2, name: 'Aksessuarlar' })).toHaveFocus());

    await user.click(within(panel()).getByRole('button', { name: 'Ichki kategoriya qoʻshish' }));
    await user.type(await within(panel()).findByLabelText('Nomi (UZ)'), 'Kamarlar');
    await user.click(within(panel()).getByRole('button', { name: 'Qoʻshish' }));
    await waitFor(() => expect(within(panel()).getByRole('heading', { level: 2, name: 'Kamarlar' })).toHaveFocus());

    await user.click(within(panel()).getByRole('button', { name: 'Kategoriyani oʻchirish' }));
    await user.click(within(await dialogWith('«Kamarlar» oʻchirilsinmi?')).getByRole('button', { name: 'Oʻchirish' }));
    await waitFor(() => expect(within(panel()).getByRole('heading', { level: 2, name: 'Aksessuarlar' })).toHaveFocus());
  });

  it('sudrab daraxtdan chiqilsa — chiziq yo‘qoladi, qo‘yib yuborilganda «Faqat 2 daraja» chiqmaydi', async () => {
    setup();
    await openPage();
    const grip = rowOf('Krossovkalar').querySelector('.adm-cat-grip')!;
    const zone = treeRegion().querySelector('.adm-cat-dropzone')!;
    dragEvent('dragStart', grip);
    dragEvent('dragOver', rowOf('Futbolkalar'), 25);
    expect(rowOf('Futbolkalar')).toHaveClass('is-drop-denied');
    // Daraxt ichida (qatorlar orasida) — joy saqlanadi
    dragEvent('dragLeave', zone, 25);
    expect(rowOf('Futbolkalar')).toHaveClass('is-drop-denied');
    dragEvent('dragLeave', zone, 500);
    expect(treeRegion().querySelector('[class*="is-drop-"]')).toBeNull();
    dragEvent('dragEnd', grip);
    await act(async () => {});
    expect(screen.queryByText(/^Faqat 2 daraja:/)).toBeNull();
  });

  it('rasm tugmasining nomi — ko‘rinib turgan matni, maydon yorlig‘i — guruhda', async () => {
    setup();
    await openPage('/categories?id=1');
    const group = await within(panel()).findByRole('group', { name: 'Rasm yoki ikonka' });
    expect(within(group).getByRole('button', { name: 'Rasm yuklash' })).toBeInTheDocument();
  });

  it('telefonda oyna yopilayotganda ichi bo‘shab qolmaydi', async () => {
    setViewportWidth(390);
    setCoarsePointer(true);
    setReducedMotion(false);
    setup();
    const user = userEvent.setup();
    await openPage();
    await user.click(pick('Shimlar'));
    const sheet = await screen.findByRole('dialog', { name: 'Shimlar' });
    await user.click(within(sheet).getByRole('button', { name: 'Yopish' }));
    expect(within(sheet).getByLabelText('Nomi (UZ)')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Shimlar' })).toBeNull());
  });

  it('yuklanayotganda ekran o‘qiydiganlarga aytiladi', async () => {
    const { fake } = setup();
    const release = holdNext(fake, treeGet);
    renderApp('/categories');
    expect(await screen.findByText('Kategoriyalar yuklanmoqda…', {}, { timeout: 8000 })).toHaveAttribute(
      'role',
      'status',
    );
    release();
    await waitFor(() => expect(names().length).toBeGreaterThan(0));
  });

  it('kategoriya yo‘q — bo‘sh holatda qo‘shish tugmasi, panel tanlashni so‘ramaydi', async () => {
    setup([]);
    const user = userEvent.setup();
    renderApp('/categories');
    const add = await screen.findByRole('button', { name: 'Birinchi kategoriyani qoʻshish' }, { timeout: 8000 });
    expect(within(panel()).getByText('Birinchi kategoriyani qoʻshing — shu yerda ochiladi')).toBeInTheDocument();
    await user.click(add);
    await waitFor(() => expect(within(panel()).getByLabelText('Nomi (UZ)')).toHaveFocus());
  });
});
