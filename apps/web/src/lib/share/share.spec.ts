import decodeQR from 'qr/decode.js';
import { copyText, selectField } from './clipboard';
import {
  facebookShareHref,
  qrFileName,
  sharePreviewImage,
  telegramShareHref,
  urlHost,
  whatsappShareHref,
} from './links';
import { QR_QUIET_ZONE, qrModules, qrPath, qrPngDataUrl, qrSvgDataUrl, qrViewBoxSize, type QrModules } from './qr';

const URL_UZ = 'https://nafis.uz/uz/product/paxta-futbolka';
const NAME = 'Paxta futbolka & «oversize» #1';

/** Matritsani rasmga (RGBA) aylantirib dekoder bilan o'qiydi — telefon kamerasi ko'radigan narsa */
function scan(modules: QrModules, scale = 6): string {
  const size = modules.length * scale;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dark = modules[Math.floor(y / scale)]?.[Math.floor(x / scale)];
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = dark ? 0 : 255;
      data[i + 3] = 255;
    }
  }
  return decodeQR({ width: size, height: size, data });
}

/** SVG `path` dan matritsani qayta yig'adi (chizilgan kod aynan shu kataklar ekanini tekshirish uchun) */
function fromPath(path: string, size: number): QrModules {
  const grid = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  for (const [, x, y, width] of path.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
    for (let i = 0; i < Number(width); i += 1) grid[Number(y)]![Number(x) + i] = true;
  }
  return grid;
}

describe('Ulashish havolalari (TC5)', () => {
  it('Telegram: chat tanlash oynasi, havola va nom kodlangan', () => {
    const href = telegramShareHref({ url: URL_UZ, text: NAME });
    const parsed = new URL(href);
    expect(parsed.origin + parsed.pathname).toBe('https://t.me/share/url');
    expect(parsed.searchParams.get('url')).toBe(URL_UZ);
    expect(parsed.searchParams.get('text')).toBe(NAME);
  });

  it('WhatsApp: bitta xabarda nom va keyingi qatorda havola', () => {
    const parsed = new URL(whatsappShareHref({ url: URL_UZ, text: NAME }));
    expect(parsed.origin + parsed.pathname).toBe('https://wa.me/');
    expect(parsed.searchParams.get('text')).toBe(`${NAME}\n${URL_UZ}`);
  });

  it('Facebook: faqat havola', () => {
    expect(new URL(facebookShareHref(URL_UZ)).searchParams.get('u')).toBe(URL_UZ);
  });

  it('sayt nomi va QR fayl nomi', () => {
    expect(urlHost(URL_UZ)).toBe('nafis.uz');
    expect(urlHost('not a url')).toBe('');
    expect(qrFileName('paxta-futbolka')).toBe('tarvuz-market-paxta-futbolka-qr.png');
    expect(qrFileName('Ko‘ylak/Yozgi??', 'svg')).toBe('tarvuz-market-ko-ylak-yozgi-qr.svg');
    expect(qrFileName('***')).toBe('tarvuz-market-mahsulot-qr.png');
  });

  it('ko‘rinish rasmi: og:image, bo‘lmasa ≥ 800 px WebP varianti, bo‘lmasa asl fayl', () => {
    const photo = {
      url: 'http://m/p/original.jpg',
      sources: [
        { type: 'image/avif', srcset: 'http://m/p/w400.avif 400w, http://m/p/w800.avif 800w' },
        {
          type: 'image/webp',
          srcset: 'http://m/p/w400.webp 400w, http://m/p/w1200.webp 1200w, http://m/p/w800.webp 800w',
        },
      ],
    };
    expect(sharePreviewImage({ ogImage: { url: 'http://m/og.jpg' }, photo })).toBe('http://m/og.jpg');
    expect(sharePreviewImage({ ogImage: null, photo })).toBe('http://m/p/w800.webp');
    expect(sharePreviewImage({ ogImage: null, photo: { ...photo, sources: [] } })).toBe('http://m/p/original.jpg');
    expect(sharePreviewImage({ ogImage: null, photo: null })).toBeNull();
  });
});

describe('QR-kod (TC6)', () => {
  it('skanerlansa aynan mahsulot havolasi o‘qiladi (uz va ru, uzun slug)', () => {
    for (const url of [URL_UZ, 'https://nafis.uz/ru/product/khlopkovaya-futbolka-oversayz-belyy-razmer-xl-2026']) {
      const modules = qrModules(url);
      expect(scan(modules)).toBe(url);
      // Chiziladigan SVG yo'li ham aynan shu kod
      expect(scan(fromPath(qrPath(modules), qrViewBoxSize(modules)))).toBe(url);
    }
  });

  it('atrofida 4 katak oq hoshiya bor (hoshiyasiz kodni kameralar o‘qimaydi)', () => {
    const modules = qrModules(URL_UZ);
    const size = qrViewBoxSize(modules);
    expect(size).toBe(modules.length);
    for (let i = 0; i < QR_QUIET_ZONE; i += 1) {
      expect(modules[i]!.some(Boolean)).toBe(false);
      expect(modules[size - 1 - i]!.some(Boolean)).toBe(false);
      expect(modules.some((row) => row[i] || row[size - 1 - i])).toBe(false);
    }
    expect(modules[QR_QUIET_ZONE]!.some(Boolean)).toBe(true);
  });

  it('PNG: ≥ 1024 px, oq fon, har katak butun piksellar — skanerlansa mahsulot havolasi', () => {
    const modules = qrModules(URL_UZ);
    const size = modules.length;
    const fills: { x: number; y: number; width: number; height: number; color: string }[] = [];
    const context = {
      fillStyle: '',
      fillRect(x: number, y: number, width: number, height: number) {
        fills.push({ x, y, width, height, color: this.fillStyle });
      },
    };
    const getContext = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(context as unknown as CanvasRenderingContext2D);
    const toDataURL = vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,QR');

    expect(qrPngDataUrl(modules)).toBe('data:image/png;base64,QR');
    expect(toDataURL).toHaveBeenCalledWith('image/png');
    // Birinchi bo'yash — butun rasm oq fon: o'lchami shundan
    const background = fills[0]!;
    expect(background).toMatchObject({ x: 0, y: 0, color: 'white' });
    const { width, height } = background;
    expect(width).toBe(height);
    expect(width).toBeGreaterThanOrEqual(1024);
    expect(width % size).toBe(0);
    const scale = width / size;
    const grid = modules.map((row) => row.map(() => false));
    for (const fill of fills.slice(1)) {
      expect(fill).toMatchObject({ width: scale, height: scale, color: 'black' });
      grid[fill.y / scale]![fill.x / scale] = true;
    }
    expect(grid).toEqual(modules);
    expect(scan(grid)).toBe(URL_UZ);
    getContext.mockRestore();
    toDataURL.mockRestore();
  });

  it('canvas bo‘lmasa PNG o‘rniga SVG fayl beriladi', () => {
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const modules = qrModules(URL_UZ);
    expect(qrPngDataUrl(modules)).toBeNull();
    const svg = decodeURIComponent(qrSvgDataUrl(modules).replace(/^data:image\/svg\+xml;charset=utf-8,/, ''));
    expect(svg).toContain(`viewBox="0 0 ${modules.length} ${modules.length}"`);
    expect(svg).toContain(`d="${qrPath(modules)}"`);
    getContext.mockRestore();
  });
});

describe('Havolani nusxalash (TC4, C)', () => {
  const writeText = vi.fn<(text: string) => Promise<void>>();
  const execCommand = vi.fn<(command: string) => boolean>();
  let field: HTMLInputElement;

  beforeEach(() => {
    writeText.mockReset().mockResolvedValue(undefined);
    execCommand.mockReset().mockReturnValue(true);
    vi.stubGlobal('isSecureContext', true);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    Object.defineProperty(document, 'execCommand', { configurable: true, value: execCommand });
    field = document.createElement('input');
    field.readOnly = true;
    field.value = URL_UZ;
    document.body.appendChild(field);
  });

  afterEach(() => {
    field.remove();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, 'clipboard');
    Reflect.deleteProperty(document, 'execCommand');
  });

  it('bufer API si bor — havola yoziladi', async () => {
    await expect(copyText(URL_UZ, field)).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith(URL_UZ);
    expect(execCommand).not.toHaveBeenCalled();
  });

  it('ruxsat yo‘q — maydondagi havola belgilanib eski usulda nusxalanadi', async () => {
    writeText.mockRejectedValue(new DOMException('denied', 'NotAllowedError'));
    await expect(copyText(URL_UZ, field)).resolves.toBe(true);
    expect(execCommand).toHaveBeenCalledWith('copy');
    expect(document.activeElement).toBe(field);
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, URL_UZ.length]);
  });

  it('xavfsiz bo‘lmagan sahifa, maydonsiz — vaqtinchalik yashirin maydon, keyin fokus joyiga qaytadi', async () => {
    vi.stubGlobal('isSecureContext', false);
    const button = document.createElement('button');
    document.body.appendChild(button);
    button.focus();
    let copied = '';
    execCommand.mockImplementation(() => {
      copied = (document.activeElement as HTMLTextAreaElement).value;
      return true;
    });
    await expect(copyText(URL_UZ)).resolves.toBe(true);
    expect(writeText).not.toHaveBeenCalled();
    expect(copied).toBe(URL_UZ);
    expect(document.querySelector('textarea')).toBeNull();
    expect(document.activeElement).toBe(button);
    button.remove();
  });

  it('hech biri ishlamasa — false, havola maydonda belgilangan qoladi', async () => {
    writeText.mockRejectedValue(new Error('no'));
    execCommand.mockImplementation(() => {
      throw new Error('not supported');
    });
    await expect(copyText(URL_UZ, field)).resolves.toBe(false);
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, URL_UZ.length]);
  });

  it('selectField: fokus va butun matn belgilanadi', () => {
    selectField(field);
    expect(document.activeElement).toBe(field);
    expect(field.selectionEnd).toBe(URL_UZ.length);
  });
});
