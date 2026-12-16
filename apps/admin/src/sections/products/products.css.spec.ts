import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Fayl matni diskdan (testlarda `.css` importi bo'sh qaytadi); testlar `apps/admin` dan ishga tushadi
const css = readFileSync(resolve(process.cwd(), 'src/sections/products/products.css'), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

/** Selektorning (aynan shu ro'yxat bilan; qator ko'chishi — bo'shliq) e'lonlari */
function declarations(selector: string): Record<string, string> {
  const rule = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find((match) => oneLine(match[1] ?? '') === selector);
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

  it('a2-rv-r1: «Buyurtma asosida» son ostida o‘raladi, katakchalar orasi maketdagidek — jadval 1 024–1 280 px da sig‘adi', () => {
    // Son bir qatorda, belgi («Buyurtma asosida», «Kam qoldi») tor joyda ikki qatorga o'raladi
    expect(declarations('.adm-pl-stock')).toMatchObject({ 'white-space': 'nowrap' });
    expect(declarations('.adm-pl-stock-note')).toMatchObject({ 'white-space': 'normal' });
    // Maket (AdminProducts): yonlarga 8 px, jadval chetlarida 16 px (antd'da 16 px edi — ustunlar sig'masdi)
    const cells = '.adm-pl-table .ant-table-thead > tr > th, .adm-pl-table .ant-table-tbody > tr > td';
    expect(declarations(cells)).toMatchObject({ 'padding-inline': '8px' });
    expect(
      declarations(
        '.adm-pl-table .ant-table-thead > tr > th.ant-table-selection-column, .adm-pl-table .ant-table-tbody > tr > td.ant-table-selection-column',
      ),
    ).toMatchObject({ 'padding-inline-start': '16px' });
    expect(
      declarations(
        '.adm-pl-table .ant-table-thead > tr > th.adm-pl-actions, .adm-pl-table .ant-table-tbody > tr > td.adm-pl-actions',
      ),
    ).toMatchObject({ 'padding-inline-end': '16px' });
  });
});
