import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Vitest CSS'ni qayta ishlamaydi (jsdom joylashuvni hisoblamaydi) — talablar CSS qoidalarining o'zidan tekshiriladi.
// Brauzerdagi o'lchov (390 px, sensorli): PR matnida.
const css = readFileSync(join(import.meta.dirname, 'ad-links.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

type Rules = Map<string, Record<string, string>>;

function parseRules(body: string): Rules {
  const rules: Rules = new Map();
  for (const match of body.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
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

/** `@media <query> { … }` ichidagi qoidalar; `null` — @media dan tashqaridagilar */
function rulesOf(query: string | null): Rules {
  let flat = '';
  let index = 0;
  while (index < css.length) {
    const media = css.indexOf('@media', index);
    if (media < 0) {
      if (query === null) flat += css.slice(index);
      break;
    }
    const open = css.indexOf('{', media);
    let depth = 0;
    let close = open;
    for (; close < css.length; close++) {
      if (css[close] === '{') depth += 1;
      if (css[close] === '}') depth -= 1;
      if (depth === 0) break;
    }
    if (query === null) flat += css.slice(index, media);
    else if (css.slice(media, open).trim() === `@media ${query}`) flat += css.slice(open + 1, close);
    index = close + 1;
  }
  return parseRules(flat);
}

const px = (value: string | undefined) => Number(/^(\d+)px$/.exec(value ?? '')?.[1] ?? Number.NaN);

describe('ad-links.css (S: 390 px va sensorli ekran)', () => {
  it('a4-02: «Havolada: …» izohi — uzun kampaniya nomi (bitta «_» li so‘z) qatorga bo‘linadi, sahifa yonga surilmaydi', () => {
    const hint = rulesOf(null).get('.adm-al-hint');
    // `break-word` emas: u grid/flex ustunining eng kichik kengligini kamaytirmaydi — karta baribir kengayadi
    expect(hint?.['overflow-wrap']).toBe('anywhere');
    expect(hint?.['white-space']).toBeUndefined();
    expect(rulesOf(null).get('.adm-al-label')?.['min-width']).toBe('0');
  });

  it('a4-02: mahsulot formasidagi «Havolada: …» izohi ham (reklama havolasi bloki) qatorga bo‘linadi', () => {
    const productCss = readFileSync(join(import.meta.dirname, '../products/form/product-form.css'), 'utf8').replace(
      /\/\*[\s\S]*?\*\//g,
      '',
    );
    expect(parseRules(productCss).get('.adm-pf-adlink > .adm-pf-hint')?.['overflow-wrap']).toBe('anywhere');
  });

  it('tayyor havola butunlay ko‘rinadi — uzun manzil qatorlarga bo‘linadi, kesilmaydi', () => {
    const url = rulesOf(null).get('.adm-al-url');
    expect(url?.['word-break']).toBe('break-all');
    expect(url?.overflow).toBeUndefined();
    expect(url?.['text-overflow']).toBeUndefined();
    expect(url?.['white-space']).toBeUndefined();
  });

  it('telefonda: «Nusxalash va saqlash» va QR — butun kenglikda, 44 px; manba tugmalari bir qatorda, 44 px', () => {
    const phone = rulesOf('(max-width: 899px)');
    expect(phone.get('.adm-al-actions')?.['grid-template-columns']).toBe('minmax(0, 1fr)');
    expect(phone.get('.adm-al-actions .ant-btn')).toMatchObject({ width: '100%' });
    expect(px(phone.get('.adm-al-actions .ant-btn')?.height)).toBeGreaterThanOrEqual(44);
    expect(px(phone.get('.adm-al-item .adm-al-row-actions .ant-btn')?.height)).toBeGreaterThanOrEqual(44);
    expect(px(phone.get('.adm-al-sources button')?.height)).toBeGreaterThanOrEqual(44);
    expect(phone.get('.adm-al-sources')?.['grid-template-columns']).toBe('repeat(3, minmax(0, 1fr))');
    expect(px(phone.get('.adm-al-period')?.height)).toBeGreaterThanOrEqual(44);
    // Kartadagi amallar: «Nusxalash» butun kenglikda, QR va «Oʻchirish» yonma-yon — 390 px da yozuvlar sig'adi
    const base = rulesOf(null);
    expect(base.get('.adm-al-item .adm-al-row-actions')?.['grid-template-columns']).toBe('repeat(2, minmax(0, 1fr))');
    expect(base.get('.adm-al-item .adm-al-row-actions > :first-child')?.['grid-column']).toBe('1 / -1');
  });

  it('telefon va sensorli ekran: havolalar va «Qayta urinish» 44 px, davr tanlovi 16 px (iOS kattalashtirmaydi)', () => {
    const touch = rulesOf('(max-width: 899px), (pointer: coarse)');
    expect(px(touch.get('.adm-al-fix')?.['min-height'])).toBeGreaterThanOrEqual(44);
    expect(px(touch.get('.adm-al-page-link')?.['min-height'])).toBeGreaterThanOrEqual(44);
    expect(px(touch.get('.adm-al-error .ant-btn-sm')?.['min-height'])).toBeGreaterThanOrEqual(44);
    expect(px(touch.get('.adm-al-picker__error .ant-btn-sm')?.['min-height'])).toBeGreaterThanOrEqual(44);
    expect(px(touch.get('.adm-al-period')?.['font-size'])).toBeGreaterThanOrEqual(16);
  });

  it('sensorli ekranda bosiladigan joylar ≥ 44 px (planshet ham)', () => {
    const touch = rulesOf('(pointer: coarse)');
    for (const selector of [
      '.adm-al-sources button',
      '.adm-al-period',
      '.adm-al-actions .ant-btn',
      '.adm-al-row-actions .ant-btn',
      '.adm-al-check',
      '.adm-al-label .ant-input',
    ]) {
      expect(px(touch.get(selector)?.['min-height']), selector).toBeGreaterThanOrEqual(44);
    }
    expect(px(touch.get('.adm-al-row-actions .ant-btn')?.['min-width'])).toBeGreaterThanOrEqual(44);
    // «Mijoz qayerga tushadi» kartalari har qanday ekranda 44 px dan past emas
    expect(px(rulesOf(null).get('.adm-al-landing button')?.['min-height'])).toBeGreaterThanOrEqual(44);
  });
});
