import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Fayl matni diskdan (testlarda `.css` importi bo'sh qaytadi); testlar `apps/admin` dan ishga tushadi
const css = readFileSync(resolve(process.cwd(), 'src/sections/settings/settings.css'), 'utf8');

/** Selektor → e'lonlar (izohlarsiz; bir selektorning hamma qoidalari birlashtiriladi, `@media` ichidagilari ham) */
function declarations(selector: string): Record<string, string> {
  const result: Record<string, string> = {};
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const match of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = (match[1] ?? '').split(',').map((item) => item.trim());
    if (!selectors.includes(selector)) continue;
    for (const part of (match[2] ?? '').split(';')) {
      const colon = part.indexOf(':');
      if (colon > 0) result[part.slice(0, colon).trim()] = part.slice(colon + 1).trim();
    }
  }
  return result;
}

/** Bu selektorga tegishli (holatlari bilan: `:hover`, `:focus-visible`, …) hamma qoidalar */
const statesOf = (selector: string) =>
  [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{/g)]
    .flatMap((match) => (match[1] ?? '').split(',').map((item) => item.trim()))
    .filter((item) => item.startsWith(selector));

describe('settings.css', () => {
  it('m13-r1: Meta kartasidagi «N tasi tushmadi» — tagi chizilgan havola (rangdan tashqari belgi, telefonda ham)', () => {
    const link = '.adm-st-facts dd .ant-btn-link';
    expect(declarations(link)).toMatchObject({ 'text-decoration': 'underline' });
    // Hech bir holatda (hover, fokus, telefon) chiziq olib tashlanmaydi, fokus halqasi o'chirilmaydi
    for (const selector of statesOf(link)) {
      expect(declarations(selector)['text-decoration'], selector).not.toBe('none');
      expect(declarations(selector).outline ?? '', selector).not.toMatch(/^(none|0)\b/);
    }
  });
});
