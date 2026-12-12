import { describe, expect, it } from 'vitest';
import { linksToCategory } from './categories.service.js';

// a3-03: «Boshqa havola» banneri kategoriya sahifasiga olib boradimi (o'chirishdan oldin tekshiriladi)
describe('linksToCategory', () => {
  const slugs = ['kiyim', 'eski-kiyim'];
  const site = 'https://nafis.uz';

  it('yo‘l: tilli, filtrli, eski havola bilan ham', () => {
    expect(linksToCategory('/catalog/kiyim', slugs)).toBe(true);
    expect(linksToCategory('/uz/catalog/kiyim/', slugs)).toBe(true);
    expect(linksToCategory('/ru/catalog/KIYIM?sort=new', slugs)).toBe(true);
    expect(linksToCategory('/catalog/kiyim#top', slugs)).toBe(true);
    expect(linksToCategory('/catalog/eski-kiyim', slugs)).toBe(true);
  });

  it('o‘xshash, boshqa sahifa yoki bo‘sh havola — yo‘q', () => {
    expect(linksToCategory('/catalog/kiyim-2', slugs)).toBe(false);
    expect(linksToCategory('/catalog/kiyim/futbolka', slugs)).toBe(false);
    expect(linksToCategory('/promotions', slugs)).toBe(false);
    expect(linksToCategory('/en/catalog/kiyim', slugs)).toBe(false);
    expect(linksToCategory(null, slugs)).toBe(false);
  });

  it('saytning to‘liq manzili (www bilan ham) — ha; boshqa sayt — yo‘q', () => {
    expect(linksToCategory('https://nafis.uz/uz/catalog/kiyim?utm_source=instagram', slugs, site)).toBe(true);
    expect(linksToCategory('https://www.nafis.uz/catalog/kiyim', slugs, site)).toBe(true);
    expect(linksToCategory('https://boshqa.uz/catalog/kiyim', slugs, site)).toBe(false);
    expect(linksToCategory('https://nafis.uz/catalog/kiyim', slugs)).toBe(false);
  });
});
