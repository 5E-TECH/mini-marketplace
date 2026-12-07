import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * FE-01 Q3: rang va shriftlar bitta joyda (globals.css dagi token).
 * Komponent va sahifalarda hex/rgb rang yoki shrift nomi to'g'ridan-to'g'ri yozilmaydi.
 */
// Testlar apps/web papkasidan ishga tushadi
const SRC = join(process.cwd(), 'src');
const TOKENS_FILE = join(SRC, 'app', 'globals.css');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.(tsx?|css)$/.test(name) && !/\.spec\.tsx?$/.test(name) ? [path] : [];
  });
}

const HEX = /#[0-9a-fA-F]{3,8}\b/;
const RGB = /\b(?:rgb|rgba|hsl|hsla|oklch)\(/;
const FONT = /font-family|\b(?:Manrope|Inter)\b['"]?\s*[,;]/;

describe('dizayn tokenlari', () => {
  const sources = files(SRC).filter((path) => path !== TOKENS_FILE);

  it.each(sources.map((path) => [relative(SRC, path), path]))("%s: tarqoq rang yo'q", (_name, path) => {
    const offending = readFileSync(path, 'utf8')
      .split('\n')
      .map((line, index) => ({ line: line.trim(), number: index + 1 }))
      .filter(({ line }) => !line.startsWith('//') && !line.startsWith('*') && (HEX.test(line) || RGB.test(line)));
    expect(offending).toEqual([]);
  });

  it('shrift nomlari faqat fonts.ts va globals.css da', () => {
    const fontsFile = join(SRC, 'app', 'fonts.ts');
    const offending = sources.filter((path) => path !== fontsFile && FONT.test(readFileSync(path, 'utf8')));
    expect(offending.map((path) => relative(SRC, path))).toEqual([]);
  });

  it('UI-kit ranglari tokenlarda bor', () => {
    const css = readFileSync(TOKENS_FILE, 'utf8').toLowerCase();
    for (const hex of ['#1f3a2e', '#16181d', '#5b6070', '#c73e15', '#1f7a4d', '#f4f3ef', '#e4e2dc', '#ffffff']) {
      expect(css).toContain(hex);
    }
    // Tailwind'ning standart palitrasi o'chirilgan
    expect(css).toContain('--color-*: initial');
  });
});
