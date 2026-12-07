import { searchKey } from '../common/search.js';

export interface RankInput {
  id: number;
  sku: string;
  nameUz: string;
  nameRu: string | null;
  orderCount: number;
  viewCount: number;
}

/**
 * Mosligi: artikul aynan mos — birinchi; keyin har bir so'z nomdagi so'zga to'liq yoki boshidan mos keladimi.
 * So'zlar tartibi ahamiyatsiz («oq krossovka» = «krossovka oq»). Teng bo'lsa — ommabopi oldin.
 */
export function relevance(item: RankInput, tokens: string[]): number {
  let score = 0;
  // Artikul: bo'laklari va tiresiz yozilishi bir xil («NF-1042», «nf 1042», «nf1042»)
  const key = tokens.join('');
  const sku = searchKey(item.sku).replace(/ /g, '');
  if (sku === key) score += 10_000;
  else if (sku.startsWith(key)) score += 2_000;

  const uzWords = searchKey(item.nameUz).split(' ');
  const words = new Set([...uzWords, ...searchKey(item.nameRu ?? '').split(' ')].filter(Boolean));
  for (const token of tokens) {
    if (words.has(token)) score += 40;
    else if ([...words].some((word) => word.startsWith(token))) score += 25;
    else score += 5; // so'z ichida (masalan, «olka» → «futbolka») yoki artikulda
  }
  // Nom shu so'zlardan biri bilan boshlansa — asosiy mahsulot (masalan, «futbolka» → «Futbolka …» «Polo futbolka» dan oldin)
  if (tokens.some((token) => uzWords[0]?.startsWith(token))) score += 10;
  return score;
}

export function rankByRelevance<T extends RankInput>(items: T[], tokens: string[]): T[] {
  const scored = items.map((item) => ({ item, score: relevance(item, tokens) }));
  scored.sort((a, b) => b.score - a.score || b.item.orderCount - a.item.orderCount || b.item.viewCount - a.item.viewCount || b.item.id - a.item.id);
  return scored.map(({ item }) => item);
}
