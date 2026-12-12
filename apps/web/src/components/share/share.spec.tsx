import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import decodeQR from 'qr/decode.js';
import { FeedbackLayer } from '@/components/feedback/FeedbackLayer';
import { resetToasts } from '@/components/feedback/toast';
import { getMessages } from '@/i18n';
import type { Locale } from '@/i18n/config';
import { I18nProvider } from '@/i18n/provider';
import { ProductShare } from './ProductShare';

const URL_UZ = 'https://nafis.uz/uz/product/paxta-futbolka';
const PRODUCT = {
  url: URL_UZ,
  slug: 'paxta-futbolka',
  name: 'Paxta futbolka, oq',
  price: '151 000 soʻm',
  description: 'Yumshoq paxtali futbolka.',
  image: null,
};

const media = { desktop: false };
const writeText = vi.fn<(text: string) => Promise<void>>();
const execCommand = vi.fn<(command: string) => boolean>();

beforeAll(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.setAttribute('open', '');
    },
  });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value(this: HTMLDialogElement) {
      if (!this.hasAttribute('open')) return;
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    },
  });
  Object.defineProperty(window, 'scrollTo', { configurable: true, writable: true, value: vi.fn() });
});
afterAll(() => {
  delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>).showModal;
  delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>).close;
  Reflect.deleteProperty(window, 'scrollTo');
});

beforeEach(() => {
  media.desktop = false;
  window.history.replaceState(null, '', '/uz/product/paxta-futbolka');
  writeText.mockReset().mockResolvedValue(undefined);
  execCommand.mockReset().mockReturnValue(false);
  vi.stubGlobal('isSecureContext', true);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  Object.defineProperty(document, 'execCommand', { configurable: true, value: execCommand });
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(min-width: 900px)' && media.desktop,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  // jsdom'da canvas yo'q — yuklab olinadigan fayl SVG bo'ladi
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'clipboard');
  Reflect.deleteProperty(navigator, 'share');
  Reflect.deleteProperty(document, 'execCommand');
});

function renderShare(locale: Locale = 'uz', product = PRODUCT, feedback = false) {
  return render(
    <I18nProvider locale={locale} messages={getMessages(locale)}>
      <main>
        <ProductShare product={product} />
      </main>
      {feedback && <FeedbackLayer />}
    </I18nProvider>,
  );
}

const dialogElement = () => document.querySelector('dialog') as HTMLDialogElement;
const sheet = () => within(dialogElement());
const linkInput = () => dialogElement().querySelector<HTMLInputElement>('input[readonly]')!;
const row = () => screen.getByRole('group', { name: 'Ulashish' });
const params = (href: string | null) => new URL(href ?? '').searchParams;

/** SVG yo'lidagi kataklardan rasm yasab, telefon kamerasi kabi o'qiydi */
function scanSvg(svg: Element): string {
  const size = Number(svg.getAttribute('viewBox')?.split(' ')[2]);
  const grid = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  for (const [, x, y, width] of (svg.querySelector('path')?.getAttribute('d') ?? '').matchAll(
    /M(\d+) (\d+)h(\d+)v1h-\d+z/g,
  )) {
    for (let i = 0; i < Number(width); i += 1) grid[Number(y)]![Number(x) + i] = true;
  }
  const scale = 6;
  const pixels = size * scale;
  const data = new Uint8Array(pixels * pixels * 4);
  for (let py = 0; py < pixels; py += 1) {
    for (let px = 0; px < pixels; px += 1) {
      const dark = grid[Math.floor(py / scale)]![Math.floor(px / scale)];
      const i = (py * pixels + px) * 4;
      data[i] = data[i + 1] = data[i + 2] = dark ? 0 : 255;
      data[i + 3] = 255;
    }
  }
  return decodeQR({ width: pixels, height: pixels, data });
}

describe('Ulashish — mobil (pastdan oyna)', () => {
  it('«Ulashish» oynani ochadi: havola, Telegram va WhatsApp (nom + havola, yangi oynada), QR yo‘q', () => {
    renderShare();
    const open = screen.getByRole('button', { name: 'Ulashish' });
    expect(open).toHaveAttribute('aria-haspopup', 'dialog');
    expect(dialogElement().querySelector('input')).toBeNull();
    fireEvent.click(open);
    expect(dialogElement()).toHaveAttribute('open');
    expect(sheet().getByRole('heading', { name: 'Ulashish' })).toBeInTheDocument();
    expect(linkInput().value).toBe(URL_UZ);
    expect(sheet().getByText('Paxta futbolka, oq — 151 000 soʻm')).toBeInTheDocument();

    const telegram = sheet().getByRole('link', { name: /Telegram/ });
    expect(params(telegram.getAttribute('href')).get('url')).toBe(URL_UZ);
    expect(params(telegram.getAttribute('href')).get('text')).toBe(PRODUCT.name);
    expect(telegram).toHaveAttribute('target', '_blank');
    expect(telegram).toHaveAccessibleName(/yangi oynada/);
    const whatsapp = sheet().getByRole('link', { name: /WhatsApp/ });
    expect(params(whatsapp.getAttribute('href')).get('text')).toBe(`${PRODUCT.name}\n${URL_UZ}`);
    expect(sheet().queryByRole('img', { name: /QR/ })).toBeNull();
    expect(sheet().queryByRole('button', { name: 'Boshqa ilovalar' })).toBeNull();
  });

  it('TC4: «Havolani nusxalash» — buferda havola, «Nusxalandi», 3 soniyadan keyin asl holi', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    renderShare();
    fireEvent.click(screen.getByRole('button', { name: 'Ulashish' }));
    const copy = sheet().getByRole('button', { name: /Havolani nusxalash/ });
    // Ekran o'quvchiga: tugma matni jonli hudud emas, «Nusxalandi» alohida e'lon qilinadi
    const status = dialogElement().querySelector('span[aria-live="polite"]')!;
    expect(copy.querySelector('[aria-live]')).toBeNull();
    expect(status).toBeEmptyDOMElement();
    await act(async () => {
      fireEvent.click(copy);
    });
    expect(writeText).toHaveBeenCalledWith(URL_UZ);
    expect(copy).toHaveTextContent('Nusxalandi');
    expect(status.textContent?.trim()).toBe('Nusxalandi');
    // Qayta nusxalash ham e'lon qilinadi (matn o'zgaradi)
    const first = status.textContent;
    await act(async () => {
      fireEvent.click(copy);
    });
    expect(status.textContent).not.toBe(first);
    expect(status.textContent?.trim()).toBe('Nusxalandi');
    act(() => vi.advanceTimersByTime(3000));
    expect(copy).not.toHaveTextContent('Nusxalandi');
    // Asl holiga qaytish e'lon qilinmaydi
    expect(status).toBeEmptyDOMElement();
  });

  it('C: nusxalashga ruxsat yo‘q — havola maydonda belgilanadi, izoh chiqadi', async () => {
    writeText.mockRejectedValue(new DOMException('denied', 'NotAllowedError'));
    renderShare();
    fireEvent.click(screen.getByRole('button', { name: 'Ulashish' }));
    await act(async () => {
      fireEvent.click(sheet().getByRole('button', { name: /Havolani nusxalash/ }));
    });
    expect(sheet().getByRole('alert')).toHaveTextContent('Brauzer nusxalashga ruxsat bermadi');
    expect(document.activeElement).toBe(linkInput());
    expect([linkInput().selectionStart, linkInput().selectionEnd]).toEqual([0, URL_UZ.length]);
  });

  it('tizimning ulashish oynasi bor bo‘lsa — «Boshqa ilovalar»', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'share', { configurable: true, value: share });
    renderShare();
    fireEvent.click(screen.getByRole('button', { name: 'Ulashish' }));
    fireEvent.click(sheet().getByRole('button', { name: 'Boshqa ilovalar' }));
    expect(share).toHaveBeenCalledWith({ title: PRODUCT.name, text: PRODUCT.name, url: URL_UZ });
  });

  it('TC7: Esc va «Orqaga» — oyna yopiladi, fokus «Ulashish» ga qaytadi', async () => {
    renderShare();
    const open = screen.getByRole('button', { name: 'Ulashish' });
    fireEvent.click(open);
    fireEvent(dialogElement(), new Event('cancel', { cancelable: true }));
    await waitFor(() => expect(dialogElement()).not.toHaveAttribute('open'));
    expect(document.activeElement).toBe(open);
    fireEvent.click(open);
    act(() => window.history.back());
    await waitFor(() => expect(dialogElement()).not.toHaveAttribute('open'));
    expect(window.location.pathname).toBe('/uz/product/paxta-futbolka');
  });
});

describe('Ulashish — desktop (qator va markazdagi oyna)', () => {
  beforeEach(() => {
    media.desktop = true;
  });

  it('qatordagi «Havolani nusxalash» shu yerning o‘zida nusxalaydi (oyna ochilmaydi)', async () => {
    renderShare();
    const copy = within(row()).getByRole('button', { name: /Havolani nusxalash/ });
    await act(async () => {
      fireEvent.click(copy);
    });
    expect(writeText).toHaveBeenCalledWith(URL_UZ);
    expect(copy).toHaveTextContent('Nusxalandi');
    expect(row().querySelector('span[aria-live="polite"]')?.textContent?.trim()).toBe('Nusxalandi');
    expect(dialogElement()).not.toHaveAttribute('open');
    const telegram = within(row()).getByRole('link', { name: /Telegram/ });
    expect(params(telegram.getAttribute('href')).get('url')).toBe(URL_UZ);
    expect(within(row()).getByRole('link', { name: /WhatsApp/ })).toHaveAttribute('target', '_blank');
  });

  it('C: qatorda nusxalab bo‘lmasa — oyna havola belgilangan holda ochiladi', async () => {
    writeText.mockRejectedValue(new Error('denied'));
    renderShare();
    await act(async () => {
      fireEvent.click(within(row()).getByRole('button', { name: /Havolani nusxalash/ }));
    });
    expect(dialogElement()).toHaveAttribute('open');
    expect(sheet().getByRole('alert')).toHaveTextContent('Brauzer nusxalashga ruxsat bermadi');
    await waitFor(() => expect(document.activeElement).toBe(linkInput()));
    expect(linkInput().selectionEnd).toBe(URL_UZ.length);
  });

  it('TC6: «QR-kod» — QR skanerlansa mahsulot havolasi, yuklab olish fayli; Facebook; Esc fokusni qaytaradi', async () => {
    renderShare();
    const qrButton = within(row()).getByRole('button', { name: 'QR-kod' });
    // Qator 523 px ustunga sig'sin: QR — faqat ikonka, nomi ekran o'quvchi va sichqoncha uchun
    expect(qrButton).toHaveTextContent('');
    expect(qrButton).toHaveAttribute('title', 'QR-kod');
    fireEvent.click(qrButton);
    const qr = await sheet().findByRole('img', { name: 'Mahsulot havolasining QR-kodi' });
    expect(qr).toHaveAttribute('data-qr-url', URL_UZ);
    expect(scanSvg(qr)).toBe(URL_UZ);

    const download = sheet().getByRole('link', { name: 'QR-kodni yuklab olish' });
    expect(download).toHaveAttribute('download', 'tarvuz-market-paxta-futbolka-qr.svg');
    // Pastki o'ngdagi bildirishnoma uni yopmaydi (ustiga ko'tariladi)
    expect(download).toHaveAttribute('data-toast-avoid');
    expect(download.getAttribute('href')).toMatch(/^data:image\/svg\+xml;charset=utf-8,/);
    expect(
      params(
        sheet()
          .getByRole('link', { name: /Facebook/ })
          .getAttribute('href'),
      ).get('u'),
    ).toBe(URL_UZ);

    fireEvent(dialogElement(), new Event('cancel', { cancelable: true }));
    await waitFor(() => expect(dialogElement()).not.toHaveAttribute('open'));
    expect(document.activeElement).toBe(qrButton);
  });

  it('ruscha: qator va oyna matnlari', async () => {
    renderShare('ru', { ...PRODUCT, url: 'https://nafis.uz/ru/product/paxta-futbolka' });
    const group = screen.getByRole('group', { name: 'Поделиться' });
    expect(within(group).getByRole('button', { name: /Скопировать ссылку/ })).toBeInTheDocument();
    fireEvent.click(within(group).getByRole('button', { name: 'QR-код' }));
    expect(await sheet().findByRole('img', { name: 'QR-код ссылки на товар' })).toBeInTheDocument();
    expect(sheet().getByRole('link', { name: 'Скачать QR-код' })).toBeInTheDocument();
  });
});

describe('Ulashish — bildirishnoma oyna ichida (FE-13)', () => {
  afterEach(() => {
    act(() => resetToasts());
  });

  it('oflayn xabari nusxalash qatori va ulashish tugmalari ustiga ko‘tariladi (390 px)', async () => {
    // jsdom: `open` atributli <dialog> — modal (`:modal`), bildirishnomalar unga ko'chadi
    const matches = Element.prototype.matches;
    vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector: string) {
      return selector === ':modal' ? this instanceof HTMLDialogElement && this.open : matches.call(this, selector);
    });
    renderShare('uz', PRODUCT, true);
    fireEvent.click(screen.getByRole('button', { name: 'Ulashish' }));
    await act(async () => {
      await Promise.resolve();
    });
    const copyRow = sheet()
      .getByRole('button', { name: /Havolani nusxalash/ })
      .closest('[data-toast-avoid]')!;
    expect(copyRow).toContainElement(linkInput());
    const tiles = sheet()
      .getByRole('link', { name: /Telegram/ })
      .closest('[data-toast-avoid]')!;
    expect(tiles).toContainElement(sheet().getByRole('link', { name: /WhatsApp/ }));
    expect(tiles).not.toBe(copyRow);

    // 390×844: bildirishnoma pastdan 16 px, balandligi 60 (768–828); tugmalar 760–812, nusxalash 690–740
    const boxes = new Map<Element, [number, number]>([
      [tiles, [760, 812]],
      [copyRow, [690, 740]],
    ]);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const [top, bottom] = boxes.get(this) ?? [828, 828];
      return { top, bottom, left: 16, right: 374, width: 358, height: bottom - top, x: 16, y: top } as DOMRect;
    });
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(60);
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(844);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    const toasts = sheet().getByRole('region', { name: 'Bildirishnomalar' });
    expect(toasts).toHaveTextContent('Internet aloqasi yoʻq');
    // Tugmalar ustiga, u yerda nusxalash qatoriga tegadi — uning ustiga ham
    expect(toasts.style.getPropertyValue('--toast-lift')).toBe(`${828 - 690 + 12}px`);
  });
});
