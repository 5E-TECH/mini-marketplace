import { act, configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetApiStateForTests } from '@/api/client';
import type { ProductFull, ProductInput, ProductPatch } from '@/api/products';
import { installFakeAdLinks, makeAdProduct } from '@/test/fake-ad-links';
import { ADMIN, installFakeApi, MANAGER } from '@/test/fake-api';
import { imageFile, installFakeProductForm, makeFullProduct } from '@/test/fake-product-form';
import { scanQrSvg } from '@/test/qr-scan';
import { renderApp } from '@/test/render-app';
import { setCoarsePointer, setViewportWidth } from '@/test/viewport';

// jsdom'da Ant Design formasi brauzerdan sekin; avtosaqlash serverga 2,5 s dan keyin yoziladi
vi.setConfig({ testTimeout: 30_000 });
configure({ asyncUtilTimeout: 5_000 });

const SITE = 'http://localhost:3000';

function setup(
  products: ProductFull[] = [makeFullProduct(5, { nameUz: 'Paxta futbolka', slug: 'paxta-futbolka' })],
  me = ADMIN,
) {
  const api = installFakeApi({ me });
  const fake = installFakeProductForm(api, products);
  return { api, fake };
}

const textbox = (name: string) => screen.getByRole('textbox', { name });
const waitForm = () => screen.findByRole('textbox', { name: 'Mahsulot nomi' });
const UNSURE_FOUND = 'Mahsulot oldingi urinishda qoʻshilgan';
const UNSURE_FAILED = 'Oldingi urinishni tekshirib boʻlmadi';
/** antd oynasining «X» tugmasi */
const closeButton = (dialog: HTMLElement) => within(dialog).getByRole('button', { name: /^(Close|Yopish)$/ });
/** Oyna yopila boshladi (jsdom'da yopilish animatsiyasi tugamaydi — oyna DOM'da qoladi) */
const expectClosing = (dialog: HTMLElement) =>
  waitFor(() => expect(dialog.closest('.ant-modal')).toHaveClass('ant-zoom-leave'));
/** Shu nomli `count`-oyna (oldingilari yopilish animatsiyasida qolgan) */
const nextDialog = async (name: string, count: number) => {
  await waitFor(() => expect(screen.getAllByRole('dialog', { name })).toHaveLength(count));
  return screen.getAllByRole('dialog', { name }).at(-1)!;
};
const saveButton = () => screen.getByRole('button', { name: /^(loading )?Saqlash$/ });
const fileInput = () => document.querySelector<HTMLInputElement>('.adm-pf-images input[type="file"]')!;
const setValue = (element: HTMLElement, value: string) => fireEvent.change(element, { target: { value } });
const patches = (fake: { bodies: { method: string; body: unknown }[] }) =>
  fake.bodies.filter((item) => item.method === 'PATCH').map((item) => item.body as ProductPatch);
const creates = (fake: { bodies: { method: string; path: string }[] }) =>
  fake.bodies.filter((item) => item.method === 'POST' && item.path === '/admin/products');
const ctrlS = () =>
  act(
    () =>
      void window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 's', code: 'KeyS', ctrlKey: true, cancelable: true }),
      ),
  );
const sleep = (ms: number) => act(() => new Promise((resolve) => setTimeout(resolve, ms)));
/**
 * Bugungi (Toshkent) sanadagi 09:30Z — Toshkentda 14:30. `savedAtLabel` bugungi vaqtga faqat soatni yozadi,
 * boshqa kunga sanani ham qo'shadi: qotirilgan sana ertasiga testni yiqitardi.
 */
const todayAt0930Z = () => `${new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Tashkent' })}T09:30:00.000Z`;

/** Ant Design Select: ochish va variantni tanlash */
async function pick(label: string, option: string) {
  fireEvent.mouseDown(screen.getByRole('combobox', { name: label }));
  const items = await screen.findAllByTitle(option);
  const item = items.find((element) => element.classList.contains('ant-select-item-option'));
  fireEvent.click(item!);
}

function addFiles(files: File[]) {
  fireEvent.change(fileInput(), { target: { files } });
}

beforeEach(() => {
  resetApiStateForTests();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('yangi mahsulot (TC1, TC3)', () => {
  it('toʻldirib nashr: rasmlar tanlangan tartibda, birinchisi asosiy; keyin tahrirlash sahifasi va «Saytda koʻrish»', async () => {
    const user = userEvent.setup();
    const { fake } = setup([]);
    const { location } = renderApp('/products/new');
    await user.type(await waitForm(), 'Paxta futbolka');
    setValue(textbox('Narx, soʻm'), '239 000');
    await pick('Kategoriya', 'Kiyim › Futbolkalar');
    await pick('Holat', 'Nashr etilgan');
    expect(screen.getByRole('button', { name: 'Saytda koʻrish' })).toBeDisabled();

    addFiles([imageFile('orqa.jpg'), imageFile('old.jpg')]);
    await waitFor(() => expect(screen.getByRole('img', { name: '2-rasm' })).toBeInTheDocument());
    expect(screen.getByText('2 / 10')).toBeInTheDocument();
    // Ikkinchisi asosiy bo'ladi (TC3: tartibni almashtirish)
    await user.click(screen.getByRole('button', { name: '2-rasmni asosiy qilish' }));
    expect(screen.getByRole('img', { name: 'Asosiy rasm' })).toHaveAttribute('src', 'https://cdn.test/media/501.jpg');

    await user.click(saveButton());
    await waitFor(() => expect(location()).toMatch(/^\/products\/\d+$/));
    const created = fake.bodies.find((item) => item.method === 'POST')!.body as ProductInput;
    expect(created).toMatchObject({ nameUz: 'Paxta futbolka', price: 239_000, categoryId: 6, status: 'PUBLISHED' });
    expect(created.images!.map((image) => image.mediaId)).toEqual([501, 500]);
    expect(created).not.toHaveProperty('sku');
    expect(await screen.findByText('Nashr etildi — saytda bir daqiqa ichida koʻrinadi')).toBeInTheDocument();

    // Saqlangan mahsulot tahrirlash sahifasida: tartib saqlangan, saytdagi manzil
    expect(await screen.findByRole('heading', { level: 1, name: 'Paxta futbolka' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Asosiy rasm' })).toHaveAttribute('src', 'https://cdn.test/media/501.jpg');
    expect(screen.getByRole('link', { name: 'Saytda koʻrish' })).toHaveAttribute(
      'href',
      `${SITE}/uz/product/paxta-futbolka`,
    );
    expect(localStorage.getItem('nafis-admin:product-draft:new:1')).toBeNull();
  });

  it('qoʻshilayotganda yozilgan matn va tanlangan rasm yoʻqolmaydi: forma oʻsha qoladi, keyingi saqlash — PATCH', async () => {
    const user = userEvent.setup();
    const { fake } = setup([]);
    fake.autoUpload = false;
    let release = () => {};
    fake.writeGate = new Promise((resolve) => {
      release = () => resolve(undefined);
    });
    const { location } = renderApp('/products/new');
    await user.type(await waitForm(), 'Paxta futbolka');
    setValue(textbox('Narx, soʻm'), '239 000');
    const form = document.querySelector('form');
    await user.click(saveButton());
    await waitFor(() => expect(fake.bodies.some((item) => item.method === 'POST')).toBe(true));

    // Sekin internet: so'rov paytida yana yoziladi va rasm tanlanadi
    setValue(textbox('Qisqa tavsif'), 'Har kuni kiyish uchun');
    addFiles([imageFile('yangi.jpg')]);
    await waitFor(() => expect(fake.uploads).toHaveLength(1));
    act(() => release());

    await waitFor(() => expect(location()).toBe('/products/101'));
    expect(await screen.findByRole('heading', { level: 1, name: 'Paxta futbolka' })).toBeInTheDocument();
    expect(document.querySelector('form')).toBe(form);
    expect(fake.calls.some((call) => call.startsWith('GET /admin/products/101'))).toBe(false);
    expect(textbox('Qisqa tavsif')).toHaveValue('Har kuni kiyish uchun');
    expect(screen.getByRole('progressbar', { name: 'yangi.jpg yuklanmoqda' })).toBeInTheDocument();
    // Yozilgani endi shu mahsulot qoralamasida
    await waitFor(() =>
      expect(localStorage.getItem('nafis-admin:product-draft:101:1')).toContain('Har kuni kiyish uchun'),
    );
    expect(localStorage.getItem('nafis-admin:product-draft:new:1')).toBeNull();

    act(() => void fake.uploads[0]!.succeed());
    expect(await screen.findByRole('img', { name: 'Asosiy rasm' })).toBeInTheDocument();
    await user.click(saveButton());
    await waitFor(() =>
      expect(patches(fake)).toEqual([
        {
          version: 1,
          shortDescriptionUz: 'Har kuni kiyish uchun',
          images: [{ mediaId: 500, altUz: null, altRu: null }],
        },
      ]),
    );
    expect(fake.bodies.filter((item) => item.method === 'POST' && item.path === '/admin/products')).toHaveLength(1);
  });
});

describe('xatolar (TC2, C)', () => {
  it('TC2: majburiy maydonsiz nashr — xatolar roʻyxati, birinchisiga oʻtadi, roʻyxatdan boshqasiga', async () => {
    const user = userEvent.setup();
    const { fake } = setup([]);
    renderApp('/products/new');
    await waitForm();
    await pick('Holat', 'Nashr etilgan');
    await user.click(saveButton());

    const summary = (await screen.findByText('Saqlanmadi: 3 ta maydonni toʻgʻrilang')).closest(
      '.ant-alert',
    ) as HTMLElement;
    const items = within(summary)
      .getAllByRole('listitem')
      .map((item) => item.textContent);
    expect(items).toEqual([
      'Mahsulot nomi — Nomini kiriting',
      'Narx — Narxni kiriting',
      'Kategoriya — Nashr uchun kategoriya tanlang',
    ]);
    await waitFor(() => expect(textbox('Mahsulot nomi')).toHaveFocus());
    await user.click(within(summary).getByRole('button', { name: 'Narx' }));
    await waitFor(() => expect(textbox('Narx, soʻm')).toHaveFocus());
    expect(fake.bodies.some((item) => item.method === 'POST')).toBe(false);

    // Tuzatilgan maydon roʻyxatdan chiqadi
    await user.type(textbox('Mahsulot nomi'), 'Kurtka');
    await waitFor(() => expect(screen.getByText('Saqlanmadi: 2 ta maydonni toʻgʻrilang')).toBeInTheDocument());
  });

  it('TC2: roʻyxatdagi ruscha maydon bosilsa — «Русский» tab ochiladi va oʻsha maydonga oʻtadi', async () => {
    const user = userEvent.setup();
    const { fake } = setup();
    renderApp('/products/5');
    await waitForm();
    fake.nextFieldErrors = [{ field: 'seoTitleRu', message: 'Sarlavha juda uzun' }];
    setValue(textbox('Mahsulot nomi'), 'Paxta futbolka 2');
    await user.click(saveButton());
    const summary = (await screen.findByText('Saqlanmadi: 1 ta maydonni toʻgʻrilang')).closest(
      '.ant-alert',
    ) as HTMLElement;
    const ru = screen.getByRole('tab', { name: 'Русский' });
    const seoRu = document.getElementById('product_seoTitleRu')!;
    await waitFor(() => expect(seoRu).toHaveFocus());
    expect(ru).toHaveAttribute('aria-selected', 'true');

    // O'zbekchaga qaytib, ro'yxatdan yana bosiladi
    await user.click(screen.getByRole('tab', { name: 'Oʻzbekcha' }));
    expect(seoRu.closest('[hidden]')).not.toBeNull();
    await user.click(within(summary).getByRole('button', { name: 'SEO sarlavha (ruscha)' }));
    await waitFor(() => expect(ru).toHaveAttribute('aria-selected', 'true'));
    await waitFor(() => expect(seoRu).toHaveFocus());
  });

  it('server xatosi tavsif va rasmlar maydoniga bogʻlanadi (aria-invalid, aria-describedby)', async () => {
    const user = userEvent.setup();
    const { fake } = setup();
    renderApp('/products/5');
    await waitForm();
    fake.nextFieldErrors = [
      { field: 'descriptionUz', message: 'Tavsif juda uzun' },
      { field: 'images.0', message: 'Rasm topilmadi' },
    ];
    setValue(textbox('Mahsulot nomi'), 'Paxta futbolka 2');
    await user.click(saveButton());
    // Tavsif — muharrir (ADM-06), alohida bo'lakda yuklanadi
    const description = await screen.findByRole('textbox', { name: 'Toʻliq tavsif' });
    await waitFor(() => expect(description).toHaveAttribute('aria-invalid', 'true'));
    expect(description).toHaveAccessibleDescription(/Tavsif juda uzun/);
    // Guruh (`role="group"`) aria-invalid'ni qo'llamaydi — xato tavsif orqali o'qiladi
    expect(screen.getByRole('group', { name: 'Rasmlar' })).toHaveAccessibleDescription(/1-rasm: Rasm topilmadi/);
  });

  it('kategoriyalar yuklanmasa — «Topilmadi» emas, xabar va «Qayta urinish»', async () => {
    const user = userEvent.setup();
    const { fake } = setup([]);
    fake.failCategories = 1;
    renderApp('/products/new');
    await waitForm();
    expect(await screen.findByText(/^Kategoriyalar yuklanmadi\./)).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Kategoriya' }));
    expect(await screen.findAllByText('Kategoriyalar yuklanmadi')).not.toHaveLength(0);

    await user.click(screen.getByRole('button', { name: 'Qayta urinish' }));
    await waitFor(() => expect(screen.queryByText(/^Kategoriyalar yuklanmadi\./)).not.toBeInTheDocument());
    await pick('Kategoriya', 'Kiyim › Futbolkalar');
    expect(screen.getByRole('combobox', { name: 'Kategoriya' }).closest('.ant-select')).toHaveTextContent(
      'Kiyim › Futbolkalar',
    );
  });

  it('til tablari: Tab bilan faqat tanlangani, ← → / Home / End bilan almashadi; hamma boʻlimga taʼsiri aytiladi', async () => {
    const user = userEvent.setup();
    setup();
    renderApp('/products/5');
    await waitForm();
    const uz = screen.getByRole('tab', { name: 'Oʻzbekcha' });
    const ru = screen.getByRole('tab', { name: 'Русский' });
    expect(uz).toHaveAttribute('tabindex', '0');
    expect(ru).toHaveAttribute('tabindex', '-1');
    expect(uz).toHaveAccessibleDescription('Til hamma boʻlimda almashadi: tavsif, xususiyatlar, yetkazish va SEO');

    act(() => uz.focus());
    await user.keyboard('{ArrowRight}');
    expect(ru).toHaveAttribute('aria-selected', 'true');
    expect(ru).toHaveFocus();
    expect(ru).toHaveAttribute('tabindex', '0');
    expect(uz).toHaveAttribute('tabindex', '-1');
    await user.keyboard('{Home}');
    expect(uz).toHaveAttribute('aria-selected', 'true');
    expect(uz).toHaveFocus();
    await user.keyboard('{End}');
    expect(ru).toHaveFocus();
    await user.keyboard('{ArrowLeft}');
    expect(uz).toHaveFocus();
  });

  it('C: narxga harf, manfiy, 0 → maydon ostida xabar', async () => {
    setup();
    renderApp('/products/5');
    await waitForm();
    const price = textbox('Narx, soʻm');
    setValue(price, '12a');
    expect(await screen.findByText('Faqat raqam kiriting')).toBeInTheDocument();
    setValue(price, '-500');
    expect(await screen.findByText('Manfiy boʻlmasligi kerak')).toBeInTheDocument();
    setValue(price, '0');
    expect(await screen.findByText('Narx 0 dan katta boʻlishi kerak')).toBeInTheDocument();
  });

  it('C: band artikul — maydon ostida xabar', async () => {
    const user = userEvent.setup();
    setup();
    renderApp('/products/5');
    await waitForm();
    const sku = textbox('Artikul');
    await user.clear(sku);
    await user.type(sku, 'nf-9999');
    expect(sku).toHaveValue('NF-9999');
    await user.click(saveButton());
    expect(await screen.findByText('Bu artikul band')).toBeInTheDocument();
    expect(screen.getByText('Saqlanmadi: 1 ta maydonni toʻgʻrilang')).toBeInTheDocument();
    await waitFor(() => expect(sku).toHaveFocus());
  });
});

describe('matnlar (TC4, TC5)', () => {
  it('TC4: qisqa tavsif 160 belgidan oshmaydi, son koʻrinadi', async () => {
    const user = userEvent.setup();
    setup();
    renderApp('/products/5');
    await waitForm();
    const short = textbox('Qisqa tavsif');
    await user.click(short);
    await user.paste('a'.repeat(170));
    expect(short).toHaveValue('a'.repeat(160));
    expect(screen.getByText('160 / 160')).toBeInTheDocument();
    expect(screen.getByText('Chegara: 160 belgi')).toBeInTheDocument();
  });

  it('TC5: ruscha tabga oʻzbekchadan nusxalash (yozilgan ruscha matn — soʻrab)', async () => {
    const user = userEvent.setup();
    setup([
      makeFullProduct(5, {
        nameUz: 'Paxta futbolka',
        shortDescriptionUz: 'Har kuni kiyish uchun',
        attributes: [{ nameUz: 'Material', nameRu: null, valueUz: '100% paxta', valueRu: null }],
      }),
    ]);
    renderApp('/products/5');
    await waitForm();
    await user.click(screen.getByRole('tab', { name: 'Русский' }));
    await user.type(textbox('Название товара'), 'Футболка');
    await user.click(screen.getByRole('button', { name: 'Oʻzbekchadan nusxalash' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Ruscha matn almashtirilsinmi?');
    await user.click(within(dialog).getByRole('button', { name: 'Almashtirish' }));

    expect(textbox('Название товара')).toHaveValue('Paxta futbolka');
    expect(textbox('Краткое описание')).toHaveValue('Har kuni kiyish uchun');
    expect(textbox('1-xususiyat nomi (ruscha)')).toHaveValue('Material');
    expect(textbox('1-xususiyat qiymati (ruscha)')).toHaveValue('100% paxta');
  });

  it('qidiruv soʻzlari: bitta maydon ikkala tilda, nusxalashga kirmaydi; saqlansa — faqat oʻzi PATCH boʻladi', async () => {
    const user = userEvent.setup();
    const { fake } = setup([makeFullProduct(5, { nameUz: 'Gel', searchKeywords: 'смазка' })]);
    renderApp('/products/5');
    await waitForm();
    const keywords = textbox('Qidiruv soʻzlari');
    expect(keywords).toHaveValue('смазка');
    expect(keywords).toHaveAttribute('placeholder', 'Masalan: смазка, lubrikant, gel');
    expect(keywords).toHaveAttribute('maxlength', '500');

    // Ruscha tabda ham o'sha maydon (yashirin tab bo'lagida emas)
    await user.click(screen.getByRole('tab', { name: 'Русский' }));
    expect(textbox('Qidiruv soʻzlari')).toBe(keywords);
    expect(keywords.closest('[hidden]')).toBeNull();
    setValue(keywords, ' смазка, lubrikant ');
    await user.click(screen.getByRole('button', { name: 'Oʻzbekchadan nusxalash' }));
    expect(textbox('Название товара')).toHaveValue('Gel');
    expect(keywords).toHaveValue(' смазка, lubrikant ');

    await user.click(saveButton());
    await waitFor(() =>
      expect(patches(fake)).toEqual([{ version: 1, nameRu: 'Gel', searchKeywords: 'смазка, lubrikant' }]),
    );
    expect(fake.products[0]).toMatchObject({ searchKeywords: 'смазка, lubrikant', version: 2 });
  });

  it('qidiruv soʻzlari: yangi mahsulotda yuboriladi; server xatosi tabni almashtirmaydi', async () => {
    const user = userEvent.setup();
    const { fake } = setup([]);
    const { location } = renderApp('/products/new');
    await user.type(await waitForm(), 'Atir');
    setValue(textbox('Narx, soʻm'), '150 000');
    await user.click(screen.getByRole('tab', { name: 'Русский' }));
    fake.nextFieldErrors = [{ field: 'searchKeywords', message: 'Koʻpi bilan 500 belgi' }];
    setValue(textbox('Qidiruv soʻzlari'), 'духи, aromat, hid');
    await user.click(saveButton());
    const keywords = textbox('Qidiruv soʻzlari');
    await waitFor(() => expect(keywords).toHaveAttribute('aria-invalid', 'true'));
    expect(screen.getByRole('tab', { name: 'Русский' })).toHaveAttribute('aria-selected', 'true');

    await user.click(saveButton());
    await waitFor(() => expect(location()).toMatch(/^\/products\/\d+$/));
    expect(creates(fake)).toHaveLength(2);
    const created = fake.bodies.filter((item) => item.method === 'POST').at(-1)!.body as ProductInput;
    expect(created).toMatchObject({ nameUz: 'Atir', searchKeywords: 'духи, aromat, hid' });
    expect(fake.products.at(-1)).toMatchObject({ searchKeywords: 'духи, aromat, hid' });
  });
});

describe('narx va aksiya (TC6, TC7, TC10)', () => {
  it('TC6: narx tannarxdan past — ogohlantirish (saqlash mumkin)', async () => {
    const user = userEvent.setup();
    const { fake } = setup([makeFullProduct(5, { costPrice: 120_000 })]);
    renderApp('/products/5');
    await waitForm();
    expect(textbox('Tannarx, soʻm')).toHaveValue('120 000');
    setValue(textbox('Narx, soʻm'), '100000');
    expect(await screen.findByText(/Narx tannarxdan past/)).toHaveTextContent('100 000 soʻm < 120 000 soʻm');
    // Ogohlantirish saqlashni to'smaydi
    await user.click(saveButton());
    await waitFor(() => expect(patches(fake)).toEqual([{ version: 1, price: 100_000 }]));
    expect(fake.products[0]).toMatchObject({ price: 100_000, version: 2 });
  });

  it('menejer: tannarx koʻrinmaydi va yuborilmaydi', async () => {
    const user = userEvent.setup();
    const { fake } = setup([makeFullProduct(5, { costPrice: 120_000 })], MANAGER);
    renderApp('/products/5');
    await waitForm();
    expect(screen.queryByRole('textbox', { name: 'Tannarx, soʻm' })).not.toBeInTheDocument();
    setValue(textbox('Narx, soʻm'), '250000');
    await user.click(saveButton());
    await waitFor(() => expect(patches(fake)).toEqual([{ version: 1, price: 250_000 }]));
  });

  it('TC7, TC10: aksiyadagi mahsulot — saytdagi narx va muddat; ulashish koʻrinishi saytdagi OG bilan bir xil', async () => {
    setup([
      makeFullProduct(5, {
        nameUz: 'Paxta futbolka',
        price: 239_000,
        salePrice: 191_200,
        discountPercent: 20,
        shortDescriptionUz: 'Har kuni kiyish uchun',
        activePromotion: { id: 3, nameUz: 'Kuzgi aksiya', endsAt: '2026-11-30T18:59:00.000Z', showTimer: true },
        images: [
          {
            mediaId: 9,
            position: 0,
            url: 'https://cdn.test/media/9.jpg',
            thumbnailUrl: null,
            width: 800,
            height: 800,
            status: 'READY',
            altUz: null,
            altRu: null,
          },
        ],
      }),
    ]);
    renderApp('/products/5');
    await waitForm();
    const promo = document.querySelector<HTMLElement>('.adm-pf-promo')!;
    expect(promo).toHaveTextContent('Kuzgi aksiya · −20%');
    expect(promo).toHaveTextContent('Faol');
    expect(promo).toHaveTextContent('30-noyabr, 23:59 gacha · saytdagi narx 191 200 soʻm');
    expect(within(promo).getByRole('link', { name: 'Aksiyalar boʻlimida tahrirlash' })).toHaveAttribute(
      'href',
      '/promotions/3',
    );

    const share = screen.getByRole('figure', { name: 'Ulashishdagi koʻrinish' });
    expect(share).toHaveTextContent('Paxta futbolka — 191 200 soʻm');
    expect(share).toHaveTextContent('Har kuni kiyish uchun');
    expect(share.querySelector('img')).toHaveAttribute('src', 'https://cdn.test/media/9.jpg');
    expect(screen.getByText(/Qidiruvdagi sarlavha/)).toHaveTextContent('Paxta futbolka — Tarvuz market');
  });
});

describe('aksiya oʻzgarsa (TC7)', () => {
  it('aksiya tugasa (versiya oʻzgarmaydi) — ochiq formada ham saytdagi narx yangilanadi', async () => {
    const { fake } = setup([
      makeFullProduct(5, {
        salePrice: 191_200,
        activePromotion: { id: 3, nameUz: 'Kuzgi aksiya', endsAt: '2026-11-30T18:59:00.000Z', showTimer: true },
      }),
    ]);
    renderApp('/products/5');
    await waitForm();
    expect(screen.getByText('Kuzgi aksiya · −20%')).toBeInTheDocument();

    // Aksiya dvigateli narxni versiyasiz qaytaradi
    Object.assign(fake.products[0]!, {
      salePrice: null,
      effectivePrice: 239_000,
      discountPercent: null,
      activePromotion: null,
    });
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    await waitFor(() => expect(screen.queryByText('Kuzgi aksiya · −20%')).not.toBeInTheDocument());
    expect(textbox('Mahsulot nomi')).toHaveValue('Mahsulot 5');
  });
});

describe('reklama havolasi (TC8; ADM-12 bilan bir xil tanlov)', () => {
  /** Faqat `/admin/ad-links` (tayyorlik uchun — shu mahsulot) */
  const withAdLinks = (api: ReturnType<typeof setup>['api']) =>
    installFakeAdLinks(
      api,
      { products: [makeAdProduct(5, { nameUz: 'Paxta futbolka', slug: 'paxta-futbolka' })] },
      { pages: false },
    );

  it('«Buyurtma sahifasi» ↔ «Mahsulot sahifasi» — havola oʻzgaradi, nusxalanadi (va roʻyxatga saqlanadi), QR-kod', async () => {
    const user = userEvent.setup();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const { api } = setup();
    const links = withAdLinks(api);
    renderApp('/products/5');
    await waitForm();
    const output = document.querySelector('.adm-pf-adlink__url')!;
    expect(output).toHaveTextContent('Kampaniya nomini yozing');
    await user.type(screen.getByRole('textbox', { name: 'Kampaniya' }), 'Kuzgi aksiya');
    expect(screen.getByText('Havolada: kuzgi_aksiya')).toBeInTheDocument();
    const order = `${SITE}/uz/order/paxta-futbolka?utm_source=instagram&utm_medium=paid_social&utm_campaign=kuzgi_aksiya&utm_content={{ad.name}}`;
    expect(output).toHaveTextContent(order);

    await user.click(screen.getByRole('button', { name: 'Mahsulot sahifasi' }));
    expect(screen.getByRole('button', { name: 'Mahsulot sahifasi' })).toHaveAttribute('aria-pressed', 'true');
    const product = order.replace('/uz/order/', '/uz/product/');
    expect(output).toHaveTextContent(product);

    // Tez ikki bosish — ro'yxatga bitta so'rov
    fireEvent.click(screen.getByRole('button', { name: 'Nusxalash' }));
    // Saqlanayotganda tugma band (spinner) — ikkinchi bosish o'tmaydi
    fireEvent.click(screen.getByRole('button', { name: /^(loading )?Nusxalash$/ }));
    expect(await screen.findByText('Havola nusxalandi va roʻyxatga saqlandi')).toBeInTheDocument();
    expect(await navigator.clipboard.readText()).toBe(product);
    expect(links.bodies.filter((item) => item.method === 'POST' && item.path === '/admin/ad-links')).toHaveLength(1);
    // «Reklama havolalari» ro'yxatida — xuddi shu havola (server yasagani ekrandagi bilan bir xil)
    expect(links.links.map((link) => link.url)).toEqual([product]);
    expect(links.bodies.at(-1)?.body).toEqual({
      target: { type: 'PRODUCT_PAGE', productId: 5 },
      source: 'instagram',
      campaign: 'Kuzgi aksiya',
      adName: true,
      locale: 'uz',
    });
    expect(screen.getByRole('link', { name: 'Reklamaga tayyorlik va natijalar' })).toHaveAttribute(
      'href',
      '/ad-links?product=5&landing=product&source=instagram&campaign=Kuzgi+aksiya',
    );

    await user.click(screen.getByRole('button', { name: 'QR-kod' }));
    const dialog = await screen.findByRole('dialog');
    const image = within(dialog).getByRole('img', { name: `QR-kod: ${product}` });
    expect(scanQrSvg(image as unknown as SVGSVGElement)).toBe(product);
    expect(within(dialog).getByRole('link', { name: 'SVG yuklab olish' })).toHaveAttribute(
      'download',
      'qr-paxta-futbolka-instagram.svg',
    );
  });

  it('eʼlon nomi: oʻchirilsa — utm_content yoʻq; Telegram — social, belgi oʻchiq', async () => {
    const user = userEvent.setup();
    const { api } = setup();
    withAdLinks(api);
    renderApp('/products/5');
    await waitForm();
    const output = document.querySelector('.adm-pf-adlink__url')!;
    await user.type(screen.getByRole('textbox', { name: 'Kampaniya' }), 'kuzgi');
    const checkbox = screen.getByRole('checkbox', { name: /Eʼlon nomini avtomatik qoʻshish/ });
    expect(output.textContent).toMatch(/&utm_content=\{\{ad\.name\}\}$/);
    await user.click(checkbox);
    expect(output.textContent).toBe(
      `${SITE}/uz/order/paxta-futbolka?utm_source=instagram&utm_medium=paid_social&utm_campaign=kuzgi`,
    );
    await user.click(checkbox);
    // Select «Manba» yorlig'i ichida — nomi tanlangan qiymat bilan («Manba Instagram»)
    fireEvent.mouseDown(screen.getByRole('combobox', { name: /^Manba/ }));
    const telegram = (await screen.findAllByTitle('Telegram')).find((item) =>
      item.classList.contains('ant-select-item-option'),
    );
    fireEvent.click(telegram!);
    expect(output.textContent).toBe(
      `${SITE}/uz/order/paxta-futbolka?utm_source=telegram&utm_medium=social&utm_campaign=kuzgi`,
    );
    expect(checkbox).toBeDisabled();
    expect(checkbox).not.toBeChecked();
  });

  it('menejer — faqat nusxalash (roʻyxat Administratorniki), saqlash soʻrovi yoʻq', async () => {
    const user = userEvent.setup();
    const { api } = setup(undefined, MANAGER);
    const links = withAdLinks(api);
    renderApp('/products/5');
    await waitForm();
    await user.type(screen.getByRole('textbox', { name: 'Kampaniya' }), 'kuzgi');
    await user.click(screen.getByRole('button', { name: 'Nusxalash' }));
    expect(await screen.findByText('Havola nusxalandi')).toBeInTheDocument();
    expect(links.bodies).toEqual([]);
    expect(screen.queryByRole('link', { name: 'Reklamaga tayyorlik va natijalar' })).not.toBeInTheDocument();
  });

  it('roʻyxatga saqlanmasa — havola baribir nusxalangan, ogohlantirish', async () => {
    const user = userEvent.setup();
    const { api } = setup();
    const links = withAdLinks(api);
    links.fail = { path: 'create', status: 500, message: 'Server xatosi' };
    renderApp('/products/5');
    await waitForm();
    await user.type(screen.getByRole('textbox', { name: 'Kampaniya' }), 'kuzgi');
    await user.click(screen.getByRole('button', { name: 'Nusxalash' }));
    expect(await screen.findByText('Havola nusxalandi, lekin roʻyxatga saqlanmadi: Server xatosi')).toBeInTheDocument();
    expect(await navigator.clipboard.readText()).toContain('utm_campaign=kuzgi');
  });
});

describe('qoralama (TC9, C: internet uzilsa)', () => {
  it('TC9: mavjud mahsulot — serverga avtosaqlanadi; qayta ochilganda tiklanadi', async () => {
    const user = userEvent.setup();
    const { fake } = setup();
    const first = renderApp('/products/5');
    await user.type(await waitForm(), ' oq');
    await waitFor(() => expect(screen.getByText(/^Avtosaqlandi · \d\d:\d\d$/)).toBeInTheDocument(), {
      timeout: 6000,
    });
    const draft = fake.bodies.find((item) => item.method === 'PUT')!.body as { data: Record<string, unknown> };
    expect(draft.data).toMatchObject({
      nameUz: 'Paxta futbolka oq',
      _draft: { v: 1, meta: { adminId: 1, version: 1 } },
    });
    // Saytdagi mahsulot o'zgarmagan
    expect(fake.products[0]!.nameUz).toBe('Paxta futbolka');

    first.unmount();
    localStorage.clear(); // brauzer xotirasi tozalangan bo'lsa ham — serverdagisi
    renderApp('/products/5');
    expect(await waitForm()).toHaveValue('Paxta futbolka oq');
    expect(screen.getByText(/^Saqlanmagan qoralama tiklandi/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Qoralamani bekor qilish' }));
    expect(textbox('Mahsulot nomi')).toHaveValue('Paxta futbolka');
  });

  it('TC9: yangi mahsulot — shu qurilmada saqlanadi va tiklanadi', async () => {
    const user = userEvent.setup();
    setup([]);
    const first = renderApp('/products/new');
    await user.type(await waitForm(), 'Kuzgi kurtka');
    await waitFor(() => expect(localStorage.getItem('nafis-admin:product-draft:new:1')).toContain('Kuzgi kurtka'));
    first.unmount();
    renderApp('/products/new');
    expect(await waitForm()).toHaveValue('Kuzgi kurtka');
    expect(screen.getByText(/^Saqlanmagan qoralama tiklandi/)).toBeInTheDocument();
  });

  it('C: internet uzilsa — saqlanmadi deb aytadi, yozilgani shu qurilmada qoladi', async () => {
    const user = userEvent.setup();
    const { fake } = setup();
    renderApp('/products/5');
    await user.type(await waitForm(), ' 2');
    fake.offline = true;
    await user.click(saveButton());
    expect(await screen.findByText('Internet yoʻq — saqlanmadi')).toBeInTheDocument();
    expect(localStorage.getItem('nafis-admin:product-draft:5:1')).toContain('Paxta futbolka 2');
    expect(textbox('Mahsulot nomi')).toHaveValue('Paxta futbolka 2');

    fake.offline = false;
    await user.click(saveButton());
    await waitFor(() => expect(patches(fake)).toEqual([{ version: 1, nameUz: 'Paxta futbolka 2' }]));
    expect(await screen.findByText('Saqlandi — saytda bir daqiqa ichida yangilanadi')).toBeInTheDocument();
    expect(localStorage.getItem('nafis-admin:product-draft:5:1')).toBeNull();
  });

  it('oʻzgarish qaytarilsa — qoralamalar oʻchadi, keyin ochilganda eski oʻzgarish tiklanmaydi', async () => {
    const user = userEvent.setup();
    const { fake } = setup();
    const first = renderApp('/products/5');
    const name = await waitForm();
    await user.type(name, ' oq');
    await waitFor(() => expect(screen.getByText(/^Avtosaqlandi · \d\d:\d\d$/)).toBeInTheDocument(), {
      timeout: 6000,
    });
    expect(localStorage.getItem('nafis-admin:product-draft:5:1')).toContain('Paxta futbolka oq');

    await user.type(name, '{Backspace}{Backspace}{Backspace}');
    expect(name).toHaveValue('Paxta futbolka');
    await waitFor(() => expect(localStorage.getItem('nafis-admin:product-draft:5:1')).toBeNull());
    await waitFor(() => expect(fake.products[0]!.draft).toEqual({}));

    first.unmount();
    renderApp('/products/5');
    expect(await waitForm()).toHaveValue('Paxta futbolka');
    expect(screen.queryByText(/^Saqlanmagan qoralama tiklandi/)).not.toBeInTheDocument();
  });

  it('Ctrl+S ruscha (kirill) tartibda ham saqlaydi', async () => {
    const { fake } = setup();
    renderApp('/products/5');
    setValue(await waitForm(), 'Paxta futbolka 3');
    const event = new KeyboardEvent('keydown', { key: 'ы', code: 'KeyS', ctrlKey: true, cancelable: true });
    act(() => void window.dispatchEvent(event));
    expect(event.defaultPrevented).toBe(true);
    await waitFor(() => expect(patches(fake)).toEqual([{ version: 1, nameUz: 'Paxta futbolka 3' }]));
  });

  it('keydown `key` siz (brauzer avtotoʻldirishi) — xato tashlamaydi', async () => {
    setup();
    renderApp('/products/5');
    await waitForm();
    const thrown: unknown[] = [];
    const onError = (event: ErrorEvent) => {
      thrown.push(event.error);
      event.preventDefault();
    };
    window.addEventListener('error', onError);
    act(() => void window.dispatchEvent(new Event('keydown')));
    window.removeEventListener('error', onError);
    expect(thrown).toEqual([]);
  });

  it('C: internet yoʻq va shu qurilmaga ham yozib boʻlmadi — «saqlandi» deyilmaydi, sahifani yopmaslik aytiladi', async () => {
    const user = userEvent.setup();
    const { fake } = setup();
    renderApp('/products/5');
    await user.type(await waitForm(), ' 2');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Joy tugadi', 'QuotaExceededError');
    });
    fake.offline = true;
    await user.click(saveButton());
    expect(await screen.findByText('Internet yoʻq — saqlanmadi')).toBeInTheDocument();
    expect(
      screen.getByText(/^Shu qurilmada ham saqlab boʻlmadi \(brauzer xotirasi toʻla yoki yopiq\) — sahifani yopmang/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Yozganlaringiz shu qurilmada saqlandi/)).not.toBeInTheDocument();
  });

  it('C: avtosaqlashda internet yoʻq va shu qurilmaga ham yozib boʻlmadi — holatda «saqlandi» deyilmaydi', async () => {
    const user = userEvent.setup();
    const { fake } = setup();
    renderApp('/products/5');
    const name = await waitForm();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Joy tugadi', 'QuotaExceededError');
    });
    fake.offline = true;
    await user.type(name, ' 2');
    // Serverga avtosaqlash 2,5 s dan keyin
    expect(
      await screen.findByText('Internet yoʻq va shu qurilmada ham saqlab boʻlmadi — sahifani yopmang', undefined, {
        timeout: 6000,
      }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/shu qurilmada saqlandi/)).not.toBeInTheDocument();
  });
});

describe('ikki admin (C)', () => {
  it('boshqa admin orada saqlagan — oʻzgarishlar birlashtiriladi, ogohlantiriladi, qayta saqlanadi', async () => {
    const user = userEvent.setup();
    const { fake } = setup([makeFullProduct(5, { stock: 12 })]);
    renderApp('/products/5');
    await waitForm();
    setValue(textbox('Narx, soʻm'), '199000');
    // Boshqa admin qoldiqni o'zgartirib saqladi
    Object.assign(fake.products[0]!, { stock: 3, version: 2, updatedAt: todayAt0930Z() });
    await user.click(saveButton());

    expect(await screen.findByText('Mahsulot 14:30 da boshqa joyda saqlangan')).toBeInTheDocument();
    expect(textbox('Narx, soʻm')).toHaveValue('199 000');
    expect(textbox('Qoldiq, dona')).toHaveValue('3');
    await user.click(saveButton());
    await waitFor(() => expect(patches(fake).at(-1)).toEqual({ version: 2, price: 199_000 }));
    expect(fake.products[0]).toMatchObject({ price: 199_000, stock: 3, version: 3 });
  });

  it('forma «toza» (faqat bo‘shliq va bo‘sh qator) — boshqa adminning o‘zgarishi olinadi, keyingi saqlash uni qaytarmaydi', async () => {
    const user = userEvent.setup();
    const material = { nameUz: 'Material', nameRu: null, valueUz: 'Paxta', valueRu: null };
    const { fake } = setup([makeFullProduct(5, { nameUz: 'Paxta futbolka', attributes: [material] })]);
    renderApp('/products/5');
    await user.type(await waitForm(), ' ');
    await user.click(screen.getByRole('button', { name: 'Qator qoʻshish' }));
    expect(screen.getAllByRole('textbox', { name: /^\d-xususiyat nomi$/ })).toHaveLength(2);

    // Boshqa admin nomini va xususiyatini o'zgartirib saqladi; fon yangilanishi (oynaga qaytish)
    Object.assign(fake.products[0]!, {
      nameUz: 'Oq futbolka',
      attributes: [{ ...material, valueUz: 'Zigʻir' }],
      version: 2,
      updatedAt: todayAt0930Z(),
    });
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    await waitFor(() => expect(textbox('Mahsulot nomi')).toHaveValue('Oq futbolka'));
    expect(textbox('1-xususiyat qiymati')).toHaveValue('Zigʻir');

    setValue(textbox('Narx, soʻm'), '199000');
    await user.click(saveButton());
    await waitFor(() => expect(patches(fake)).toEqual([{ version: 2, price: 199_000 }]));
    expect(fake.products[0]).toMatchObject({ nameUz: 'Oq futbolka', price: 199_000 });
  });

  it('serverdagi qoralama boshqa adminniki — avtosaqlash uning ustidan yozmaydi, shu qurilmada saqlaydi', async () => {
    const user = userEvent.setup();
    // Bir soat oldingi qoralama: «hozir tahrirlayapti» emas, lekin serverdagi yagona joy unikidir
    const savedAt = new Date(Date.now() - 60 * 60_000).toISOString();
    const theirs = {
      nameUz: 'Boshqa nom',
      _draft: { v: 1, base: null, meta: { adminId: 2, adminName: 'Aziz Karimov', version: 1, savedAt } },
    };
    const { fake } = setup([makeFullProduct(5, { draft: theirs })]);
    renderApp('/products/5');
    await user.type(await waitForm(), ' 2');
    expect(await screen.findByText(/^Shu qurilmada saqlandi · \d\d:\d\d$/)).toBeInTheDocument();
    // Serverga avtosaqlash 2,5 s dan keyin bo'lardi
    await sleep(3200);
    expect(fake.bodies.filter((item) => item.method === 'PUT')).toEqual([]);
    expect(fake.products[0]!.draft).toEqual(theirs);
    expect(localStorage.getItem('nafis-admin:product-draft:5:1')).toContain('Mahsulot 5 2');
  });

  it('boshqa admin hozir tahrirlayapti — ogohlantirish', async () => {
    const savedAt = new Date(Date.now() - 5 * 60_000).toISOString();
    setup([
      makeFullProduct(5, {
        draft: {
          nameUz: 'Boshqa nom',
          _draft: { v: 1, base: null, meta: { adminId: 2, adminName: 'Aziz Karimov', version: 1, savedAt } },
        },
      }),
    ]);
    renderApp('/products/5');
    await waitForm();
    expect(screen.getByText('Aziz Karimov ham bu mahsulotni tahrirlayapti')).toBeInTheDocument();
    // Uning qoralamasi bu formaga tushmaydi
    expect(textbox('Mahsulot nomi')).toHaveValue('Mahsulot 5');
  });
});

describe('saqlash: chekka holatlar', () => {
  it('«Ularsiz saqlash» oynasi ochiq turganda Ctrl+S — ikkinchi oyna ochilmaydi, mahsulot bir marta qoʻshiladi', async () => {
    const user = userEvent.setup();
    const { fake } = setup([]);
    fake.autoUpload = false;
    const { location } = renderApp('/products/new');
    await user.type(await waitForm(), 'Paxta futbolka');
    setValue(textbox('Narx, soʻm'), '239 000');
    addFiles([imageFile('a.jpg')]);
    await waitFor(() => expect(fake.uploads).toHaveLength(1));
    act(() => fake.uploads[0]!.networkError());
    await screen.findByRole('button', { name: 'a.jpg — qayta urinish' });

    await user.click(saveButton());
    const dialog = await screen.findByRole('dialog', { name: 'Baʼzi rasmlar yuklanmadi' });
    ctrlS();
    await sleep(300);
    expect(screen.getAllByRole('dialog', { name: 'Baʼzi rasmlar yuklanmadi' })).toHaveLength(1);
    await user.click(within(dialog).getByRole('button', { name: 'Ularsiz saqlash' }));
    await waitFor(() => expect(location()).toBe('/products/101'));
    await sleep(300);
    expect(creates(fake)).toHaveLength(1);
  });

  it('qoʻshish paytida boshqa sahifaga oʻtilsa — kech kelgan javob formaga qaytarib olib kelmaydi', async () => {
    const user = userEvent.setup();
    const { fake } = setup([]);
    let release = () => {};
    fake.writeGate = new Promise((resolve) => {
      release = () => resolve(undefined);
    });
    const { location } = renderApp('/products/new');
    await user.type(await waitForm(), 'Paxta futbolka');
    setValue(textbox('Narx, soʻm'), '239 000');
    await user.click(saveButton());
    await waitFor(() => expect(creates(fake)).toHaveLength(1));

    const crumbs = screen.getByRole('navigation', { name: 'Joylashuv' });
    await user.click(within(crumbs).getByRole('link', { name: 'Mahsulotlar' }));
    const leave = await screen.findByRole('dialog', { name: 'Saqlanmagan oʻzgarishlar bor' });
    await user.click(within(leave).getByRole('button', { name: 'Chiqish' }));
    await waitFor(() => expect(location()).toBe('/products'));
    // Forma sahifadan chiqib bo'lgach javob keladi
    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Mahsulot nomi' })).not.toBeInTheDocument());

    act(() => release());
    expect(await screen.findByText('«Paxta futbolka» qoʻshildi')).toBeInTheDocument();
    await sleep(300);
    expect(location()).toBe('/products');
    expect(localStorage.getItem('nafis-admin:product-draft:new:1')).toBeNull();
  });

  it('server javob bermadi (504) — qayta saqlashda avval tekshiriladi, mahsulot ikki marta qoʻshilmaydi', async () => {
    const user = userEvent.setup();
    const { fake } = setup([]);
    fake.lostResponses = 1;
    const { location } = renderApp('/products/new');
    await user.type(await waitForm(), 'Paxta futbolka');
    setValue(textbox('Narx, soʻm'), '239 000');
    await user.click(saveButton());
    expect(await screen.findByText('Server javob bermadi — saqlangani nomaʼlum')).toBeInTheDocument();
    expect(
      screen.getByText(/«Saqlash» ni qayta bossangiz, avval tekshiriladi — ikki marta qoʻshilmaydi/),
    ).toBeInTheDocument();
    expect(fake.products).toHaveLength(1);

    // Qayta saqlashdan oldin nom ham o'zgardi — tekshiruv yuborilgan nom bilan qidiradi
    setValue(textbox('Mahsulot nomi'), 'Paxta futbolka L');
    setValue(textbox('Qisqa tavsif'), 'Har kuni kiyish uchun');
    await user.click(saveButton());
    const found = await screen.findByRole('dialog', { name: 'Mahsulot oldingi urinishda qoʻshilgan' });
    expect(found).toHaveTextContent('«Paxta futbolka»');
    // Esc — hech narsa: yangi mahsulot qo'shilmaydi, ogohlantirish joyida, keyingi «Saqlash» yana so'raydi
    await user.keyboard('{Escape}');
    await expectClosing(found);
    await sleep(300);
    expect(creates(fake)).toHaveLength(1);
    expect(patches(fake)).toEqual([]);
    expect(screen.getByText('Server javob bermadi — saqlangani nomaʼlum')).toBeInTheDocument();

    await user.click(saveButton());
    const again = await nextDialog(UNSURE_FOUND, 2);
    await user.click(within(again).getByRole('button', { name: 'Shunga saqlash' }));
    await waitFor(() => expect(location()).toBe('/products/101'));
    expect(creates(fake)).toHaveLength(1);
    expect(patches(fake)).toEqual([
      { version: 1, nameUz: 'Paxta futbolka L', shortDescriptionUz: 'Har kuni kiyish uchun' },
    ]);
    expect(fake.products).toHaveLength(1);
  });
});

describe('javobsiz qoʻshishdan keyin (C)', () => {
  /** Yangi mahsulot: birinchi «Saqlash» serverda bajariladi, javobi 504 bilan yo'qoladi */
  const createLost = async (name: string) => {
    const user = userEvent.setup();
    const ctx = setup([]);
    ctx.fake.lostResponses = 1;
    const app = renderApp('/products/new');
    setValue(await waitForm(), name);
    setValue(textbox('Narx, soʻm'), '239 000');
    await user.click(saveButton());
    expect(await screen.findByText('Server javob bermadi — saqlangani nomaʼlum')).toBeInTheDocument();
    return { user, fake: ctx.fake, location: app.location };
  };

  it('«Yangisini qoʻshish» aniq bosilsa — ikkinchi mahsulot qoʻshiladi', async () => {
    const { user, fake, location } = await createLost('Paxta futbolka');
    await user.click(saveButton());
    const found = await screen.findByRole('dialog', { name: UNSURE_FOUND });
    await user.click(within(found).getByRole('button', { name: 'Yangisini qoʻshish' }));
    await waitFor(() => expect(location()).toBe('/products/102'));
    expect(creates(fake)).toHaveLength(2);
  });

  it('nomi 100 belgidan uzun — tekshiruv APIning `q` chegarasiga sigʻadi, topilgan mahsulotga saqlanadi', async () => {
    const name = `Paxta futbolka ${'oq '.repeat(40)}L`;
    expect(name.length).toBeGreaterThan(100);
    const { user, fake, location } = await createLost(name);
    await user.click(saveButton());
    const found = await screen.findByRole('dialog', { name: UNSURE_FOUND });
    await user.click(within(found).getByRole('button', { name: 'Shunga saqlash' }));
    await waitFor(() => expect(location()).toBe('/products/101'));
    expect(creates(fake)).toHaveLength(1);
  });

  it('tekshirib boʻlmasa — saqlash toʻsilmaydi: xabar va tanlov; yopilsa — hech narsa, «Baribir qoʻshish» — qoʻshadi', async () => {
    const { user, fake, location } = await createLost('Paxta futbolka');
    fake.failList = 1;
    await user.click(saveButton());
    // «X» (Esc bilan bir xil `onCancel`) — hech narsa yuborilmaydi
    const first = await screen.findByRole('dialog', { name: UNSURE_FAILED });
    await user.click(closeButton(first));
    await expectClosing(first);
    await sleep(300);
    expect(creates(fake)).toHaveLength(1);

    fake.failList = 1;
    await user.click(saveButton());
    const failed = await nextDialog(UNSURE_FAILED, 2);
    await user.click(within(failed).getByRole('button', { name: 'Baribir qoʻshish' }));
    await waitFor(() => expect(location()).toBe('/products/102'));
    expect(creates(fake)).toHaveLength(2);
  });
});

describe('rasm yuklash (TC3, C)', () => {
  it('yuklanayotganda saqlash — kutadi, tugagach oʻzi saqlaydi', async () => {
    const user = userEvent.setup();
    const { fake } = setup();
    fake.autoUpload = false;
    renderApp('/products/5');
    await waitForm();
    addFiles([imageFile('yangi.jpg')]);
    await waitFor(() => expect(fake.uploads).toHaveLength(1));
    act(() => fake.uploads[0]!.progress(0.5));
    expect(screen.getByRole('progressbar', { name: 'yangi.jpg yuklanmoqda' })).toHaveAttribute('aria-valuenow', '50');

    await user.click(saveButton());
    expect(await screen.findByText('Rasmlar yuklanmoqda — tugashi bilan saqlanadi')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Rasmlar yuklanmoqda…/ })).toBeInTheDocument();
    expect(patches(fake)).toEqual([]);

    act(() => void fake.uploads[0]!.succeed());
    await waitFor(() =>
      expect(patches(fake)).toEqual([{ version: 1, images: [{ mediaId: 500, altUz: null, altRu: null }] }]),
    );
  });

  it('har fayl alohida xato: turi, hajmi, tarmoq — «Qayta urinish»; 10 tadan ortigʻi qoʻshilmaydi', async () => {
    const user = userEvent.setup();
    const { fake } = setup();
    fake.autoUpload = false;
    renderApp('/products/5');
    await waitForm();
    const big = imageFile('katta.jpg');
    Object.defineProperty(big, 'size', { value: 16 * 1024 * 1024 });
    addFiles([imageFile('hujjat.pdf', 'application/pdf'), big, imageFile('yaxshi.jpg')]);

    const problems = await screen.findAllByRole('alert');
    expect(problems.find((item) => item.textContent?.includes('hujjat.pdf'))).toHaveTextContent(
      /JPG, PNG, WebP, AVIF yoki SVG/,
    );
    expect(problems.find((item) => item.textContent?.includes('katta.jpg'))).toHaveTextContent(
      'Fayl juda katta (16 MB). Koʻpi bilan 15 MB',
    );
    await waitFor(() => expect(fake.uploads).toHaveLength(1));
    act(() => fake.uploads[0]!.networkError());
    const failed = (await screen.findByText('yaxshi.jpg', { selector: '.adm-pf-tile__problem *' })).closest(
      '.adm-pf-tile__problem',
    ) as HTMLElement;
    await user.click(within(failed).getByRole('button', { name: 'yaxshi.jpg — qayta urinish' }));
    await waitFor(() => expect(fake.uploads).toHaveLength(2));
    act(() => void fake.uploads[1]!.succeed());
    expect(await screen.findByRole('img', { name: 'Asosiy rasm' })).toHaveAttribute(
      'src',
      'https://cdn.test/media/500.jpg',
    );

    // 1 + 11 ta: 9 tasi qo'shiladi
    fake.autoUpload = true;
    addFiles(Array.from({ length: 11 }, (_, index) => imageFile(`r${index}.jpg`)));
    expect(await screen.findByText('Koʻpi bilan 10 ta rasm. 9 tasi qoʻshildi, 2 tasi qoʻshilmadi')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('10 / 10')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'Rasm qoʻshish' })).not.toBeInTheDocument();
  });
});

describe('tartib (TC3)', () => {
  it('rasmni sudrab yoki Alt + ← bilan koʻchirish — saqlanganda shu tartib, birinchisi asosiy', async () => {
    const user = userEvent.setup();
    const { fake } = setup();
    renderApp('/products/5');
    await waitForm();
    addFiles([imageFile('a.jpg'), imageFile('b.jpg'), imageFile('c.jpg')]);
    await waitFor(() => expect(screen.getByRole('img', { name: '3-rasm' })).toBeInTheDocument());

    // 3-rasmni 1-rasm ustiga sudrash
    const data = new Map<string, string>();
    const dataTransfer = {
      get types() {
        return [...data.keys()];
      },
      setData: (type: string, value: string) => void data.set(type, value),
      getData: (type: string) => data.get(type) ?? '',
      effectAllowed: 'none',
      dropEffect: 'none',
      files: [],
    };
    const tile = (name: string) => screen.getByRole('img', { name }).closest('.adm-pf-tile')!;
    fireEvent.dragStart(tile('3-rasm'), { dataTransfer });
    fireEvent.dragOver(tile('Asosiy rasm'), { dataTransfer });
    fireEvent.drop(tile('Asosiy rasm'), { dataTransfer });
    expect(screen.getByRole('img', { name: 'Asosiy rasm' })).toHaveAttribute('src', 'https://cdn.test/media/502.jpg');

    // Klaviatura: 3-rasm (endi 501) chapga
    const left = screen.getByRole('button', { name: '3-rasmni chapga surish' });
    left.focus();
    await user.keyboard('{Alt>}{ArrowLeft}{/Alt}');
    expect(screen.getByRole('img', { name: '2-rasm' })).toHaveAttribute('src', 'https://cdn.test/media/501.jpg');
    // Fokus ko'chirilgan rasmning o'sha tugmasida qoladi (yana bosilsa — yana chapga)
    await waitFor(() => expect(screen.getByRole('button', { name: '2-rasmni chapga surish' })).toHaveFocus());
    // «Asosiy qilish» (klaviatura): bosilgan tugma yo'qoladi, «chapga» o'chadi — fokus shu rasmning boshqa tugmasiga
    screen.getByRole('button', { name: '3-rasmni asosiy qilish' }).focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('img', { name: 'Asosiy rasm' })).toHaveAttribute('src', 'https://cdn.test/media/500.jpg');
    await waitFor(() => expect(screen.getByRole('button', { name: '1-rasmni oʻngga surish' })).toHaveFocus());

    await user.click(saveButton());
    await waitFor(() => expect(patches(fake)).toHaveLength(1));
    expect(patches(fake)[0]!.images!.map((image) => image.mediaId)).toEqual([500, 502, 501]);
  });
});

describe('rasmlar: sudrab yuklash va fokus (TC3, a11y)', () => {
  it('TC3: fayllarni rasmlar maydoniga sudrab tashlash — tanlangan tartibda yuklanadi, birinchisi asosiy', async () => {
    const { fake } = setup();
    renderApp('/products/5');
    await waitForm();
    const zone = screen.getByRole('group', { name: 'Rasmlar' });
    const files = [imageFile('a.jpg'), imageFile('b.jpg'), imageFile('c.jpg')];
    const dataTransfer = { types: ['Files'], files, dropEffect: 'none', effectAllowed: 'all', getData: () => '' };
    fireEvent.dragOver(zone, { dataTransfer });
    expect(zone).toHaveClass('adm-pf-images--over');
    expect(dataTransfer.dropEffect).toBe('copy');
    fireEvent.drop(zone, { dataTransfer });
    expect(zone).not.toHaveClass('adm-pf-images--over');

    await waitFor(() => expect(screen.getByRole('img', { name: '3-rasm' })).toBeInTheDocument());
    expect(fake.uploads.flatMap((upload) => upload.files.map((file) => file.name))).toEqual([
      'a.jpg',
      'b.jpg',
      'c.jpg',
    ]);
    expect(screen.getByRole('img', { name: 'Asosiy rasm' })).toHaveAttribute('src', 'https://cdn.test/media/500.jpg');
    expect(screen.getByRole('img', { name: '3-rasm' })).toHaveAttribute('src', 'https://cdn.test/media/502.jpg');
  });

  it('fokus yoʻqolmaydi: xato rasmni qayta urinish va olib tashlash, xususiyat qatorini oʻchirish', async () => {
    const user = userEvent.setup();
    const { fake } = setup();
    fake.autoUpload = false;
    renderApp('/products/5');
    await waitForm();
    addFiles([imageFile('a.jpg')]);
    await waitFor(() => expect(fake.uploads).toHaveLength(1));
    act(() => fake.uploads[0]!.networkError());
    await user.click(await screen.findByRole('button', { name: 'a.jpg — qayta urinish' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'a.jpg — yuklashni bekor qilish' })).toHaveFocus());
    await waitFor(() => expect(fake.uploads).toHaveLength(2));
    act(() => fake.uploads[1]!.networkError());
    await user.click(await screen.findByRole('button', { name: 'a.jpg — olib tashlash' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Rasm qoʻshish' })).toHaveFocus());

    await user.click(screen.getByRole('button', { name: 'Qator qoʻshish' }));
    await user.click(screen.getByRole('button', { name: 'Qator qoʻshish' }));
    await user.type(textbox('2-xususiyat nomi'), 'Rang');
    await user.click(screen.getByRole('button', { name: '1-qatorni oʻchirish' }));
    await waitFor(() => expect(textbox('1-xususiyat nomi')).toHaveFocus());
    expect(textbox('1-xususiyat nomi')).toHaveValue('Rang');
    await user.click(screen.getByRole('button', { name: '1-qatorni oʻchirish' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Qator qoʻshish' })).toHaveFocus());
  });

  it('«Rasm qoʻshish» dan tanlangan fayllar galereyani toʻldirsa — fokus rasmlar guruhiga oʻtadi', async () => {
    const user = userEvent.setup();
    setup();
    renderApp('/products/5');
    await waitForm();
    await user.click(screen.getByRole('button', { name: 'Rasm qoʻshish' }));
    addFiles(Array.from({ length: 10 }, (_, index) => imageFile(`r${index}.jpg`)));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Rasm qoʻshish' })).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole('group', { name: 'Rasmlar' })).toHaveFocus());
  });
});

describe('telefon (S)', () => {
  it('390 px: «Saqlash» pastda doim koʻrinadi, sahifa sarlavhasida takrorlanmaydi', async () => {
    setViewportWidth(390);
    setCoarsePointer(true);
    setup();
    renderApp('/products/5');
    await waitForm();
    const buttons = screen.getAllByRole('button', { name: 'Saqlash' });
    expect(buttons).toHaveLength(1);
    expect(buttons[0]!.closest('.adm-pf-savebar')).not.toBeNull();
    expect(fileInput()).toHaveAttribute('accept', 'image/*');
    expect(screen.getByText(/^Kamera yoki galereyadan/)).toBeInTheDocument();

    // Barmoq uchun: har rasmda bitta «⋯» tugma va menyu (TC3 — tartib, asosiy rasm)
    addFiles([imageFile('a.jpg'), imageFile('b.jpg')]);
    await waitFor(() => expect(screen.getByRole('img', { name: '2-rasm' })).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: '2-rasmni asosiy qilish' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '2-rasm amallari' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: /Asosiy qilish/ }));
    await waitFor(() =>
      expect(screen.getByRole('img', { name: 'Asosiy rasm' })).toHaveAttribute('src', 'https://cdn.test/media/501.jpg'),
    );
  });
});
