import { searchTokens } from '../common/search.js';
import { rankByRelevance, relevance } from './search-rank.js';

const item = (id: number, sku: string, nameUz: string, nameRu: string | null = null, orderCount = 0) => ({ id, sku, nameUz, nameRu, orderCount, viewCount: 0 });

describe('Mosligi bo‘yicha tartib', () => {
  const items = [
    item(1, 'NF-1011', 'Basic futbolka, qora', null, 50),
    item(2, 'NF-10421', 'Futbolkalar toʻplami, 3 dona'),
    item(3, 'NF-1042', 'Paxta futbolka, oversize', 'Хлопковая футболка оверсайз'),
    item(4, 'NF-2001', 'Klassik krossovka, oq', 'Классические кроссовки, белые'),
    item(5, 'NF-2002', 'Oq krossovka, yengil'),
  ];

  it('TC1: artikul aynan mos — birinchi, artikul boshi mos — keyin', () => {
    expect(rankByRelevance(items, searchTokens('NF-1042')).map((row) => row.id).slice(0, 2)).toEqual([3, 2]);
    expect(rankByRelevance(items, searchTokens('nf 1042'))[0].id).toBe(3);
    expect(rankByRelevance(items, searchTokens('nf1042'))[0].id).toBe(3);
  });

  it('TC3: so‘zlar tartibi ahamiyatsiz — «oq krossovka» = «krossovka oq»', () => {
    const a = rankByRelevance(items, searchTokens('oq krossovka')).map((row) => row.id);
    const b = rankByRelevance(items, searchTokens('krossovka oq')).map((row) => row.id);
    expect(a).toEqual(b);
  });

  it('to‘liq so‘z > so‘z boshi > so‘z ichida; teng bo‘lsa — ommabopi oldin', () => {
    expect(relevance(items[0], ['futbolka'])).toBeGreaterThan(relevance(items[0], ['futbol']));
    expect(relevance(items[0], ['futbol'])).toBeGreaterThan(relevance(items[0], ['olka']));
    // «futbolka»: aynan shu so'z bor mahsulotlar (1, 3) — «Futbolkalar toʻplami» (2) dan oldin; 1 va 3 teng — ommabopi (1) oldin
    expect(rankByRelevance(items.slice(0, 3), ['futbolka']).map((row) => row.id)).toEqual([1, 3, 2]);
    expect(rankByRelevance([item(7, 'A', 'Polo futbolka', null, 1), item(8, 'B', 'Polo futbolka', null, 9)], ['futbolka']).map((row) => row.id)).toEqual([8, 7]);
  });

  it('ruscha nom ham hisobga olinadi', () => {
    expect(relevance(items[2], searchTokens('футболка'))).toBeGreaterThanOrEqual(40);
  });
});
