import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import type { EditorNode } from '@/lib/api/types';
import { hasRichContent, RichText, safeHref } from './RichText';

const fetchMock = vi.fn(() => Promise.resolve(new Response(null, { status: 202 })));
beforeEach(() => {
  fetchMock.mockClear();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const text = (value: string, marks?: EditorNode['marks']): EditorNode => ({ type: 'text', text: value, marks });
const p = (...content: EditorNode[]): EditorNode => ({ type: 'paragraph', content });
const doc = (...content: EditorNode[]): EditorNode => ({ type: 'doc', content });
const cell = (value: string, type = 'tableCell', attrs: Record<string, unknown> = {}): EditorNode => ({
  type,
  attrs: { colspan: 1, rowspan: 1, colwidth: null, ...attrs },
  content: [p(text(value))],
});

describe('safeHref — havolalar qayta tekshiriladi', () => {
  it('sayt yo‘li til bilan, tilli yo‘l o‘zgarmaydi; tel:, mailto:, https — o‘tadi', () => {
    expect(safeHref('/catalog?sort=new', 'ru')).toEqual({ href: '/ru/catalog?sort=new', external: false });
    expect(safeHref('/uz/promotions', 'ru')).toEqual({ href: '/uz/promotions', external: false });
    expect(safeHref('tel:+998901234567', 'uz')).toEqual({ href: 'tel:+998901234567', external: false });
    expect(safeHref('mailto:info@nafis.uz', 'uz')?.external).toBe(false);
    expect(safeHref('https://t.me/nafis_uz', 'uz')).toEqual({ href: 'https://t.me/nafis_uz', external: true });
  });

  it('xavfli yoki noto‘g‘ri havola — null', () => {
    for (const bad of [
      'javascript:alert(1)',
      'JAVASCRIPT:alert(1)',
      '//evil.uz',
      '/\\evil.uz',
      'data:text/html,x',
      '',
      null,
      5,
    ]) {
      expect(safeHref(bad, 'uz')).toBeNull();
    }
  });
});

describe('RichText — muharrir hujjati saytda', () => {
  it('bo‘sh hujjat — hech narsa chiqmaydi (bo‘sh joy qolmaydi)', () => {
    expect(hasRichContent(null)).toBe(false);
    expect(hasRichContent(doc(p()))).toBe(false);
    const { container } = render(<RichText doc={doc(p(), p(text('  ')))} locale="uz" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('sarlavhalar, belgilar va havolalar', () => {
    render(
      <RichText
        locale="uz"
        doc={doc(
          { type: 'heading', attrs: { level: 2 }, content: [text('Toʻlov')] },
          { type: 'heading', attrs: { level: 4 }, content: [text('Kichik sarlavha')] },
          p(
            text('qalin', [{ type: 'bold' }]),
            text('rangli', [{ type: 'textStyle', attrs: { color: '#c73e15' } }]),
            text('yomon rang', [{ type: 'textStyle', attrs: { color: 'url(x)' } }]),
            text('katalog', [{ type: 'bold' }, { type: 'link', attrs: { href: '/catalog' } }]),
            text('tashqi', [{ type: 'link', attrs: { href: 'https://example.com/' } }]),
            text('zararli', [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }]),
            { type: 'hardBreak' },
            text('oxiri'),
          ),
        )}
      />,
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Toʻlov' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 4, name: 'Kichik sarlavha' })).toBeInTheDocument();
    expect(screen.getByText('qalin').tagName).toBe('STRONG');
    expect(screen.getByText('rangli')).toHaveStyle({ color: '#c73e15' });
    // Noto'g'ri rang — o'ralmaydi, matni oddiy qoladi
    const paragraph = screen.getByText('qalin').closest('p');
    expect(paragraph).toHaveTextContent('yomon rang');
    expect(paragraph?.querySelectorAll('[style]')).toHaveLength(1);
    // Havola belgilar tashqarisida — bitta <a>, ichida <strong>
    const catalog = screen.getByRole('link', { name: 'katalog' });
    expect(catalog).toHaveAttribute('href', '/uz/catalog');
    expect(catalog).not.toHaveAttribute('target');
    expect(catalog.firstElementChild?.tagName).toBe('STRONG');
    expect(screen.getByRole('link', { name: 'tashqi' })).toHaveAttribute('target', '_blank');
    expect(screen.getByRole('link', { name: 'tashqi' })).toHaveAttribute('rel', 'noopener noreferrer');
    // XSS: havola olib tashlanadi, matni qoladi
    expect(screen.queryByRole('link', { name: 'zararli' })).toBeNull();
    expect(paragraph).toHaveTextContent('zararli');
  });

  it('ro‘yxatlar: belgili, raqamli (turi va boshlanishi bilan)', () => {
    const item = (value: string): EditorNode => ({ type: 'listItem', content: [p(text(value))] });
    const { container } = render(
      <RichText
        locale="uz"
        doc={doc(
          { type: 'bulletList', content: [item('bir'), item('ikki')] },
          { type: 'orderedList', attrs: { start: 3, type: 'a' }, content: [item('c'), item('d')] },
        )}
      />,
    );
    expect(container.querySelector('ul')).toHaveClass('list-disc');
    const ol = container.querySelector('ol');
    expect(ol).toHaveAttribute('start', '3');
    expect(ol).toHaveAttribute('type', 'a');
    expect(ol).toHaveClass('list-[lower-alpha]');
    expect(screen.getAllByRole('listitem')).toHaveLength(4);
  });

  it('S: jadval o‘z ichida gorizontal suriladi (klaviatura bilan ham), birlashgan katak buzilmaydi', () => {
    render(
      <RichText
        locale="uz"
        doc={doc({
          type: 'table',
          content: [
            {
              type: 'tableRow',
              content: [cell('Oʻlcham', 'tableHeader'), cell('Koʻkrak', 'tableHeader'), cell('Bel', 'tableHeader')],
            },
            { type: 'tableRow', content: [cell('Birlashgan', 'tableCell', { colspan: 2 }), cell('L')] },
          ],
        })}
      />,
    );
    const table = screen.getByRole('table');
    const scroller = table.parentElement;
    expect(scroller).toBe(screen.getByRole('region', { name: 'Jadval' }));
    expect(scroller).toHaveClass('overflow-x-auto');
    expect(scroller).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('columnheader', { name: 'Oʻlcham' })).toHaveAttribute('scope', 'col');
    expect(screen.getByRole('cell', { name: 'Birlashgan' })).toHaveAttribute('colspan', '2');
  });

  it('eslatma, savol-javob (ochilib yopiladi), iqtibos, chiziq', () => {
    const { container } = render(
      <RichText
        locale="uz"
        doc={doc(
          { type: 'callout', attrs: { variant: 'success' }, content: [p(text('Oldindan toʻlov yoʻq'))] },
          {
            type: 'details',
            attrs: { open: false },
            content: [
              { type: 'detailsSummary', content: [text('Qachon yetkaziladi?')] },
              { type: 'detailsContent', content: [p(text('Ertasi kuni.'))] },
            ],
          },
          { type: 'blockquote', content: [p(text('Iqtibos'))] },
          { type: 'horizontalRule' },
        )}
      />,
    );
    expect(screen.getByText('Oldindan toʻlov yoʻq').closest('div.bg-ok-soft')).not.toBeNull();
    const details = container.querySelector('details');
    expect(details).not.toHaveAttribute('open');
    fireEvent.click(screen.getByText('Qachon yetkaziladi?'));
    expect(container.querySelector('summary')).toHaveTextContent('Qachon yetkaziladi?');
    expect(within(details as HTMLElement).getByText('Ertasi kuni.')).toBeInTheDocument();
    expect(container.querySelector('blockquote')).toHaveTextContent('Iqtibos');
    expect(container.querySelector('hr')).not.toBeNull();
  });

  it('tugmalar: Telegram va telefon — Contact hodisasi bilan, havola — til bilan; noto‘g‘ri — chiqmaydi', () => {
    render(
      <RichText
        locale="ru"
        doc={doc(
          { type: 'button', attrs: { kind: 'telegram', text: '', href: 'https://t.me/nafis_uz' } },
          { type: 'button', attrs: { kind: 'phone', text: 'Qoʻngʻiroq', href: 'tel:+998901234567' } },
          { type: 'button', attrs: { kind: 'link', text: 'Katalog', href: '/catalog' } },
          { type: 'button', attrs: { kind: 'link', text: 'Yomon', href: 'javascript:alert(1)' } },
          { type: 'button', attrs: { kind: 'whatsapp', href: 'https://wa.me/998901234567' } },
          { type: 'button', attrs: { kind: 'link', href: '/page/aloqa' } },
        )}
      />,
    );
    const telegram = screen.getByRole('link', { name: 'Написать в Telegram' });
    expect(telegram).toHaveAttribute('href', 'https://t.me/nafis_uz');
    expect(telegram).toHaveAttribute('target', '_blank');
    expect(screen.getByRole('link', { name: 'Qoʻngʻiroq' })).toHaveAttribute('href', 'tel:+998901234567');
    expect(screen.getByRole('link', { name: 'Katalog' })).toHaveAttribute('href', '/ru/catalog');
    expect(screen.queryByRole('link', { name: 'Yomon' })).toBeNull();
    // Bo'sh matn — lug'atdagi standart
    expect(screen.getByRole('link', { name: 'Подробнее' })).toHaveAttribute('href', '/ru/page/aloqa');
    const whatsapp = screen.getByRole('link', { name: 'WhatsApp' });
    expect(whatsapp).toHaveAttribute('target', '_blank');
    fireEvent.click(telegram);
    fireEvent.click(whatsapp);
    fireEvent.click(screen.getByRole('link', { name: 'Katalog' }));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('rasm (lazy, alt), YouTube (faqat to‘g‘ri ID), video (o‘zi boshlanmaydi)', () => {
    const { container } = render(
      <RichText
        locale="uz"
        doc={doc(
          {
            type: 'image',
            attrs: {
              src: 'http://localhost:9100/nafis-media/a.jpg',
              alt: 'Futbolka',
              caption: 'Izoh',
              width: 800,
              height: 600,
            },
          },
          { type: 'image', attrs: { src: 'javascript:alert(1)' } },
          { type: 'youtube', attrs: { src: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', start: 30 } },
          { type: 'youtube', attrs: { src: 'https://www.youtube.com/watch?v=<script>' } },
          { type: 'video', attrs: { src: 'http://localhost:9100/nafis-media/v.mp4' } },
        )}
      />,
    );
    const images = screen.getAllByRole('img');
    expect(images).toHaveLength(1);
    expect(images[0]).toHaveAttribute('alt', 'Futbolka');
    expect(images[0]).toHaveAttribute('loading', 'lazy');
    expect(screen.getByText('Izoh').tagName).toBe('FIGCAPTION');
    const frames = container.querySelectorAll('iframe');
    expect(frames).toHaveLength(1);
    expect(frames[0]).toHaveAttribute('src', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=30');
    expect(frames[0]).toHaveAttribute('title', 'YouTube video');
    expect(frames[0]).toHaveAttribute('loading', 'lazy');
    const video = container.querySelector('video');
    expect(video).not.toHaveAttribute('autoplay');
    expect(video).toHaveAttribute('preload', 'metadata');
  });

  it('umumiy (FE-07 bilan): sarlavha qatori — thead, youtu.be/shorts — iframe, alt — izohdan, WhatsApp — ikonka', () => {
    const { container } = render(
      <RichText
        locale="uz"
        doc={doc(
          {
            type: 'table',
            content: [
              { type: 'tableRow', content: [cell('Oʻlcham', 'tableHeader'), cell('Koʻkrak', 'tableHeader')] },
              { type: 'tableRow', content: [cell('M', 'tableHeader'), cell('96')] },
            ],
          },
          { type: 'image', attrs: { src: 'http://localhost:9100/nafis-media/b.jpg', caption: 'Mato' } },
          { type: 'youtube', attrs: { src: 'https://youtu.be/dQw4w9WgXcQ?t=45' } },
          { type: 'youtube', attrs: { src: 'https://www.youtube.com/shorts/dQw4w9WgXcQ' } },
          { type: 'button', attrs: { kind: 'whatsapp', text: '', href: 'https://wa.me/998901234567' } },
          { type: 'heading', attrs: { level: 2 }, content: [text('Sarlavha')] },
        )}
      />,
    );
    const table = screen.getByRole('table');
    expect(table.querySelectorAll('thead th[scope="col"]')).toHaveLength(2);
    expect(table.querySelectorAll('tbody tr')).toHaveLength(1);
    expect(within(table).getByRole('rowheader', { name: 'M' })).toBeInTheDocument();
    expect(screen.getByRole('img')).toHaveAttribute('alt', 'Mato');
    const frames = container.querySelectorAll('iframe');
    expect([...frames].map((frame) => frame.getAttribute('src'))).toEqual([
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=45',
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
    ]);
    expect(screen.getByRole('link', { name: /WhatsApp/ }).querySelector('svg')).not.toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: 'Sarlavha' })).toBeInTheDocument();
  });

  it('client komponent import qilinmaydi — chizilmasa ham statik sahifa JS‘iga tushardi (mahsulotniki — prop bilan)', () => {
    const source = readFileSync(join(process.cwd(), 'src/components/rich-text/RichText.tsx'), 'utf8');
    expect(source).not.toMatch(/from '@\/components\/product\//);
    expect(source).not.toMatch(/^'use client'/m);
  });

  it('noma‘lum tugun — matni yo‘qolmaydi; boshqa tilda matn — lang bilan', () => {
    const { container } = render(
      <RichText locale="ru" lang="uz" doc={doc({ type: 'codeBlock', content: [text('kod matni')] })} />,
    );
    expect(screen.getByText('kod matni')).toBeInTheDocument();
    expect(container.firstElementChild).toHaveAttribute('lang', 'uz');
  });

  it('C: juda uzun oferta (≈20 sahifa) — serverda tez chiziladi, brauzerga skript kerak emas', () => {
    const paragraph = 'Ushbu shartnoma doʻkon va xaridor oʻrtasidagi munosabatlarni tartibga soladi. '.repeat(8);
    const sections = Array.from({ length: 40 }, (_, index) => [
      { type: 'heading', attrs: { level: 2 }, content: [text(`${index + 1}-boʻlim`)] },
      p(text(paragraph)),
      p(text(paragraph), text(' muhim', [{ type: 'bold' }])),
      { type: 'bulletList', content: [{ type: 'listItem', content: [p(text(paragraph))] }] },
    ]).flat();
    const long = doc(...sections);
    const started = performance.now();
    const html = renderToString(<RichText locale="uz" doc={long} />);
    const elapsed = performance.now() - started;
    expect(html.length).toBeGreaterThan(80_000);
    expect(html).not.toContain('<script');
    expect(elapsed).toBeLessThan(1_000);
  });
});
