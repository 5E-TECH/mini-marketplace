import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { configure } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetApiStateForTests } from '@/api/client';
import { ADMIN, holdNextRequest, installFakeApi, MANAGER } from '@/test/fake-api';
import { installFakeProducts, makeProduct, makeProducts } from '@/test/fake-products';
import { renderApp } from '@/test/render-app';
import { REDUCED_MOTION_QUERY } from '@/hooks/useMediaQuery';
import { setViewportWidth } from '@/test/viewport';

// jsdom'da Ant Design jadvali brauzerdan bir necha baravar sekin — uzun ssenariylar uchun
vi.setConfig({ testTimeout: 30_000 });
configure({ asyncUtilTimeout: 4_000 });
const tableRows = () => [...document.querySelectorAll<HTMLElement>('.adm-pl-table tbody tr.ant-table-row')];
const cards = () => screen.queryAllByRole('button', { name: /^Tez tahrirlash: / });
const listCalls = (fake: { calls: string[] }) => fake.calls.filter((call) => call.startsWith('GET /admin/products?'));
const searchBox = () => screen.getByRole('searchbox', { name: 'Nom yoki artikul boʻyicha qidirish' });
const bulkBar = () => screen.getByRole('region', { name: 'Tanlangan mahsulotlar bilan amallar' });

/** Sarlavhasi shu matn bo'lgan ochiq oyna */
async function openDialog(title: string) {
  let found: HTMLElement | undefined;
  await waitFor(() => {
    found = screen.getAllByRole('dialog').find((dialog) => dialog.textContent?.includes(title));
    expect(found).toBeDefined();
  });
  return found!;
}

/** Birinchi ochilishda bo'lim sahifasi (lazy) yuklanadi — biroz ko'proq kutamiz */
const waitRows = (count: number) => waitFor(() => expect(tableRows()).toHaveLength(count), { timeout: 5000 });
const waitCards = (count: number) => waitFor(() => expect(cards()).toHaveLength(count), { timeout: 5000 });
/** toHaveTextContent bo'shliqlarni (NBSP ham) oddiy bo'shliqqa aylantiradi */
const money = (value: string) => `${value} soʻm`;

function setup(products = makeProducts(30), me = ADMIN) {
  const api = installFakeApi({ me });
  const fake = installFakeProducts(api, products);
  return { api, fake };
}

beforeEach(() => {
  resetApiStateForTests();
  sessionStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('ro‘yxat, qidiruv, tablar', () => {
  it('jadval: rasm, nom, artikul, kategoriya, narx (aksiyada eski narx), holat, ko‘rishlar', async () => {
    setup([
      makeProduct(1, { nameUz: 'Paxta futbolka, oversize', price: 239_000, salePrice: 189_000, viewCount: 1_240 }),
      makeProduct(2, { nameUz: 'Kuzgi kurtka', status: 'HIDDEN' }),
    ]);
    renderApp('/products');
    await waitRows(2);
    const row = tableRows().find((element) => element.textContent?.includes('Paxta futbolka'));
    expect(row).toHaveTextContent('NF-1001');
    expect(row).toHaveTextContent('Kiyim › Futbolkalar');
    expect(row).toHaveTextContent(money('189 000'));
    expect(row).toHaveTextContent(`Eski narx: ${money('239 000')}`);
    expect(row).toHaveTextContent('1 240');
    expect(within(row!).getByRole('link', { name: 'Tahrirlash: Paxta futbolka, oversize' })).toHaveAttribute(
      'href',
      '/products/1',
    );
    expect(screen.getByText('Yashirilgan', { selector: '.adm-pl-status' })).toBeInTheDocument();
    expect(screen.getByText('2 ta mahsulot')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Hammasi 2' })).toHaveAttribute('aria-selected', 'true');
  });

  it('TC1: «NF-1042» qidirilsa — bitta mahsulot, qidiruv URL’da', async () => {
    const user = userEvent.setup();
    setup(makeProducts(60));
    const { location } = renderApp('/products');
    await waitRows(20);

    await user.type(searchBox(), 'NF-1042');
    await waitFor(() => expect(tableRows()).toHaveLength(1), { timeout: 2000 });
    expect(tableRows()[0]).toHaveTextContent('Mahsulot 42');
    expect(location()).toBe('/products?q=NF-1042');
    expect(screen.getByText('1 ta topildi')).toBeInTheDocument();
    // Ekran o'quvchiga qidiruv maydonidan chiqmasdan aytiladi
    expect(screen.getByText('Roʻyxatda 1 ta mahsulot')).toHaveAttribute('role', 'status');
  });

  it('TC2: «Qoralama» tabi — tabdagi son va ro‘yxat mos', async () => {
    const user = userEvent.setup();
    const drafts = new Set([3, 9, 15, 21]);
    const { fake } = setup(makeProducts(30, (id) => (drafts.has(id) ? { status: 'DRAFT' } : {})));
    const { location } = renderApp('/products');
    const tab = await screen.findByRole('tab', { name: 'Qoralama 4' });

    await user.click(tab);
    await waitRows(4);
    expect(screen.getByRole('tab', { name: 'Qoralama 4' })).toHaveAttribute('aria-selected', 'true');
    expect(tableRows().every((row) => row.textContent?.includes('Qoralama'))).toBe(true);
    expect(screen.getByText(`4 tadan 1–4`)).toBeInTheDocument();
    expect(location()).toBe('/products?status=draft');
    expect(listCalls(fake).at(-1)).toContain('status=DRAFT');
  });

  it('filtr va saralash API’ga ketadi; ustunni bosib saralash', async () => {
    const user = userEvent.setup();
    const { fake } = setup(makeProducts(30, (id) => (id <= 2 ? { salePrice: 50_000 } : {})));
    const { location } = renderApp('/products');
    await waitRows(20);

    await user.click(screen.getByRole('checkbox', { name: 'Aksiyadagilar' }));
    await waitRows(2);
    expect(listCalls(fake).at(-1)).toContain('onSale=true');

    await user.click(screen.getByRole('columnheader', { name: /Narx/ }));
    await waitFor(() => expect(location()).toBe('/products?sale=1&sort=price_asc'));
    expect(listCalls(fake).at(-1)).toContain('sort=price_asc');
    await user.click(screen.getByRole('button', { name: 'Tozalash' }));
    await waitFor(() => expect(location()).toBe('/products'));
  });

  it('C2: natija yo‘q → bo‘sh holat, «Filtrlarni tozalash» ro‘yxatni qaytaradi', async () => {
    const user = userEvent.setup();
    setup(makeProducts(5));
    renderApp('/products?q=yoq-narsa');
    expect(await screen.findByText('Hech narsa topilmadi')).toBeInTheDocument();
    expect(screen.getByText(/«yoq-narsa» boʻyicha mahsulot yoʻq/)).toBeInTheDocument();
    expect(searchBox()).toHaveValue('yoq-narsa');

    await user.click(screen.getByRole('button', { name: 'Filtrlarni tozalash' }));
    await waitRows(5);
    expect(searchBox()).toHaveValue('');
  });

  it('C4: qoldiq 0 → «Tugagan», ≤ 5 → «Kam qoldi», buyurtma asosida → shunday', async () => {
    setup([
      makeProduct(1, { nameUz: 'Tugagan mahsulot', stock: 0 }),
      makeProduct(2, { nameUz: 'Kam mahsulot', stock: 5 }),
      makeProduct(3, { nameUz: 'Buyurtmali', stock: 0, isMadeToOrder: true }),
      makeProduct(4, { nameUz: 'Ko‘p mahsulot', stock: 6 }),
    ]);
    renderApp('/products');
    await waitRows(4);
    const rowOf = (name: string) => tableRows().find((row) => row.textContent?.includes(name))!;
    expect(rowOf('Tugagan mahsulot').querySelector('.adm-pl-stock-note')).toHaveTextContent('Tugagan');
    expect(rowOf('Kam mahsulot').querySelector('.adm-pl-stock-note')).toHaveTextContent('Kam qoldi');
    expect(rowOf('Buyurtmali').querySelector('.adm-pl-stock-note')).toHaveTextContent('Buyurtma asosida');
    expect(rowOf('Ko‘p mahsulot').querySelector('.adm-pl-stock-note')).toBeNull();
  });

  it('Menejer ham ro‘yxatni ko‘radi', async () => {
    setup(makeProducts(3), MANAGER);
    renderApp('/products');
    await waitRows(3);
  });
});

describe('ommaviy amallar', () => {
  it('TC3: 5 ta tanlab «Yashirish» → tasdiq → holati o‘zgaradi', async () => {
    const user = userEvent.setup();
    const { fake } = setup(makeProducts(10));
    renderApp('/products');
    await waitRows(10);

    for (const id of [1, 2, 3, 4, 5]) {
      await user.click(screen.getByRole('checkbox', { name: `Tanlash: Mahsulot ${id}` }));
    }
    expect(within(bulkBar()).getByText('5 ta tanlandi')).toBeInTheDocument();
    await user.click(within(bulkBar()).getByRole('button', { name: 'Yashirish' }));

    // Tasdiqsiz hech narsa o'zgarmaydi
    const dialog = await openDialog('5 ta mahsulotni yashirasizmi?');
    expect(fake.calls.some((call) => call.startsWith('POST /admin/products/bulk'))).toBe(false);
    await user.click(within(dialog).getByRole('button', { name: 'Yashirish' }));

    expect(await screen.findByText('5 ta mahsulot yashirildi')).toBeInTheDocument();
    expect(fake.calls).toContain('POST /admin/products/bulk {"ids":[1,2,3,4,5],"action":"hide"}');
    expect(fake.products.filter((product) => product.status === 'HIDDEN').map((product) => product.id)).toEqual([
      1, 2, 3, 4, 5,
    ]);
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Yashirilgan 5' })).toBeInTheDocument());
    expect(screen.queryByRole('region', { name: 'Tanlangan mahsulotlar bilan amallar' })).not.toBeInTheDocument();
  });

  it('amaldan keyin tanlov paneli yopilsa — fokus body’ga emas, ro‘yxatga', async () => {
    // jsdom'da antd animatsiyasi tugamaydi (oyna `afterClose` chaqirilmaydi) — harakatsiz rejim
    const realMatchMedia = window.matchMedia;
    vi.spyOn(window, 'matchMedia').mockImplementation((query: string) =>
      query === REDUCED_MOTION_QUERY ? { ...realMatchMedia(query), matches: true } : realMatchMedia(query),
    );
    const user = userEvent.setup();
    setup(makeProducts(3));
    renderApp('/products');
    await user.click(await screen.findByRole('checkbox', { name: 'Tanlash: Mahsulot 2' }));
    await user.click(within(bulkBar()).getByRole('button', { name: 'Yashirish' }));
    const dialog = await openDialog('«Mahsulot 2»ni yashirasizmi?');
    await user.click(within(dialog).getByRole('button', { name: 'Yashirish' }));
    expect(await screen.findByText('«Mahsulot 2» yashirildi')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('tabpanel', { name: 'Mahsulotlar roʻyxati' })).toHaveFocus());
  });

  it('«Bekor qilish» — hech narsa o‘zgarmaydi', async () => {
    const user = userEvent.setup();
    const { fake } = setup(makeProducts(3));
    renderApp('/products');
    await user.click(await screen.findByRole('checkbox', { name: 'Tanlash: Mahsulot 1' }));
    await user.click(within(bulkBar()).getByRole('button', { name: 'Yashirish' }));
    const dialog = await openDialog('«Mahsulot 1»ni yashirasizmi?');
    await user.click(within(dialog).getByRole('button', { name: 'Bekor qilish' }));
    expect(fake.calls.some((call) => call.startsWith('POST'))).toBe(false);
    expect(within(bulkBar()).getByText('1 ta tanlandi')).toBeInTheDocument();
  });

  it('C3: bittasi xato → qaysi mahsulot va sababi; xato bo‘lgani tanlovda qoladi', async () => {
    const user = userEvent.setup();
    const { fake } = setup([
      makeProduct(1, { status: 'DRAFT' }),
      makeProduct(2, { status: 'DRAFT', nameUz: 'Qo‘l soati, minimal', category: null }),
      makeProduct(3, { status: 'DRAFT' }),
    ]);
    renderApp('/products');
    await waitRows(3);
    await user.click(screen.getByRole('checkbox', { name: 'Barchasini tanlash' }));
    expect(within(bulkBar()).getByText('3 ta tanlandi')).toBeInTheDocument();

    await user.click(within(bulkBar()).getByRole('button', { name: 'Boshqa amallar' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Nashr qilish' }));
    const confirm = await openDialog('3 ta mahsulotni nashr qilasizmi?');
    await user.click(within(confirm).getByRole('button', { name: 'Nashr qilish' }));

    const report = await openDialog('2 ta mahsulot nashr qilindi, 1 tasida xato');
    expect(report).toHaveTextContent('Qo‘l soati, minimal (NF-1002)');
    expect(report).toHaveTextContent('Nashr uchun kategoriya tanlang');
    expect(fake.products.map((product) => product.status)).toEqual(['PUBLISHED', 'DRAFT', 'PUBLISHED']);
    await user.click(within(report).getByRole('button', { name: 'Tushunarli' }));
    await waitFor(() => expect(within(bulkBar()).getByText('1 ta tanlandi')).toBeInTheDocument());
  });

  it('«Kategoriyaga koʻchirish» — kategoriya tanlab, tasdiq bilan', async () => {
    const user = userEvent.setup();
    const { fake } = setup(makeProducts(3));
    renderApp('/products');
    await user.click(await screen.findByRole('checkbox', { name: 'Tanlash: Mahsulot 2' }));
    await user.click(within(bulkBar()).getByRole('button', { name: 'Kategoriyaga koʻchirish' }));
    const modal = await openDialog('«Mahsulot 2»ni qaysi kategoriyaga koʻchiramiz?');
    expect(within(modal).getByRole('button', { name: 'Davom etish' })).toBeDisabled();
    fireEvent.mouseDown(within(modal).getByRole('combobox', { name: 'Yangi kategoriya' }));
    await user.click(await screen.findByTitle('Poyabzal'));
    await user.click(within(modal).getByRole('button', { name: 'Davom etish' }));
    const confirm = await openDialog('«Mahsulot 2»ni boshqa kategoriyaga koʻchirasizmi?');
    await user.click(within(confirm).getByRole('button', { name: 'Koʻchirish' }));
    await screen.findByText('«Mahsulot 2» koʻchirildi');
    expect(fake.calls).toContain('POST /admin/products/bulk {"ids":[2],"action":"setCategory","categoryId":2}');
  });

  it('TC4: «Chegirma berish» → aksiya formasi shu mahsulotlar bilan', async () => {
    const user = userEvent.setup();
    setup(makeProducts(5));
    const { location } = renderApp('/products');
    for (const id of [2, 4, 5]) {
      await user.click(await screen.findByRole('checkbox', { name: `Tanlash: Mahsulot ${id}` }));
    }
    await user.click(within(bulkBar()).getByRole('button', { name: 'Chegirma berish' }));
    await waitFor(() => expect(location()).toMatch(/^\/promotions\/new\?products=/));
    const ids = new URLSearchParams(location().split('?')[1]).get('products')!.split(',').map(Number);
    expect(ids.sort()).toEqual([2, 4, 5]);
    expect(await screen.findByTestId('promotion-products')).toHaveTextContent('Tanlangan mahsulotlar (3 ta)');
  });

  it('TC5: «Nusxa olish» → qoralama, yangi artikul', async () => {
    const user = userEvent.setup();
    const { fake } = setup(makeProducts(3));
    renderApp('/products');
    await waitRows(3);
    await user.click(screen.getByRole('button', { name: 'Boshqa amallar: Mahsulot 2' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Nusxa olish' }));

    expect(
      await screen.findByText('Nusxa qoralama sifatida yaratildi: «Mahsulot 2 (nusxa)», artikul NF-1002-2'),
    ).toBeInTheDocument();
    expect(fake.calls).toContain('POST /admin/products/2/duplicate');
    await waitRows(4);
    const copy = tableRows().find((row) => row.textContent?.includes('Mahsulot 2 (nusxa)'))!;
    expect(copy).toHaveTextContent('NF-1002-2');
    expect(copy).toHaveTextContent('Qoralama');
  });
});

describe('Excel (TC6)', () => {
  it('ekrandagi filtr bilan, sahifasiz; qatorlar soni ro‘yxat bilan teng', async () => {
    const user = userEvent.setup();
    const { fake } = setup(makeProducts(45, (id) => (id % 3 === 0 ? { status: 'DRAFT' } : {})));
    const createObjectURL = vi.fn(() => 'blob:eksport');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }));
    const clicked: { download: string; href: string }[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push({ download: this.download, href: this.href });
    });

    renderApp('/products?status=draft&sort=name&page=2&size=50');
    // 15 ta qoralama — bitta sahifa, ortiqcha 2-sahifa o'zi 1-ga tushadi
    await waitFor(() => expect(screen.getByText('15 tadan 1–15')).toBeInTheDocument(), { timeout: 5000 });
    await user.click(screen.getByRole('button', { name: /Excelʼga eksport/ }));

    expect(await screen.findByText('Excel fayl tayyor: 15 ta mahsulot')).toBeInTheDocument();
    const call = fake.calls.find((item) => item.startsWith('GET /admin/products/export'))!;
    expect(call).toBe('GET /admin/products/export?status=DRAFT&sort=name');
    expect(fake.exports[0]?.rows).toBe(15);
    expect(clicked).toEqual([
      { download: expect.stringMatching(/^mahsulotlar-\d{4}-\d{2}-\d{2}\.xlsx$/), href: 'blob:eksport' },
    ]);
    expect(createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
  });
});

describe('TC7: filtr bilan 2-sahifa, tahrirlab qaytish', () => {
  it('«Orqaga» va «Roʻyxatga qaytish» — filtr va sahifa saqlanadi', async () => {
    const user = userEvent.setup();
    setup(makeProducts(60, (id) => (id % 4 === 0 ? { status: 'HIDDEN' } : {})));
    const { location, router } = renderApp('/products');
    await waitRows(20);
    await user.click(screen.getByRole('tab', { name: 'Nashr etilgan 45' }));
    await waitFor(() => expect(location()).toBe('/products?status=published'));
    await user.click(screen.getByRole('button', { name: 'Sahifa 2' }));
    await waitFor(() => expect(location()).toBe('/products?status=published&page=2'));
    await waitFor(() => expect(screen.getByText('45 tadan 21–40')).toBeInTheDocument());
    const first = tableRows()[0]!.querySelector('.adm-pl-product__name')!.textContent!;

    // Tahrirlashga o'tish va brauzerning «Orqaga» tugmasi
    await user.click(within(tableRows()[0]!).getByRole('link', { name: `Tahrirlash: ${first}` }));
    await waitFor(() => expect(location()).toMatch(/^\/products\/\d+$/));
    await act(() => router.navigate(-1));
    await waitFor(() => expect(location()).toBe('/products?status=published&page=2'));
    await waitFor(() => expect(screen.getByText('45 tadan 21–40')).toBeInTheDocument());
    expect(screen.getByRole('tab', { name: 'Nashr etilgan 45' })).toHaveAttribute('aria-selected', 'true');
    expect(tableRows()[0]).toHaveTextContent(first);

    // Tahrirlash sahifasidagi «Roʻyxatga qaytish» ham shu manzilga
    await user.click(within(tableRows()[1]!).getByRole('link', { name: /^Tahrirlash: / }));
    await user.click(await screen.findByRole('link', { name: 'Roʻyxatga qaytish' }));
    await waitFor(() => expect(location()).toBe('/products?status=published&page=2'));
  });
});

describe('C1: 5 000 mahsulot', () => {
  it('server sahifalashi: bitta so‘rovda 20 qator — mahsulotlar soni sahifa tezligiga ta’sir qilmaydi', async () => {
    const user = userEvent.setup();
    const { fake } = setup(makeProducts(5_000, (id) => (id % 10 === 0 ? { status: 'DRAFT' } : {})));
    renderApp('/products');
    await waitRows(20);

    // Brauzerga faqat bitta sahifa keladi (5 000 emas); vaqt o'lchovi — PR matnida (Chrome, production build)
    expect(listCalls(fake)).toEqual(['GET /admin/products?sort=updated&page=1&pageSize=20']);
    expect(document.querySelectorAll('.adm-pl-table tbody tr.ant-table-row')).toHaveLength(20);
    expect(screen.getByText('5 000 tadan 1–20')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Qoralama 500' })).toBeInTheDocument();

    // Oxirgi sahifaga o'tish ham bitta so'rov
    await user.click(screen.getByRole('button', { name: 'Sahifa 250' }));
    await waitFor(() => expect(screen.getByText('5 000 tadan 4981–5000')).toBeInTheDocument());
    expect(listCalls(fake).at(-1)).toBe('GET /admin/products?sort=updated&page=250&pageSize=20');
  });
});

describe('telefon (390 px)', () => {
  beforeEach(() => setViewportWidth(390));

  it('kartochkalar, chiplar va «Yana yuklash» (URL’da sahifa, qaytganda tiklanadi)', async () => {
    const user = userEvent.setup();
    const { fake } = setup(makeProducts(50));
    const { location } = renderApp('/products');
    await waitCards(20);
    expect(screen.getByRole('button', { name: 'Hammasi 50', pressed: true })).toBeInTheDocument();
    expect(screen.getByText('50 tadan 20 tasi koʻrsatilmoqda')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Yana yuklash' }));
    await waitCards(40);
    expect(location()).toBe('/products?page=2');
    expect(listCalls(fake).map((call) => new URL(call.split(' ')[1]!, 'http://x').searchParams.get('page'))).toEqual([
      '1',
      '2',
    ]);
    expect(screen.getByText('50 tadan 40 tasi koʻrsatilmoqda')).toBeInTheDocument();
  });

  it('«Yana yuklash» xato bilan tugasa — xabar tugma yonida, «Qayta urinish» qayta so‘raydi', async () => {
    const user = userEvent.setup();
    setup(makeProducts(50));
    renderApp('/products');
    await waitCards(20);
    const held = holdNextRequest((url) => url.pathname === '/admin/products' && url.searchParams.get('page') === '2');
    await user.click(screen.getByRole('button', { name: 'Yana yuklash' }));
    await waitFor(() => expect(held.isHeld()).toBe(true));
    act(() =>
      held.respond(
        new Response(JSON.stringify({ error: { code: 'INTERNAL', message: 'Serverda xato' } }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );
    expect(await screen.findByText('Keyingi mahsulotlarni yuklab boʻlmadi')).toHaveAttribute('role', 'alert');

    await user.click(screen.getByRole('button', { name: /Qayta urinish/ }));
    await waitCards(40);
    expect(screen.queryByText('Keyingi mahsulotlarni yuklab boʻlmadi')).not.toBeInTheDocument();
  });

  it('200 tadan keyin ham «Yana yuklash» ishlaydi; qaytganda birinchi 10 sahifa, keyin davom etadi', async () => {
    const user = userEvent.setup();
    const { fake } = setup(makeProducts(260));
    renderApp('/products?page=12');
    await waitCards(200);
    const pages = () =>
      listCalls(fake).map((call) => Number(new URL(call.split(' ')[1]!, 'http://x').searchParams.get('page')));
    expect(pages().sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(screen.getByText('260 tadan 200 tasi koʻrsatilmoqda')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Yana yuklash' }));
    await waitCards(220);
    // jsdom'da tugmaning yuklanish ikonkasi animatsiyasi tugamaydi — nomida «loading» qolishi mumkin
    await user.click(screen.getByRole('button', { name: /Yana yuklash/ }));
    await waitCards(240);
    expect(pages().slice(-2)).toEqual([11, 12]);
  });

  it('S2: qidiruv yozilayotganda ro‘yxat joyida qoladi, Enter klaviaturani yopadi', async () => {
    const user = userEvent.setup();
    setup(makeProducts(30));
    renderApp('/products');
    await waitCards(20);

    const held = holdNextRequest((url) => url.pathname === '/admin/products' && url.searchParams.has('q'));
    const input = screen.getByRole('searchbox', { name: 'Mahsulot qidirish' });
    await user.type(input, 'Mahsulot 1');
    await waitFor(() => expect(held.isHeld()).toBe(true));
    // Natija kelguncha eski ro'yxat ko'rinib turadi, maydon fokusda
    expect(cards()).toHaveLength(20);
    expect(input).toHaveFocus();
    await act(() => held.release());
    await waitCards(11);

    await user.keyboard('{Enter}');
    expect(input).not.toHaveFocus();
    expect(cards()).toHaveLength(11);
  });

  it('S1: kartochka → «Tez tahrirlash»: narx, qoldiq, holat saqlanadi', async () => {
    const user = userEvent.setup();
    const { fake } = setup([
      makeProduct(1, {
        nameUz: 'Paxta futbolka',
        price: 239_000,
        salePrice: 191_000,
        stock: 4,
        activePromotion: { id: 3, nameUz: 'Kuzgi aksiya', endsAt: null, showTimer: false },
      }),
    ]);
    renderApp('/products');
    await user.click(await screen.findByRole('button', { name: /^Tez tahrirlash: Paxta futbolka/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Tez tahrirlash' });
    expect(await within(sheet).findByText(/Aksiyada:/)).toHaveTextContent(
      `Aksiyada: «Kuzgi aksiya» −20% — saytda ${money('191 000')}`,
    );
    expect(within(sheet).getByText('Saytda «Kam qoldi» deb chiqadi')).toBeInTheDocument();

    const price = within(sheet).getByRole('spinbutton', { name: 'Narx, soʻm' });
    expect(price).toHaveValue('239 000');
    await user.clear(price);
    // Tozalangan maydon bo'sh qoladi («0» emas — aks holda kursor oldida 0 qolib, 250000 → 2 500 000 bo'lardi)
    expect(price).toHaveValue('');
    expect(within(sheet).getByText('Narxni kiriting')).toBeInTheDocument();
    expect(within(sheet).getByRole('button', { name: 'Saqlash' })).toBeDisabled();
    await user.type(price, '250000');
    expect(price).toHaveValue('250 000');
    await user.click(within(sheet).getByRole('button', { name: 'Qoldiqni koʻpaytirish' }));
    await user.click(within(sheet).getByRole('button', { name: 'Qoldiqni koʻpaytirish' }));
    expect(within(sheet).getByText('Saytda «Mavjud» deb chiqadi')).toBeInTheDocument();
    await user.click(within(sheet).getByRole('button', { name: 'Yashirilgan' }));
    await user.click(within(sheet).getByRole('button', { name: 'Saqlash' }));

    expect(await screen.findByText('«Paxta futbolka» saqlandi')).toBeInTheDocument();
    expect(fake.calls).toContain('PATCH /admin/products/1 {"version":1,"price":250000,"stock":6,"status":"HIDDEN"}');
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /^Tez tahrirlash: Paxta futbolka/ })).toHaveAccessibleName(
        expect.stringContaining('6 dona, Yashirilgan'),
      ),
    );
  });

  it('boshqa admin orada saqlagan bo‘lsa — ogohlantirish, qayta saqlash ishlaydi', async () => {
    const user = userEvent.setup();
    const { fake } = setup([makeProduct(1, { stock: 10 })]);
    renderApp('/products');
    await user.click(await screen.findByRole('button', { name: /^Tez tahrirlash: Mahsulot 1/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Tez tahrirlash' });
    await waitFor(() => expect(fake.calls).toContain('GET /admin/products/1'));

    // Boshqa admin qoldiqni o'zgartirdi
    Object.assign(fake.products[0]!, { stock: 3, version: 2 });
    await user.click(within(sheet).getByRole('button', { name: 'Qoldiqni koʻpaytirish' }));
    await user.click(within(sheet).getByRole('button', { name: 'Saqlash' }));
    expect(await within(sheet).findByText(/Bu mahsulotni boshqa admin oʻzgartirdi: narx/)).toHaveTextContent(
      'qoldiq 3',
    );

    await user.click(within(sheet).getByRole('button', { name: /Saqlash/ }));
    expect(await screen.findByText('«Mahsulot 1» saqlandi')).toBeInTheDocument();
    expect(fake.calls).toContain('PATCH /admin/products/1 {"version":2,"stock":11}');
  });

  it('409 dan keyin tegilmagan maydon serverdagi qiymatga almashadi (boshqa adminning o‘zgarishi bosib ketilmaydi)', async () => {
    const user = userEvent.setup();
    const { fake } = setup([makeProduct(1, { price: 100_000, stock: 10 })]);
    renderApp('/products');
    await user.click(await screen.findByRole('button', { name: /^Tez tahrirlash: Mahsulot 1/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Tez tahrirlash' });
    await waitFor(() => expect(fake.calls).toContain('GET /admin/products/1'));

    // Boshqa admin qoldiqni o'zgartirdi, bu admin faqat narxni
    Object.assign(fake.products[0]!, { stock: 3, version: 2 });
    const price = within(sheet).getByRole('spinbutton', { name: 'Narx, soʻm' });
    await user.clear(price);
    await user.type(price, '150000');
    await user.click(within(sheet).getByRole('button', { name: 'Saqlash' }));
    await within(sheet).findByText(/Bu mahsulotni boshqa admin oʻzgartirdi/);
    expect(within(sheet).getByRole('spinbutton', { name: 'Qoldiq, dona' })).toHaveValue('3');
    expect(price).toHaveValue('150 000');

    await user.click(within(sheet).getByRole('button', { name: /Saqlash/ }));
    expect(await screen.findByText('«Mahsulot 1» saqlandi')).toBeInTheDocument();
    expect(fake.calls).toContain('PATCH /admin/products/1 {"version":2,"price":150000}');
    expect(fake.products[0]).toMatchObject({ price: 150_000, stock: 3 });
  });

  it('nashr talabi xatosi — «Qoralama» tanlansa o‘chadi, qoldiq saqlanadi; qoldiq xatosi maydonga bog‘langan', async () => {
    const user = userEvent.setup();
    const { fake } = setup([makeProduct(1, { status: 'DRAFT', price: 0, stock: 2 })]);
    renderApp('/products');
    await user.click(await screen.findByRole('button', { name: /^Tez tahrirlash: Mahsulot 1/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Tez tahrirlash' });
    await waitFor(() => expect(fake.calls).toContain('GET /admin/products/1'));

    await user.click(within(sheet).getByRole('button', { name: 'Qoldiqni koʻpaytirish' }));
    expect(within(sheet).getByText('Qoldiq 3 dona. Saytda «Kam qoldi» deb chiqadi')).toBeInTheDocument();
    await user.click(within(sheet).getByRole('button', { name: 'Nashr etilgan' }));
    await user.click(within(sheet).getByRole('button', { name: 'Saqlash' }));
    expect(await within(sheet).findByText("Nashr uchun narx 0 dan katta bo'lishi kerak")).toBeInTheDocument();
    expect(within(sheet).getByRole('button', { name: /Saqlash/ })).toBeDisabled();

    await user.click(within(sheet).getByRole('button', { name: 'Qoralama' }));
    expect(within(sheet).queryByText("Nashr uchun narx 0 dan katta bo'lishi kerak")).not.toBeInTheDocument();
    const stock = within(sheet).getByRole('spinbutton', { name: 'Qoldiq, dona' });
    await user.clear(stock);
    expect(stock).toHaveAttribute('aria-invalid', 'true');
    expect(stock).toHaveAccessibleDescription('Qoldiqni kiriting');
    await user.type(stock, '4');
    await user.click(within(sheet).getByRole('button', { name: /Saqlash/ }));
    expect(await screen.findByText('«Mahsulot 1» saqlandi')).toBeInTheDocument();
    expect(fake.calls).toContain('PATCH /admin/products/1 {"version":1,"stock":4}');
  });
});
