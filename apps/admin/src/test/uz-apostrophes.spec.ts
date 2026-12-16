import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/**
 * Panel matnlari oʻzbekcha apostrofni harf-belgi bilan yozadi: «oʻ», «gʻ» — ʻ (U+02BB), tutuq belgisi — ʼ (U+02BC,
 * «maʼlumot», «Excelʼga»). Oddiy «'» yoki tirnoq «‘ ’» bilan yozilgan matn yonma-yon turganda boshqacha koʻrinadi
 * (m2-rv-r1). Tekshiriladi: satr literallari, shablonlar, JSX matni va atributlari; testlar va soxta API (src/test,
 * *.fake.ts) — tekshirilmaydi. Tuzatish: `node uz-apostrophes.mjs <repo>` yoki qoʻlda ʻ / ʼ.
 */
const APOSTROPHES = new Set(["'", '‘', '’']);
/** Apostrofdan keyin shu qoʻshimcha — inglizcha: can't, it's */
const ENGLISH_SUFFIX = /^(s|t|re|ve|ll|d|m)$/i;
const isLetter = (char: string | undefined) => char !== undefined && /^[A-Za-z]$/.test(char);
const isWordChar = (char: string | undefined) => char !== undefined && /^[A-Za-zʻʼ]$/.test(char);

/** Matndagi ʻ / ʼ boʻlishi kerak boʻlgan apostrofli soʻzlar (API'dagi `uzApostrophes` bilan bir xil qoida) */
function uzWordsWithApostrophe(text: string): string[] {
  const chars = [...text];
  const found: string[] = [];
  for (let i = 1; i < chars.length - 1; i++) {
    if (!APOSTROPHES.has(chars[i] ?? '') || !isLetter(chars[i - 1]) || !isLetter(chars[i + 1])) continue;
    let start = i - 1;
    while (start > 0 && isWordChar(chars[start - 1])) start--;
    if (start > 0 && /^[0-9_$]$/.test(chars[start - 1] ?? '')) continue;
    let end = i + 1;
    while (end < chars.length && (isLetter(chars[end]) || APOSTROPHES.has(chars[end] ?? ''))) end++;
    const before = chars.slice(start, i).join('');
    const after = chars
      .slice(i + 1, end)
      .join('')
      .split(/['‘’]/)[0];
    const english = ENGLISH_SUFFIX.test(after ?? '');
    const uzbek = /[oOgG]$/.test(before) ? !english || before.length < 3 : !english;
    if (!uzbek) continue;
    found.push(chars.slice(start, end).join(''));
    i = end - 1; // «noto'g'ri» — bitta soʻz
  }
  return found;
}

describe('uzWordsWithApostrophe', () => {
  it('oʻzbekcha soʻzni topadi, inglizcha va toʻgʻri yozilganini — yoʻq', () => {
    expect(uzWordsWithApostrophe("Excel'ga eksport, noto'g'ri, Ma’lumot, o‘zbek")).toEqual([
      "Excel'ga",
      "noto'g'ri",
      'Ma’lumot',
      'o‘zbek',
    ]);
    expect(uzWordsWithApostrophe("Excelʼga, notoʻgʻri, can't, it's, Hugo's, 'uz', ‘matn’")).toEqual([]);
  });
});

describe('apps/admin/src: panel matnlarida ASCII apostrof yoʻq', () => {
  const srcDir = resolve(process.cwd(), 'src');
  const files = readdirSync(srcDir, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.tsx?$/.test(file) && !/\.(spec|test)\.tsx?$|\.fake\.ts$|\.d\.ts$/.test(file))
    .filter((file) => !file.split(sep).includes('test'));

  it('fayllar topildi', () => {
    expect(files.length).toBeGreaterThan(100);
  });

  it('hamma oʻzbekcha matn ʻ (U+02BB) va ʼ (U+02BC) bilan', () => {
    const offenders: string[] = [];
    for (const file of files) {
      const kind = file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
      const source = ts.createSourceFile(
        file,
        readFileSync(join(srcDir, file), 'utf8'),
        ts.ScriptTarget.Latest,
        true,
        kind,
      );
      const visit = (node: ts.Node) => {
        const text =
          ts.isStringLiteral(node) || ts.isTemplateLiteralToken(node) || ts.isJsxText(node) ? node.text : undefined;
        const words = text === undefined ? [] : uzWordsWithApostrophe(text);
        if (words.length) {
          const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
          offenders.push(`${file}:${line}: ${words.join(', ')}`);
        }
        ts.forEachChild(node, visit);
      };
      visit(source);
    }
    expect(offenders).toEqual([]);
  });
});
