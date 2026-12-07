import type { CatalogQuery, ProductCardData, ProductList } from '@/lib/api/types';
import { pickCatalogQuery } from './params';

/** `GET /catalog/products` ni chaqiruvchi funksiya: serverda `getProducts`, brauzerda `apiFetch` */
export type FetchProductList = (query: CatalogQuery) => Promise<ProductList>;

export interface CatalogSlice {
  items: ProductCardData[];
  /** Filtrga mos hamma mahsulotlar soni («28 tadan …») */
  total: number;
  /** Narx chegaralari va bola kategoriyalar soni (filtr oynasi uchun) */
  facets: ProductList['facets'];
}

/** API bir so'rovda ko'pi bilan shuncha beradi */
const API_PAGE_MAX = 60;
/** Tugaganlarni qidirishda ko'pi bilan shuncha sahifa (3000 mahsulot) — cheksiz aylanmaydi */
const MAX_SCAN_PAGES = 50;
/** Tugaganlarni qidirishda bir vaqtda shuncha sahifa so'raladi */
const SCAN_BATCH = 4;

type BaseQuery = Omit<CatalogQuery, 'page' | 'pageSize'>;

function baseOf(query: CatalogQuery): BaseQuery {
  const { page: _page, pageSize: _pageSize, ...base } = pickCatalogQuery(query);
  return base;
}

/**
 * Tartiblangan ro'yxatdan [offset, offset + limit) oralig'i. Oraliq sahifaga to'g'ri kelsa (`offset`
 * `limit` ga karrali, ≤ 60) — bitta so'rov; aks holda 60 talik sahifalar (birinchisi — jami sonni bilish
 * uchun, qolganlari parallel, faqat jami sondan oshmaguncha).
 */
async function fetchRange(fetchList: FetchProductList, base: BaseQuery, offset: number, limit: number) {
  if (limit <= 0) {
    const head = await fetchList({ ...base, page: 1, pageSize: 1 });
    return { ...head, items: [] };
  }
  if (limit <= API_PAGE_MAX && offset % limit === 0) {
    return fetchList({ ...base, page: offset / limit + 1, pageSize: limit });
  }
  const firstPage = Math.floor(offset / API_PAGE_MAX) + 1;
  const lastPage = Math.floor((offset + limit - 1) / API_PAGE_MAX) + 1;
  const first = await fetchList({ ...base, page: firstPage, pageSize: API_PAGE_MAX });
  const lastNeeded = Math.min(lastPage, Math.ceil(first.total / API_PAGE_MAX));
  const rest = await Promise.all(
    Array.from({ length: Math.max(0, lastNeeded - firstPage) }, (_, index) =>
      fetchList({ ...base, page: firstPage + index + 1, pageSize: API_PAGE_MAX }),
    ),
  );
  const start = offset - (firstPage - 1) * API_PAGE_MAX;
  const items = [first, ...rest].flatMap((list) => list.items).slice(start, start + limit);
  return { ...first, items };
}

/**
 * Tugagan (buyurtma qilib bo'lmaydigan) mahsulotlar tartib bo'yicha: `skip` tasidan keyin `count` tasi.
 * API da «faqat tugaganlar» filtri yo'q — umumiy ro'yxat (`total` ta) 60 talik sahifalab ko'rib chiqiladi,
 * kutish kamroq bo'lishi uchun 4 tadan parallel (bu faqat ro'yxat oxiriga yetganda kerak bo'ladi).
 */
async function fetchUnavailable(
  fetchList: FetchProductList,
  base: BaseQuery,
  total: number,
  skip: number,
  count: number,
) {
  const out: ProductCardData[] = [];
  const lastPage = Math.min(Math.ceil(total / API_PAGE_MAX), MAX_SCAN_PAGES);
  let seen = 0;
  for (let first = 1; out.length < count && first <= lastPage; first += SCAN_BATCH) {
    const batch = Array.from({ length: Math.min(SCAN_BATCH, lastPage - first + 1) }, (_, index) => first + index);
    const lists = await Promise.all(batch.map((page) => fetchList({ ...base, page, pageSize: API_PAGE_MAX })));
    for (const item of lists.flatMap((list) => list.items)) {
      if (item.availability.canOrder) continue;
      if (seen++ < skip) continue;
      out.push(item);
      if (out.length === count) break;
    }
  }
  return out;
}

/**
 * Katalog ro'yxatidan [offset, offset + limit) oralig'i — **tugagan mahsulotlar oxirida** (C: «Tugagan
 * mahsulot → belgi bor, oxirida»). API saralashi mavjudlikni hisobga olmaydi, shuning uchun ro'yxat ikki
 * qismdan yig'iladi: avval `inStock=true` (o'sha saralashda), keyin qolgan — tugaganlar (o'sha tartibda).
 * Ikkala qism bir xil saralashdan olinadi, sahifalar orasida takror va bo'shliq bo'lmaydi.
 *
 * «Faqat mavjudlar» tanlangan bo'lsa — bitta oddiy so'rov. Aks holda: mavjudlar oralig'i + jami son
 * (`pageSize=1`) parallel; oraliq mavjudlar tugagan joydan o'tsa — tugaganlar qo'shiladi.
 */
export async function loadCatalogSlice(
  fetchList: FetchProductList,
  query: CatalogQuery,
  offset: number,
  limit: number,
): Promise<CatalogSlice> {
  const base = baseOf(query);
  if (base.inStock) {
    const list = await fetchRange(fetchList, base, offset, limit);
    return { items: list.items, total: list.total, facets: list.facets };
  }

  const [available, all] = await Promise.all([
    fetchRange(fetchList, { ...base, inStock: true }, offset, limit),
    fetchList({ ...base, page: 1, pageSize: 1 }),
  ]);
  const total = all.total;
  const availableTotal = Math.min(available.total, total);
  const end = Math.min(offset + limit, total);
  let items = available.items.slice(0, Math.max(0, Math.min(end, availableTotal) - offset));
  if (end > availableTotal) {
    const start = Math.max(offset, availableTotal);
    items = [...items, ...(await fetchUnavailable(fetchList, base, total, start - availableTotal, end - start))];
  }
  return { items, total, facets: all.facets };
}

/** Filtr oynasidagi «N ta mahsulotni ko'rsatish» uchun: faqat son (`pageSize=1`) */
export async function countProducts(fetchList: FetchProductList, query: CatalogQuery): Promise<number> {
  const list = await fetchList({ ...baseOf(query), page: 1, pageSize: 1 });
  return list.total;
}

/** Ro'yxatga yangi kartochkalar: allaqachon borlari (id bo'yicha) qo'shilmaydi */
export function appendUnique(current: readonly ProductCardData[], next: readonly ProductCardData[]) {
  const seen = new Set(current.map((item) => item.id));
  return [...current, ...next.filter((item) => !seen.has(item.id) && Boolean(seen.add(item.id)))];
}
