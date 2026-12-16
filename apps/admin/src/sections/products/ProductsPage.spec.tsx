import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { configure } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetApiStateForTests } from '@/api/client';
import { ADMIN, holdNextRequest, installFakeApi, MANAGER } from '@/test/fake-api';
import { installFakeProducts, makeProduct, makeProducts } from '@/test/fake-products';
import { renderApp } from '@/test/render-app';
import { setReducedMotion, setViewportWidth } from '@/test/viewport';

// jsdom'da Ant Design jadvali brauzerdan bir necha baravar sekin — uzun ssenariylar uchun
vi.setConfig({ testTimeout: 30_000 });
configure({ asyncUtilTimeout: 4_000 });
const tableRows = () => [...document.querySelectorAll<HTMLElement>('.adm-pl-table tbody tr.ant-table-row')];
const cards = () => screen.queryAllByRole('button', { name: /^Tez tahrirlash: / });
const listCalls = (fake: { calls: string[] }) => fake.calls.filter((call) => call.startsWith('GET /admin/products?'));
const searchBox = () => screen.getByRole('searchbox', { name: 'Nom yoki artikul boʻyicha qidirish' });
const bulkBar = () => screen.getByRole('region', { name: 'Tanlangan mahsulotlar bilan amallar' });
/** Jadval ustunlari sarlavhalari (tanlash katagisiz) */
const columnTitles = () =>
  [...document.querySelectorAll<HTMLElement>('.adm-pl-table thead th')]
    .map((th) => th.textContent?.trim() ?? '')
    .filter(Boolean);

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
/** 5xx (tarmoq xatosi emas — u ADM-01 ning «Internet yoʻq» bannerini ham chiqaradi) */
const serverError = () =>
  new Response(JSON.stringify({ error: { code: 'INTERNAL', message: 'Serverda xato' } }), {
    status: 500,
    headers: { 'Content-Type': 'application/json' },
  });
const panel = () => screen.getByRole('tabpanel', { name: 'Mahsulotlar roʻyxati' });
/** Ommaviy amal natijasi noma'lum (tarmoq/5xx) — so'rovdagi tanlanganlar olingani haqidagi xabar */
const unknownOutcome = (what: string) =>
  `Amal natijasi nomaʼlum — ${what} tanlovdan olindi. Roʻyxatni tekshirib, keragini qayta tanlang.`;
const pagesOf = (fake: { calls: string[] }) =>
  listCalls(fake).map((call) => Number(new URL(call.split(' ')[1]!, 'http://x').searchParams.get('page')));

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

  it('a2-03: uzun nom jadvalni cho‘zmaydi — 2 qatorda «…», to‘liq nomi title’da; 1440 da hamma ustun', async () => {
    const long = `QA Test a2 Toʻliq mahsulot «Premium» & Co ${'juda uzun nomli mahsulot '.repeat(4)}(nusxa)`;
    setup([makeProduct(1, { nameUz: long }), makeProduct(2, { nameUz: 'Kuzgi kurtka' })]);
    renderApp('/products');
    await waitRows(2);
    const table = document.querySelector<HTMLTableElement>('.adm-pl-table table')!;
    // `max-content` jadvalni eng uzun nom kengligida (1 800 px gacha) cho'zib, narx va amallarni ekrandan chiqarardi
    expect(table.style.width).not.toBe('max-content');
    expect(table.style.minWidth).toBe('100%');
    const name = screen.getByTitle(long);
    expect(name).toHaveClass('adm-pl-product__name');
    expect(name).toHaveTextContent(long);
    expect(columnTitles()).toEqual(['Mahsulot', 'Kategoriya', 'Narx', 'Qoldiq', 'Holat', 'Koʻrishlar', 'Amallar']);
  });

  // 1 200–1 279 px da ham hamma ustun sig'maydi (konteyner ~900–980 px, jadval kamida ~960 px) — amallar kesilardi
  it.each([1024, 1200, 1279])(
    'a2-03: kichik noutbukda (%i px) kategoriya va ko‘rishlar yashiriladi — narx, qoldiq, holat, amallar qoladi',
    async (width) => {
      setViewportWidth(width);
      setup([makeProduct(1, { nameUz: 'Paxta futbolka', price: 239_000 })]);
      renderApp('/products');
      await waitRows(1);
      expect(columnTitles()).toEqual(['Mahsulot', 'Narx', 'Qoldiq', 'Holat', 'Amallar']);
      const row = tableRows()[0]!;
      expect(row).toHaveTextContent(money('239 000'));
      expect(within(row).getByRole('link', { name: 'Tahrirlash: Paxta futbolka' })).toBeInTheDocument();
    },
  );

  it.each([1024, 1280])(
    'a2-rv-r1: «Buyurtma asosida» ustunni kengaytirmaydi (%i px) — son bir qatorda, belgi uning ostida o‘raladi',
    async (width) => {
      setViewportWidth(width);
      setup([
        makeProduct(1, { nameUz: 'Zigʻir koʻylak, yashil', stock: 0, isMadeToOrder: true }),
        makeProduct(2, { nameUz: 'Kuzgi kurtka' }),
      ]);
      renderApp('/products');
      await waitRows(2);
      const stockColumn = columnTitles().indexOf('Qoldiq') + 1;
      const cells = [
        document.querySelectorAll('.adm-pl-table thead th')[stockColumn]!,
        ...tableRows().map((row) => row.querySelectorAll('td')[stockColumn]!),
      ];
      // `adm-pl-nowrap` «0 Buyurtma asosida» ni bir qatorda ushlab, ustunni 94 → 136 px ga kengaytirardi
      for (const cell of cells) expect(cell).not.toHaveClass('adm-pl-nowrap');
      const madeToOrder = tableRows().find((row) => row.textContent?.includes('Zigʻir koʻylak'))!;
      const stockCell = madeToOrder.querySelectorAll('td')[stockColumn]!;
      expect(stockCell.querySelector('.adm-pl-stock')).toHaveTextContent(/^0$/);
      expect(stockCell.querySelector('.adm-pl-stock-note')).toHaveTextContent('Buyurtma asosida');
    },
  );

  it('a2-03: 1 280 px dan — hamma ustun', async () => {
    setViewportWidth(1280);
    setup([makeProduct(1, { nameUz: 'Paxta futbolka', price: 239_000 })]);
    renderApp('/products');
    await waitRows(1);
    expect(columnTitles()).toEqual(['Mahsulot', 'Kategoriya', 'Narx', 'Qoldiq', 'Holat', 'Koʻrishlar', 'Amallar']);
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

  it('tablar klaviaturada: ←/→ aylanadi, Home/End; tanlov — Enter bilan', async () => {
    const user = userEvent.setup();
    setup(makeProducts(6, (id) => (id <= 2 ? { status: 'DRAFT' } : {})));
    const { location } = renderApp('/products');
    const all = await screen.findByRole('tab', { name: 'Hammasi 6' });
    const hidden = screen.getByRole('tab', { name: 'Yashirilgan 0' });
    act(() => all.focus());

    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Nashr etilgan 4' })).toHaveFocus();
    expect(all).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{End}');
    expect(hidden).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(all).toHaveFocus();
    await user.keyboard('{ArrowLeft}');
    expect(hidden).toHaveFocus();
    await user.keyboard('{Home}');
    expect(all).toHaveFocus();
    expect(location()).toBe('/products');

    await user.keyboard('{ArrowRight}{ArrowRight}{Enter}');
    await waitFor(() => expect(location()).toBe('/products?status=draft'));
    await waitRows(2);
    expect(screen.getByRole('tab', { name: 'Qoralama 2' })).toHaveAttribute('aria-selected', 'true');
  });

  it('bo‘sh holat: tanlangan holatda mahsulot yo‘q', async () => {
    setup(makeProducts(3));
    renderApp('/products?status=hidden');
    expect(await screen.findByText('Bu holatda mahsulot yoʻq')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Filtrlarni tozalash' })).not.toBeInTheDocument();
  });

  it('bo‘sh holat: hali mahsulot yo‘q — «Mahsulot qoʻshish»', async () => {
    setup([]);
    renderApp('/products');
    const empty = (await screen.findByText('Hali mahsulot yoʻq')).closest('.adm-pl-empty') as HTMLElement;
    expect(within(empty).getByRole('link', { name: 'Mahsulot qoʻshish' })).toHaveAttribute('href', '/products/new');
  });

  it('yangi tab yuklanmasa — eski ro‘yxat xira, eski son ko‘rsatilmaydi; «Qayta urinish» tiklaydi', async () => {
    const user = userEvent.setup();
    setup(makeProducts(30, (id) => (id <= 4 ? { status: 'DRAFT' } : {})));
    renderApp('/products');
    await waitRows(20);
    expect(screen.getByText('30 ta mahsulot')).toBeInTheDocument();

    const held = holdNextRequest(
      (url) => url.pathname === '/admin/products' && url.searchParams.get('status') === 'DRAFT',
    );
    await user.click(screen.getByRole('tab', { name: 'Qoralama 4' }));
    await waitFor(() => expect(held.isHeld()).toBe(true));
    act(() => held.respond(serverError()));
    expect(await screen.findByRole('button', { name: 'Qayta urinish' })).toBeInTheDocument();
    expect(panel()).toHaveClass('adm-pl-panel--stale');
    expect(screen.queryByText('30 ta mahsulot')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Qayta urinish' }));
    await waitRows(4);
    expect(panel()).not.toHaveClass('adm-pl-panel--stale');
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
    setReducedMotion(true);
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

  it('«⋯» menyusidan boshlangan amal: «Bekor qilish» va qator qolganda fokus «⋯» ga qaytadi', async () => {
    setReducedMotion(true);
    const user = userEvent.setup();
    setup(makeProducts(3));
    renderApp('/products');
    await waitRows(3);
    const more = () => screen.getByRole('button', { name: 'Boshqa amallar: Mahsulot 2' });

    await user.click(more());
    await user.click(await screen.findByRole('menuitem', { name: 'Yashirish' }));
    let dialog = await openDialog('«Mahsulot 2»ni yashirasizmi?');
    await user.click(within(dialog).getByRole('button', { name: 'Bekor qilish' }));
    await waitFor(() => expect(more()).toHaveFocus());

    // «Hammasi» tabida yashirilgan qator ro'yxatda qoladi
    await user.click(more());
    await user.click(await screen.findByRole('menuitem', { name: 'Yashirish' }));
    dialog = await openDialog('«Mahsulot 2»ni yashirasizmi?');
    await user.click(within(dialog).getByRole('button', { name: 'Yashirish' }));
    expect(await screen.findByText('«Mahsulot 2» yashirildi')).toBeInTheDocument();
    await waitFor(() => expect(more()).toHaveFocus());
    expect(tableRows()).toHaveLength(3);
  });

  it('«Oʻchirish» tasdig‘ida fokus «Bekor qilish» da — Enter o‘chirib yubormaydi', async () => {
    setReducedMotion(true);
    const user = userEvent.setup();
    const { fake } = setup(makeProducts(2));
    renderApp('/products');
    await waitRows(2);
    await user.click(screen.getByRole('button', { name: 'Boshqa amallar: Mahsulot 1' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Oʻchirish' }));
    const dialog = await openDialog('«Mahsulot 1»ni oʻchirasizmi?');
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Bekor qilish' })).toHaveFocus());

    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Boshqa amallar: Mahsulot 1' })).toHaveFocus());
    expect(fake.calls.some((call) => call.startsWith('POST'))).toBe(false);
  });

  it('ommaviy so‘rov 5xx bilan tugasa — ro‘yxat qayta so‘raladi (ayrimlari o‘zgargan bo‘lishi mumkin)', async () => {
    const user = userEvent.setup();
    const { fake } = setup(makeProducts(3));
    renderApp('/products');
    await user.click(await screen.findByRole('checkbox', { name: 'Tanlash: Mahsulot 1' }));
    await user.click(within(bulkBar()).getByRole('button', { name: 'Yashirish' }));
    const dialog = await openDialog('«Mahsulot 1»ni yashirasizmi?');
    const before = listCalls(fake).length;
    const held = holdNextRequest((url) => url.pathname === '/admin/products/bulk');
    await user.click(within(dialog).getByRole('button', { name: 'Yashirish' }));
    await waitFor(() => expect(held.isHeld()).toBe(true));
    act(() => held.respond(serverError()));

    expect(
      await screen.findByText(
        'Kutilmagan xato yuz berdi. Birozdan keyin qayta urinib koʻring. Ayrim mahsulotlar oʻzgargan boʻlishi mumkin — roʻyxat yangilandi.',
      ),
    ).toBeInTheDocument();
    await waitFor(() => expect(listCalls(fake).length).toBeGreaterThan(before));
  });

  it('natija noma’lum (5xx), server bir qismini o‘chirgan — so‘rovdagilar tanlovdan olinadi (rost xabar bilan)', async () => {
    const user = userEvent.setup();
    const { fake } = setup(makeProducts(5));
    renderApp('/products');
    await waitRows(5);
    for (const id of [1, 2, 3]) {
      await user.click(screen.getByRole('checkbox', { name: `Tanlash: Mahsulot ${id}` }));
    }
    await user.click(within(bulkBar()).getByRole('button', { name: 'Boshqa amallar' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Oʻchirish' }));
    const dialog = await openDialog('3 ta mahsulotni oʻchirasizmi?');
    const held = holdNextRequest((url) => url.pathname === '/admin/products/bulk');
    await user.click(within(dialog).getByRole('button', { name: 'Oʻchirish' }));
    await waitFor(() => expect(held.isHeld()).toBe(true));
    // Server 1 va 2 ni o'chirib ulgurdi, keyin javob 500 bilan uzildi
    fake.products.splice(0, fake.products.length, ...fake.products.filter((product) => product.id > 2));
    act(() => held.respond(serverError()));

    // Qaysilari o'zgargani noma'lum — «arvoh» qolmasin, lekin «ro'yxatda yo'q» deb da'vo qilinmaydi
    expect(await screen.findByText(unknownOutcome('3 ta mahsulot'))).toBeInTheDocument();
    expect(screen.queryByText(/roʻyxatda yoʻq/)).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Tanlangan mahsulotlar bilan amallar' })).not.toBeInTheDocument();
    await waitRows(3);
    expect(screen.getByRole('checkbox', { name: 'Tanlash: Mahsulot 3' })).not.toBeChecked();

    // Ro'yxatga qarab qayta tanlangan amal — faqat bor mahsulotga
    await user.click(screen.getByRole('checkbox', { name: 'Tanlash: Mahsulot 3' }));
    await user.click(within(bulkBar()).getByRole('button', { name: 'Boshqa amallar' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Oʻchirish' }));
    const again = await openDialog('«Mahsulot 3»ni oʻchirasizmi?');
    await user.click(within(again).getByRole('button', { name: 'Oʻchirish' }));
    expect(await screen.findByText('«Mahsulot 3» oʻchirildi')).toBeInTheDocument();
    expect(fake.calls).toContain('POST /admin/products/bulk {"ids":[3],"action":"delete"}');
  });

  it('ikki sahifali tanlov, «Yashirish» 500 bilan tugasa — ikkala sahifadagi tanlangan ham olinadi, xabar rost', async () => {
    const user = userEvent.setup();
    // Yangilangan vaqti bo'yicha: 1-sahifa — 45…26, 2-sahifa — 25…6
    const { fake } = setup(makeProducts(45));
    renderApp('/products');
    await waitRows(20);
    await user.click(screen.getByRole('checkbox', { name: 'Tanlash: Mahsulot 45' }));
    await user.click(screen.getByRole('button', { name: 'Sahifa 2' }));
    await waitFor(() => expect(screen.getByText('45 tadan 21–40')).toBeInTheDocument());
    await user.click(screen.getByRole('checkbox', { name: 'Tanlash: Mahsulot 25' }));
    expect(within(bulkBar()).getByText('2 ta tanlandi')).toBeInTheDocument();

    await user.click(within(bulkBar()).getByRole('button', { name: 'Yashirish' }));
    const dialog = await openDialog('2 ta mahsulotni yashirasizmi?');
    const held = holdNextRequest((url) => url.pathname === '/admin/products/bulk');
    await user.click(within(dialog).getByRole('button', { name: 'Yashirish' }));
    await waitFor(() => expect(held.isHeld()).toBe(true));
    // Server hech narsani o'zgartirmagan — lekin brauzer buni bilmaydi
    act(() => held.respond(serverError()));

    expect(await screen.findByText(unknownOutcome('2 ta mahsulot'))).toBeInTheDocument();
    expect(screen.queryByText(/roʻyxatda yoʻq/)).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Tanlangan mahsulotlar bilan amallar' })).not.toBeInTheDocument(),
    );
    expect(fake.products.some((product) => product.status === 'HIDDEN')).toBe(false);
    await waitFor(() => expect(screen.getByText('45 tadan 21–40')).toBeInTheDocument());
    expect(screen.getByRole('checkbox', { name: 'Tanlash: Mahsulot 25' })).not.toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Sahifa 1' }));
    await waitFor(() => expect(screen.getByText('45 tadan 1–20')).toBeInTheDocument());
    expect(screen.getByRole('checkbox', { name: 'Tanlash: Mahsulot 45' })).not.toBeChecked();
  });

  it('ikki sahifali tanlov, «⋯» qator amali 500 bilan tugasa — tanlovdan faqat o‘sha qator olinadi', async () => {
    setReducedMotion(true);
    const user = userEvent.setup();
    const { fake } = setup(makeProducts(45));
    renderApp('/products');
    await waitRows(20);
    await user.click(screen.getByRole('checkbox', { name: 'Tanlash: Mahsulot 45' }));
    await user.click(screen.getByRole('button', { name: 'Sahifa 2' }));
    await waitFor(() => expect(screen.getByText('45 tadan 21–40')).toBeInTheDocument());
    await user.click(screen.getByRole('checkbox', { name: 'Tanlash: Mahsulot 25' }));
    expect(within(bulkBar()).getByText('2 ta tanlandi')).toBeInTheDocument();

    const failRowAction = async (name: string) => {
      const before = listCalls(fake).length;
      await user.click(screen.getByRole('button', { name: `Boshqa amallar: ${name}` }));
      await user.click(await screen.findByRole('menuitem', { name: 'Yashirish' }));
      const dialog = await openDialog(`«${name}»ni yashirasizmi?`);
      const held = holdNextRequest((url) => url.pathname === '/admin/products/bulk');
      await user.click(within(dialog).getByRole('button', { name: 'Yashirish' }));
      await waitFor(() => expect(held.isHeld()).toBe(true));
      act(() => held.respond(serverError()));
      // Ro'yxat qayta so'raldi va keldi
      await waitFor(() => expect(listCalls(fake).length).toBeGreaterThan(before));
      await waitFor(() => expect(screen.getByText('45 tadan 21–40')).toBeInTheDocument());
      await waitRows(20);
    };

    // Tanlanmagan qator — tanlovga tegmaydi, xabar ham yo'q
    await failRowAction('Mahsulot 24');
    expect(within(bulkBar()).getByText('2 ta tanlandi')).toBeInTheDocument();
    expect(screen.queryByText(/tanlovdan olindi|roʻyxatda yoʻq/)).not.toBeInTheDocument();

    // Tanlangan qator — faqat u olinadi, 1-sahifadagi tanlov qoladi
    await failRowAction('Mahsulot 25');
    expect(await screen.findByText(unknownOutcome('«Mahsulot 25»'))).toBeInTheDocument();
    expect(screen.queryByText(/roʻyxatda yoʻq/)).not.toBeInTheDocument();
    await waitFor(() => expect(within(bulkBar()).getByText('1 ta tanlandi')).toBeInTheDocument());
    expect(screen.getByRole('checkbox', { name: 'Tanlash: Mahsulot 25' })).not.toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Sahifa 1' }));
    await waitFor(() => expect(screen.getByText('45 tadan 1–20')).toBeInTheDocument());
    expect(screen.getByRole('checkbox', { name: 'Tanlash: Mahsulot 45' })).toBeChecked();
    expect(within(bulkBar()).getByText('1 ta tanlandi')).toBeInTheDocument();
  });

  it('qisman o‘chirishdan keyin sahifalar siljisa — bor mahsulot «roʻyxatda yoʻq» deyilmaydi', async () => {
    const user = userEvent.setup();
    const { fake } = setup(makeProducts(45));
    renderApp('/products');
    await waitRows(20);
    for (const id of [30, 29]) {
      await user.click(screen.getByRole('checkbox', { name: `Tanlash: Mahsulot ${id}` }));
    }
    await user.click(screen.getByRole('button', { name: 'Sahifa 2' }));
    await waitFor(() => expect(screen.getByText('45 tadan 21–40')).toBeInTheDocument());
    for (const id of [25, 24, 10]) {
      await user.click(screen.getByRole('checkbox', { name: `Tanlash: Mahsulot ${id}` }));
    }
    expect(within(bulkBar()).getByText('5 ta tanlandi')).toBeInTheDocument();

    await user.click(within(bulkBar()).getByRole('button', { name: 'Boshqa amallar' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Oʻchirish' }));
    const dialog = await openDialog('5 ta mahsulotni oʻchirasizmi?');
    const held = holdNextRequest((url) => url.pathname === '/admin/products/bulk');
    await user.click(within(dialog).getByRole('button', { name: 'Oʻchirish' }));
    await waitFor(() => expect(held.isHeld()).toBe(true));
    // Server 1-sahifadagi 30 va 29 ni o'chirdi, keyin 500: 25 va 24 1-sahifaga siljiydi (2-sahifada yo'q, lekin bor),
    // 10 esa 2-sahifada qoladi — natija hammasiga noma'lum, sahifaga qarab ajratilmaydi
    fake.products = fake.products.filter((product) => product.id !== 30 && product.id !== 29);
    act(() => held.respond(serverError()));

    expect(await screen.findByText(unknownOutcome('5 ta mahsulot'))).toBeInTheDocument();
    expect(screen.queryByText(/roʻyxatda yoʻq/)).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('43 tadan 21–40')).toBeInTheDocument());
    expect(screen.queryByRole('region', { name: 'Tanlangan mahsulotlar bilan amallar' })).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Tanlash: Mahsulot 10' })).not.toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Sahifa 1' }));
    await waitFor(() => expect(screen.getByText('43 tadan 1–20')).toBeInTheDocument());
    for (const id of [25, 24]) {
      expect(screen.getByRole('checkbox', { name: `Tanlash: Mahsulot ${id}` })).not.toBeChecked();
    }
  });

  it('«Tanlovni bekor qilish» va «Tozalash» o‘zini yashirsa — fokus body’ga emas, ro‘yxatga', async () => {
    const user = userEvent.setup();
    setup(makeProducts(3, (id) => (id === 1 ? { salePrice: 50_000 } : {})));
    renderApp('/products');
    await user.click(await screen.findByRole('checkbox', { name: 'Tanlash: Mahsulot 2' }));
    await user.click(within(bulkBar()).getByRole('button', { name: 'Tanlovni bekor qilish' }));
    await waitFor(() => expect(panel()).toHaveFocus());

    await user.click(screen.getByRole('checkbox', { name: 'Aksiyadagilar' }));
    await waitRows(1);
    await user.click(screen.getByRole('button', { name: 'Tozalash' }));
    await waitRows(3);
    await waitFor(() => expect(panel()).toHaveFocus());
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
    // Aksiya formasi (ADM-08): qamrov «Tanlangan mahsulotlar», shu mahsulotlar chip bo'lib
    expect(await screen.findByRole('radio', { name: /Tanlangan mahsulotlar/ })).toHaveAttribute('aria-checked', 'true');
    for (const id of [2, 4, 5]) {
      expect(await screen.findByRole('button', { name: `Olib tashlash: Mahsulot ${id}` })).toBeInTheDocument();
    }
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
    // Menyu yopildi — fokus yashirin menyu bandida emas, «⋯» da
    await waitFor(() => expect(screen.getByRole('button', { name: 'Boshqa amallar: Mahsulot 2' })).toHaveFocus());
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

    // Tahrirlash sahifasidagi «Mahsulotlar» (yo'l satri) ham shu manzilga
    await user.click(within(tableRows()[1]!).getByRole('link', { name: /^Tahrirlash: / }));
    const crumbs = await screen.findByRole('navigation', { name: 'Joylashuv' }, { timeout: 5000 });
    await user.click(within(crumbs).getByRole('link', { name: 'Mahsulotlar' }));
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

    // URL'dagi 11 va 12-sahifalar birga keladi (yuklanganlari qayta so'ralmaydi)
    await user.click(screen.getByRole('button', { name: 'Yana yuklash' }));
    await waitCards(240);
    expect(
      pages()
        .slice(10)
        .sort((a, b) => a - b),
    ).toEqual([11, 12]);
    // jsdom'da tugmaning yuklanish ikonkasi animatsiyasi tugamaydi — nomida «loading» qolishi mumkin
    await user.click(screen.getByRole('button', { name: /Yana yuklash/ }));
    await waitCards(260);
    expect(pages().at(-1)).toBe(13);
    expect(screen.queryByRole('button', { name: /Yana yuklash/ })).not.toBeInTheDocument();
  });

  it('10-sahifadan keyin «Yana yuklash» xato bo‘lsa — «Qayta urinish» faqat o‘sha sahifani so‘raydi', async () => {
    const user = userEvent.setup();
    const { fake } = setup(makeProducts(300));
    renderApp('/products?page=11');
    await waitCards(200);
    await user.click(screen.getByRole('button', { name: 'Yana yuklash' }));
    await waitCards(220);

    const held = holdNextRequest((url) => url.pathname === '/admin/products' && url.searchParams.get('page') === '12');
    await user.click(screen.getByRole('button', { name: /Yana yuklash/ }));
    await waitFor(() => expect(held.isHeld()).toBe(true));
    act(() => held.respond(serverError()));
    expect(await screen.findByText('Keyingi mahsulotlarni yuklab boʻlmadi')).toBeInTheDocument();
    expect(cards()).toHaveLength(220);

    const before = listCalls(fake).length;
    await user.click(screen.getByRole('button', { name: /Qayta urinish/ }));
    await waitCards(240);
    expect(pagesOf(fake).slice(before)).toEqual([12]);
  });

  it('URL’da ulkan `page` — sahifa qotmaydi, ko‘pi bilan 10 so‘rov', async () => {
    const { fake } = setup(makeProducts(30));
    renderApp('/products?page=999999999');
    await waitCards(30);
    expect(listCalls(fake)).toHaveLength(10);
    expect(screen.queryByRole('button', { name: /Yana yuklash/ })).not.toBeInTheDocument();
  });

  it('sahifalar orasida tartib siljisa — bo‘sh sahifalar so‘ralmaydi; oxirgi «Yana yuklash» yo‘qolsa fokus ro‘yxatga', async () => {
    const user = userEvent.setup();
    const { fake } = setup(makeProducts(40));
    renderApp('/products');
    await waitCards(20);
    // Boshqa admin 2-sahifadagi mahsulotni saqladi: u boshiga o'tadi, 2-sahifada 1-sahifaning oxirgisi takrorlanadi
    fake.products.find((product) => product.id === 5)!.updatedAt = '2027-01-01T00:00:00.000Z';
    await user.click(screen.getByRole('button', { name: 'Yana yuklash' }));
    await waitCards(39);
    expect(screen.getByText('40 tadan 39 tasi koʻrsatilmoqda')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Yana yuklash/ })).not.toBeInTheDocument();
    await waitFor(() => expect(document.querySelector('.adm-pl-mlist')).toHaveFocus());
    expect(pagesOf(fake)).toEqual([1, 2]);
  });

  it('C4 kartochkada: «Tugagan», «Kam qoldi · 4 dona», «Buyurtma asosida», «12 dona»', async () => {
    setup([
      makeProduct(1, { nameUz: 'Tugagan mahsulot', stock: 0 }),
      makeProduct(2, { nameUz: 'Kam mahsulot', stock: 4 }),
      makeProduct(3, { nameUz: 'Buyurtmali', stock: 0, isMadeToOrder: true }),
      makeProduct(4, { nameUz: 'Ko‘p mahsulot', stock: 12 }),
    ]);
    renderApp('/products');
    await waitCards(4);
    const stock = (name: string) =>
      screen.getByRole('button', { name: new RegExp(`^Tez tahrirlash: ${name},`) }).querySelector('.adm-pl-mstock');
    expect(stock('Tugagan mahsulot')).toHaveTextContent(/^Tugagan$/);
    expect(stock('Tugagan mahsulot')).toHaveClass('adm-pl-mstock--out');
    expect(stock('Kam mahsulot')).toHaveTextContent('Kam qoldi · 4 dona');
    expect(stock('Kam mahsulot')).toHaveClass('adm-pl-mstock--low');
    expect(stock('Buyurtmali')).toHaveTextContent('Buyurtma asosida');
    expect(stock('Ko‘p mahsulot')).toHaveTextContent(/^12 dona$/);
  });

  it('bo‘sh holat telefonda: tanlangan holatda mahsulot yo‘q', async () => {
    setup([makeProduct(1)]);
    renderApp('/products?status=hidden');
    expect(await screen.findByText('Bu holatda mahsulot yoʻq')).toBeInTheDocument();
    expect(cards()).toHaveLength(0);
  });

  it('bo‘sh holat telefonda: hali mahsulot yo‘q', async () => {
    setup([]);
    renderApp('/products');
    const empty = (await screen.findByText('Hali mahsulot yoʻq')).closest('.adm-pl-empty') as HTMLElement;
    expect(within(empty).getByRole('link', { name: 'Mahsulot qoʻshish' })).toHaveAttribute('href', '/products/new');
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
    expect(await within(sheet).findByText('Nashr uchun narx 0 dan katta boʻlishi kerak')).toBeInTheDocument();
    // Xato eshitilsin: fokus xato maydonga (nomi — faqat yorliq, xato — tavsifda); tugma o'chirilmaydi
    const price = within(sheet).getByRole('spinbutton', { name: 'Narx, soʻm' });
    await waitFor(() => expect(price).toHaveFocus());
    expect(price).toHaveAccessibleDescription('Nashr uchun narx 0 dan katta boʻlishi kerak');
    expect(within(sheet).getByRole('button', { name: /Saqlash/ })).toBeEnabled();

    await user.click(within(sheet).getByRole('button', { name: 'Qoralama' }));
    expect(within(sheet).queryByText('Nashr uchun narx 0 dan katta boʻlishi kerak')).not.toBeInTheDocument();
    const stock = within(sheet).getByRole('spinbutton', { name: 'Qoldiq, dona' });
    await user.clear(stock);
    expect(stock).toHaveAttribute('aria-invalid', 'true');
    expect(stock).toHaveAccessibleDescription('Qoldiqni kiriting');
    await user.type(stock, '4');
    await user.click(within(sheet).getByRole('button', { name: /Saqlash/ }));
    expect(await screen.findByText('«Mahsulot 1» saqlandi')).toBeInTheDocument();
    expect(fake.calls).toContain('PATCH /admin/products/1 {"version":1,"stock":4}');
  });

  it('narx tannarxdan past — avval so‘raladi (narx o‘zgarsa qayta), «Baribir saqlash» bilan saqlanadi', async () => {
    const user = userEvent.setup();
    const { fake } = setup([makeProduct(1, { nameUz: 'Paxta futbolka', price: 239_000, costPrice: 104_000 })]);
    renderApp('/products');
    await user.click(await screen.findByRole('button', { name: /^Tez tahrirlash: Paxta futbolka/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Tez tahrirlash' });
    await waitFor(() => expect(fake.calls).toContain('GET /admin/products/1'));
    const price = within(sheet).getByRole('spinbutton', { name: 'Narx, soʻm' });
    const patches = () => fake.calls.filter((call) => call.startsWith('PATCH'));

    await user.clear(price);
    await user.type(price, '25000');
    await user.click(within(sheet).getByRole('button', { name: 'Saqlash' }));
    const confirm = await within(sheet).findByRole('alert');
    expect(confirm).toHaveTextContent('Narx tannarxdan past');
    expect(confirm).toHaveTextContent(
      `Tannarx ${money('104 000')}, yangi narx ${money('25 000')}. Baribir saqlaysizmi?`,
    );
    expect(patches()).toEqual([]);

    // Narx o'zgardi — tasdiq yangidan
    await user.clear(price);
    await user.type(price, '30000');
    expect(within(sheet).queryByRole('alert')).not.toBeInTheDocument();
    await user.click(within(sheet).getByRole('button', { name: 'Saqlash' }));
    expect(await within(sheet).findByRole('alert')).toHaveTextContent(`yangi narx ${money('30 000')}`);
    expect(patches()).toEqual([]);

    await user.click(within(sheet).getByRole('button', { name: 'Baribir saqlash' }));
    expect(await screen.findByText('«Paxta futbolka» saqlandi. Diqqat: Narx tannarxdan past')).toBeInTheDocument();
    expect(patches()).toEqual(['PATCH /admin/products/1 {"version":1,"price":30000}']);
  });

  it('a2-01: Menejer — tannarx summasi ham, oldindan tannarx bilan solishtirish ham yoʻq (faqat Administratorga)', async () => {
    const user = userEvent.setup();
    // Server tannarxni yuborsa ham (masalan, eski API) — varaqda ko'rinmaydi
    const { fake } = setup([makeProduct(1, { nameUz: 'Paxta futbolka', price: 239_000, costPrice: 104_000 })], MANAGER);
    renderApp('/products');
    await user.click(await screen.findByRole('button', { name: /^Tez tahrirlash: Paxta futbolka/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Tez tahrirlash' });
    await waitFor(() => expect(fake.calls).toContain('GET /admin/products/1'));
    const price = within(sheet).getByRole('spinbutton', { name: 'Narx, soʻm' });

    await user.clear(price);
    await user.type(price, '25000');
    await user.click(within(sheet).getByRole('button', { name: 'Saqlash' }));
    // «Baribir saqlaysizmi?» (tannarx summasi bilan) so'ralmaydi — darhol saqlanadi; serverning summasiz ogohlantirishi
    await waitFor(() =>
      expect(fake.calls.filter((call) => call.startsWith('PATCH'))).toEqual([
        'PATCH /admin/products/1 {"version":1,"price":25000}',
      ]),
    );
    const alert = await within(sheet).findByRole('alert');
    expect(alert).toHaveTextContent('Saqlandi. Diqqat: Narx tannarxdan past');
    expect(sheet).not.toHaveTextContent(/tannarx \d|Tannarx \d|104 000/);
  });

  it('aksiyadagi narx tannarxdan pastga tushsa — saqlanadi, varaq ochiq qolib ogohlantiradi', async () => {
    setReducedMotion(true);
    const user = userEvent.setup();
    const { fake } = setup([
      makeProduct(1, {
        nameUz: 'Kuzgi kurtka',
        price: 239_000,
        salePrice: 191_200,
        costPrice: 180_000,
        activePromotion: { id: 3, nameUz: 'Kuzgi aksiya', endsAt: null, showTimer: false },
      }),
    ]);
    renderApp('/products');
    await user.click(await screen.findByRole('button', { name: /^Tez tahrirlash: Kuzgi kurtka/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Tez tahrirlash' });
    await waitFor(() => expect(fake.calls).toContain('GET /admin/products/1'));
    const price = within(sheet).getByRole('spinbutton', { name: 'Narx, soʻm' });

    // Narxning o'zi tannarxdan yuqori — oldindan so'ralmaydi; aksiyadagi narx (−20%) esa pastga tushadi
    await user.clear(price);
    await user.type(price, '220000');
    await user.click(within(sheet).getByRole('button', { name: 'Saqlash' }));
    const alert = await within(sheet).findByRole('alert');
    expect(alert).toHaveTextContent('Saqlandi. Diqqat: Chegirmali narx tannarxdan past');
    expect(alert).toHaveTextContent(`Saytda ${money('176 000')}, tannarx ${money('180 000')}.`);
    expect(fake.calls.filter((call) => call.startsWith('PATCH'))).toEqual([
      'PATCH /admin/products/1 {"version":1,"price":220000}',
    ]);

    await user.click(within(sheet).getByRole('button', { name: 'Tayyor' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Tez tahrirlash' })).not.toBeInTheDocument());
    expect(fake.calls.filter((call) => call.startsWith('PATCH'))).toHaveLength(1);
  });

  it('saqlangan mahsulot holat chipidan chiqib ketsa — varaq yopilgach fokus ro‘yxatga', async () => {
    setReducedMotion(true);
    const user = userEvent.setup();
    setup([makeProduct(1), makeProduct(2)]);
    renderApp('/products?status=published');
    await user.click(await screen.findByRole('button', { name: /^Tez tahrirlash: Mahsulot 1,/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Tez tahrirlash' });
    await user.click(within(sheet).getByRole('button', { name: 'Yashirilgan' }));
    await user.click(within(sheet).getByRole('button', { name: 'Saqlash' }));
    expect(await screen.findByText('«Mahsulot 1» saqlandi')).toBeInTheDocument();
    await waitCards(1);
    await waitFor(() => expect(document.querySelector('.adm-pl-mlist')).toHaveFocus());
  });

  it('kech kelgan saqlash javobi keyin ochilgan mahsulot varag‘ini yopmaydi', async () => {
    setReducedMotion(true);
    const user = userEvent.setup();
    const { fake } = setup([makeProduct(1, { stock: 10 }), makeProduct(2, { stock: 10 })]);
    renderApp('/products');
    await user.click(await screen.findByRole('button', { name: /^Tez tahrirlash: Mahsulot 1,/ }));
    let sheet = await screen.findByRole('dialog', { name: 'Tez tahrirlash' });
    await waitFor(() => expect(fake.calls).toContain('GET /admin/products/1'));
    await user.click(within(sheet).getByRole('button', { name: 'Qoldiqni koʻpaytirish' }));
    const held = holdNextRequest((url) => url.pathname === '/admin/products/1');
    await user.click(within(sheet).getByRole('button', { name: 'Saqlash' }));
    await waitFor(() => expect(held.isHeld()).toBe(true));

    // Javobni kutmasdan yopib, boshqa mahsulotni ochdi
    await user.click(within(sheet).getByRole('button', { name: 'Yopish, oʻzgarishlarni saqlamasdan' }));
    await user.click(screen.getByRole('button', { name: /^Tez tahrirlash: Mahsulot 2,/ }));
    await waitFor(() => expect(fake.calls).toContain('GET /admin/products/2'));
    sheet = screen.getByRole('dialog', { name: 'Tez tahrirlash' });
    expect(sheet).toHaveTextContent('NF-1002');
    await user.click(within(sheet).getByRole('button', { name: 'Qoldiqni koʻpaytirish' }));

    await act(() => held.release());
    expect(await screen.findByText('«Mahsulot 1» saqlandi')).toBeInTheDocument();
    sheet = screen.getByRole('dialog', { name: 'Tez tahrirlash' });
    expect(sheet).toHaveTextContent('NF-1002');
    expect(within(sheet).getByRole('spinbutton', { name: 'Qoldiq, dona' })).toHaveValue('11');
  });
});
