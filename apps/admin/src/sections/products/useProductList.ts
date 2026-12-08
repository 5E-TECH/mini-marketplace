import { useCallback, useEffect, useRef, useState } from 'react';
import { isAbortError } from '@/api/client';
import { fetchProducts, type ProductList, type ProductListItem, type StatusCounts } from '@/api/products';
import type { ListState } from './list-query';

/**
 * Telefon: bir urinishda ko'pi bilan shuncha sahifa so'raladi (ro'yxatga `?page=30` bilan qaytganda yoki amaldan keyin
 * qayta yuklashda). Qaytganda birinchi 10 sahifa ko'rsatiladi, «Yana yuklash» keyingilarini olib keladi; qayta
 * yuklashda chuqurroq sahifalar joyida qoladi. «Yana yuklash» ning o'ziga chegara yo'q.
 */
export const MAX_REFETCH_PAGES = 10;

export interface ListData {
  /** Qaysi filtr uchun (filtr o'zgarib, yangisi yuklanayotganda eski ro'yxat xira ko'rinadi) */
  key: string;
  items: ProductListItem[];
  total: number;
  statusCounts: StatusCounts;
  /** Ko'rsatilgan sahifa (telefonda — 1…page uzluksiz yuklangani; qaytganda URL'dagidan kam bo'lishi mumkin) */
  page: number;
  /** Serverdagi oxirgi sahifa (`total` va sahifa hajmidan) — «Yana yuklash» shu yerda tugaydi */
  lastPage: number;
}

export interface ProductListResult {
  /** Oxirgi muvaffaqiyatli javob (yangi filtr yuklanguncha eskisi qoladi) */
  data: ListData | null;
  /** Hozirgi filtr kaliti; `data.key` bilan teng bo'lmasa — ro'yxat eskirgan */
  key: string;
  loading: boolean;
  error: unknown;
  /**
   * Hamma sahifalarni qayta so'rash (amaldan keyin). Yangi ro'yxat kelganda (yoki xato bo'lsa — `null`) bajariladi —
   * masalan, natija noma'lum amaldan keyin tanlovni yangi ro'yxat bilan tekshirish uchun.
   */
  reload(): Promise<ListData | null>;
  /** Yetishmagan sahifalarni so'rash — yuklanganlari joyida qoladi (xatodan keyin, qaytgandagi qolgan sahifalar) */
  retry(): void;
  /** Bitta qatorni darhol yangilash (server javobi bilan, qayta yuklash kutilmasin) */
  patchItem(id: number, patch: Partial<ProductListItem>): void;
}

function dedupe(items: ProductListItem[]): ProductListItem[] {
  const seen = new Set<number>();
  return items.filter((item) => (seen.has(item.id) ? false : (seen.add(item.id), true)));
}

/** 1…page dan keshda yo'qlari — ko'pi bilan `limit` ta (katta `page` da ham massiv qurilmaydi) */
function missingPages(pages: Map<number, ProductList>, page: number, limit: number): number[] {
  const missing: number[] = [];
  for (let number = 1; number <= page && missing.length < limit; number += 1) {
    if (!pages.has(number)) missing.push(number);
  }
  return missing;
}

/** 1 dan boshlab uzluksiz yuklangan oxirgi sahifa (`page` dan oshmaydi) */
function contiguousPage(pages: Map<number, ProductList>, page: number): number {
  let last = 0;
  while (last < page && pages.has(last + 1)) last += 1;
  return last;
}

/**
 * Mahsulotlar ro'yxati — server sahifalashi (5 000 mahsulotda ham bir so'rovda 20 qator).
 * `accumulate` (telefon): 1…page sahifalar ketma-ket qo'shiladi («Yana yuklash»), yuklanganlari qayta so'ralmaydi.
 */
export function useProductList(state: ListState, accumulate: boolean): ProductListResult {
  const { q, status, categoryId, stock, onSale, sort, pageSize, page } = state;
  const key = JSON.stringify([q.trim(), status, categoryId, stock, onSale, sort, pageSize, accumulate]);

  /** `generation` — hamma sahifa qayta so'raladi; `attempt` — faqat yetishmaganlari */
  const [generation, setGeneration] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const lastGeneration = useRef(0);
  /** `reload()` kutayotganlar: o'z avlodi (yoki keyingisi) yuklanganda javob oladi */
  const waiters = useRef<{ generation: number; resolve(data: ListData | null): void }[]>([]);
  /** Qaysi so'rov tugagan: hozirgisidan farq qilsa — yuklanmoqda (eski ro'yxat joyida qoladi) */
  const request = `${key}|${page}|${generation}|${attempt}`;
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
    const settle = (data: ListData | null) => {
      const ready = waiters.current.filter((waiter) => waiter.generation <= generation);
      waiters.current = waiters.current.filter((waiter) => waiter.generation > generation);
      for (const waiter of ready) waiter.resolve(data);
    };
    if (cache.current.key !== key || cache.current.generation !== generation) {
      const previous = cache.current.key === key ? cache.current.pages : null;
      cache.current = { key, generation, pages: new Map() };
      // Qayta yuklash (telefon): birinchi sahifalar yangilanadi, chuqurdagilari joyida (ro'yxat qisqarib ketmasin)
      if (previous && accumulate) {
        for (const [number, list] of previous) if (number > MAX_REFETCH_PAGES) cache.current.pages.set(number, list);
      }
    }
    const store = cache.current;
    const missing = accumulate ? missingPages(store.pages, page, MAX_REFETCH_PAGES) : [page];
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
        const shown = accumulate ? contiguousPage(store.pages, page) : page;
        const lists = accumulate
          ? Array.from({ length: shown }, (_, index) => store.pages.get(index + 1)).filter((list) => list !== undefined)
          : [store.pages.get(page)].filter((list) => list !== undefined);
        // Sonlar — eng oxirgi javobdan (boshqa admin orada qo'shgan bo'lsa ham to'g'ri)
        const lastFetched = missing.at(-1);
        const latest = (lastFetched === undefined ? undefined : store.pages.get(lastFetched)) ?? lists.at(-1);
        if (!latest) {
          settle(null);
          return;
        }
        const data: ListData = {
          key,
          items: dedupe(lists.flatMap((list) => list.items)),
          total: latest.total,
          statusCounts: latest.statusCounts,
          page: Math.max(shown, 1),
          lastPage: Math.max(1, Math.ceil(latest.total / pageSize)),
        };
        setResult({ request, data, error: null });
        settle(data);
      },
      (error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return;
        setResult((previous) => ({ ...previous, request, error }));
        settle(null);
      },
    );
    return () => controller.abort();
  }, [request, key, q, status, categoryId, stock, onSale, sort, pageSize, page, accumulate, generation]);

  const reload = useCallback(() => {
    lastGeneration.current += 1;
    const target = lastGeneration.current;
    setGeneration(target);
    return new Promise<ListData | null>((resolve) => waiters.current.push({ generation: target, resolve }));
  }, []);
  const retry = useCallback(() => setAttempt((value) => value + 1), []);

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
  return { data: result.data, error: loading ? null : result.error, loading, key, reload, retry, patchItem };
}
