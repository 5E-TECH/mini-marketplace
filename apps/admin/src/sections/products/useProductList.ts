import { useCallback, useEffect, useRef, useState } from 'react';
import { isAbortError } from '@/api/client';
import { fetchProducts, type ProductList, type ProductListItem, type StatusCounts } from '@/api/products';
import type { ListState } from './list-query';

/**
 * Telefon: ro'yxatga qaytganda (`?page=30`) yoki amaldan keyin qayta so'raladigan sahifalar chegarasi — bir vaqtda
 * 10 tadan ortiq so'rov ketmaydi. Qaytganda birinchi 10 sahifa ko'rsatiladi, «Yana yuklash» 11-dan davom etadi;
 * qayta yuklashda chuqurroq sahifalar joyida qoladi. «Yana yuklash» ning o'ziga chegara yo'q (har bosish — bitta so'rov).
 */
export const MAX_REFETCH_PAGES = 10;

export interface ListData {
  /** Qaysi filtr uchun (filtr o'zgarib, yangisi yuklanayotganda eski ro'yxat xira ko'rinadi) */
  key: string;
  items: ProductListItem[];
  total: number;
  statusCounts: StatusCounts;
  /** Ko'rsatilgan sahifa (telefonda — nechta sahifa yuklangani; qaytganda URL'dagidan kam bo'lishi mumkin) */
  page: number;
}

export interface ProductListResult {
  /** Oxirgi muvaffaqiyatli javob (yangi filtr yuklanguncha eskisi qoladi) */
  data: ListData | null;
  /** Hozirgi filtr kaliti; `data.key` bilan teng bo'lmasa — ro'yxat eskirgan */
  key: string;
  loading: boolean;
  error: unknown;
  /** Hamma sahifalarni qayta so'rash (amaldan keyin) */
  reload(): void;
  /** Bitta qatorni darhol yangilash (server javobi bilan, qayta yuklash kutilmasin) */
  patchItem(id: number, patch: Partial<ProductListItem>): void;
}

const range = (to: number) => Array.from({ length: to }, (_, index) => index + 1);

function dedupe(items: ProductListItem[]): ProductListItem[] {
  const seen = new Set<number>();
  return items.filter((item) => (seen.has(item.id) ? false : (seen.add(item.id), true)));
}

/**
 * Mahsulotlar ro'yxati — server sahifalashi (5 000 mahsulotda ham bir so'rovda 20 qator).
 * `accumulate` (telefon): 1…page sahifalar ketma-ket qo'shiladi («Yana yuklash»), yuklanganlari qayta so'ralmaydi.
 */
export function useProductList(state: ListState, accumulate: boolean): ProductListResult {
  const { q, status, categoryId, stock, onSale, sort, pageSize } = state;
  const page = state.page;
  const key = JSON.stringify([q.trim(), status, categoryId, stock, onSale, sort, pageSize, accumulate]);

  const [generation, setGeneration] = useState(0);
  /** Qaysi so'rov tugagan: hozirgisidan farq qilsa — yuklanmoqda (eski ro'yxat joyida qoladi) */
  const request = `${key}|${page}|${generation}`;
  const [result, setResult] = useState<{ request: string; data: ListData | null; error: unknown }>({
    request: '',
    data: null,
    error: null,
  });
  const cache = useRef<{ key: string; generation: number; pages: Map<number, ProductList> }>({
    key: '',
    generation: -1,
    pages: new Map(),
  });

  useEffect(() => {
    const controller = new AbortController();
    if (cache.current.key !== key || cache.current.generation !== generation) {
      const previous = cache.current.key === key ? cache.current.pages : null;
      cache.current = { key, generation, pages: new Map() };
      // Qayta yuklash (telefon): birinchi sahifalar yangilanadi, chuqurdagilari joyida (ro'yxat qisqarib ketmasin)
      if (previous && accumulate) {
        for (const [number, list] of previous) if (number > MAX_REFETCH_PAGES) cache.current.pages.set(number, list);
      }
    }
    const store = cache.current;
    let wanted = accumulate ? range(page) : [page];
    let missing = accumulate ? wanted.filter((number) => !store.pages.has(number)) : wanted;
    if (missing.length > MAX_REFETCH_PAGES) {
      // Qaytganda `?page=30`: birinchi 10 sahifa, qolgani «Yana yuklash» bilan
      wanted = range(MAX_REFETCH_PAGES);
      missing = wanted.filter((number) => !store.pages.has(number));
    }
    const query = {
      q: q.trim() || undefined,
      status,
      categoryId,
      stock,
      onSale: onSale ? true : undefined,
      sort,
      pageSize,
    };

    Promise.all(
      missing.map((number) =>
        fetchProducts({ ...query, page: number }, controller.signal).then((list) => store.pages.set(number, list)),
      ),
    ).then(
      () => {
        if (controller.signal.aborted) return;
        const lists = wanted.map((number) => store.pages.get(number)).filter((list) => list !== undefined);
        // Sonlar — eng oxirgi javobdan (boshqa admin orada qo'shgan bo'lsa ham to'g'ri)
        const latest = store.pages.get(missing.at(-1) ?? page) ?? lists.at(-1);
        if (!latest) return;
        setResult({
          request,
          data: {
            key,
            items: dedupe(lists.flatMap((list) => list.items)),
            total: latest.total,
            statusCounts: latest.statusCounts,
            page: wanted.at(-1) ?? page,
          },
          error: null,
        });
      },
      (error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return;
        setResult((previous) => ({ ...previous, request, error }));
      },
    );
    return () => controller.abort();
  }, [request, key, q, status, categoryId, stock, onSale, sort, pageSize, page, accumulate, generation]);

  const reload = useCallback(() => setGeneration((value) => value + 1), []);

  const patchItem = useCallback((id: number, patch: Partial<ProductListItem>) => {
    for (const list of cache.current.pages.values()) {
      list.items = list.items.map((item) => (item.id === id ? { ...item, ...patch } : item));
    }
    setResult((previous) =>
      previous.data
        ? {
            ...previous,
            data: {
              ...previous.data,
              items: previous.data.items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
            },
          }
        : previous,
    );
  }, []);

  const loading = result.request !== request;
  return { data: result.data, error: loading ? null : result.error, loading, key, reload, patchItem };
}
