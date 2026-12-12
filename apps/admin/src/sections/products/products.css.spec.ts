import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Fayl matni diskdan (testlarda `.css` importi bo'sh qaytadi); testlar `apps/admin` dan ishga tushadi
const css = readFileSync(resolve(process.cwd(), 'src/sections/products/products.css'), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);

/** Selektorning (aynan shu ro'yxat bilan) e'lonlari */
function declarations(selector: string): Record<string, string> {
  const rule = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find((match) => match[1]?.trim() === selector);
  if (!rule) throw new Error(`${selector} qoidasi topilmadi`);
  return Object.fromEntries(
    (rule[2] ?? '')
      .split(';')
      .map((line) => line.split(':').map((part) => part.trim()))
      .filter((pair): pair is [string, string] => Boolean(pair[0] && pair[1])),
  );
}

describe('products.css', () => {
  it('a2-03: jadvaldagi mahsulot nomi ko‘pi bilan 2 qator, oxiri kesiladi (uzun nom jadvalni cho‘zmaydi)', () => {
    expect(declarations('.adm-pl-product__name')).toMatchObject({
      display: '-webkit-box',
      '-webkit-box-orient': 'vertical',
      '-webkit-line-clamp': '2',
      'line-clamp': '2',
      overflow: 'hidden',
      'overflow-wrap': 'anywhere',
    });
  });
});
