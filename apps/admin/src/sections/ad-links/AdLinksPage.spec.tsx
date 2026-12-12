import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetApiStateForTests } from '@/api/client';
import { ADMIN, holdNextRequest, installFakeApi, MANAGER } from '@/test/fake-api';
import {
  FAKE_SITE,
  installFakeAdLinks,
  makeAdProduct,
  recordOrder,
  recordVisit,
  type FakeAdLinksState,
} from '@/test/fake-ad-links';
import { scanQrSvg } from '@/test/qr-scan';
import { renderApp } from '@/test/render-app';
import { setCoarsePointer, setViewportWidth } from '@/test/viewport';

vi.setConfig({ testTimeout: 30_000 });

const PRODUCT = 'Paxta futbolka, oversize · NF-1012';
const ORDER_URL = `${FAKE_SITE}/uz/order/paxta-futbolka-oversize?utm_source=instagram&utm_medium=paid_social&utm_campaign=kuzgi_aksiya&utm_content={{ad.name}}`;
/** Birinchi ochilishda sahifa lazy yuklanadi */
const FIRST_LOAD = { timeout: 10_000 };

function setup(initial: Partial<FakeAdLinksState> = {}, path = '/ad-links', me = ADMIN) {
  const api = installFakeApi({ me });
  const fake = installFakeAdLinks(api, initial);
  const user = userEvent.setup({ delay: null });
  const app = renderApp(path);
  return { api, fake, user, ...app };
}

const open = () => screen.findByRole('heading', { level: 1, name: 'Reklama havolalari' }, FIRST_LOAD);
const urlBox = () => screen.getByRole('status', { name: 'Tayyor havola' });
const saveButton = () => screen.getByRole('button', { name: /^(loading )?Nusxalash va saqlash$/ });
const campaignInput = () => screen.getByRole('textbox', { name: 'Kampaniya nomi' });
const readinessCard = () => screen.getByRole('region', { name: 'Reklamaga tayyorlik' });
const resultsCard = () => screen.getByRole('region', { name: 'Havolalar va natijalar' });
const landingGroup = () => screen.queryByRole('group', { name: 'Mijoz qayerga tushadi' });
/** Jadval katagi matni (raqamlarda bo'linmaydigan bo'shliq) */
const cellTexts = (row: HTMLElement) =>
  within(row)
    .getAllByRole('cell')
    .map((cell) => (cell.textContent ?? '').replace(/\u00a0/g, ' '));
const posts = (fake: FakeAdLinksState, path: string) =>
  fake.bodies.filter((item) => item.method === 'POST' && item.path === path).map((item) => item.body);

/**
 * Sarlavhasi bo'yicha ochiq oyna. `findByRole('dialog', { name })` emas: test muhitida antd'ning hamma `useId` lari bir
 * xil (`test-id`), jadvaldagi tugma tooltip'i (yopilgan bo'lsa ham) DOM'da oynadan oldin tursa, `aria-labelledby` tooltip
 * matniga ulanadi — sekin mashinada (tooltip kechikishi o'tganda) oyna topilmasdi. Brauzerda id'lar noyob.
 */
async function findDialog(title: string) {
  const headings = await screen.findAllByText(title, { selector: '.ant-modal-title, .ant-modal-confirm-title' });
  const dialog = headings.at(-1)?.closest<HTMLElement>('[role="dialog"]');
  if (!dialog) throw new Error(`«${title}» oynasi topilmadi`);
  return dialog;
}

/** Ant Design Select: ochish va variantni tanlash */
async function pick(user: UserEvent, label: string, option: string) {
  fireEvent.mouseDown(screen.getByRole('combobox', { name: label }));
  const items = await screen.findAllByTitle(option);
  await user.click(items.find((element) => element.classList.contains('ant-select-item-option'))!);
}

/** Mahsulot (qidiruv bilan) + kampaniya — TC1 holati */
async function fillProduct(user: UserEvent, campaign = 'kuzgi_aksiya') {
  await open();
  await pick(user, 'Mahsulot', PRODUCT);
  await user.type(campaignInput(), campaign);
}

/** Oyna (tab) qaytdi — sahifa tekshiruv va natijalarni yangilaydi */
function returnToTab() {
  act(() => {
    window.dispatchEvent(new Event('focus'));
  });
}

beforeEach(() => {
  resetApiStateForTests();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('havola yig‘ish (Q1, TC1–TC4)', () => {
  it('TC1: «Buyurtma sahifasi» + Instagram + kuzgi_aksiya → /uz/order/…?utm_… (kalit va qiymatlar kichik harfda)', async () => {
    const { user } = setup();
    await open();
    expect(urlBox()).toHaveTextContent('Mahsulotni tanlang');
    expect(saveButton()).toBeDisabled();
    await fillProduct(user);
    expect(screen.getByRole('button', { name: /Buyurtma sahifasi/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Instagram' })).toHaveAttribute('aria-pressed', 'true');
    expect(urlBox()).toHaveTextContent(ORDER_URL, { normalizeWhitespace: false });
    // Sayt (META-05) shu kalitlarni o'qiydi: hammasi kichik harfda, kampaniya xavfsiz ko'rinishda
    const query = new URL(urlBox().textContent!).search.slice(1);
    expect(query).toBe(query.toLowerCase());
    expect(saveButton()).toBeEnabled();
  });

  it('TC2: «Mahsulot sahifasi» → /uz/product/…; manba va kampaniya o‘zgarmaydi', async () => {
    const { user } = setup();
    await fillProduct(user);
    await user.click(screen.getByRole('button', { name: /Mahsulot sahifasi/ }));
    expect(screen.getByRole('button', { name: /Mahsulot sahifasi/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /Buyurtma sahifasi/ })).toHaveAttribute('aria-pressed', 'false');
    expect(urlBox()).toHaveTextContent(ORDER_URL.replace('/uz/order/', '/uz/product/'));
    await user.click(screen.getByRole('button', { name: /Buyurtma sahifasi/ }));
    expect(urlBox()).toHaveTextContent(ORDER_URL);
  });

  it('TC3: «Eʼlon nomini avtomatik» → utm_content={{ad.name}} aynan, kodlanmagan; o‘chirilsa — yo‘q', async () => {
    const { user, fake } = setup();
    await fillProduct(user);
    const checkbox = screen.getByRole('checkbox', { name: /Eʼlon nomini avtomatik qoʻshish/ });
    expect(checkbox).toBeChecked();
    const text = urlBox().textContent!;
    expect(text.endsWith('&utm_content={{ad.name}}')).toBe(true);
    expect(text).not.toMatch(/%7B|%7D/i);

    await user.click(checkbox);
    expect(urlBox().textContent).toBe(ORDER_URL.replace('&utm_content={{ad.name}}', ''));
    await user.click(saveButton());
    await waitFor(() => expect(posts(fake, '/admin/ad-links')).toHaveLength(1));
    expect(posts(fake, '/admin/ad-links')[0]).toMatchObject({ adName: false, campaign: 'kuzgi_aksiya' });
  });

  it('TC4: Telegram → utm_medium=social, utm_content yo‘q (belgi o‘chadi); Instagram’ga qaytsa — yana bor', async () => {
    const { user } = setup();
    await fillProduct(user);
    await user.click(screen.getByRole('button', { name: 'Telegram' }));
    expect(urlBox().textContent).toBe(
      `${FAKE_SITE}/uz/order/paxta-futbolka-oversize?utm_source=telegram&utm_medium=social&utm_campaign=kuzgi_aksiya`,
    );
    const checkbox = screen.getByRole('checkbox', { name: /Eʼlon nomini avtomatik qoʻshish/ });
    expect(checkbox).toBeDisabled();
    expect(checkbox).not.toBeChecked();
    expect(screen.getByText(/Telegram oʻz kanalingiz/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Facebook' }));
    expect(urlBox().textContent).toBe(ORDER_URL.replace('instagram', 'facebook'));
    expect(checkbox).toBeChecked();
  });
});

describe('nusxalash, QR-kod, Ads Manager (TC5, TC6, TC10)', () => {
  it('TC5: «Nusxalash va saqlash» — bufer ekrandagi bilan bir xil, havola saqlanadi va jadvalda chiqadi', async () => {
    const { user, fake } = setup();
    await fillProduct(user);
    const shown = urlBox().textContent!;
    await user.click(saveButton());
    expect(await screen.findByText('Havola nusxalandi va saqlandi')).toBeInTheDocument();
    expect(await navigator.clipboard.readText()).toBe(shown);
    expect(posts(fake, '/admin/ad-links')).toEqual([
      {
        target: { type: 'ORDER_PAGE', productId: 12 },
        source: 'instagram',
        campaign: 'kuzgi_aksiya',
        adName: true,
        locale: 'uz',
      },
    ]);
    // Telefonda ochilganda sayt aynan shu belgilarni o'qiydi (META-05: URLSearchParams)
    const opened = new URL(shown);
    expect(opened.pathname).toBe('/uz/order/paxta-futbolka-oversize');
    expect(Object.fromEntries(opened.searchParams)).toEqual({
      utm_source: 'instagram',
      utm_medium: 'paid_social',
      utm_campaign: 'kuzgi_aksiya',
      utm_content: '{{ad.name}}',
    });

    const table = within(resultsCard()).getByRole('table');
    const row = await within(table).findByRole('row', { name: /Paxta futbolka, oversize/ });
    expect(row).toHaveClass('is-fresh');
    expect(row).toHaveTextContent('Buyurtma sahifasi');
    expect(row).toHaveTextContent('kuzgi_aksiya');
    expect(row).toHaveTextContent('Instagram');
    expect(row).toHaveTextContent('yaratildi bugun');
    // Jadvaldagi nusxalash va QR — API'dagi havola, ekrandagi bilan bir xil
    await navigator.clipboard.writeText('');
    await user.click(within(row).getByRole('button', { name: /^Nusxalash:/ }));
    expect(await screen.findByText('Havola nusxalandi')).toBeInTheDocument();
    expect(await navigator.clipboard.readText()).toBe(shown);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    await user.click(within(row).getByRole('button', { name: /^QR-kod:/ }));
    const dialog = await findDialog('Havolaning QR-kodi');
    const image = within(dialog).getByRole('img', { name: `QR-kod: ${shown}` });
    expect(scanQrSvg(image as unknown as SVGSVGElement)).toBe(shown);
    expect(within(dialog).getByRole('link', { name: 'SVG yuklab olish' })).toHaveAttribute(
      'download',
      'qr-paxta-futbolka-oversize-instagram.svg',
    );
  });

  it('TC5: nusxalab bo‘lmasa — xabar; saqlash baribir bo‘ladi', async () => {
    const { user, fake } = setup();
    await fillProduct(user);
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
    document.execCommand = vi.fn(() => false);
    await user.click(saveButton());
    expect(await screen.findByText(/Nusxalab boʻlmadi/)).toBeInTheDocument();
    expect(posts(fake, '/admin/ad-links')).toHaveLength(1);
    expect(screen.queryByText('Havola nusxalandi va saqlandi')).not.toBeInTheDocument();
  });

  it('TC5: saqlanmasa — nusxalangani va xato aytiladi', async () => {
    const { user, fake } = setup();
    await fillProduct(user);
    fake.fail = { path: 'create', status: 500, message: 'Server xatosi' };
    await user.click(saveButton());
    expect(await screen.findByText('Havola nusxalandi, lekin saqlanmadi: Server xatosi')).toBeInTheDocument();
    expect(fake.links).toHaveLength(0);
  });

  it('TC6: QR-kod skanerlanadi — havola aynan ekrandagi', async () => {
    const { user } = setup();
    await fillProduct(user);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    await user.click(screen.getByRole('button', { name: 'QR-kod' }));
    const dialog = await findDialog('Havolaning QR-kodi');
    const image = within(dialog).getByRole('img', { name: `QR-kod: ${ORDER_URL}` });
    expect(scanQrSvg(image as unknown as SVGSVGElement)).toBe(ORDER_URL);
    expect(within(dialog).getByRole('link', { name: 'SVG yuklab olish' })).toHaveAttribute(
      'download',
      'qr-paxta-futbolka-oversize-instagram.svg',
    );
  });

  it('TC10: Ads Manager «Website URL» uchun — to‘liq manzil, bo‘sh joysiz, yo‘riqnoma bor', async () => {
    const { user } = setup();
    await fillProduct(user, 'Kuzgi aksiya & Чегирма');
    const text = urlBox().textContent!;
    expect(text).toMatch(/^https?:\/\/[^\s]+$/);
    expect(() => new URL(text)).not.toThrow();
    expect(text.length).toBeLessThan(1024);
    const guide = screen.getByRole('region', { name: 'Ads Managerʼda target yoqish' });
    expect(
      within(guide)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      'Tayyor havolani nusxalang.',
      'Ads Managerʼda «Sales» maqsadli kampaniya oching.',
      'Konversiya joyi — Website, hodisa — Purchase. Pixel oʻzi koʻrinadi.',
      'Eʼlonda havolani «Website URL» maydoniga qoʻying — UTM belgilari bilan, oʻzgartirmasdan.',
      'Buyurtmalar shu sahifadagi jadvalda va dashboardda koʻrinadi.',
    ]);
  });
});

describe('reklamaga tayyorlik (Q3, TC8, TC9)', () => {
  it('hammasi joyida — «Tayyor», 5 ta tekshiruv; sahifani UTMsiz ko‘rish', async () => {
    const { user, fake } = setup();
    await open();
    expect(within(readinessCard()).getByText(/Sahifani tanlang/)).toBeInTheDocument();
    await pick(user, 'Mahsulot', PRODUCT);
    const card = readinessCard();
    expect(await within(card).findByText('Tayyor')).toBeInTheDocument();
    expect(
      within(card)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      'Bajarilgan: Mahsulot sotuvda — 12 dona',
      'Bajarilgan: Rasm, nom va narx havolada chiqadi (Open Graph)',
      'Bajarilgan: Meta Pixel va Conversions API ulangan',
      'Bajarilgan: Domen tasdiqlash kodi kiritilgan (Meta Business Manager)',
      'Bajarilgan: Sahifada aloqa, oferta va maxfiylik siyosati bor',
    ]);
    // Kampaniya yozilmagan bo'lsa ham tekshiruv bor; yozilganda qayta so'ralmaydi
    expect(posts(fake, '/admin/ad-links/preview')).toHaveLength(1);
    await user.type(campaignInput(), 'kuzgi');
    expect(posts(fake, '/admin/ad-links/preview')).toHaveLength(1);
    // Saytdagi sahifa — UTMsiz (o'zimiz ochganimiz bosish bo'lib sanalmasin)
    expect(within(card).getByRole('link', { name: /Buyurtma sahifasini koʻrish/ })).toHaveAttribute(
      'href',
      `${FAKE_SITE}/uz/order/paxta-futbolka-oversize`,
    );
  });

  it('TC8: mahsulot yashirilsa — «Tayyor emas» va sababi; boshqa tabda yashirilsa — qaytganda yangilanadi', async () => {
    const { user, fake } = setup();
    await fillProduct(user);
    expect(await within(readinessCard()).findByText('Tayyor')).toBeInTheDocument();

    fake.products[0]!.status = 'HIDDEN';
    returnToTab();
    const card = readinessCard();
    expect(await within(card).findByText('Tayyor emas')).toBeInTheDocument();
    const reason = within(card)
      .getByText(/Mahsulot yashirilgan — saytda ochilmaydi/)
      .closest('li')!;
    expect(reason).toHaveTextContent('Muammo: Mahsulot yashirilgan — saytda ochilmaydi');
    expect(within(reason).getByRole('link', { name: 'Mahsulotni ochish' })).toHaveAttribute('href', '/products/12');
  });

  it('TC9: Pixel o‘chirilgan (yoki Conversions API tokeni yo‘q) — xato belgisi va Sozlamalarga havola', async () => {
    const { user } = setup({ meta: { pixelId: null, capiToken: false, domainVerification: 'abc' } });
    await fillProduct(user);
    const card = readinessCard();
    expect(await within(card).findByText('Tayyor emas')).toBeInTheDocument();
    const pixel = within(card)
      .getByText(/Meta Pixel ID kiritilmagan/)
      .closest('li')!;
    expect(pixel).toHaveClass('is-bad');
    expect(pixel).toHaveTextContent(/^Muammo: Meta Pixel ID kiritilmagan/);
    // To'g'ri Meta kartasiga (Pixel, Conversions API tokeni va holati shu yerda)
    expect(within(pixel).getByRole('link', { name: 'Sozlamalarni ochish' })).toHaveAttribute(
      'href',
      '/settings#settings-meta',
    );
    // Qolganlari — yashil
    expect(
      within(card)
        .getByText(/Mahsulot sotuvda/)
        .closest('li'),
    ).toHaveClass('is-ok');
  });

  it('Q3: kategoriya ko‘rinadi, lekin ota kategoriya yashirin — sayt ochmaydi: «Tayyor emas»', async () => {
    const { user, fake } = setup();
    fake.categories[0]!.isVisible = false;
    await open();
    await pick(user, 'Qaysi sahifaga', 'Kategoriya');
    await pick(user, 'Kategoriya', 'Kiyim › Futbolkalar · Yashirin');
    const card = readinessCard();
    expect(await within(card).findByText('Tayyor emas')).toBeInTheDocument();
    const reason = within(card)
      .getByText(/Ota kategoriya yashirilgan/)
      .closest('li')!;
    expect(reason).toHaveClass('is-bad');
    expect(reason).toHaveTextContent(/^Muammo: Ota kategoriya yashirilgan — sahifa saytda ochilmaydi/);
    expect(within(reason).getByRole('link', { name: 'Kategoriyalarni ochish' })).toHaveAttribute('href', '/categories');
  });

  it('boshqa sahifaga o‘tib qaytilsa — eski tekshiruv «hozirgi» bo‘lib ko‘rinmaydi, qayta tekshiriladi', async () => {
    const { user, fake } = setup();
    await fillProduct(user);
    expect(await within(readinessCard()).findByText('Tayyor')).toBeInTheDocument();
    await pick(user, 'Qaysi sahifaga', 'Kategoriya');
    fake.products[0]!.status = 'HIDDEN';
    const held = holdNextRequest((url) => url.pathname === '/admin/ad-links/preview');
    await pick(user, 'Qaysi sahifaga', 'Mahsulot');
    await waitFor(() => expect(held.isHeld()).toBe(true));
    expect(readinessCard()).toHaveAttribute('aria-busy', 'true');
    await act(() => held.release());
    expect(await within(readinessCard()).findByText('Tayyor emas')).toBeInTheDocument();
    expect(readinessCard()).toHaveAttribute('aria-busy', 'false');
  });

  it('tekshiruv yiqilgan bo‘lsa, havola saqlangach — yangi tekshiruv, eski xato qolmaydi', async () => {
    const { user, fake } = setup();
    fake.fail = { path: 'preview', status: 500, message: 'Server xatosi' };
    await fillProduct(user);
    const card = readinessCard();
    expect(await within(card).findByRole('alert')).toHaveTextContent('Tekshirib boʻlmadi: Server xatosi');
    fake.fail = null;
    await user.click(saveButton());
    expect(await within(card).findByText('Tayyor')).toBeInTheDocument();
    expect(within(card).queryByRole('alert')).not.toBeInTheDocument();

    // Oyna qaytganda qayta tekshiruv yiqildi, keyin saqlandi — saqlash javobidagi tekshiruv, xatosiz
    fake.fail = { path: 'preview', status: 500, message: 'Server xatosi' };
    returnToTab();
    expect(await within(card).findByRole('alert')).toHaveTextContent('Qayta tekshirib boʻlmadi');
    await user.click(saveButton());
    await waitFor(() => expect(within(card).queryByRole('alert')).not.toBeInTheDocument());
    expect(within(card).getByText('Tayyor')).toBeInTheDocument();
  });

  it('tekshiruv so‘rovi yiqilsa — xato va «Qayta urinish»', async () => {
    const { user, fake } = setup();
    fake.fail = { path: 'preview', status: 500, message: 'Server xatosi' };
    await fillProduct(user);
    const card = readinessCard();
    expect(await within(card).findByRole('alert')).toHaveTextContent('Tekshirib boʻlmadi: Server xatosi');
    fake.fail = null;
    await user.click(within(card).getByRole('button', { name: 'Qayta urinish' }));
    expect(await within(card).findByText('Tayyor')).toBeInTheDocument();
  });
});

describe('natijalar (Q4, TC7, C)', () => {
  it('TC7: havola bilan kirish va buyurtma — bosish, buyurtma, tushum va konversiya yangilanadi', async () => {
    const { user, fake } = setup();
    await fillProduct(user);
    await user.click(saveButton());
    const row = () => within(resultsCard()).getByRole('row', { name: /Paxta futbolka, oversize/ });
    await waitFor(() => expect(row()).toBeInTheDocument());
    const cells = () => cellTexts(row());
    expect(cells().slice(2, 6)).toEqual(['0', '0', '—', '—']);

    // Saytda: shu havola bilan ikki kirish va bitta buyurtma (189 000)
    const id = fake.links[0]!.id;
    recordVisit(fake, id, 2);
    recordOrder(fake, id, 189_000);
    vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
    vi.setSystemTime(Date.now() + 31_000);
    returnToTab();
    await waitFor(() => expect(cells().slice(2, 6)).toEqual(['2', '1', '189 000 soʻm', '50%']));
  });

  it('Q4: davr dashboard bilan bir xil — ?period=30d, jami qatori', async () => {
    const product = makeAdProduct(20, { nameUz: 'Charm sumka', slug: 'charm-sumka' });
    const { user, fake, location } = setup({
      products: [makeAdProduct(12, { nameUz: 'Paxta futbolka, oversize', slug: 'paxta-futbolka-oversize' }), product],
    });
    await fillProduct(user);
    await user.click(saveButton());
    await screen.findByText('Havola nusxalandi va saqlandi');
    await pick(user, 'Mahsulot', 'Charm sumka · NF-1020');
    await user.click(saveButton());
    await waitFor(() => expect(fake.links).toHaveLength(2));
    recordVisit(fake, fake.links[0]!.id, 3);
    recordOrder(fake, fake.links[1]!.id, 100_000);

    fireEvent.change(within(resultsCard()).getByRole('combobox', { name: 'Davr' }), { target: { value: '30d' } });
    await waitFor(() => expect(location()).toBe('/ad-links?period=30d'));
    await waitFor(() => expect(fake.calls).toContain('GET /admin/ad-links?period=30d'));
    const total = await within(resultsCard()).findByRole('row', { name: /^Jami/ });
    expect(cellTexts(total)).toEqual(['Jami', '3', '1', '100 000 soʻm', '33,3%', '']);
  });

  it('C: bir xil havola ikkinchi marta — takror yozuv yaratilmaydi', async () => {
    const { user, fake } = setup();
    await fillProduct(user);
    // Tez ikki bosish — bitta so'rov (saqlanayotganda tugma band)
    fireEvent.click(saveButton());
    fireEvent.click(saveButton());
    await screen.findByText('Havola nusxalandi va saqlandi');
    expect(posts(fake, '/admin/ad-links')).toHaveLength(1);
    const row = () => within(resultsCard()).getByRole('row', { name: /Paxta futbolka, oversize/ });
    await waitFor(() => expect(row()).toBeInTheDocument());
    const first = row();
    await user.click(saveButton());
    expect(
      await screen.findByText('Havola nusxalandi. U roʻyxatda bor edi — yangi yozuv yaratilmadi'),
    ).toBeInTheDocument();
    expect(posts(fake, '/admin/ad-links')).toHaveLength(2);
    expect(fake.links).toHaveLength(1);
    await waitFor(() =>
      expect(within(resultsCard()).getAllByRole('row', { name: /Paxta futbolka, oversize/ })).toHaveLength(1),
    );
    // Avvalgi yozuv qayta belgilanadi (qator yangidan chiziladi — belgi animatsiyasi yana yonadi)
    await waitFor(() => expect(row()).not.toBe(first));
    expect(row()).toHaveClass('is-fresh');
  });

  it('Q4: eʼlon nomi bilan va usiz saqlangan bir xil havola — «Jami» natijani bir marta sanaydi (dashboard kabi)', async () => {
    const { user, fake } = setup();
    await fillProduct(user);
    await user.click(saveButton());
    await screen.findByText('Havola nusxalandi va saqlandi');
    await user.click(screen.getByRole('checkbox', { name: /Eʼlon nomini avtomatik qoʻshish/ }));
    await user.click(saveButton());
    await waitFor(() => expect(fake.links).toHaveLength(2));
    // API natijani eʼlon nomisiz hisoblaydi: ikkala qatorda bir xil raqam
    recordVisit(fake, fake.links[0]!.id, 4);
    recordOrder(fake, fake.links[0]!.id, 50_000);
    fireEvent.change(within(resultsCard()).getByRole('combobox', { name: 'Davr' }), { target: { value: '30d' } });
    const total = () => within(resultsCard()).getByRole('row', { name: /^Jami/ });
    await waitFor(() => expect(cellTexts(total())).toEqual(['Jami', '4', '1', '50 000 soʻm', '25%', '']));
    const rows = within(resultsCard()).getAllByRole('row', { name: /Paxta futbolka, oversize/ });
    expect(rows.map((item) => cellTexts(item).slice(2, 6))).toEqual([
      ['4', '1', '50 000 soʻm', '25%'],
      ['4', '1', '50 000 soʻm', '25%'],
    ]);
  });

  it('C: 0 bosish — konversiya «—», xato yo‘q', async () => {
    const { user } = setup();
    await fillProduct(user);
    await user.click(saveButton());
    const row = await within(resultsCard()).findByRole('row', { name: /Paxta futbolka, oversize/ });
    // Bosishlar, buyurtmalar, tushum, konversiya: 0 → «0», tushum va konversiya — «—» (NaN, «0 soʻm», «0%» emas)
    expect(cellTexts(row).slice(2, 6)).toEqual(['0', '0', '—', '—']);
    expect(within(resultsCard()).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('bo‘sh ro‘yxat, yuklanmasa — «Qayta urinish»; o‘chirish so‘rab', async () => {
    const { user, fake } = setup();
    fake.fail = { path: 'list', status: 500, message: 'Server xatosi' };
    await open();
    const card = resultsCard();
    expect(await within(card).findByRole('alert')).toHaveTextContent('Natijalar yuklanmadi: Server xatosi');
    fake.fail = null;
    await user.click(within(card).getByRole('button', { name: 'Qayta urinish' }));
    expect(await within(card).findByText('Hali havola yoʻq — yuqorida yarating')).toBeInTheDocument();

    await fillProduct(user);
    await user.click(saveButton());
    const row = await within(card).findByRole('row', { name: /Paxta futbolka, oversize/ });
    await user.click(within(row).getByRole('button', { name: /^Oʻchirish:/ }));
    const dialog = await findDialog('Havolani oʻchirasizmi?');
    expect(dialog).toHaveTextContent('Buyurtmalar va dashboard oʻzgarmaydi');
    await user.click(within(dialog).getByRole('button', { name: 'Oʻchirish' }));
    expect(await screen.findByText('Havola oʻchirildi')).toBeInTheDocument();
    expect(fake.links).toHaveLength(0);
    expect(await within(card).findByText('Hali havola yoʻq — yuqorida yarating')).toBeInTheDocument();
  });
});

describe('kampaniya nomi va sahifa turi (C)', () => {
  it('C: bo‘sh joy, kirill yoki & → xavfsiz ko‘rinish; faqat belgilar — xato, nusxalab bo‘lmaydi', async () => {
    const { user } = setup();
    await fillProduct(user, 'Kuzgi aksiya & Чегирма');
    expect(screen.getByText('Havolada: kuzgi_aksiya_chegirma')).toBeInTheDocument();
    expect(urlBox().textContent).toContain('&utm_campaign=kuzgi_aksiya_chegirma&');

    await user.clear(campaignInput());
    await user.type(campaignInput(), '&& !!');
    expect(screen.getByText('Kampaniya nomida kamida bitta harf yoki raqam boʻlsin')).toBeInTheDocument();
    expect(campaignInput()).toHaveAttribute('aria-invalid', 'true');
    expect(saveButton()).toBeDisabled();
  });

  it('C: kategoriya, aksiya yoki bosh sahifa — «Mijoz qayerga tushadi» yashirinadi; havola o‘sha sahifaga', async () => {
    const { user, fake } = setup();
    await fillProduct(user, 'yangi');
    expect(landingGroup()).toBeInTheDocument();

    await pick(user, 'Qaysi sahifaga', 'Kategoriya');
    expect(landingGroup()).not.toBeInTheDocument();
    await pick(user, 'Kategoriya', 'Kiyim › Futbolkalar');
    expect(urlBox().textContent).toBe(
      `${FAKE_SITE}/uz/catalog/futbolkalar?utm_source=instagram&utm_medium=paid_social&utm_campaign=yangi&utm_content={{ad.name}}`,
    );

    await pick(user, 'Qaysi sahifaga', 'Aksiya');
    expect(landingGroup()).not.toBeInTheDocument();
    await pick(user, 'Aksiya', 'Kuzgi aksiya');
    expect(urlBox().textContent).toBe(
      `${FAKE_SITE}/uz/promotions?promotion=4&utm_source=instagram&utm_medium=paid_social&utm_campaign=yangi&utm_content={{ad.name}}`,
    );

    await pick(user, 'Qaysi sahifaga', 'Bosh sahifa');
    expect(landingGroup()).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Mahsulot' })).not.toBeInTheDocument();
    expect(urlBox().textContent).toBe(
      `${FAKE_SITE}/uz?utm_source=instagram&utm_medium=paid_social&utm_campaign=yangi&utm_content={{ad.name}}`,
    );
    await user.click(saveButton());
    await waitFor(() => expect(posts(fake, '/admin/ad-links').at(-1)).toMatchObject({ target: { type: 'HOME' } }));
    // Server bergan havola (jadvalda) — ekrandagi bilan bir xil
    expect(fake.links[0]!.url).toBe(urlBox().textContent);

    // Mahsulotga qaytilsa — tanlangan mahsulot va sahifa turi joyida
    await pick(user, 'Qaysi sahifaga', 'Mahsulot');
    expect(landingGroup()).toBeInTheDocument();
    expect(urlBox().textContent).toContain('/uz/order/paxta-futbolka-oversize?');
  });

  it('mahsulot — nomi yoki artikul bo‘yicha serverdan qidiriladi (ro‘yxat 20 tadan uzun bo‘lsa ham topiladi)', async () => {
    const api = installFakeApi({ me: ADMIN });
    const fake = installFakeAdLinks(api, {
      products: [
        makeAdProduct(12, { nameUz: 'Paxta futbolka, oversize', slug: 'paxta-futbolka-oversize' }),
        makeAdProduct(20, { nameUz: 'Charm sumka', slug: 'charm-sumka' }),
      ],
    });
    // Birinchi (bo'sh) ro'yxat javobi kechikadi — qidiruvdan keyin kelsa ham natijani bosib ketmaydi
    const initial = holdNextRequest((url) => url.pathname === '/admin/products' && !url.searchParams.has('q'));
    const user = userEvent.setup({ delay: null });
    renderApp('/ad-links');
    await open();
    await user.type(screen.getByRole('combobox', { name: 'Mahsulot' }), 'nf-1020');
    await waitFor(() => expect(fake.calls.some((call) => /^GET \/admin\/products\?.*q=nf-1020/.test(call))).toBe(true));
    const options = () =>
      screen.queryAllByTitle(/· NF-/).filter((element) => element.classList.contains('ant-select-item-option'));
    const titles = () => options().map((element) => element.getAttribute('title'));
    await waitFor(() => expect(titles()).toEqual(['Charm sumka · NF-1020']));
    expect(initial.isHeld()).toBe(true);
    await act(() => initial.release());
    expect(titles()).toEqual(['Charm sumka · NF-1020']);
    await user.click(options()[0]!);
    await user.type(campaignInput(), 'yangi');
    expect(urlBox().textContent).toContain('/uz/order/charm-sumka?');
  });

  it('sahifalar ro‘yxati yuklanmasa — xato va «Qayta urinish»', async () => {
    const { user, fake } = setup();
    fake.fail = { path: 'pages', status: 500, message: 'Server xatosi' };
    await open();
    const picker = screen.getByRole('combobox', { name: 'Mahsulot' }).closest('.adm-al-picker') as HTMLElement;
    expect(await within(picker).findByRole('alert')).toHaveTextContent('Roʻyxat yuklanmadi: Server xatosi');
    fake.fail = null;
    await user.click(within(picker).getByRole('button', { name: 'Qayta urinish' }));
    await waitFor(() => expect(within(picker).queryByRole('alert')).not.toBeInTheDocument());
    await pick(user, 'Mahsulot', PRODUCT);
    await user.type(campaignInput(), 'kuzgi_aksiya');
    expect(urlBox().textContent).toBe(ORDER_URL);
  });

  it('mahsulot formasidan, mahsulot ochilmasa — xato; boshqasi tanlansa yo‘qoladi', async () => {
    const { user } = setup({}, '/ad-links?product=999');
    await open();
    expect(await screen.findByText(/Mahsulot №999 ochilmadi/)).toBeInTheDocument();
    await pick(user, 'Mahsulot', PRODUCT);
    expect(screen.queryByText(/Mahsulot №999 ochilmadi/)).not.toBeInTheDocument();
    await pick(user, 'Qaysi sahifaga', 'Kategoriya');
    expect(screen.queryByText(/Mahsulot №999 ochilmadi/)).not.toBeInTheDocument();
  });

  it('mahsulot formasidan — tanlov to‘lgan holda ochiladi', async () => {
    // Formada «Eʼlon nomini avtomatik qoʻshish» o'chirilgan (adName=0) — bu yerda ham o'chiq
    setup({}, '/ad-links?product=12&landing=product&source=facebook&campaign=kanal_post&adName=0');
    await open();
    await waitFor(() =>
      expect(urlBox().textContent).toBe(
        `${FAKE_SITE}/uz/product/paxta-futbolka-oversize?utm_source=facebook&utm_medium=paid_social&utm_campaign=kanal_post`,
      ),
    );
    expect(screen.getByRole('button', { name: /Mahsulot sahifasi/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Facebook' })).toHaveAttribute('aria-pressed', 'true');
    expect(campaignInput()).toHaveValue('kanal_post');
    const checkbox = screen.getByRole('checkbox', { name: /Eʼlon nomini avtomatik qoʻshish/ });
    expect(checkbox).toBeEnabled();
    expect(checkbox).not.toBeChecked();
  });

  it('menejer — «Ruxsat yoʻq» (bo‘lim faqat Administratorga)', async () => {
    const { fake } = setup({}, '/ad-links', MANAGER);
    expect(await screen.findByRole('heading', { name: 'Ruxsat yoʻq' }, FIRST_LOAD)).toBeInTheDocument();
    expect(fake.calls.filter((call) => call.includes('/admin/ad-links'))).toEqual([]);
  });
});

describe('telefon, 390 px (S)', () => {
  beforeEach(() => {
    setViewportWidth(390);
    setCoarsePointer(true);
  });

  it('S: havola to‘liq (qisqartirilmagan), nusxalash tugmasi; jadval — kartalar', async () => {
    const { user } = setup();
    await fillProduct(user);
    expect(urlBox().textContent).toBe(ORDER_URL);
    expect(urlBox()).toHaveClass('adm-al-url');
    expect(saveButton().closest('.adm-al-actions')).not.toBeNull();
    await user.click(saveButton());
    expect(await screen.findByText('Havola nusxalandi va saqlandi')).toBeInTheDocument();
    expect(await navigator.clipboard.readText()).toBe(ORDER_URL);

    const card = resultsCard();
    expect(within(card).queryByRole('table')).not.toBeInTheDocument();
    const item = await within(card).findByRole('article');
    expect(item).toHaveTextContent('Paxta futbolka, oversize');
    expect(within(item).getByText('Konversiya').nextElementSibling).toHaveTextContent('—');
    expect(within(item).getByRole('button', { name: 'Nusxalash' })).toBeEnabled();
    expect(within(item).getByRole('button', { name: 'QR-kod' })).toBeEnabled();
    expect(within(card).queryByLabelText('Jami')).not.toBeInTheDocument();

    // Ikkinchi havola — kartalar ostida «Jami»
    await user.click(screen.getByRole('button', { name: 'Facebook' }));
    await user.click(saveButton());
    await waitFor(() => expect(within(card).getAllByRole('article')).toHaveLength(2));
    await waitFor(() => expect(card.querySelector('.ant-spin-spinning')).toBeNull());
    const total = within(card).getByLabelText('Jami');
    expect(within(total).getByText('Bosishlar').nextElementSibling).toHaveTextContent('0');
    expect(within(total).getByText('Konversiya').nextElementSibling).toHaveTextContent('—');
  });

  it('S: davr almashganda eski raqamlar — kartalar va «Jami» xira (yangisi kelguncha)', async () => {
    const { user } = setup();
    await fillProduct(user);
    await user.click(saveButton());
    await user.click(screen.getByRole('button', { name: 'Facebook' }));
    await user.click(saveButton());
    const card = resultsCard();
    await waitFor(() => expect(within(card).getAllByRole('article')).toHaveLength(2));
    const held = holdNextRequest(
      (url) => url.pathname === '/admin/ad-links' && url.searchParams.get('period') === '30d',
    );
    fireEvent.change(within(card).getByRole('combobox', { name: 'Davr' }), { target: { value: '30d' } });
    await waitFor(() => expect(held.isHeld()).toBe(true));
    const body = within(card).getByLabelText('Jami').closest('.adm-al-body');
    expect(body).toHaveClass('is-pending');
    expect(within(card).getAllByRole('article')[0]!.closest('.adm-al-body')).toBe(body);
    await act(() => held.release());
    await waitFor(() => expect(body).not.toHaveClass('is-pending'));
    await waitFor(() => expect(card.querySelector('.ant-spin-spinning')).toBeNull());
  });
});
