import { render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BRAND_NAME, Logo, LOGO_PARTS } from './Logo';

/** Testlar apps/admin papkasidan ishga tushadi; brend fayllari — docs/brand/tarvuz */
const BRAND_DIR = join(process.cwd(), '..', '..', 'docs', 'brand', 'tarvuz');

/** SVG fayldagi path'lar: rang va chizma, tartibi bilan */
function svgParts(file: string) {
  const svg = readFileSync(join(BRAND_DIR, file), 'utf8');
  return [...svg.matchAll(/<path fill="(#[0-9A-Fa-f]{6})" d="([^"]+)"\/>/g)].map(([, fill, d]) => ({ fill, d }));
}

describe('Logo («Tarvuz market»)', () => {
  it('path va ranglar docs/brand/tarvuz dagi logotip fayllari bilan aynan bir xil (och va to‘q fon)', () => {
    const light = svgParts('tarvuz-market-logo.svg');
    const dark = svgParts('tarvuz-market-logo-on-dark.svg');
    expect(light).toHaveLength(LOGO_PARTS.length);
    expect(LOGO_PARTS.map(({ light: fill, d }) => ({ fill, d }))).toEqual(light);
    expect(LOGO_PARTS.map(({ dark: fill, d }) => ({ fill, d }))).toEqual(dark);
  });

  it('ekran o‘quvchi uchun nomi «Tarvuz market», yonida «admin»', () => {
    const { container } = render(<Logo onDark size="lg" />);
    expect(BRAND_NAME).toBe('Tarvuz market');
    const mark = screen.getByRole('img', { name: 'Tarvuz market' });
    expect(mark).toHaveAttribute('viewBox', '0 0 605.1 75.8');
    expect(mark.querySelectorAll('path')).toHaveLength(LOGO_PARTS.length);
    expect(container.firstChild).toHaveClass('adm-logo', 'adm-logo--lg', 'adm-logo--on-dark');
    expect(container).toHaveTextContent(/^admin$/);
  });

  it('brauzer tabidagi belgi — docs/brand/tarvuz/favicon.svg', () => {
    const favicon = (path: string) => readFileSync(path, 'utf8');
    expect(favicon(join(process.cwd(), 'public', 'favicon.svg'))).toBe(favicon(join(BRAND_DIR, 'favicon.svg')));
  });

  it('SVG belgisiz brauzer uchun favicon.ico va iPhone bosh ekrani belgisi — brend fayllari bilan baytma-bayt bir xil, index.html da ulangan', () => {
    for (const file of ['favicon.ico', 'apple-touch-icon-180.png']) {
      const published = readFileSync(join(process.cwd(), 'public', file));
      expect(published.equals(readFileSync(join(BRAND_DIR, file))), file).toBe(true);
    }
    const html = readFileSync(join(process.cwd(), 'index.html'), 'utf8');
    const head = new DOMParser().parseFromString(html, 'text/html').head;
    const links = [...head.querySelectorAll('link')].map((link) => ({
      rel: link.getAttribute('rel'),
      href: link.getAttribute('href'),
      sizes: link.getAttribute('sizes'),
      type: link.getAttribute('type'),
    }));
    expect(links).toEqual([
      { rel: 'icon', href: '/favicon.ico', sizes: '32x32', type: null },
      { rel: 'icon', href: '/favicon.svg', sizes: null, type: 'image/svg+xml' },
      { rel: 'apple-touch-icon', href: '/apple-touch-icon-180.png', sizes: null, type: null },
    ]);
  });
});
