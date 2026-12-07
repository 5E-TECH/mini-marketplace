import type { ProductCardData } from '@/lib/api/types';
import { loadSearchRange, type SearchResults } from './api';
import { highlightRanges, searchKey, searchTokens, suggestQuery } from './key';
import { cleanQuery, parseSearchParams, searchApiQuery, searchHref } from './params';

/** Ajratilgan qismlar matn ko'rinishida */
const marked = (text: string, query: string) => highlightRanges(text, query).map(([from, to]) => text.slice(from, to));

describe('searchKey — API (apps/api/src/common/search.ts) bilan bir xil qoida', () => {
  it.each([
    ['Футболка', 'futbolka'],
    ['Хлопковая ФУТБОЛКА оверсайз', 'xlopkovaya futbolka oversayz'],
    ['Ўзбекча қўйлак, ғишт, ҳа', 'ozbekcha qoylak gisht ha'],
    ['Ёлка щука жук цех юла яблоко объём', 'yolka shuka juk tsex yula yabloko obyom'],
    ['Oʻzbek koʻylak', 'ozbek koylak'],
    ["O'zbek ko‘ylak", 'ozbek koylak'],
    ['  NF-1042 ', 'nf 1042'],
    ['Paxta futbolka, oversize!', 'paxta futbolka oversize'],
    ['<script>alert(1)</script>', 'script alert 1 script'],
    ['% _ \' "', ''],
  ])('%s → %s', (text, key) => {
    expect(searchKey(text)).toBe(key);
  });

  it("so'zlar: takrorsiz, 8 tagacha, 200 belgidan keyingisi qaralmaydi", () => {
    expect(searchTokens('futbolka FUTBOLKA oq')).toEqual(['futbolka', 'oq']);
    expect(searchTokens('a b c d e f g h i j')).toHaveLength(8);
    expect(searchTokens(`${'x'.repeat(199)} keyingi`)).toEqual(['x'.repeat(199)]);
  });

  it("takliflar so'rovi API dagidek: bosh-oxiri kesiladi, 200 belgigacha", () => {
    expect(suggestQuery('  fut  ')).toBe('fut');
    expect(suggestQuery(` ${'a'.repeat(250)}`)).toHaveLength(200);
  });
});

describe('highlightRanges — mos qism (TC1)', () => {
  it("«fut» — so'z boshidagi qism, katta-kichik harf farqsiz", () => {
    expect(marked('Oversize futbolka', 'fut')).toEqual(['fut']);
    expect(marked('FUTBOLKA oq', 'fut')).toEqual(['FUT']);
  });

  it("so'z boshidagisi afzal, bo'lmasa so'z ichidan", () => {
    expect(highlightRanges('Kofta futbolka', 'f')).toEqual([[6, 7]]);
    expect(marked('Shortik', 'or')).toEqual(['or']);
  });

  it("kirill so'rov lotin nomda va aksincha (TC6)", () => {
    expect(marked('Futbolka oq', 'футб')).toEqual(['Futb']);
    expect(marked('Футболка белая', 'futbolka')).toEqual(['Футболка']);
    // «ш» → «sh»: kalitdagi ikki harf bitta asl harfga to'g'ri keladi
    expect(marked('Шапка', 'sha')).toEqual(['Ша']);
  });

  it('apostrof va tire farq qilmaydi: «koylak» → «Koʻylak», «nf1042» → «NF-1042» (TC4)', () => {
    expect(marked('Koʻylak klassik', 'koylak')).toEqual(['Koʻylak']);
    expect(marked('NF-1042', 'nf1042')).toEqual(['NF-1042']);
    expect(marked('NF-1042', 'NF-1042')).toEqual(['NF-1042']);
  });

  it("bir nechta so'z — har biri, ustma-ustlari birlashadi", () => {
    expect(marked('Qora paxta futbolka', 'futbolka qora')).toEqual(['Qora', 'futbolka']);
    expect(marked('Qora futbolka', 'futbolka qora')).toEqual(['Qora futbolka']);
    expect(highlightRanges('futbolka', 'fut futbol')).toEqual([[0, 6]]);
  });

  it("mos qism yo'q yoki so'rov bo'sh — hech narsa ajratilmaydi", () => {
    expect(highlightRanges('Shim', 'futbolka')).toEqual([]);
    expect(highlightRanges('Shim', '   ')).toEqual([]);
    expect(highlightRanges('', 'fut')).toEqual([]);
  });
});

describe("qidiruv URL'i (TC7)", () => {
  it("so'rov tozalanadi: bo'sh joylar qisqaradi, 200 belgigacha", () => {
    expect(cleanQuery('  qora   futbolka \n')).toBe('qora futbolka');
    expect(cleanQuery('   ')).toBe('');
    expect(cleanQuery(null)).toBe('');
    // Boshqaruv belgilari (`?q=a%00b`) — HTML'da yo'qolib gidratatsiyani buzardi
    expect(cleanQuery('a\u0000b\u0007 \u009fc')).toBe('a b c');
    expect(cleanQuery('a'.repeat(300))).toHaveLength(200);
  });

  it("URL → tanlov → URL: o'sha havola", () => {
    const href = '/uz/search?q=qora+futbolka&category=futbolkalar&onSale=1&sort=cheap&page=3';
    const { state, page } = parseSearchParams(new URL(href, 'http://site.test').searchParams);
    expect(state).toEqual({ q: 'qora futbolka', category: 'futbolkalar', onSale: true, sort: 'cheap' });
    expect(page).toBe(3);
    expect(searchHref('uz', state, page)).toBe(href);
  });

  it("standart saralash va 1-sahifa yozilmaydi; kirill so'rov kodlanadi", () => {
    expect(searchHref('uz', { q: 'futbolka' })).toBe('/uz/search?q=futbolka');
    expect(searchHref('ru', { q: 'футболка', sort: 'relevance' }, 1)).toBe(
      `/ru/search?q=${encodeURIComponent('футболка')}`,
    );
  });

  it("noto'g'ri qiymatlar jim tashlanadi (API ga 400 ketmaydi)", () => {
    const { state, page } = parseSearchParams({
      q: ['fut', 'boshqa'],
      category: '../admin',
      onSale: 'ha',
      sort: 'popular',
      page: '-2',
      extra: 'x',
    });
    expect(state).toEqual({ q: 'fut', sort: 'relevance' });
    expect(page).toBe(1);
    expect(parseSearchParams({ q: 'a', page: '999' }).page).toBe(20);
    expect(parseSearchParams({ q: 'a', category: ' Futbolkalar ' }).state.category).toBe('futbolkalar');
  });

  it('API ga faqat sxemadagi kalitlar ketadi', () => {
    expect(searchApiQuery({ q: 'fut', sort: 'new' })).toEqual({ q: 'fut', sort: 'new' });
    expect(searchApiQuery({ q: 'fut', sort: 'cheap', category: 'shimlar', onSale: true })).toEqual({
      q: 'fut',
      sort: 'cheap',
      category: 'shimlar',
      onSale: true,
    });
  });
});

describe("loadSearchRange — «Yana yuklash» va URL'dagi `page`", () => {
  const product = (id: number) => ({ id }) as ProductCardData;
  let total = 49;
  const fetchPage = vi.fn(async (page: number, pageSize: number): Promise<SearchResults> => {
    const ids = Array.from({ length: total }, (_, index) => index + 1).slice((page - 1) * pageSize, page * pageSize);
    return {
      query: 'a',
      total,
      page,
      pageSize,
      fuzzy: false,
      items: ids.map(product),
      facets: { categories: [], onSale: 0 },
      popularQueries: null,
    };
  });
  const ids = (items: ProductCardData[]) => items.map((item) => item.id);
  const range = (from: number, count: number) => Array.from({ length: count }, (_, index) => from + index);

  beforeEach(() => {
    fetchPage.mockClear();
    total = 49;
  });

  it("oraliq bitta sahifaga to'g'ri kelsa — bitta so'rov", async () => {
    const { items } = await loadSearchRange(fetchPage, 12, 12);
    expect(fetchPage.mock.calls).toEqual([[2, 12]]);
    expect(ids(items)).toEqual(range(13, 12));
  });

  it("`page=7` (84 ta) — 60 talik sahifalar, jami sondan ortig'i so'ralmaydi", async () => {
    const { first, items } = await loadSearchRange(fetchPage, 0, 84);
    expect(fetchPage.mock.calls).toEqual([[1, 60]]);
    expect(first.total).toBe(49);
    expect(ids(items)).toEqual(range(1, 49));
  });

  it("`page=19` (228 ta) ko'p natijada — 4 ta so'rov, 19 emas", async () => {
    total = 500;
    const { items } = await loadSearchRange(fetchPage, 0, 228);
    expect(fetchPage.mock.calls).toEqual([
      [1, 60],
      [2, 60],
      [3, 60],
      [4, 60],
    ]);
    expect(ids(items)).toEqual(range(1, 228));
  });

  it('offset sahifaga karrali emas (yetishmagan sahifalar) — 60 taliklardan kesib olinadi', async () => {
    total = 500;
    const { items } = await loadSearchRange(fetchPage, 12, 216);
    expect(fetchPage.mock.calls).toEqual([
      [1, 60],
      [2, 60],
      [3, 60],
      [4, 60],
    ]);
    expect(ids(items)).toEqual(range(13, 216));
    fetchPage.mockClear();
    total = 49;
    expect(ids((await loadSearchRange(fetchPage, 24, 36)).items)).toEqual(range(25, 25));
    expect(fetchPage.mock.calls).toEqual([[1, 60]]);
  });
});
