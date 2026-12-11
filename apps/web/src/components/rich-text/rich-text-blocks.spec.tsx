import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { renderToString } from 'react-dom/server';
import { ProductRichText } from '@/components/product/ProductRichText';
import { VideoEmbed } from '@/components/product/VideoEmbed';
import { getMessages } from '@/i18n';
import type { Locale } from '@/i18n/config';
import { I18nProvider } from '@/i18n/provider';
import type { EditorNode } from '@/lib/api/types';
import { parseInstagram } from './media';
import { hasRichContent, RichText } from './RichText';

/*
 * FE-12: muharrirning har bir bloki saytda (docs/editor.md, TZ 6.1) — mahsulot (`ProductRichText`) va statik sahifa
 * (`RichText`). TC1–TC7, S va C qatorlari docs/cards/3_fe.txt `@FE-12` dan.
 */

const fetchMock = vi.fn(() => Promise.resolve(new Response(null, { status: 202 })));
beforeEach(() => {
  fetchMock.mockClear();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

// jsdom'da <dialog> modal rejimi yo'q (product.spec bilan bir xil)
beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, writable: true, value: vi.fn() });
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.setAttribute('open', '');
    },
  });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    },
  });
});
afterAll(() => {
  delete (HTMLElement.prototype as Partial<HTMLElement>).scrollTo;
  delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>).showModal;
  delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>).close;
});

const MEDIA = 'http://localhost:9100/nafis-media/media/2026/12';
const text = (value: string, marks?: EditorNode['marks']): EditorNode => ({ type: 'text', text: value, marks });
const p = (...content: EditorNode[]): EditorNode => ({ type: 'paragraph', content });
const doc = (...content: EditorNode[]): EditorNode => ({ type: 'doc', content });
const image = (name: string, attrs: Record<string, unknown> = {}): EditorNode => ({
  type: 'image',
  attrs: { src: `${MEDIA}/${name}.jpg`, alt: name, ...attrs },
});
const cell = (value: string, type = 'tableCell', attrs: Record<string, unknown> = {}): EditorNode => ({
  type,
  attrs: { colspan: 1, rowspan: 1, colwidth: null, ...attrs },
  content: [p(text(value))],
});
const row = (...cells: EditorNode[]): EditorNode => ({ type: 'tableRow', content: cells });

const renderProduct = (value: EditorNode, locale: Locale = 'uz') =>
  render(
    <I18nProvider locale={locale} messages={getMessages(locale)}>
      <ProductRichText doc={value} locale={locale} fallbackAlt="Futbolka" />
    </I18nProvider>,
  );

describe('TC2: matn formati — sarlavhalar, belgilar, rang, tekislash, havola', () => {
  const formatted = doc(
    { type: 'heading', attrs: { level: 2, textAlign: 'center' }, content: [text('H2 markazda')] },
    { type: 'heading', attrs: { level: 3, textAlign: 'right' }, content: [text('H3 oʻngda')] },
    { type: 'heading', attrs: { level: 4 }, content: [text('H4')] },
    { type: 'heading', attrs: { level: 2 }, content: [] },
    p(
      text('qalin', [{ type: 'bold' }]),
      text('kursiv', [{ type: 'italic' }]),
      text('tagi', [{ type: 'underline' }]),
      text('ustidan', [{ type: 'strike' }]),
      text('qizil', [{ type: 'textStyle', attrs: { color: '#c73e15' } }]),
      text('fon', [{ type: 'highlight', attrs: { color: '#fbf1dc' } }]),
    ),
    { type: 'paragraph', attrs: { textAlign: 'justify' }, content: [text('kenglik boʻyicha')] },
    p(
      text('reklama', [{ type: 'link', attrs: { href: 'https://partner.uz/', rel: 'sponsored nofollow onclick' } }]),
      text(' '),
      text('ichki', [{ type: 'link', attrs: { href: '/promotions', rel: 'nofollow' } }]),
    ),
  );

  it('statik sahifa: H2–H4 darajasi o‘zgarmaydi, tekislash, belgilar va ranglar', () => {
    const { container } = render(<RichText locale="uz" doc={formatted} />);
    expect(screen.getByRole('heading', { level: 2, name: 'H2 markazda' })).toHaveClass('text-center');
    expect(screen.getByRole('heading', { level: 3, name: 'H3 oʻngda' })).toHaveClass('text-right');
    expect(screen.getByRole('heading', { level: 4, name: 'H4' })).toBeInTheDocument();
    // Matnsiz sarlavha chiqmaydi (ekran o'quvchida bo'sh sarlavha qolmaydi)
    expect(screen.getAllByRole('heading')).toHaveLength(3);
    expect(screen.getByText('qalin').tagName).toBe('STRONG');
    expect(screen.getByText('kursiv').tagName).toBe('EM');
    expect(screen.getByText('tagi').tagName).toBe('U');
    expect(screen.getByText('ustidan').tagName).toBe('S');
    expect(screen.getByText('qizil')).toHaveStyle({ color: '#c73e15' });
    expect(screen.getByText('fon').tagName).toBe('MARK');
    expect(screen.getByText('fon')).toHaveStyle({ backgroundColor: '#fbf1dc' });
    expect(screen.getByText('kenglik boʻyicha')).toHaveClass('text-justify');
    expect(container.querySelectorAll('h2, h3, h4')).toHaveLength(3);
  });

  it('havola: admin qo‘ygan nofollow/sponsored saqlanadi, noma’lum qiymat tashlanadi', () => {
    render(<RichText locale="uz" doc={formatted} />);
    const external = screen.getByRole('link', { name: 'reklama' });
    expect(external).toHaveAttribute('rel', 'noopener noreferrer sponsored nofollow');
    expect(external).toHaveAttribute('target', '_blank');
    const internal = screen.getByRole('link', { name: 'ichki' });
    expect(internal).toHaveAttribute('href', '/uz/promotions');
    expect(internal).toHaveAttribute('rel', 'nofollow');
  });

  it('mahsulot: sarlavhalar bir daraja pastda (h1 — nom, h2 — «Tavsif»), maketdagi o‘lcham', () => {
    renderProduct(formatted);
    const h2 = screen.getByRole('heading', { level: 3, name: 'H2 markazda' });
    // Maket Product: muharrir H2 — 17/24, 700; desktopda 20/28
    expect(h2).toHaveClass('text-h3', 'font-bold', 'md:text-xl', 'text-center');
    expect(screen.getByRole('heading', { level: 4, name: 'H3 oʻngda' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 5, name: 'H4' })).toBeInTheDocument();
  });
});

describe('TC3, S: jadval — birlashgan kataklar buzilmaydi, gorizontal suriladi, chegarasi ko‘rinadi', () => {
  const merged = doc({
    type: 'table',
    content: [
      row(cell('Oʻlcham', 'tableHeader', { rowspan: 2 }), cell('Oʻlchovlar, sm', 'tableHeader', { colspan: 2 })),
      row(cell('Koʻkrak', 'tableHeader'), cell('Bel', 'tableHeader')),
      row(cell('S–M', 'tableHeader', { rowspan: 2 }), cell('96'), cell('80')),
      row(cell('100'), cell('84')),
    ],
  });

  it('rowspan/colspan saqlanadi; birinchi qatorda pastga birlashgan katak bo‘lsa <thead> yo‘q (kesilmasin)', () => {
    render(<RichText locale="uz" doc={merged} />);
    const table = screen.getByRole('table');
    expect(table.querySelector('thead')).toBeNull();
    expect(screen.getByRole('columnheader', { name: 'Oʻlcham' })).toHaveAttribute('rowspan', '2');
    expect(screen.getByRole('columnheader', { name: 'Oʻlchovlar, sm' })).toHaveAttribute('colspan', '2');
    expect(screen.getByRole('rowheader', { name: 'S–M' })).toHaveAttribute('rowspan', '2');
    expect(table.querySelectorAll('tr')).toHaveLength(4);
  });

  it('sarlavha turi qatorga qarab: faqat sarlavhali qator — ustun nomi (ikkinchi qavat ham), aralash qator — qator nomi', () => {
    render(<RichText locale="uz" doc={merged} />);
    // Ikki qavatli sarlavhaning ikkinchi qatori (rowspan tufayli <thead> da emas) — ustun nomlari
    expect(screen.getByRole('columnheader', { name: 'Koʻkrak' })).toHaveAttribute('scope', 'col');
    expect(screen.getByRole('columnheader', { name: 'Bel' })).toHaveAttribute('scope', 'col');
    expect(screen.getByRole('rowheader', { name: 'S–M' })).toHaveAttribute('scope', 'row');
  });

  it('kalit–qiymat jadvali (birinchi qatorda ham th + td) — th qator nomi', () => {
    render(
      <RichText
        locale="uz"
        doc={doc({
          type: 'table',
          content: [
            row(cell('Material', 'tableHeader'), cell('Paxta')),
            row(cell('Rang', 'tableHeader'), cell('Qora')),
          ],
        })}
      />,
    );
    expect(screen.getByRole('rowheader', { name: 'Material' })).toHaveAttribute('scope', 'row');
    expect(screen.getByRole('rowheader', { name: 'Rang' })).toHaveAttribute('scope', 'row');
    expect(screen.queryAllByRole('columnheader')).toHaveLength(0);
  });

  it('qatorlar orasida chiziq har katakda (tik chiziq yo‘q — maket), jadval cheti yashirin — birlashgan katak ustidan chiziq o‘tmaydi', () => {
    render(<RichText locale="uz" doc={merged} />);
    const table = screen.getByRole('table');
    expect(table).toHaveClass('border-collapse', 'border-hidden');
    for (const node of table.querySelectorAll('th, td')) {
      expect(node).toHaveClass('border-t', 'border-line', 'px-3', 'py-2.5');
      expect(node).not.toHaveClass('border-l');
      expect(node.className).not.toContain('md:px-4');
    }
    // Chiziq <tr> da emas — aks holda pastga birlashgan katak ustidan ham o'tardi
    for (const tr of table.querySelectorAll('tr')) expect(tr).not.toHaveAttribute('class');
    // Tashqi chegara va surilish — o'ramda (`relative`: sr-only matn sahifani kengaytirmaydi)
    const region = screen.getByRole('region', { name: 'Jadval' });
    expect(region).toHaveClass('relative', 'overflow-x-auto', 'border', 'border-line', 'rounded-field');
    expect(region.className).not.toContain('md:rounded-card');
  });

  it('mahsulot: jadval mazmun eniga qarab (o‘z ichida suriladi), sarlavha qatori <thead>; desktopda maket o‘lchami', () => {
    renderProduct(
      doc({
        type: 'table',
        content: [row(cell('Oʻlcham', 'tableHeader'), cell('Koʻkrak', 'tableHeader')), row(cell('M'), cell('110'))],
      }),
    );
    const table = screen.getByRole('table');
    expect(table).toHaveClass('w-max', 'min-w-full', 'text-sm', 'leading-5', 'md:text-[15px]', 'md:leading-[22px]');
    expect(table.querySelectorAll('thead th[scope="col"]')).toHaveLength(2);
    // Maket DesktopProduct: katak 12px 16px, radius 14, tik chiziq yo'q; telefonda (Product) 10px 12px, radius 12
    for (const node of table.querySelectorAll('th, td')) {
      expect(node).toHaveClass('px-3', 'py-2.5', 'md:px-4', 'md:py-3', 'border-t');
      expect(node).not.toHaveClass('border-l');
    }
    expect(screen.getByRole('region', { name: 'Jadval' })).toHaveClass('rounded-field', 'md:rounded-card');
  });
});

describe('TC4: galereya — 2, 3, 4 rasm to‘g‘ri joylashadi, bosilsa kattalashadi', () => {
  const gallery = (count: number) => ({
    type: 'gallery',
    content: Array.from({ length: count }, (_, index) => image(`g${index + 1}`)),
  });

  it.each([
    [2, 'grid-cols-2'],
    [3, 'grid-cols-3'],
    [4, 'grid-cols-2'],
  ])('statik sahifa: %i ta rasm — %s; rasm bosilsa asl fayl yangi oynada (JS siz)', (count, columns) => {
    const { container } = render(<RichText locale="uz" doc={doc(gallery(count))} />);
    const grid = container.querySelector('.grid');
    expect(grid).toHaveClass(columns);
    expect(grid).not.toHaveClass('md:grid-cols-4');
    const links = within(grid as HTMLElement).getAllByRole('link');
    expect(links).toHaveLength(count);
    expect(links[0]).toHaveAttribute('href', `${MEDIA}/g1.jpg`);
    expect(links[0]).toHaveAttribute('target', '_blank');
    expect(links[0]).toHaveAccessibleName('Kattalashtirish: g1');
  });

  it('mahsulot: 4 ta rasm desktopda bir qatorda; bosilsa oyna ochiladi (2-rasmdan), Esc/yopish — fokus rasmga qaytadi', () => {
    const { container } = renderProduct(doc(gallery(4)));
    expect(container.querySelector('.grid')).toHaveClass('grid-cols-2', 'md:grid-cols-4');
    const second = screen.getByRole('link', { name: 'Kattalashtirish: g2' });
    fireEvent.click(second);
    const dialog = screen.getByRole('dialog', { name: 'Futbolka' });
    expect(within(dialog).getByText('2 / 4')).toBeInTheDocument();
    expect(
      within(dialog)
        .getAllByRole('img')
        .map((img) => img.getAttribute('src')),
    ).toEqual([1, 2, 3, 4].map((n) => `${MEDIA}/g${n}.jpg`));
    act(() => (dialog as HTMLDialogElement).close());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(second).toHaveFocus();
  });

  it('Ctrl/⌘ bilan bosilsa — brauzer o‘zi yangi oynada ochadi, oyna ochilmaydi', () => {
    renderProduct(doc(gallery(2)));
    fireEvent.click(screen.getByRole('link', { name: 'Kattalashtirish: g1' }), { ctrlKey: true });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('noto‘g‘ri manzilli rasm tashlanadi: qolgan bitta rasm — oddiy rasm, ustunlar to‘g‘ri sanaladi', () => {
    const { container } = render(
      <RichText
        locale="uz"
        doc={doc(
          { type: 'gallery', content: [image('a'), { type: 'image', attrs: { src: 'data:image/png;base64,AAAA' } }] },
          { type: 'gallery', content: [image('b'), image('c'), { type: 'image', attrs: { src: 'javascript:x' } }] },
        )}
      />,
    );
    const grids = container.querySelectorAll('.grid');
    expect(grids).toHaveLength(1);
    expect(grids[0]).toHaveClass('grid-cols-2');
    expect(container.querySelectorAll('img')).toHaveLength(3);
    expect(container.innerHTML).not.toContain('data:');
    expect(container.innerHTML).not.toContain('javascript:');
  });
});

describe('S, C: rasm — 100% ga moslashadi, alt bo‘lmasa mahsulot nomi, joyi oldindan ajratiladi', () => {
  it('statik sahifa: keng rasm ekranga sig‘adi (max-w-full, h-auto), joylashuv, izoh', () => {
    render(
      <RichText
        locale="uz"
        doc={doc(image('keng', { width: 2400, height: 1200, align: 'center', caption: 'Izoh', alt: 'Keng rasm' }))}
      />,
    );
    const img = screen.getByRole('img', { name: 'Keng rasm' });
    expect(img).toHaveClass('max-w-full', 'h-auto');
    expect(img).toHaveAttribute('loading', 'lazy');
    expect(img.closest('figure')).toHaveClass('mx-auto');
    expect(screen.getByText('Izoh').tagName).toBe('FIGCAPTION');
  });

  it('C: mahsulotda alt-matnsiz va izohsiz rasm — mahsulot nomi; izoh bo‘lsa — izoh', () => {
    renderProduct(doc(image('a', { alt: '' }), image('b', { alt: null, caption: 'Mato yaqindan' })));
    expect(screen.getByRole('img', { name: 'Futbolka' })).toHaveAttribute('src', `${MEDIA}/a.jpg`);
    expect(screen.getByRole('img', { name: 'Mato yaqindan' })).toHaveAttribute('src', `${MEDIA}/b.jpg`);
  });

  it('mahsulot: o‘lchami ma‘lum rasm uchun joy oldindan ajratiladi (gidratsiyagacha ham), JS siz — <noscript>', () => {
    const html = renderToString(
      <I18nProvider locale="uz" messages={getMessages('uz')}>
        <ProductRichText doc={doc(image('o', { width: 800, height: 600 }))} locale="uz" fallbackAlt="Futbolka" />
      </I18nProvider>,
    );
    expect(html).toMatch(
      /<span class="block max-w-full rounded-card bg-placeholder" style="width:800px;aspect-ratio:800 \/ 600">/,
    );
    // Rasm (va kattalashtirish havolasi) faqat <noscript> ichida — LCP bilan tarmoqni bo'lishmaydi
    expect(html.replace(/<noscript>[\s\S]*?<\/noscript>/g, '')).not.toContain(`${MEDIA}/o.jpg`);
    expect(html).toContain(`<noscript><a href="${MEDIA}/o.jpg"`);
  });

  it('mahsulot: markazdagi (mx-auto) o‘lchamli rasmning figure’i ham ustundan kengaymaydi (telefonda siljish yo‘q)', () => {
    // figure flex ichida `mx-auto` bilan mazmuniga qarab kengayadi; 700 px qutini o'rab, 375 px ekranni kengaytirgan edi
    const { container } = renderProduct(doc(image('m', { width: 700, height: 400, align: 'center' })));
    const figure = container.querySelector('figure');
    expect(figure).toHaveClass('mx-auto', 'max-w-full');
  });
});

describe('FE-14 TC7, FE-12 Q: tavsif rasmlari — AVIF/WebP variantlari, lazy, o‘lchami berilgan (asl fayl — zaxira)', () => {
  /**
   * API saytga beradigan fayl ma'lumoti (docs/editor.md): asl o'lcham va siqilgan variantlar — API dagidek faqat
   * fayl enigacha (400/800/1200/1600, `image-pipeline.ts`; 400 px dan tor faylda — o'z eni)
   */
  const variantWidths = (width: number) => {
    const widths = [400, 800, 1200, 1600].filter((size) => size <= width);
    return widths.length ? widths : [width];
  };
  const srcsetOf = (name: string, ext: 'avif' | 'webp', width: number) =>
    variantWidths(width)
      .map((size) => `${MEDIA}/${name}/w${size}.${ext} ${size}w`)
      .join(', ');
  const file = (name: string, width = 2560, height = 1920) => ({
    naturalWidth: width,
    naturalHeight: height,
    sources: [
      { type: 'image/avif', srcset: srcsetOf(name, 'avif', width) },
      { type: 'image/webp', srcset: srcsetOf(name, 'webp', width) },
    ],
  });
  const sourcesOf = (img: Element) =>
    [...(img.closest('picture')?.querySelectorAll('source') ?? [])].map((source) => ({
      type: source.getAttribute('type'),
      srcset: source.getAttribute('srcset'),
      sizes: source.getAttribute('sizes'),
    }));
  const COLUMN = '(min-width: 900px) 780px, calc(100vw - 32px)';

  it('mahsulot: o‘lchamsiz rasm — <picture> (avval AVIF, keyin WebP), asl fayl zaxira, fayl o‘lchami bilan joy ajratiladi', () => {
    const { container } = renderProduct(doc(image('a', { alt: 'Sumka', ...file('a') })));
    const img = screen.getByRole('img', { name: 'Sumka' });
    expect(img).toHaveAttribute('src', `${MEDIA}/a.jpg`);
    expect(img).toHaveAttribute('width', '2560');
    expect(img).toHaveAttribute('height', '1920');
    expect(img).toHaveAttribute('loading', 'lazy');
    // 2560 px lik faylda 1600w bor — u ustunni 2x ekranda ham qoplaydi, ~1 MB lik asl fayl nomzod emas
    expect(sourcesOf(img)).toEqual([
      {
        type: 'image/avif',
        srcset: `${MEDIA}/a/w400.avif 400w, ${MEDIA}/a/w800.avif 800w, ${MEDIA}/a/w1200.avif 1200w, ${MEDIA}/a/w1600.avif 1600w`,
        sizes: COLUMN,
      },
      { type: 'image/webp', srcset: srcsetOf('a', 'webp', 2560), sizes: COLUMN },
    ]);
    // <picture> joylashuvga ta'sir qilmaydi; joy gidratsiyagacha ham ajratilgan (asl eni, ustundan oshmaydi)
    expect(img.closest('picture')).toHaveClass('contents');
    const box = container.querySelector('figure > span') as HTMLElement;
    expect(box).toHaveClass('block', 'max-w-full');
    expect(box.style.width).toBe('2560px');
    expect(box.style.aspectRatio).toBe('2560 / 1920');
    expect(img).toHaveClass('block', 'size-full');
  });

  it('50% eni (telefonda 179 px) — sizes ustunning yarmi; faqat eni berilgan rasm — bo‘yi fayl nisbatidan', () => {
    const { container } = renderProduct(
      doc(
        image('yarim', { width: '50%', caption: 'Izoh', ...file('yarim') }),
        image('tor', { width: 300, ...file('tor') }),
      ),
    );
    const half = screen.getByRole('img', { name: 'yarim' });
    const narrow = screen.getByRole('img', { name: 'tor' });
    expect(sourcesOf(half)[0]?.sizes).toBe('(min-width: 900px) 390px, calc((100vw - 32px) * 0.5)');
    expect(half.closest('figure')).toHaveStyle({ width: '50%' });
    expect(half.closest('figure > span')).toHaveStyle({ width: '100%' });
    expect(container.querySelectorAll('img')).toHaveLength(2);
    expect(narrow).toHaveAttribute('width', '300');
    expect(narrow).toHaveAttribute('height', '225');
    expect(sourcesOf(narrow)[0]?.sizes).toBe('(max-width: 331px) calc(100vw - 32px), 300px');
  });

  it.each([
    [2, '(min-width: 900px) 390px, calc((100vw - 32px) / 2)'],
    [3, '(min-width: 900px) 260px, calc((100vw - 32px) / 3)'],
    [4, '(min-width: 900px) 195px, calc((100vw - 32px) / 2)'],
  ])('mahsulot galereyasi (%i rasm): har katak — o‘z eniga yetadigan variant', (count, sizes) => {
    const { container } = renderProduct(
      doc({
        type: 'gallery',
        content: Array.from({ length: count }, (_, index) => image(`g${index}`, file(`g${index}`))),
      }),
    );
    const images = [...container.querySelectorAll('img')];
    expect(images).toHaveLength(count);
    for (const img of images) {
      expect(sourcesOf(img).map((source) => source.sizes)).toEqual([sizes, sizes]);
      expect(img).toHaveAttribute('loading', 'lazy');
      expect(img).toHaveAttribute('width', '2560');
    }
  });

  it('kattalashtirish oynasi ham variantlarni oladi (×2.5 — asl fayl)', () => {
    renderProduct(doc(image('z', { alt: 'Mato', ...file('z') })));
    fireEvent.click(screen.getByRole('link', { name: 'Kattalashtirish: Mato' }));
    const dialog = screen.getByRole('dialog', { name: 'Futbolka' });
    const sources = [...dialog.querySelectorAll('source')].map((source) => source.getAttribute('srcset'));
    expect(sources[0]).toBe(`${srcsetOf('z', 'avif', 2560)}, ${MEDIA}/z.jpg 2560w`);
  });

  it('FE-12 S: tor fayl (infografika 691×2560, o‘lchamlar jadvali 1000 px) — asl fayl ham nomzod, 400w cho‘zilmaydi', () => {
    renderProduct(
      doc(
        image('info', { alt: 'Infografika', ...file('info', 691, 2560) }),
        image('jadval', { alt: 'O‘lchamlar', width: 300, ...file('jadval', 1000, 700) }),
      ),
    );
    const info = screen.getByRole('img', { name: 'Infografika' });
    expect(info).toHaveAttribute('width', '691');
    expect(info).toHaveAttribute('height', '2560');
    // Desktopda 691 px, 3x telefonda ~1074 px kerak: 400w yetmaydi — brauzer asl faylni (691w) oladi
    const sizes = '(max-width: 722px) calc(100vw - 32px), 691px';
    expect(sourcesOf(info)).toEqual([
      { type: 'image/avif', srcset: `${MEDIA}/info/w400.avif 400w, ${MEDIA}/info.jpg 691w`, sizes },
      { type: 'image/webp', srcset: `${MEDIA}/info/w400.webp 400w, ${MEDIA}/info.jpg 691w`, sizes },
    ]);
    // Admin 300 px bergan: 3x ekranda 900 px kerak — 800w dan keyin asl fayl (1000w)
    const table = screen.getByRole('img', { name: 'O‘lchamlar' });
    expect(sourcesOf(table).map((source) => source.srcset)).toEqual([
      `${MEDIA}/jadval/w400.avif 400w, ${MEDIA}/jadval/w800.avif 800w, ${MEDIA}/jadval.jpg 1000w`,
      `${MEDIA}/jadval/w400.webp 400w, ${MEDIA}/jadval/w800.webp 800w, ${MEDIA}/jadval.jpg 1000w`,
    ]);
  });

  it('statik sahifa va galereya katagi ham tor faylda asl faylni nomzod qiladi', () => {
    render(
      <RichText
        locale="uz"
        doc={doc({ type: 'gallery', content: [image('t1', file('t1', 900, 900)), image('t2', file('t2', 900, 900))] })}
      />,
    );
    const cell = screen.getByRole('img', { name: 't1' });
    expect(sourcesOf(cell)[0]?.srcset).toBe(
      `${MEDIA}/t1/w400.avif 400w, ${MEDIA}/t1/w800.avif 800w, ${MEDIA}/t1.jpg 900w`,
    );
  });

  it.each([
    ['1600 px dan keng fayl (1600w bor)', 2560],
    ['eni variantga teng', 1200],
    ['400 px dan tor (variant — o‘z eni)', 300],
  ])('asl fayl qo‘shilmaydi: %s', (_, width) => {
    renderProduct(doc(image('k', { alt: 'Rasm', ...file('k', width, 600) })));
    const srcsets = sourcesOf(screen.getByRole('img', { name: 'Rasm' })).map((source) => source.srcset);
    expect(srcsets).toEqual([srcsetOf('k', 'avif', width), srcsetOf('k', 'webp', width)]);
    expect(srcsets.join(' ')).not.toContain(`${MEDIA}/k.jpg`);
  });

  it('siqilmoqda (variant yo‘q) — asl fayl, lekin o‘lchami berilgan (matn sakramaydi); eski yozuv — avvalgidek', () => {
    const { container } = renderProduct(
      doc(image('kutilmoqda', { naturalWidth: 1200, naturalHeight: 900, sources: [] }), image('eski')),
    );
    const [pending, old] = [...container.querySelectorAll('img')];
    expect(container.querySelector('picture')).toBeNull();
    expect(pending).toHaveAttribute('src', `${MEDIA}/kutilmoqda.jpg`);
    expect(pending).toHaveAttribute('width', '1200');
    expect(pending).toHaveAttribute('height', '900');
    expect(old).not.toHaveAttribute('width');
  });

  it('statik sahifa (ADM-11) — o‘sha renderer: <picture>, o‘lcham, galereya havolasi asl faylni ochadi', () => {
    const { container } = render(
      <RichText
        locale="uz"
        doc={doc(image('s', { alt: 'Ustaxona', ...file('s', 1600, 900) }), {
          type: 'gallery',
          content: [image('g1', file('g1')), image('g2', file('g2'))],
        })}
      />,
    );
    const img = screen.getByRole('img', { name: 'Ustaxona' });
    expect(img).toHaveAttribute('width', '1600');
    expect(img).toHaveAttribute('height', '900');
    expect(img).toHaveClass('h-auto', 'max-w-full');
    expect(sourcesOf(img)).toHaveLength(2);
    const link = screen.getByRole('link', { name: 'Kattalashtirish: g1' });
    expect(link).toHaveAttribute('href', `${MEDIA}/g1.jpg`);
    expect(link.querySelector('picture source')).toHaveAttribute('type', 'image/avif');
    expect(container.querySelectorAll('picture')).toHaveLength(3);
  });

  it('noto‘g‘ri manba (boshqa tur, javascript:, kengliksiz nomzod) tashlanadi — rasm asl fayl bilan chiqadi', () => {
    const { container } = render(
      <RichText
        locale="uz"
        doc={doc(
          image('x', {
            naturalWidth: 'katta',
            sources: [
              { type: 'text/html', srcset: `${MEDIA}/x/w400.html 400w` },
              { type: 'image/avif', srcset: 'javascript:alert(1) 400w' },
              { type: 'image/webp', srcset: `${MEDIA}/x/w400.webp` },
              { type: 'image/webp', srcset: `${MEDIA}/x/w400.webp 400w, data:image/webp;base64,AAAA 800w` },
              'image/avif',
              null,
            ],
          }),
        )}
      />,
    );
    expect(container.querySelector('picture')).toBeNull();
    expect(container.querySelector('img')).toHaveAttribute('src', `${MEDIA}/x.jpg`);
    expect(container.querySelector('img')).not.toHaveAttribute('width');
    expect(container.innerHTML).not.toMatch(/javascript:|data:|text\/html/);
  });
});

describe('TC5: video — YouTube, Reels, fayl: ijro etiladi, o‘zi boshlanmaydi', () => {
  it('statik sahifa: Instagram Reels — Instagram pleyeri (lazy iframe, manzil faqat koddan)', () => {
    const { container } = render(
      <RichText
        locale="uz"
        doc={doc({ type: 'instagram', attrs: { src: 'https://www.instagram.com/reel/Dabg9j1xNHM/' } })}
      />,
    );
    const frame = container.querySelector('iframe');
    expect(frame).toHaveAttribute('src', 'https://www.instagram.com/reel/Dabg9j1xNHM/embed/');
    expect(frame).toHaveAttribute('loading', 'lazy');
    expect(frame).toHaveAttribute('title', 'Instagram Reels');
    expect(frame?.getAttribute('src')).not.toContain('autoplay');
    // Balandlik enga bog'liq (4:5 + 208 px) — JS siz ham Instagram'ning o'z pleyeri to'liq ko'rinadi. Padding
    // foizi ota-element eni bo'yicha: en cheklovi tashqi qutida, foiz ichkisida (aks holda keng ekranda cho'ziladi)
    const box = frame?.parentElement as HTMLElement;
    expect(box.style.paddingBottom).toBe('calc(125% + 208px)');
    expect(box.style.maxWidth).toBe('');
    expect(box.parentElement).toHaveStyle({ maxWidth: '400px' });
    expect(box.parentElement?.style.paddingBottom).toBe('');
  });

  it('parseInstagram: Reels, /reels/, /tv/, post; boshqa sayt, http, port, qo‘shimcha yo‘l — null', () => {
    expect(parseInstagram('https://www.instagram.com/reel/Dabg9j1xNHM/')).toEqual({
      kind: 'instagram',
      path: 'reel',
      code: 'Dabg9j1xNHM',
    });
    expect(parseInstagram('https://instagram.com/reels/Dabg9j1xNHM')?.path).toBe('reel');
    expect(parseInstagram('https://www.instagram.com/tv/Dabg9j1xNHM/')?.path).toBe('reel');
    expect(parseInstagram('https://www.instagram.com/p/Dabg9j1xNHM/embed/captioned/')?.path).toBe('p');
    for (const bad of [
      'http://www.instagram.com/reel/Dabg9j1xNHM/',
      'https://www.instagram.com.evil.uz/reel/Dabg9j1xNHM/',
      'https://evil.uz/reel/Dabg9j1xNHM/',
      'https://www.instagram.com:8443/reel/Dabg9j1xNHM/',
      'https://www.instagram.com/reel/Dab"onload=x/',
      'https://www.instagram.com/reel/Dabg9j1xNHM/../../evil',
      'https://user@www.instagram.com/reel/Dabg9j1xNHM/',
      'javascript:alert(1)',
      null,
    ]) {
      expect(parseInstagram(bad)).toBeNull();
    }
  });

  it('mahsulot: YouTube va Reels — avval muqova, bosilganda pleyer; video fayl — preload none, autoplay yo‘q', () => {
    const { container } = renderProduct(
      doc(
        { type: 'youtube', attrs: { src: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', start: 30 } },
        { type: 'instagram', attrs: { src: 'https://www.instagram.com/reel/Dabg9j1xNHM/' } },
        { type: 'video', attrs: { src: `${MEDIA}/v.mp4`, poster: `${MEDIA}/poster.jpg` } },
      ),
    );
    // Sahifa ochilganda hech qanday pleyer (iframe) yo'q
    expect(container.querySelectorAll('iframe')).toHaveLength(0);
    const video = container.querySelector('video');
    expect(video).toHaveAttribute('preload', 'none');
    expect(video).not.toHaveAttribute('autoplay');
    expect(video).toHaveAttribute('poster', `${MEDIA}/poster.jpg`);

    fireEvent.click(screen.getByRole('link', { name: 'Videoni koʻrish: Futbolka (Instagram)' }));
    const reels = container.querySelector('iframe');
    expect(reels).toHaveAttribute('src', 'https://www.instagram.com/reel/Dabg9j1xNHM/embed/');
    expect(reels).toHaveFocus();

    fireEvent.click(screen.getByRole('link', { name: 'Videoni koʻrish: Futbolka' }));
    expect(container.querySelector('iframe[src*="youtube-nocookie.com"]')).toHaveAttribute(
      'src',
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&playsinline=1&rel=0&start=30',
    );
  });

  it('Reels pleyeri Instagram aytgan balandlikni oladi; boshqa manbadan kelgan xabar e’tiborsiz', () => {
    const { container } = renderProduct(
      doc({ type: 'instagram', attrs: { src: 'https://www.instagram.com/reel/Dabg9j1xNHM/' } }),
    );
    const facade = screen.getByRole('link', { name: /Instagram/ });
    // Muqova ham xuddi shunday: en cheklovi tashqi qutida, padding foizi ichkisida
    expect(facade.style.paddingBottom).toBe('calc(125% + 208px)');
    expect(facade.style.maxWidth).toBe('');
    expect(facade.parentElement).toHaveStyle({ maxWidth: '400px' });
    fireEvent.click(facade);
    const frame = container.querySelector('iframe') as HTMLIFrameElement;
    const box = frame.parentElement as HTMLElement;
    expect(box.style.paddingBottom).toBe('calc(125% + 208px)');
    expect(box.parentElement).toHaveStyle({ maxWidth: '400px' });
    const measure = (origin: string, source: MessageEventSource | null, height: number) =>
      act(() => {
        window.dispatchEvent(
          new MessageEvent('message', {
            origin,
            source,
            data: JSON.stringify({ type: 'MEASURE', details: { height } }),
          }),
        );
      });
    measure('https://evil.uz', frame.contentWindow, 5000);
    expect(box.style.height).toBe('');
    measure('https://www.instagram.com', frame.contentWindow, 656);
    expect(box.style.height).toBe('656px');
  });
});

describe('C: video o‘chirilgan bo‘lsa — xabar, sahifa buzilmaydi', () => {
  const wrap = (children: ReactNode) => (
    <I18nProvider locale="uz" messages={getMessages('uz')}>
      {children}
    </I18nProvider>
  );

  it('YouTube: muqova o‘rniga 120×90 bo‘sh rasm (o‘chirilgan video) — «Video mavjud emas»', () => {
    const { container } = render(
      wrap(
        <VideoEmbed video={{ kind: 'youtube', id: 'aaaaaaaaaaa', start: 0 }} title="Futbolka" playLabel="Koʻrish" />,
      ),
    );
    const thumb = container.querySelector('img') as HTMLImageElement;
    Object.defineProperty(thumb, 'complete', { value: true });
    Object.defineProperty(thumb, 'naturalWidth', { value: 120 });
    Object.defineProperty(thumb, 'naturalHeight', { value: 90 });
    fireEvent.load(thumb);
    expect(screen.getByRole('status')).toHaveTextContent('Video mavjud emas');
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('YouTube: haqiqiy muqova (480×360) — pleyer tugmasi qoladi; muqova yuklanmasa (tarmoq) — video o‘chirilgan deyilmaydi', () => {
    const { container, unmount } = render(
      wrap(
        <VideoEmbed video={{ kind: 'youtube', id: 'dQw4w9WgXcQ', start: 0 }} title="Futbolka" playLabel="Koʻrish" />,
      ),
    );
    const thumb = container.querySelector('img') as HTMLImageElement;
    Object.defineProperty(thumb, 'complete', { value: true });
    Object.defineProperty(thumb, 'naturalWidth', { value: 480 });
    Object.defineProperty(thumb, 'naturalHeight', { value: 360 });
    fireEvent.load(thumb);
    expect(screen.getByRole('link', { name: 'Koʻrish: Futbolka' })).toBeInTheDocument();
    unmount();

    const second = render(
      wrap(
        <VideoEmbed video={{ kind: 'youtube', id: 'bbbbbbbbbbb', start: 0 }} title="Futbolka" playLabel="Koʻrish" />,
      ),
    );
    const broken = second.container.querySelector('img') as HTMLImageElement;
    fireEvent.error(broken);
    // Sekin tarmoq yoki bloklangan i.ytimg.com — video bor: muqova o'rnida qora fon, bosilsa pleyer ochiladi
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(broken).toHaveClass('invisible');
    fireEvent.click(screen.getByRole('link', { name: 'Koʻrish: Futbolka' }));
    expect(second.container.querySelector('iframe')?.getAttribute('src')).toContain('/embed/bbbbbbbbbbb');
  });

  const failVideo = (video: HTMLVideoElement, code: number) => {
    Object.defineProperty(video, 'error', { value: { code }, configurable: true });
    fireEvent.error(video);
  };

  it('video fayl topilmasa (ijro bosilganda xato) — xabar o‘sha joyda', () => {
    const { container } = renderProduct(
      doc(p(text('Matn')), { type: 'video', attrs: { src: `${MEDIA}/deleted.mp4` } }),
    );
    // 404 — MEDIA_ERR_SRC_NOT_SUPPORTED
    failVideo(container.querySelector('video') as HTMLVideoElement, 4);
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Video mavjud emas');
    expect(status).toHaveClass('aspect-video', 'w-full');
    // Qolgan tavsif joyida
    expect(screen.getByText('Matn')).toBeInTheDocument();
  });

  it('tarmoq uzilsa (MEDIA_ERR_NETWORK) — video o‘chirilgan deyilmaydi, pleyer qoladi', () => {
    const { container } = renderProduct(doc({ type: 'video', attrs: { src: `${MEDIA}/v.mp4` } }));
    const video = container.querySelector('video') as HTMLVideoElement;
    failVideo(video, 2);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(video).toBeInTheDocument();
  });

  it('klaviatura bilan ijro etilgan video topilmasa — fokus xabarga o‘tadi (sahifa boshiga qaytmaydi)', () => {
    const { container } = renderProduct(doc({ type: 'video', attrs: { src: `${MEDIA}/deleted.mp4` } }));
    const video = container.querySelector('video') as HTMLVideoElement;
    video.tabIndex = 0;
    video.focus();
    failVideo(video, 4);
    const status = screen.getByRole('status');
    expect(status).toHaveFocus();
    expect(status).toHaveAttribute('tabindex', '-1');
  });

  it('tavsif videosining muqovasi serverda yozilmaydi (asosiy rasm bilan tarmoqni bo‘lishmaydi), gidratsiyadan keyin — bor', () => {
    const value = doc({ type: 'video', attrs: { src: `${MEDIA}/v.mp4`, poster: `${MEDIA}/poster.jpg` } });
    // Server va zamonaviy brauzer (IntersectionObserver bor) — birinchi chizishda muqova yo'q
    vi.stubGlobal('IntersectionObserver', class {});
    const html = renderToString(
      <I18nProvider locale="uz" messages={getMessages('uz')}>
        <ProductRichText doc={value} locale="uz" fallbackAlt="Futbolka" />
      </I18nProvider>,
    );
    expect(html).toContain(`${MEDIA}/v.mp4`);
    expect(html).not.toContain('poster.jpg');
    // IntersectionObserver yo'q muhitda (eski brauzer) — darhol; bor bo'lsa — ekranga yaqinlashganda (keyingi test)
    vi.unstubAllGlobals();
    const { container } = renderProduct(value);
    expect(container.querySelector('video')).toHaveAttribute('poster', `${MEDIA}/poster.jpg`);
  });

  it('muqova video ekranga yaqinlashgandagina qo‘yiladi (IntersectionObserver)', () => {
    let notify: (entries: Partial<IntersectionObserverEntry>[]) => void = () => {};
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback: typeof notify) {
          notify = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    // (afterEach — vi.unstubAllGlobals)
    const { container } = renderProduct(
      doc({ type: 'video', attrs: { src: `${MEDIA}/v.mp4`, poster: `${MEDIA}/poster.jpg` } }),
    );
    const video = container.querySelector('video') as HTMLVideoElement;
    expect(video).not.toHaveAttribute('poster');
    act(() => notify([{ isIntersecting: false }]));
    expect(video).not.toHaveAttribute('poster');
    act(() => notify([{ isIntersecting: true }]));
    expect(video).toHaveAttribute('poster', `${MEDIA}/poster.jpg`);
  });
});

describe('TC6: tugmalar — Telegram, qo‘ng‘iroq, WhatsApp, havola', () => {
  const buttons = doc(
    { type: 'button', attrs: { kind: 'telegram', text: 'Telegramda yozish', href: 'https://t.me/nafis_uz' } },
    { type: 'button', attrs: { kind: 'phone', text: 'Qoʻngʻiroq', href: 'tel:+998901234567' } },
    { type: 'button', attrs: { kind: 'whatsapp', text: '', href: 'https://wa.me/998901234567', align: 'center' } },
    { type: 'button', attrs: { kind: 'link', text: 'Katalog', href: '/catalog' } },
    { type: 'button', attrs: { kind: 'link', text: 'Hamkor', href: 'https://partner.uz/' } },
  );

  it('to‘g‘ri ochiladi: t.me va wa.me — yangi oynada, tel: — shu oynada, ichki — til bilan', () => {
    renderProduct(buttons);
    const telegram = screen.getByRole('link', { name: 'Telegramda yozish' });
    expect(telegram).toHaveAttribute('href', 'https://t.me/nafis_uz');
    expect(telegram).toHaveAttribute('target', '_blank');
    const phone = screen.getByRole('link', { name: 'Qoʻngʻiroq' });
    expect(phone).toHaveAttribute('href', 'tel:+998901234567');
    expect(phone).not.toHaveAttribute('target');
    const whatsapp = screen.getByRole('link', { name: 'WhatsApp' });
    expect(whatsapp).toHaveAttribute('href', 'https://wa.me/998901234567');
    expect(whatsapp).toHaveAttribute('target', '_blank');
    expect(whatsapp).toHaveClass('self-center');
    expect(screen.getByRole('link', { name: 'Katalog' })).toHaveAttribute('href', '/uz/catalog');
    expect(screen.getByRole('link', { name: 'Hamkor' })).toHaveAttribute('rel', 'noopener noreferrer');
    // Telefon, Telegram, WhatsApp — Meta «Contact»
    fireEvent.click(telegram);
    fireEvent.click(phone);
    fireEvent.click(whatsapp);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('mahsulotda maketdagidek: oq, chegarali, telefonda to‘liq kenglik', () => {
    renderProduct(buttons);
    const telegram = screen.getByRole('link', { name: 'Telegramda yozish' });
    expect(telegram).toHaveClass('bg-white', 'border', 'border-field', 'text-ink', 'min-h-11', 'max-sm:w-full');
    expect(telegram).not.toHaveClass('bg-brand');
  });

  // API 80 belgigacha ruxsat beradi (editor.schema.ts) — telefonda «…» bilan kesilmasin, qatorga o'tsin
  const long = 'Oʻlcham tanlashda ikkilansangiz yoki savolingiz boʻlsa, Telegramda yozing';
  it.each([
    [
      'mahsulot',
      () =>
        renderProduct(doc({ type: 'button', attrs: { kind: 'telegram', text: long, href: 'https://t.me/nafis_uz' } })),
    ],
    [
      'statik sahifa',
      () =>
        render(
          <RichText
            locale="uz"
            doc={doc({ type: 'button', attrs: { kind: 'telegram', text: long, href: 'https://t.me/nafis_uz' } })}
          />,
        ),
    ],
  ])('%s: uzun matnli tugma kesilmaydi — qatorga o‘tadi, balandligi kamida 44 px', (_name, renderButton) => {
    renderButton();
    const button = screen.getByRole('link', { name: long });
    expect(button).toHaveClass('h-auto', 'min-h-11', 'whitespace-normal', 'text-center', 'max-w-full');
    expect(button).not.toHaveClass('h-11');
    expect(button).not.toHaveClass('whitespace-nowrap');
    const label = within(button).getByText(long);
    expect(label).not.toHaveClass('truncate');
    expect(button.querySelector('svg')).toHaveClass('shrink-0');
  });
});

describe('TC7: savol-javob — ochilib yopiladi, klaviaturada ham', () => {
  it('<details>/<summary> — brauzerniki: Enter/Space bilan ochiladi (JS siz ham), boshida yopiq', () => {
    const { container } = render(
      <RichText
        locale="uz"
        doc={doc(
          {
            type: 'details',
            attrs: { open: false },
            content: [
              { type: 'detailsSummary', content: [text('Yetkazish qancha?')] },
              { type: 'detailsContent', content: [p(text('Toshkentda 1 kun.'))] },
            ],
          },
          {
            type: 'details',
            attrs: { open: true },
            content: [
              { type: 'detailsSummary', content: [text('Ochiq savol')] },
              { type: 'detailsContent', content: [p(text('Javob'))] },
            ],
          },
          // Bo'sh savol-javob chiqmaydi
          {
            type: 'details',
            content: [
              { type: 'detailsSummary', content: [] },
              { type: 'detailsContent', content: [p()] },
            ],
          },
        )}
      />,
    );
    const all = container.querySelectorAll('details');
    expect(all).toHaveLength(2);
    expect(all[0]).not.toHaveAttribute('open');
    expect(all[1]).toHaveAttribute('open');
    const summary = all[0]?.querySelector('summary') as HTMLElement;
    // <summary> — klaviatura fokusiga tushadigan element (brauzer Enter/Space da ochadi)
    expect(summary.tagName).toBe('SUMMARY');
    expect(summary).not.toHaveAttribute('tabindex');
    expect(container.querySelectorAll('details [role="button"], details button')).toHaveLength(0);
  });

  const faq = (question: string): EditorNode => ({
    type: 'details',
    content: [
      { type: 'detailsSummary', content: [text(question)] },
      { type: 'detailsContent', content: [p(text('Javob'))] },
    ],
  });

  it.each([
    ['statik sahifa', (value: EditorNode) => render(<RichText locale="uz" doc={value} />)],
    ['mahsulot', (value: EditorNode) => renderProduct(value)],
  ])(
    '%s: ketma-ket savollar oralig‘siz, faqat pastki chiziq bilan (maket); boshqa blok bilan oraliq qoladi',
    (_name, show) => {
      const { container } = show(
        doc(p(text('Kirish')), faq('Birinchi?'), faq('Ikkinchi?'), faq('Uchinchi?'), p(text('Oxiri'))),
      );
      const items = container.querySelectorAll('details');
      expect(items).toHaveLength(3);
      // Uchalasi bitta o'ramda — umumiy konteyner `gap` i ular orasiga tushmaydi
      const group = items[0]?.parentElement as HTMLElement;
      expect([...items].every((item) => item.parentElement === group)).toBe(true);
      expect(group.className).toBe('flex flex-col');
      for (const item of items) expect(item).toHaveClass('border-b', 'border-line-soft');
      // O'ram — umumiy konteynerning bevosita bolasi, paragraflar bilan oraliq saqlanadi
      expect(group.previousElementSibling).toHaveTextContent('Kirish');
      expect(group.nextElementSibling).toHaveTextContent('Oxiri');
    },
  );

  it('yolg‘iz savol o‘ralmaydi (statik sahifa HTML’i o‘zgarmaydi)', () => {
    const { container } = render(<RichText locale="uz" doc={doc(p(text('Kirish')), faq('Yolg‘iz?'))} />);
    expect(container.querySelector('details')?.previousElementSibling).toHaveTextContent('Kirish');
  });
});

describe('Eslatma (callout): maketdagi o‘lcham', () => {
  const note = doc({ type: 'callout', attrs: { variant: 'success' }, content: [p(text('Oldindan toʻlov yoʻq'))] });

  it('mahsulot desktopda: 16px 18px, radius 14, matn 16/24, ikonka 22 (DesktopProduct); telefonda 14 px, radius 12', () => {
    renderProduct(note);
    const callout = screen.getByRole('note');
    expect(callout).toHaveClass('p-3.5', 'rounded-field', 'text-sm', 'leading-[21px]');
    expect(callout).toHaveClass('md:rounded-card', 'md:px-[18px]', 'md:py-4', 'md:text-base', 'md:leading-6');
    expect(callout.querySelector('svg')).toHaveClass('md:size-[22px]');
  });

  it('statik sahifa: FE-11 o‘lchami o‘zgarmaydi (desktop maketi yo‘q)', () => {
    render(<RichText locale="uz" doc={note} />);
    const callout = screen.getByRole('note');
    expect(callout).toHaveClass('p-3.5', 'rounded-field', 'md:px-4', 'md:text-[15px]', 'md:leading-[23px]');
    expect(callout.className).not.toContain('md:rounded-card');
    expect(callout.querySelector('svg')?.getAttribute('class')).not.toContain('md:size-[22px]');
  });
});

describe('Ro‘yxat va bloklar — eslatma (4 rang), iqtibos, chiziq', () => {
  it('eslatma: rangi va ikonkasi turiga qarab, role="note"', () => {
    const callout = (variant: string, value: string): EditorNode => ({
      type: 'callout',
      attrs: { variant },
      content: [p(text(value))],
    });
    render(
      <RichText
        locale="uz"
        doc={doc(
          callout('info', 'Maʼlumot'),
          callout('success', 'Oldindan toʻlov yoʻq'),
          callout('warning', 'Diqqat'),
          callout('danger', 'Qaytarilmaydi'),
          callout('unknown', 'Standart'),
        )}
      />,
    );
    const notes = screen.getAllByRole('note');
    expect(notes.map((note) => note.className.match(/bg-[a-z-]+/)?.[0])).toEqual([
      'bg-surface',
      'bg-ok-soft',
      'bg-warn-soft',
      'bg-sale-soft',
      'bg-surface',
    ]);
    // Ogohlantirish va xavf — undov belgisi (yuqorida nuqta emas, pastda)
    expect(notes[2]?.querySelector('path')?.getAttribute('d')).toBe('M12 7v6M12 16h.01');
    expect(notes[1]?.querySelector('path')?.getAttribute('d')).toBe('M12 11v5M12 8h.01');
  });
});

describe('C: bo‘sh tavsif — bo‘sh joy qolmaydi', () => {
  it('faqat bo‘sh qatorlar, bo‘sh eslatma/ro‘yxat, noto‘g‘ri manzilli rasm yoki video — tavsif yo‘q', () => {
    for (const empty of [
      doc(p(), p({ type: 'hardBreak' }), p(text('   '))),
      doc({ type: 'callout', attrs: { variant: 'info' }, content: [p()] }),
      doc({ type: 'bulletList', content: [{ type: 'listItem', content: [p()] }] }),
      doc({ type: 'image', attrs: { src: 'data:image/png;base64,AAAA' } }),
      doc({ type: 'video', attrs: { src: 'javascript:alert(1)' } }),
      doc({ type: 'youtube', attrs: { src: 'https://vimeo.com/1' } }),
      doc({ type: 'instagram', attrs: { src: 'https://evil.uz/reel/x' } }),
      doc({ type: 'button', attrs: { kind: 'link', href: 'javascript:alert(1)' } }),
      doc({ type: 'table', content: [row(cell(''), cell(' '))] }),
    ]) {
      expect(hasRichContent(empty)).toBe(false);
      const { container, unmount } = renderProduct(empty);
      expect(container).toBeEmptyDOMElement();
      unmount();
    }
  });

  it('boshidagi va oxiridagi bo‘sh qatorlar tashlanadi, o‘rtadagisi (admin oralig‘i) qoladi', () => {
    const { container } = render(
      <RichText locale="uz" doc={doc(p(), p(), p(text('Bir')), p(), p(text('Ikki')), p(), p({ type: 'hardBreak' }))} />,
    );
    const paragraphs = [...(container.firstElementChild?.children ?? [])];
    expect(paragraphs.map((node) => node.textContent)).toEqual(['Bir', '', 'Ikki']);
    expect(paragraphs[1]).toHaveAttribute('aria-hidden', 'true');
  });
});

describe('Review: o‘lcham, tekislash, raqamlash, xavfsiz kalitlar', () => {
  it('rasm o‘lchami API qabul qiladigan shakllarda: son, «320px», kasr px — px; «50%» — ustun enining yarmi', () => {
    const { container } = render(
      <RichText
        locale="uz"
        doc={doc(
          image('a', { width: '320px', height: '240px' }),
          image('b', { width: 320.5 }),
          image('c', { width: '50%', align: 'center' }),
          image('d', { width: '150%' }),
        )}
      />,
    );
    const [a, b, c, d] = [...container.querySelectorAll('img')];
    expect(a).toHaveAttribute('width', '320');
    expect(a).toHaveAttribute('height', '240');
    expect(b).toHaveAttribute('width', '321');
    expect(c).not.toHaveAttribute('width');
    expect(c).toHaveClass('w-full');
    expect(((c as HTMLElement).closest('figure') as HTMLElement).style.width).toBe('50%');
    // Noto'g'ri qiymat — o'lchamsiz (asl o'lcham, ustunga sig'adi)
    expect(d).not.toHaveAttribute('width');
    expect(((d as HTMLElement).closest('figure') as HTMLElement).style.width).toBe('');
  });

  it('mahsulot: «640px × 480px» — joy oldindan ajratiladi', () => {
    const { container } = renderProduct(doc(image('m', { width: '640px', height: '480px' })));
    expect(container.querySelector('span[style]')).toHaveStyle({ width: '640px' });
  });

  it('ro‘yxat bandi va jadval katagida ham rasm va tugma tekislanadi (oddiy blokda — w-fit + auto margin)', () => {
    const { container } = render(
      <RichText
        locale="uz"
        doc={doc({
          type: 'bulletList',
          content: [
            {
              type: 'listItem',
              content: [
                p(text('Band')),
                image('li', { align: 'center' }),
                { type: 'button', attrs: { kind: 'link', text: 'Oʻngda', href: '/catalog', align: 'right' } },
                { type: 'button', attrs: { kind: 'link', text: 'Markazda', href: '/catalog', align: 'center' } },
              ],
            },
          ],
        })}
      />,
    );
    expect(container.querySelector('figure')).toHaveClass('mx-auto', 'w-fit');
    expect(screen.getByRole('link', { name: 'Oʻngda' })).toHaveClass('flex', 'w-fit', 'ml-auto', 'self-end');
    expect(screen.getByRole('link', { name: 'Oʻngda' })).not.toHaveClass('inline-flex');
    expect(screen.getByRole('link', { name: 'Markazda' })).toHaveClass('mx-auto', 'self-center');
  });

  it('raqamli ro‘yxatda bo‘sh band qoladi (raqamlar muharrirdagidek), belgili ro‘yxatda — tashlanadi', () => {
    const empty: EditorNode = { type: 'listItem', content: [p()] };
    const item = (value: string): EditorNode => ({ type: 'listItem', content: [p(text(value))] });
    const { container } = render(
      <RichText
        locale="uz"
        doc={doc(
          { type: 'orderedList', content: [item('Oʻlchang'), empty, item('Buyurtma bering')] },
          { type: 'bulletList', content: [item('Bir'), empty, item('Ikki')] },
        )}
      />,
    );
    const ordered = container.querySelectorAll('ol > li');
    expect(ordered).toHaveLength(3);
    expect(ordered[1]).toHaveAttribute('aria-hidden', 'true');
    expect(ordered[2]).toHaveTextContent('Buyurtma bering');
    expect(container.querySelectorAll('ul > li')).toHaveLength(2);
  });

  it('Object.prototype kalitlari (constructor, toString, valueOf) sahifani yiqitmaydi va klassga tushmaydi', () => {
    const { container } = render(
      <RichText
        locale="uz"
        doc={doc(
          { type: 'callout', attrs: { variant: 'constructor' }, content: [p(text('Eslatma'))] },
          { type: 'paragraph', attrs: { textAlign: 'toString' }, content: [text('Matn')] },
          {
            type: 'orderedList',
            attrs: { type: 'constructor' },
            content: [{ type: 'listItem', content: [p(text('Bir'))] }],
          },
          { type: 'button', attrs: { kind: 'valueOf', href: '/catalog' } },
          image('x', { align: 'hasOwnProperty' }),
        )}
      />,
    );
    // Noma'lum tur — info (standart)
    expect(screen.getByRole('note')).toHaveClass('bg-surface');
    expect(screen.getByText('Matn').className).toBe('');
    expect(container.querySelector('ol')).toHaveClass('list-decimal');
    expect(container.querySelector('ol')).not.toHaveAttribute('type');
    expect(screen.queryByRole('link', { name: /valueOf|Batafsil/ })).not.toBeInTheDocument();
    expect(container.innerHTML).not.toContain('function');
  });
});

describe('C: zararli HTML — bajarilmaydi (saqlangan hujjatda bo‘lsa ham)', () => {
  // API tozalashini chetlab o'tgan (eski yoki qo'lda yozilgan) hujjat — sayt o'zi ham tekshiradi
  const payloads = doc(
    p(text('<script>window.__xss=1</script><img src=x onerror="window.__xss=1">')),
    { type: 'script', content: [text('SKRIPT_MATNI')] },
    { type: 'svg', content: [{ type: 'paragraph', content: [text('SVG_MATNI')] }] },
    { type: 'iframe', attrs: { src: 'https://evil.uz/' } },
    { type: 'rawHtml', attrs: { html: '<script>window.__xss=1</script>' } },
    {
      type: 'paragraph',
      attrs: { onclick: 'window.__xss=1', style: 'background:url(javascript:x)', textAlign: 'center" onmouseover="x' },
      content: [
        text('havola', [{ type: 'link', attrs: { href: 'javascript:window.__xss=1', onclick: 'x' } }]),
        text('vbs', [{ type: 'link', attrs: { href: 'vbscript:msgbox(1)' } }]),
        text('data', [{ type: 'link', attrs: { href: 'data:text/html,<script>x</script>' } }]),
        text('rang', [{ type: 'textStyle', attrs: { color: 'red;background:url(javascript:x)' } }]),
        text('fon', [{ type: 'highlight', attrs: { color: 'expression(alert(1))' } }]),
      ],
    },
    { type: 'image', attrs: { src: 'javascript:alert(1)', alt: '" onerror="x' } },
    { type: 'image', attrs: { src: 'data:image/svg+xml,<svg onload=alert(1)>' } },
    { type: 'image', attrs: { src: `${MEDIA}/ok.jpg`, alt: '"><script>x</script>', title: '" onload="x' } },
    { type: 'video', attrs: { src: 'javascript:alert(1)', poster: 'javascript:alert(1)' } },
    { type: 'video', attrs: { src: `${MEDIA}/v.mp4`, poster: 'data:image/png;base64,AAAA' } },
    { type: 'youtube', attrs: { src: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ"><script>x</script>' } },
    { type: 'youtube', attrs: { src: 'https://evil.uz/embed/dQw4w9WgXcQ' } },
    { type: 'instagram', attrs: { src: 'https://www.instagram.com/reel/abc"onload="x/' } },
    { type: 'button', attrs: { kind: 'link', text: 'b', href: 'javascript:alert(1)' } },
    { type: 'button', attrs: { kind: 'telegram', text: 't', href: '//evil.uz' } },
    { type: 'button', attrs: { kind: 'script', text: 'k', href: 'https://evil.uz' } },
    {
      type: 'table',
      content: [row(cell('x', 'tableCell', { colspan: '2" onclick="x', colwidth: ['100px;background:red'] }))],
    },
  );

  it.each(['page', 'product'] as const)('%s: skript, on* atribut, javascript:/data:, begona iframe yo‘q', (variant) => {
    const html = renderToString(
      variant === 'page' ? (
        <RichText locale="uz" doc={payloads} />
      ) : (
        <I18nProvider locale="uz" messages={getMessages('uz')}>
          <ProductRichText doc={payloads} locale="uz" fallbackAlt="Futbolka" />
        </I18nProvider>
      ),
    );
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/javascript:|vbscript:|data:|expression\(/i);
    // Xavfli tugun ichidagi matni bilan tashlanadi
    expect(html).not.toContain('SKRIPT_MATNI');
    expect(html).not.toContain('SVG_MATNI');
    expect(html).not.toContain('evil.uz');
    expect(html).not.toMatch(/<iframe/i);
    expect(html).not.toContain('url(');
    // Matn matn bo'lib qoladi (ekranlangan)
    expect(html).toContain('&lt;script&gt;window.__xss=1&lt;/script&gt;');
    // DOM ga qo'yilganda ham hech narsa bajarilmaydi
    document.body.innerHTML = html;
    for (const element of document.body.querySelectorAll('*')) {
      for (const attr of element.attributes) {
        // Hodisa atributi (on*) yo'q — matndagi «onerror=» atribut qiymati ichida ekranlangan bo'lishi mumkin, xolos
        expect(attr.name).not.toMatch(/^on/i);
        if (['href', 'src', 'poster'].includes(attr.name)) expect(attr.value).toMatch(/^(https?:\/\/|\/|tel:|mailto:)/);
      }
    }
    expect((window as { __xss?: number }).__xss).toBeUndefined();
    document.body.innerHTML = '';
  });
});

describe('statik sahifa JS‘i o‘zgarmaydi', () => {
  it('RichText client komponent import qilmaydi (mahsulotniki — ProductRichText orqali prop bilan)', () => {
    const source = readFileSync(join(process.cwd(), 'src/components/rich-text/RichText.tsx'), 'utf8');
    expect(source).not.toMatch(/from '\.\/EditorZoom'/);
    expect(source).not.toMatch(/from '@\/components\/(product|rich-text\/EditorZoom)/);
    for (const file of ['media.ts', 'RichText.tsx']) {
      expect(readFileSync(join(process.cwd(), 'src/components/rich-text', file), 'utf8')).not.toMatch(/^'use client'/m);
    }
  });
});

describe('Review 2: tekislangan rasm va uzun izoh, o‘lchamsiz rasm, qalin matn rangi', () => {
  const RED = { type: 'textStyle', attrs: { color: '#ff0000' } };
  const longCaption =
    'Model boʻyi 180 sm, M oʻlcham kiygan — rang haqiqiyga yaqin, kunduzgi yorugʻlikda suratga olingan';

  it.each([
    ['statik sahifa', false],
    ['mahsulot', true],
  ])(
    '%s: tekislangan rasm uzun izoh bilan ham joyida — figure ichi tekislanadi, izoh figure’ni kengaytirmaydi',
    (_, product) => {
      const value = doc(
        image('markaz', { align: 'center', caption: longCaption }),
        image('ong', { align: 'right', caption: longCaption }),
        image('chap', { align: 'left', caption: 'Qisqa' }),
      );
      const { container } = product ? renderProduct(value) : render(<RichText locale="uz" doc={value} />);
      const [center, right, left] = [...container.querySelectorAll('figure')];
      expect(center).toHaveClass('mx-auto', 'w-fit', 'items-center', 'min-w-[min(100%,15rem)]');
      expect(right).toHaveClass('ml-auto', 'w-fit', 'items-end');
      expect(left).toHaveClass('mr-auto', 'w-fit', 'items-start');
      for (const figure of [center, right, left]) expect(figure).toHaveClass('max-w-full');
      for (const figcaption of container.querySelectorAll('figcaption')) {
        // `w-min` — izoh figure'ni faqat eng uzun so'zigacha kengaytiradi, `min-w-full max-w-full` — rasm eniga o'raladi
        expect(figcaption).toHaveClass('w-min', 'min-w-full', 'max-w-full');
        expect(figcaption).not.toHaveClass('w-0');
      }
    },
  );

  it.each([
    ['statik sahifa', false],
    ['mahsulot', true],
  ])('%s: jadval katagidagi rasm izohi ustun enini hisoblashda qatnashadi (so‘zlar bo‘linmaydi)', (_, product) => {
    const caption = 'Yuvish 30°C da, ehtiyotkorlik bilan';
    const value = doc({
      type: 'table',
      content: [
        row(
          { type: 'tableCell', attrs: { colspan: 1, rowspan: 1 }, content: [image('yuvish', { caption })] },
          {
            type: 'tableCell',
            attrs: { colspan: 1, rowspan: 1 },
            content: [image('dazmol', { align: 'center', caption: 'Dazmollash 110°C gacha' })],
          },
          cell('Uzun tushuntirish matni'),
        ),
      ],
    });
    const { container } = product ? renderProduct(value) : render(<RichText locale="uz" doc={value} />);
    const [plain, centered] = [...container.querySelectorAll('td figcaption')];
    // Tekislanmagan rasm izohi — oddiy blok: katak (ustun) eni izohning to'liq eniga qarab
    expect(plain).toHaveTextContent(caption);
    for (const cls of ['w-0', 'w-min', 'min-w-full']) expect(plain).not.toHaveClass(cls);
    // Tekislangan rasm izohi ham `w-0` emas — eng uzun so'zi ustun eniga kiradi
    expect(centered).toHaveClass('w-min');
    expect(centered).not.toHaveClass('w-0');
  });

  it.each([
    ['[underline, textStyle] (API HTML importi)', [{ type: 'underline' }, RED], 'U'],
    ['[strike, textStyle] (API HTML importi)', [{ type: 'strike' }, RED], 'S'],
    ['[textStyle, underline] (TipTap)', [RED, { type: 'underline' }], 'U'],
    ['[underline, bold, textStyle]', [{ type: 'underline' }, { type: 'bold' }, RED], 'U'],
  ])('rangli tagi/ustidan chizilgan matnda chiziq ham matn rangida — %s', (_, marks, tag) => {
    render(<RichText locale="uz" doc={doc(p(text('Muddati: 3 kun', marks as EditorNode['marks'])))} />);
    const line = screen.getByText('Muddati: 3 kun');
    // <u>/<s> rangli <span> ichida: chiziq u e'lon qilingan elementning rangida chiziladi
    expect(line.tagName).toBe(tag);
    const colored = line.closest('span[style]');
    expect(colored).toHaveStyle({ color: '#ff0000' });
    const strong = line.closest('strong');
    if (strong) expect(strong.contains(colored)).toBe(true);
  });

  it('statik sahifa: eni/bo‘yi yo‘q rasm ustun eniga cho‘zilmaydi (items-start), foizli rasm — figure enini to‘ldiradi', () => {
    const { container } = render(
      <RichText locale="uz" doc={doc(image('kichik'), image('yarim', { width: '50%', align: 'center' }))} />,
    );
    const [small, half] = [...container.querySelectorAll('figure')];
    expect(small).toHaveClass('flex-col', 'items-start');
    expect(small?.querySelector('img')).not.toHaveClass('w-full');
    // Foizli: figure — ustunning 50%, rasm uni to'ldiradi (`stretch` + `w-full`), keng rasm `max-w-full` bilan qisqaradi
    expect(half).toHaveStyle({ width: '50%' });
    for (const cls of ['items-start', 'items-center', 'items-end']) expect(half).not.toHaveClass(cls);
    expect(half?.querySelector('img')).toHaveClass('w-full', 'max-w-full');
    expect(small?.querySelector('img')).toHaveClass('max-w-full');
  });

  it('mahsulot: o‘lchamsiz rasmning kattalashtirish havolasi rasm eniga (bo‘sh joy oynani ochmaydi)', () => {
    const { container } = renderProduct(doc(image('kichik'), image('olchamli', { width: 300, height: 200 })));
    const [small, sized] = [...container.querySelectorAll('figure')];
    expect(small).toHaveClass('items-start');
    const link = within(small as HTMLElement).getByRole('link');
    expect(link).toHaveClass('block', 'max-w-full');
    for (const cls of ['size-full', 'w-full']) expect(link).not.toHaveClass(cls);
    // O'lchamli rasm — ajratilgan joyni to'ldiradi
    expect(within(sized as HTMLElement).getByRole('link')).toHaveClass('size-full');
  });

  it.each([
    ['API HTML importi: [bold, textStyle]', [{ type: 'bold' }, { type: 'textStyle', attrs: { color: '#ff0000' } }]],
    ['TipTap: [textStyle, bold]', [{ type: 'textStyle', attrs: { color: '#ff0000' } }, { type: 'bold' }]],
    ['[highlight, bold]', [{ type: 'bold' }, { type: 'highlight', attrs: { color: '#fbf1dc' } }]],
  ])('qalin rangli matn rangini yo‘qotmaydi — %s', (_, marks) => {
    render(<RichText locale="uz" doc={doc(p(text('Oldindan toʻlov yoʻq', marks as EditorNode['marks'])))} />);
    const inner = screen.getByText('Oldindan toʻlov yoʻq');
    // Rang (yoki fon) qalin matn ichida — `strong` ning `text-ink` i uni bosib keta olmaydi
    expect(inner.tagName).not.toBe('STRONG');
    expect(inner.closest('strong')).toHaveClass('font-semibold', 'text-ink');
    if (marks.some((mark) => mark.type === 'textStyle')) expect(inner).toHaveStyle({ color: '#ff0000' });
  });

  it('noma’lum yoki `constructor` kabi mark turi tartiblashni buzmaydi', () => {
    const marks = [{ type: 'constructor' }, { type: 'bold' }, RED, { type: '__proto__' }] as EditorNode['marks'];
    render(<RichText locale="uz" doc={doc(p(text('Xavfsiz', marks)))} />);
    const inner = screen.getByText('Xavfsiz');
    expect(inner).toHaveStyle({ color: '#ff0000' });
    expect(inner.closest('strong')).toHaveClass('text-ink');
  });

  it('qalin havola havola rangida, oddiy qalin matn — to‘q (text-ink)', () => {
    render(
      <RichText
        locale="uz"
        doc={doc(
          p(
            text('Katalog', [{ type: 'bold' }, { type: 'link', attrs: { href: '/catalog' } }]),
            text(' va '),
            text('muhim', [{ type: 'bold' }]),
            text(' ', []),
            text('buzuq', [{ type: 'bold' }, { type: 'link', attrs: { href: 'javascript:alert(1)' } }]),
          ),
        )}
      />,
    );
    const link = screen.getByRole('link', { name: 'Katalog' });
    expect(link).toHaveClass('text-brand');
    const strong = within(link).getByText('Katalog');
    expect(strong.tagName).toBe('STRONG');
    expect(strong).not.toHaveClass('text-ink');
    expect(screen.getByText('muhim')).toHaveClass('font-semibold', 'text-ink');
    // Havola tashlansa — oddiy qalin matn
    expect(screen.getByText('buzuq')).toHaveClass('text-ink');
    expect(screen.queryByRole('link', { name: 'buzuq' })).toBeNull();
  });
});
