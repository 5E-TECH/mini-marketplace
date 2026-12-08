import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// `?raw` testlarda CSS'ni bo'sh qaytaradi (vitest CSS'ni qayta ishlamaydi) — fayl to'g'ridan-to'g'ri o'qiladi.
// `new URL(…)` emas: jsdom'ning URL klassini `fs` qabul qilmaydi
const css = readFileSync(join(import.meta.dirname, 'promotions.css'), 'utf8');

/**
 * jsdom joylashuvni hisoblamaydi — o'lcham va rang talablari CSS qoidalarining o'zidan tekshiriladi:
 * bosiladigan joy ≥ 44 px (telefon va sensorli ekran) va «Aksiyalar sahifasida» kartasi kontrasti ≥ 4.5:1.
 */

type Rules = Map<string, Record<string, string>>;

const withoutComments = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '');

function parseRules(body: string): Rules {
  const rules: Rules = new Map();
  for (const match of withoutComments(body).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const declarations: Record<string, string> = {};
    for (const part of (match[2] ?? '').split(';')) {
      const colon = part.indexOf(':');
      if (colon > 0) declarations[part.slice(0, colon).trim()] = part.slice(colon + 1).trim();
    }
    for (const selector of (match[1] ?? '').split(',').map((item) => item.trim())) {
      rules.set(selector, { ...rules.get(selector), ...declarations });
    }
  }
  return rules;
}

/** `@media <query> { … }` bloki ichidagi qoidalar */
function mediaRules(query: string): Rules {
  const source = withoutComments(css);
  const start = source.indexOf(`@media ${query} {`);
  if (start < 0) throw new Error(`@media ${query} topilmadi`);
  const open = source.indexOf('{', start);
  let depth = 0;
  for (let index = open; index < source.length; index++) {
    if (source[index] === '{') depth += 1;
    if (source[index] === '}') depth -= 1;
    if (depth === 0) return parseRules(source.slice(open + 1, index));
  }
  throw new Error('yopilmagan @media');
}

/** @media dan tashqaridagi qoidalar */
function topRules(): Rules {
  const source = withoutComments(css);
  let flat = '';
  let index = 0;
  while (index < source.length) {
    const media = source.indexOf('@media', index);
    if (media < 0) {
      flat += source.slice(index);
      break;
    }
    flat += source.slice(index, media);
    let depth = 0;
    let cursor = source.indexOf('{', media);
    for (; cursor < source.length; cursor++) {
      if (source[cursor] === '{') depth += 1;
      if (source[cursor] === '}') depth -= 1;
      if (depth === 0) break;
    }
    index = cursor + 1;
  }
  return parseRules(flat);
}

const px = (value: string | undefined) => {
  const match = /^(-?\d+(?:\.\d+)?)px$/.exec((value ?? '').trim());
  if (!match) throw new Error(`px emas: ${value}`);
  return Number(match[1]);
};

const TOUCH = '(max-width: 899px), (pointer: coarse)';

describe('bosiladigan joy ≥ 44 px — telefon va sensorli ekran (planshet ham)', () => {
  const rule = (selector: string) => {
    const found = mediaRules(TOUCH).get(selector);
    if (!found) throw new Error(`${TOUCH} ichida yo'q: ${selector}`);
    return found;
  };

  it('qoidalar telefon va sensorli ekran uchun bitta blokda: (max-width: 899px), (pointer: coarse)', () => {
    expect(() => mediaRules(TOUCH)).not.toThrow();
  });

  it.each([
    ['.adm-promo-add', 'height'],
    ['.adm-promo-tab', 'height'],
    ['.adm-promo-icon-btn', 'height'],
    ['.adm-promo-icon-btn', 'width'],
    ['.adm-promo-segment__btn', 'height'],
    ['.adm-promo-date-cell > .adm-promo-now.ant-btn', 'height'],
    ['.adm-promo-chips__clear.ant-btn', 'min-height'],
    ['.adm-promo-chips__more.ant-btn', 'min-height'],
    ['.adm-promo-retry.ant-btn', 'min-height'],
    ['.adm-promo-option__box.ant-checkbox-wrapper', 'min-height'],
    ['.adm-promo-card__site > label', 'min-height'],
  ])('%s — %s', (selector, property) => {
    expect(px(rule(selector)[property])).toBeGreaterThanOrEqual(44);
  });

  it('chip × — ko‘rinishi 32 px, ::after bilan bosiladigan joy 44 px', () => {
    const size = px(rule('.adm-promo-chip__remove').height);
    const inset = px(rule('.adm-promo-chip__remove::after').inset);
    expect(size - 2 * inset).toBeGreaterThanOrEqual(44);
  });

  it('«Saytda» switch — ko‘rinishi 26 px, ::after bilan 44 px balandlik', () => {
    const height = px(topRules().get('.adm-promo-switch.ant-switch')?.height);
    const [vertical] = (rule('.adm-promo-switch.ant-switch::after').inset ?? '').split(/\s+/);
    expect(height - 2 * px(vertical)).toBeGreaterThanOrEqual(44);
  });
});

// --- kontrast (WCAG 2.1) ---

type Rgb = [number, number, number];

function parseColor(value: string | undefined): { rgb: Rgb; alpha: number } {
  const text = (value ?? '').trim();
  const hex = /^#([0-9a-f]{6})$/i.exec(text);
  if (hex?.[1]) {
    const n = Number.parseInt(hex[1], 16);
    return { rgb: [(n >> 16) & 255, (n >> 8) & 255, n & 255], alpha: 1 };
  }
  const rgba = /^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/.exec(text);
  if (rgba) return { rgb: [Number(rgba[1]), Number(rgba[2]), Number(rgba[3])], alpha: Number(rgba[4]) };
  throw new Error(`rang emas: ${value}`);
}

const blend = (top: { rgb: Rgb; alpha: number }, bottom: Rgb): Rgb =>
  top.rgb.map((channel, index) => channel * top.alpha + (bottom[index] ?? 0) * (1 - top.alpha)) as Rgb;

function luminance([r, g, b]: Rgb): number {
  const linear = (channel: number) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

const contrast = (a: Rgb, b: Rgb) => {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
};

describe('«Aksiyalar sahifasida» kartasi — o‘chirilgan/tugagan holatda matn kontrasti ≥ 4.5:1', () => {
  const top = topRules();
  const get = (selector: string, property: string) => {
    const value = top.get(selector)?.[property];
    if (!value) throw new Error(`${selector} { ${property} } yo'q`);
    return value;
  };
  const card = parseColor(get('.adm-promo-site__card--off', 'background')).rgb;
  const offText = parseColor(get('.adm-promo-site__card--off .adm-promo-site__state', 'color')).rgb;

  it('holat yozuvi («Oʻchirilgan — saytda koʻrinmaydi»), 15 % oq qatlam ustida', () => {
    const pill = blend(parseColor(get('.adm-promo-site__state', 'background')), card);
    expect(contrast(offText, pill)).toBeGreaterThanOrEqual(4.5);
  });

  it('«… gacha» yozuvi, 10 % oq qatlam ustida (matn kartaning oq rangi)', () => {
    const text = parseColor(get('.adm-promo-site__card', 'color')).rgb;
    const box = blend(parseColor(get('.adm-promo-site__until', 'background')), card);
    expect(contrast(text, box)).toBeGreaterThanOrEqual(4.5);
  });
});
