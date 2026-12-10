'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Locale } from '@/i18n/config';
import { quoteCart, type CartProblem, type CartQuote, type DeliveryMethod, type DeliveryZone } from '@/lib/api/orders';
import { updateCartItems, type CartItem, type CartItemPatch } from '@/lib/cart/store';

/** Miqdor tez-tez bosilganda so'rovlar orasidagi kutish */
export const QUOTE_DEBOUNCE_MS = 300;
/** Sahifaga qaytilganda (boshqa tab, telefon uxlagan) narx shundan eski bo'lsa qayta so'raladi */
const STALE_MS = 60_000;

export interface PriceNotice {
  productId: number;
  name: string;
  was: number;
  now: number;
}

export interface ReducedNotice {
  productId: number;
  name: string;
  count: number;
}

export type QuoteStatus = 'loading' | 'ok' | 'error';

interface QuoteInput {
  locale: Locale;
  items: readonly CartItem[];
  method: DeliveryMethod;
  zone: DeliveryZone;
}

/** So'rov kaliti: mahsulot, miqdor, usul va hudud (narx kirmaydi — narx sinxronlanganda qayta so'rov bo'lmaydi) */
export function quoteKey({ items, method, zone }: Omit<QuoteInput, 'locale'>): string {
  return JSON.stringify([
    items.map((item) => [item.productId, item.quantity]),
    method,
    method === 'COURIER' ? zone : '',
  ]);
}

/**
 * Savat narxi serverdan (`POST /cart/quote`): ochilganda, miqdor/usul/hudud o'zgarganda (300 ms kutib) va sahifaga
 * qaytilganda (60 s dan eski bo'lsa). Javob kelgach:
 * - narx o'zgargan bo'lsa (TC7) — xabar (`priceNotices`) va savatdagi «ko'rgan narx» yangisiga almashadi;
 * - qoldiq yetmasa, lekin bor bo'lsa — miqdor qoldiqqa tushiriladi va xabar (`reducedNotices`);
 * - sotuvda yo'q / tugagan — `problems` da (sahifa belgilaydi, buyurtmaga kirmaydi);
 * - nom, slug va narxlar savatdagi ko'rinishga yoziladi (keyingi ochilishda darhol to'g'ri chiqadi).
 */
export function useCartQuote({ locale, items, method, zone }: QuoteInput) {
  const key = quoteKey({ items, method, zone });
  const [quote, setQuote] = useState<{ key: string; data: CartQuote; at: number } | null>(null);
  const [status, setStatus] = useState<QuoteStatus>('loading');
  const [priceNotices, setPriceNotices] = useState<PriceNotice[]>([]);
  const [reducedNotices, setReducedNotices] = useState<ReducedNotice[]>([]);
  const [tick, setTick] = useState(0);
  const latest = useRef({ locale, items, method, zone });
  // Javob kelganda va kutish tugaganda — oxirgi savat (effekt ro'yxatdagi keyingi effektlardan oldin ishlaydi)
  useEffect(() => {
    latest.current = { locale, items, method, zone };
  });
  /** Birinchi so'rov kutmasdan, keyingilari — `QUOTE_DEBOUNCE_MS` dan keyin */
  const answered = useRef(false);

  const apply = useCallback((data: CartQuote) => {
    if (data.priceChanges.length) {
      setPriceNotices((prev) => {
        const next = new Map(prev.map((notice) => [notice.productId, notice]));
        for (const change of data.priceChanges) {
          // Bir necha marta o'zgarsa: birinchi «edi» va oxirgi «bo'ldi»
          const before = next.get(change.productId);
          next.set(change.productId, { ...change, was: before?.was ?? change.was });
        }
        return [...next.values()].filter((notice) => notice.was !== notice.now);
      });
    }
    const reduced = data.problems.filter(
      (problem): problem is CartProblem & { available: number } =>
        problem.code === 'INSUFFICIENT_STOCK' && typeof problem.available === 'number' && problem.available > 0,
    );
    if (reduced.length) {
      const names = new Map(latest.current.items.map((item) => [item.productId, item.name]));
      setReducedNotices((prev) => [
        ...prev.filter((notice) => !reduced.some((problem) => problem.productId === notice.productId)),
        ...reduced.map((problem) => ({
          productId: problem.productId,
          name: names.get(problem.productId) ?? `#${problem.productId}`,
          count: problem.available,
        })),
      ]);
    }
    const patches: CartItemPatch[] = data.items.map((line) => ({
      productId: line.productId,
      price: line.unitPrice,
      basePrice: line.basePrice,
      name: line.name,
      slug: line.slug,
    }));
    for (const problem of reduced) patches.push({ productId: problem.productId, quantity: problem.available });
    updateCartItems(patches);
  }, []);

  useEffect(() => {
    const { items: current } = latest.current;
    if (!current.length) return;
    const controller = new AbortController();
    const timer = window.setTimeout(
      async () => {
        setStatus('loading');
        try {
          const data = await quoteCart(
            {
              lang: latest.current.locale,
              items: current.map(({ productId, quantity, price }) => ({
                productId,
                quantity,
                ...(price !== undefined ? { price } : {}),
              })),
              deliveryMethod: latest.current.method,
              deliveryZone: latest.current.zone,
            },
            controller.signal,
          );
          if (controller.signal.aborted) return;
          answered.current = true;
          setQuote({ key, data, at: Date.now() });
          setStatus('ok');
          apply(data);
        } catch {
          if (!controller.signal.aborted) setStatus('error');
        }
      },
      answered.current ? QUOTE_DEBOUNCE_MS : 0,
    );
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [key, tick, apply]);

  // Sahifaga qaytilganda (bfcache, boshqa tab, telefon uxlagan) — eskirgan narx yangilanadi
  const quoteAt = quote?.at;
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== 'visible') return;
      if (quoteAt === undefined || Date.now() - quoteAt > STALE_MS) setTick((value) => value + 1);
    };
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) setTick((value) => value + 1);
    };
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('pageshow', onShow);
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('pageshow', onShow);
    };
  }, [quoteAt]);

  const retry = useCallback(() => setTick((value) => value + 1), []);
  /** Buyurtma javobidagi muammolar va narxlar (409) — xuddi savat javobidagidek qo'llanadi, keyin qayta so'raladi */
  const applyProblems = useCallback(
    (problems: CartProblem[]) => {
      setQuote((prev) =>
        prev
          ? {
              ...prev,
              data: {
                ...prev.data,
                items: prev.data.items.filter(
                  (line) => !problems.some((problem) => problem.productId === line.productId),
                ),
                problems: [
                  ...prev.data.problems.filter(
                    (old) => !problems.some((problem) => problem.productId === old.productId),
                  ),
                  ...problems,
                ],
              },
              key: '',
            }
          : prev,
      );
      apply({ ...emptyQuote(), problems });
      retry();
    },
    [apply, retry],
  );
  const applyPriceChanges = useCallback(
    (changes: CartQuote['priceChanges']) => {
      apply({ ...emptyQuote(), priceChanges: changes });
      updateCartItems(changes.map((change) => ({ productId: change.productId, price: change.now })));
      // Eski javob qatorlari ham yangi narxda: qayta so'rov kelguncha qatorlar, jami va keyingi yuborish eski narx
      // bilan qolmasin (aks holda yana 409 va daqiqasiga 5 urinish limiti sarflanadi)
      setQuote((prev) =>
        prev
          ? {
              ...prev,
              data: {
                ...prev.data,
                items: prev.data.items.map((line) => {
                  const change = changes.find((item) => item.productId === line.productId);
                  return change ? { ...line, unitPrice: change.now, lineTotal: change.now * line.quantity } : line;
                }),
              },
              key: '',
            }
          : prev,
      );
      retry();
    },
    [apply, retry],
  );

  return {
    /** Oxirgi javob (joriy so'rovga tegishli bo'lmasligi mumkin — `fresh`) */
    quote: quote?.data ?? null,
    /** Javob joriy savat, usul va hudud uchunmi */
    fresh: quote?.key === key && status === 'ok',
    status,
    priceNotices,
    reducedNotices,
    dismissNotices: () => {
      setPriceNotices([]);
      setReducedNotices([]);
    },
    retry,
    applyProblems,
    applyPriceChanges,
  };
}

function emptyQuote(): CartQuote {
  return {
    items: [],
    problems: [],
    priceChanges: [],
    itemsTotal: 0,
    discount: 0,
    subtotal: 0,
    deliveryFee: null,
    deliveryNote: null,
    total: 0,
  };
}
