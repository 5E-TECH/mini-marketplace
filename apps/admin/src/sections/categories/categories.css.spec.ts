import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Fayl matni diskdan (testlarda `.css` importi bo'sh qaytadi); testlar `apps/admin` dan ishga tushadi
const css = readFileSync(resolve(process.cwd(), 'src/sections/categories/categories.css'), 'utf8');

/** Hamma qoidalarning selektor ro'yxati (`@media` ichidagilari ham), izohlarsiz */
function selectorLists(source: string): string[] {
  const text = source.replace(/\/\*[\s\S]*?\*\//g, '');
  return [...text.matchAll(/([^{}]+)\{/g)]
    .map((match) => (match[1] ?? '').trim())
    .filter((list) => !list.startsWith('@'));
}

/** Ro'yxatni selektorlarga ajratish: qavs ichidagi vergul (`:has(a, b)`) hisobga olinmaydi */
function splitList(list: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const char of list) {
    if (char === '(') depth += 1;
    if (char === ')') depth -= 1;
    if (char === ',' && depth === 0) {
      parts.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  parts.push(current.trim());
  return parts;
}

/** Admin qo'llaydigan eski brauzerlar bilmaydigan selektorlar (browserslist: Firefox ≥ 111, Safari ≥ 15) */
const newFeatures = (selector: string) =>
  [':has(', ':focus-visible'].filter((feature) => selector.includes(feature)).join(' ');

describe('categories.css', () => {
  it('yangi selektor (:has, :focus-visible) eskisi bilan bir ro‘yxatda emas — eski brauzer butun qoidani tashlamaydi', () => {
    const lists = selectorLists(css).map(splitList);
    const risky = lists.filter((selectors) => selectors.some((selector) => newFeatures(selector) !== ''));
    expect(risky.length).toBeGreaterThan(0);
    for (const selectors of risky) {
      expect(new Set(selectors.map(newFeatures)), selectors.join(', ')).toEqual(new Set([newFeatures(selectors[0]!)]));
    }
  });

  it('↑/↓ sichqoncha ustiga kelganda va fokus ularning o‘zida bo‘lganda :has() siz ham ko‘rinadi', () => {
    const lists = selectorLists(css).map(splitList);
    const visible = lists.filter(
      (selectors) =>
        selectors.includes('.adm-cat-row:hover .adm-cat-steps') && selectors.includes('.adm-cat-steps:focus-within'),
    );
    // opacity (hamma joyda) va pointer-events (sichqonchali kompyuterda)
    expect(visible).toHaveLength(2);
  });
});
