import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { z } from 'zod';
import { uzApostrophes, uzLocaleError } from './uz-text.js';

describe('uzApostrophes — oʻzbekcha apostrof admin panel bilan bir xil', () => {
  it.each([
    ["Conversions API tokeni noto'g'ri yoki muddati o'tgan — Sozlamalar › Meta'da", 'Conversions API tokeni notoʻgʻri yoki muddati oʻtgan — Sozlamalar › Metaʼda'],
    ["yetmaganlari xato ro'yxatida", 'yetmaganlari xato roʻyxatida'],
    ['Noto‘g‘ri variant', 'Notoʻgʻri variant'],
    ['Noma’lum kalit', 'Nomaʼlum kalit'],
    ["Ma'lumotlar, e'lon, Excel'ga, O'zbekcha, G'alaba", 'Maʼlumotlar, eʼlon, Excelʼga, Oʻzbekcha, Gʻalaba'],
    ["o't, to'q", 'oʻt, toʻq'],
  ])('%s → %s', (input, expected) => {
    expect(uzApostrophes(input)).toBe(expected);
    expect(uzApostrophes(expected)).toBe(expected);
  });

  it('inglizcha qisqartma, tirnoq va kod boʻlagi oʻzgarmaydi', () => {
    for (const text of ["Forbidden: bot can't initiate conversation", "it's, we're, Hugo's", "lang: 'uz' | 'ru'", '‘matn’', "x_o'k", "1o'k"]) {
      expect(uzApostrophes(text)).toBe(text);
    }
  });
});

describe('zod xabarlari (z.locales.uz) — ʻ va ʼ bilan', () => {
  it.each([
    ['enum', z.enum(['uz', 'ru']), 'en', 'Notoʻgʻri variant: quyidagilardan biri kutilgan "uz"|"ru"'],
    ['min', z.string().min(2), 'a', 'Juda kichik: kutilgan string >=2 belgi boʻlishi kerak'],
    ['type', z.number(), 'x', 'Notoʻgʻri kirish: kutilgan raqam, qabul qilingan string'],
  ] as const)('%s', (_label, schema, value, message) => {
    const result = schema.safeParse(value, { error: uzLocaleError });
    expect(result.error?.issues.map((issue) => issue.message)).toEqual([message]);
  });

  it('sxemadagi oʻz xabarimiz oʻzgarishsiz qoladi', () => {
    const result = z.string().min(2, 'Ismingizni kiriting').safeParse('a', { error: uzLocaleError });
    expect(result.error?.issues[0]?.message).toBe('Ismingizni kiriting');
  });
});

/**
 * m2-rv-r1: admin, sayt va Telegram koʻradigan API matnlari (xatolar, ogohlantirishlar, Excel sarlavhalari,
 * feed, Swagger) «'» bilan yozilib qolmasin. Testlar tekshirilmaydi (ataylab ASCII kirishni sinashi mumkin),
 * izohlar va teglangan shablonlar (sql`…`) ham. Tuzatish: `node uz-apostrophes.mjs <repo>` yoki qoʻlda ʻ / ʼ.
 */
describe('apps/api/src: satrlarda ASCII apostrof yoʻq', () => {
  const srcDir = fileURLToPath(new URL('..', import.meta.url));
  const files = readdirSync(srcDir, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.ts') && !/\.(spec|e2e-spec)\.ts$|\.d\.ts$/.test(file))
    .filter((file) => !file.split(path.sep).includes('generated'));

  it('fayllar topildi', () => {
    expect(files.length).toBeGreaterThan(100);
  });

  it('hamma oʻzbekcha matn ʻ (U+02BB) va ʼ (U+02BC) bilan', () => {
    const offenders: string[] = [];
    for (const file of files) {
      const source = ts.createSourceFile(file, readFileSync(path.join(srcDir, file), 'utf8'), ts.ScriptTarget.Latest, true);
      const visit = (node: ts.Node) => {
        if (ts.isTaggedTemplateExpression(node)) return;
        if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
          if (uzApostrophes(node.text) !== node.text) {
            const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
            offenders.push(`${file}:${line}: ${node.text}`);
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(source);
    }
    expect(offenders).toEqual([]);
  });
});
