import { getT } from '@/i18n';
import { filterChips, priceChipLabel, showButtonLabel } from './format';
import {
  activeFilterCount,
  catalogApiQuery,
  catalogHref,
  catalogSearch,
  clearFilters,
  normalizePriceRange,
  parseCatalogParams,
  parsePrice,
  pickCatalogQuery,
  removeFilter,
  sameFilters,
  type CatalogFilters,
} from './params';

const parse = (search: string) => parseCatalogParams(new URLSearchParams(search));
const plain = (value: string) => value.replace(/ /g, ' ');

describe('katalog URL → filtrlar', () => {
  it('TC1: filtrsiz — standart saralash, 1-sahifa; API ga kategoriya va saralash', () => {
    const { filters, page } = parse('');
    expect(filters).toEqual({ sort: 'popular' });
    expect(page).toBe(1);
    expect(catalogApiQuery(filters, 'kiyim')).toEqual({ sort: 'popular', category: 'kiyim' });
  });

  it("TC2: `?sort=new` va `?sort=popular` (FE-03 havolalari) o'qiladi; noto'g'ri saralash — standart", () => {
    expect(parse('sort=new').filters.sort).toBe('new');
    expect(parse('sort=popular').filters.sort).toBe('popular');
    expect(parse('sort=discount').filters.sort).toBe('discount');
    expect(parse('sort=random').filters.sort).toBe('popular');
    // Standart saralash havolaga yozilmaydi
    expect(catalogSearch({ sort: 'popular' })).toBe('');
    expect(catalogSearch({ sort: 'new' })).toBe('?sort=new');
  });

  it('mantiqiy filtrlar `1` yoki `true`; boshqa qiymat — tanlanmagan', () => {
    expect(parse('inStock=1&onSale=true&isNew=1&isHit=true').filters).toEqual({
      inStock: true,
      onSale: true,
      isNew: true,
      isHit: true,
      sort: 'popular',
    });
    expect(parse('inStock=0&onSale=yes&isNew=').filters).toEqual({ sort: 'popular' });
  });

  it("narx: bo'shliqli raqam o'qiladi, raqam bo'lmasa yoki chegaradan tashqarida — tashlanadi", () => {
    expect(parsePrice('100 000')).toBe(100_000);
    expect(parsePrice('100 000')).toBe(100_000);
    expect(parsePrice('abc')).toBeUndefined();
    expect(parsePrice('-5')).toBeUndefined();
    expect(parsePrice('1.5')).toBeUndefined();
    expect(parsePrice('3000000000')).toBeUndefined();
    expect(parsePrice('')).toBeUndefined();
    expect(parse('priceFrom=abc&priceTo=600000').filters).toEqual({ priceTo: 600_000, sort: 'popular' });
  });

  it('C: «dan» > «gacha» — joyi almashtiriladi (API 400 bermaydi)', () => {
    expect(normalizePriceRange(500_000, 100_000)).toEqual({ priceFrom: 100_000, priceTo: 500_000, swapped: true });
    expect(normalizePriceRange(100_000, 500_000)).toEqual({ priceFrom: 100_000, priceTo: 500_000, swapped: false });
    expect(normalizePriceRange(500_000, undefined)).toEqual({ priceFrom: 500_000, priceTo: undefined, swapped: false });
    const { filters } = parse('priceFrom=500000&priceTo=100000');
    expect(filters).toMatchObject({ priceFrom: 100_000, priceTo: 500_000 });
    expect(catalogApiQuery(filters)).toMatchObject({ priceFrom: 100_000, priceTo: 500_000 });
  });

  it("page: musbat butun son, ko'pi bilan 20; noto'g'ri — 1", () => {
    expect(parse('page=3').page).toBe(3);
    expect(parse('page=999').page).toBe(20);
    expect(parse('page=0').page).toBe(1);
    expect(parse('page=-2').page).toBe(1);
    expect(parse('page=abc').page).toBe(1);
    expect(parse('promotion=0').filters.promotion).toBeUndefined();
    expect(parse('promotion=7').filters.promotion).toBe(7);
  });

  it("obyektdan ham o'qiladi (Next `searchParams`): massivdan birinchisi", () => {
    expect(parseCatalogParams({ sort: ['cheap', 'new'], inStock: '1', utm_source: 'x' }).filters).toEqual({
      inStock: true,
      sort: 'cheap',
    });
  });
});

describe('filtrlar → URL (TC7: havola boshqa telefonda xuddi shu natijani ochadi)', () => {
  const filters: CatalogFilters = {
    sort: 'cheap',
    isHit: true,
    priceTo: 600_000,
    inStock: true,
    priceFrom: 100_000,
    promotion: 3,
  };

  it('kalitlar doim bir xil tartibda, mantiqiy qiymat — `1`, sahifa oxirida', () => {
    expect(catalogSearch(filters, 2)).toBe(
      '?priceFrom=100000&priceTo=600000&inStock=1&isHit=1&promotion=3&sort=cheap&page=2',
    );
    expect(catalogHref('/uz/catalog/kiyim', { sort: 'popular' })).toBe('/uz/catalog/kiyim');
  });

  it("URL → filtrlar → URL o'zgarmaydi", () => {
    const search = catalogSearch(filters, 3);
    const parsed = parse(search.slice(1));
    expect(parsed.filters).toEqual(filters);
    expect(parsed.page).toBe(3);
    expect(catalogSearch(parsed.filters, parsed.page)).toBe(search);
  });

  it("ortiqcha parametrlar (utm) va tartib natijaga ta'sir qilmaydi", () => {
    const a = parse('utm_source=tg&sort=cheap&inStock=1');
    const b = parse('inStock=true&sort=cheap');
    expect(sameFilters(a.filters, b.filters)).toBe(true);
  });
});

describe("API so'rovi — faqat sxemadagi kalitlar", () => {
  it('filtrlar API kalitlariga aniq moslanadi', () => {
    expect(
      catalogApiQuery(
        {
          priceFrom: 1000,
          priceTo: 2000,
          inStock: true,
          onSale: true,
          isNew: true,
          isHit: true,
          promotion: 4,
          sort: 'new',
        },
        'futbolkalar',
      ),
    ).toEqual({
      sort: 'new',
      category: 'futbolkalar',
      priceFrom: 1000,
      priceTo: 2000,
      inStock: true,
      onSale: true,
      isNew: true,
      isHit: true,
      promotion: 4,
    });
  });

  it("`pickCatalogQuery` begona kalitlarni va bo'sh qiymatlarni tashlaydi", () => {
    const query = { sort: 'cheap', category: '', inStock: false, page: 2, pageSize: 12, utm: 'x', lang: 'uz' };
    expect(pickCatalogQuery(query as never)).toEqual({ sort: 'cheap', page: 2, pageSize: 12 });
  });
});

describe('chiplar va tozalash', () => {
  const filters: CatalogFilters = { priceFrom: 100_000, priceTo: 600_000, inStock: true, onSale: true, sort: 'new' };

  it("«Filtr» tugmasidagi son: narx oralig'i — bitta", () => {
    expect(activeFilterCount(filters)).toBe(3);
    expect(activeFilterCount({ sort: 'cheap' })).toBe(0);
  });

  it('TC3: chip × — faqat shu filtr olib tashlanadi; «Tozalash» — hammasi, saralash qoladi', () => {
    expect(removeFilter(filters, 'price')).toEqual({ inStock: true, onSale: true, sort: 'new' });
    expect(removeFilter(filters, 'inStock')).toEqual({
      priceFrom: 100_000,
      priceTo: 600_000,
      onSale: true,
      sort: 'new',
    });
    expect(clearFilters(filters)).toEqual({ sort: 'new' });
  });

  it('chip matnlari (uz/ru): butun ming — «100–600 ming soʻm»', () => {
    const uz = getT('uz');
    const ru = getT('ru');
    expect(plain(priceChipLabel(100_000, 600_000, uz))).toBe('100–600 ming soʻm');
    expect(plain(priceChipLabel(100_000, undefined, uz))).toBe('100 ming soʻmdan');
    expect(plain(priceChipLabel(undefined, 150_500, uz))).toBe('150 500 soʻmgacha');
    expect(plain(priceChipLabel(150_500, 600_000, uz))).toBe('150 500–600 000 soʻm');
    expect(plain(priceChipLabel(100_000, 600_000, ru))).toMatch(/^100–600 тыс\. сум$/);
    expect(filterChips(filters, uz).map((chip) => plain(chip.label))).toEqual([
      '100–600 ming soʻm',
      'Mavjud',
      'Aksiyada',
    ]);
  });

  it("filtr oynasi tugmasi: son bilan, noma'lum — «Koʻrsatish», 0 — «Mahsulot topilmadi»", () => {
    const uz = getT('uz');
    const ru = getT('ru');
    expect(showButtonLabel(12, 'uz', uz)).toBe('12 ta mahsulotni koʻrsatish');
    expect(showButtonLabel(null, 'uz', uz)).toBe('Koʻrsatish');
    expect(showButtonLabel(0, 'uz', uz)).toBe('Mahsulot topilmadi');
    expect(showButtonLabel(1, 'ru', ru)).toBe('Показать 1 товар');
    expect(showButtonLabel(3, 'ru', ru)).toBe('Показать 3 товара');
    expect(showButtonLabel(12, 'ru', ru)).toBe('Показать 12 товаров');
  });
});
