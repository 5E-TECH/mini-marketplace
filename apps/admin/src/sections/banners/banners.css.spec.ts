import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Vitest CSS'ni qayta ishlamaydi (jsdom joylashuvni hisoblamaydi) — talab CSS qoidalarining o'zidan tekshiriladi.
// Faqat `@media` siz qoidalar (bannerlar CSS'ida ko'rinish qoidalari shunday).
const css = readFileSync(join(import.meta.dirname, 'banners.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** Selektor bo'yicha e'lonlar: bir nechta qoida bo'lsa — keyingisi ustun (kaskad tartibi) */
function declarationsOf(selector: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const match of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = (match[1] ?? '').split(',').map((item) => item.trim());
    if (!selectors.includes(selector)) continue;
    for (const part of (match[2] ?? '').split(';')) {
      const colon = part.indexOf(':');
      if (colon > 0) result[part.slice(0, colon).trim()] = part.slice(colon + 1).trim();
    }
  }
  return result;
}

describe('banners.css — sayt ko‘rinishi (a3-02)', () => {
  it('katta ko‘rinishda uzun sarlavha 4 qatordan keyin kesiladi — saytdagi qat’iy bo‘yli kartochkadagidek', () => {
    const base = declarationsOf('.adm-bnr-preview__title');
    expect(base).toMatchObject({ display: '-webkit-box', overflow: 'hidden', '-webkit-box-orient': 'vertical' });

    const large = declarationsOf('.adm-bnr-preview--large .adm-bnr-preview__title');
    expect(large).toMatchObject({ '-webkit-line-clamp': '4', 'line-clamp': '4' });
    // Ilgari kesish o'chirilgan edi (`display: block`, `overflow: visible`) — admin saytda kesilgan matnni to'liq ko'rardi
    expect(large).not.toHaveProperty('display');
    expect(large).not.toHaveProperty('overflow');
  });
});
