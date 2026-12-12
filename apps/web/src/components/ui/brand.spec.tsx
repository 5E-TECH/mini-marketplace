import { render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Logo } from './Logo';
import { BRAND_NAME, LOGO_PARTS, TarvuzLogo } from './TarvuzLogo';

/** Testlar apps/web papkasidan ishga tushadi; brend fayllari — docs/brand/tarvuz */
const BRAND_DIR = join(process.cwd(), '..', '..', 'docs', 'brand', 'tarvuz');
const brandFile = (name: string) => readFileSync(join(BRAND_DIR, name));

/** SVG fayldagi path'lar: rang va chizma, tartibi bilan */
function svgParts(file: string) {
  const svg = brandFile(file).toString('utf8');
  return [...svg.matchAll(/<path fill="(#[0-9A-Fa-f]{6})" d="([^"]+)"\/>/g)].map(([, fill, d]) => ({
    fill: fill!.toLowerCase(),
    d,
  }));
}

/** globals.css dagi logotip tokenlari: `fill-logo-ink` → `#163b22` */
function tokenColors() {
  const css = readFileSync(join(process.cwd(), 'src', 'app', 'globals.css'), 'utf8');
  const colors = new Map<string, string>();
  for (const [, name, hex] of css.matchAll(/--color-(logo-[a-z-]+):\s*(#[0-9a-f]{6});/g)) {
    colors.set(`fill-${name}`, hex!);
  }
  return colors;
}

describe('«Tarvuz market» logotipi', () => {
  it('path va ranglar docs/brand/tarvuz dagi fayllar bilan aynan bir xil (och va to‘q fon)', () => {
    const colors = tokenColors();
    for (const [tone, file] of [
      ['light', 'tarvuz-market-logo.svg'],
      ['dark', 'tarvuz-market-logo-on-dark.svg'],
    ] as const) {
      const parts = LOGO_PARTS.map((part) => ({ fill: colors.get(part[tone]), d: part.d }));
      expect(parts, file).toEqual(svgParts(file));
    }
  });

  it('ekran o‘quvchi uchun nomi «Tarvuz market»; to‘q fonda boshqa ranglar', () => {
    const { rerender } = render(<TarvuzLogo className="h-8" />);
    expect(BRAND_NAME).toBe('Tarvuz market');
    const logo = screen.getByRole('img', { name: 'Tarvuz market' });
    expect(logo).toHaveAttribute('viewBox', '0 0 605.1 75.8');
    expect(logo).toHaveClass('h-8', 'w-auto');
    expect(logo).not.toHaveClass('h-7');
    const fills = () => [...logo.querySelectorAll('path')].map((path) => path.getAttribute('class'));
    expect(fills()).toEqual(LOGO_PARTS.map((part) => part.light));
    rerender(<TarvuzLogo onDark />);
    expect(fills()).toEqual(LOGO_PARTS.map((part) => part.dark));
  });

  it('Logo — bosh sahifaga havola, nomi logotipdan', () => {
    render(<Logo locale="ru" />);
    const link = screen.getByRole('link', { name: 'Tarvuz market' });
    expect(link).toHaveAttribute('href', '/ru');
    expect(link).not.toHaveAttribute('aria-label');
  });

  it('favicon, iOS belgisi va standart ulashish rasmi — docs/brand/tarvuz dagi fayllar', () => {
    const app = (...path: string[]) => readFileSync(join(process.cwd(), ...path));
    expect(app('src', 'app', 'icon.svg').equals(brandFile('favicon.svg'))).toBe(true);
    expect(app('src', 'app', 'favicon.ico').equals(brandFile('favicon.ico'))).toBe(true);
    expect(app('src', 'app', 'apple-icon.png').equals(brandFile('apple-touch-icon-180.png'))).toBe(true);
    expect(app('public', 'og-tarvuz-market.png').equals(brandFile('og-default-1200x630.png'))).toBe(true);
  });
});
