import { useCallback, useEffect, useRef, useState } from 'react';
import { isAbortError } from '@/api/client';
import { fetchOrders, type OrderList, type OrderListItem } from '@/api/orders';
import { useSession } from '@/auth/session';
import { useNewOrders } from '@/layout/new-orders';
import { toApiFilter, type ListState } from './list-query';

/** Ro'yxat shuncha vaqtda bir o'zi yangilanadi (TC1: yangi buyurtma 30 s ichida ko'rinadi) */
export const LIST_POLL_MS = 30_000;
/** Oyna qaytganda: oxirgi yuklashdan shuncha vaqt o'tgan bo'lsa — darhol yangilanadi */
const REFRESH_ON_RETURN_MS = 5_000;
/** Menyu soni o'zgarganda: ro'yxat shundan yaqinroq so'ralgan bo'lsa — qayta so'ralmaydi (eng ko'pi keyingi 30 s da keladi) */
const COUNT_RELOAD_GAP_MS = 2_000;

export interface ListData extends OrderList {
  /** Qaysi filtr va sahifa uchun (yangisi yuklanayotganda eskisi xira ko'rinadi) */
  key: string;
  /** Filtr kaliti (sahifasiz) — yangi kelgan buyurtmalarni aniqlash uchun */
  filterKey: string;
}

export interface OrderListResult {
  /** Oxirgi muvaffaqiyatli javob (yangi filtr yuklanguncha eskisi qoladi) */
  data: ListData | null;
  /** Hozirgi filtr+sahifa kaliti; `data.key` bilan teng bo'lmasa — ro'yxat eskirgan */
  key: string;
  /** Ko'rinadigan yuklanish (filtr, sahifa yoki «Qayta urinish»); orqa fondagi yangilanish bunga kirmaydi */
  loading: boolean;
  error: unknown;
  /** Qayta so'rash. `silent` — eski ro'yxat joyida, yuklanish ko'rsatilmaydi (avtomatik yangilanish, amaldan keyin) */
  reload(silent?: boolean): void;
  /** Bitta qatorni darhol yangilash (amal javobi bilan, qayta yuklash kutilmasin) */
  patchItem(id: number, patch: Partial<OrderListItem>): void;
}

/**
 * Buyurtmalar ro'yxati — server sahifalashi (10 000 buyurtmada ham bir so'rovda 20 qator).
 * Oyna ko'rinib turganda har 30 s, oyna qaytganda va menyudagi yangi buyurtmalar soni o'zgarganda
 * (`NewOrdersProvider`) jim yangilanadi: yangi buyurtma sahifani yangilamasdan chiqadi.
 */
export function useOrderList(state: ListState): OrderListResult {
  const filter = toApiFilter(state);
  const filterKey = JSON.stringify(filter);
  const { page, pageSize } = state;
  const key = JSON.stringify([filterKey, page, pageSize]);

  const [tick, setTick] = useState({ n: 0, silent: false });
  const request = `${key}|${tick.n}`;
  const [result, setResult] = useState<{ request: string; data: ListData | null; error: unknown }>({
    request: '',
    data: null,
    error: null,
  });
  const lastLoaded = useRef(0);
  /** Oxirgi so'rov qachon yuborilgan — menyu soni o'zgarganda ikkinchi marta so'ralmasin */
  const lastStarted = useRef(0);
  /** Oxirgi `reload` jim bo'lganmi: jim yangilanish xatosi ko'rsatilmaydi (keyingi urinishda tiklanadi) */
  const silentRef = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    lastStarted.current = Date.now();
    const query = JSON.parse(filterKey) as ReturnType<typeof toApiFilter>;
    fetchOrders({ ...query, page, pageSize }, controller.signal).then(
      (list) => {
        if (controller.signal.aborted) return;
        lastLoaded.current = Date.now();
        setResult({ request, data: { ...list, key, filterKey }, error: null });
      },
      (error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return;
        setResult((previous) =>
          // Orqa fondagi yangilanish o'tmadi — eski ro'yxat qoladi (aloqa uzilgani haqida qobiq o'zi xabar beradi)
          silentRef.current && previous.data?.key === key
            ? { ...previous, request, error: null }
            : { ...previous, request, error },
        );
      },
    );
    return () => controller.abort();
  }, [request, key, filterKey, page, pageSize]);

  const reload = useCallback((silent = false) => {
    silentRef.current = silent;
    setTick((previous) => ({ n: previous.n + 1, silent }));
  }, []);

  // Avtomatik yangilanish: oyna ko'rinib turganda har 30 s va oyna qaytganda. Sessiya yo'qolsa to'xtaydi (menyu soni
  // kabi): aks holda har 401 «Sessiya tugadi» oynasini qayta ochib, saqlanmagan matnni nusxalashga xalaqit beradi.
  // Qayta kirilgach — bir marta darhol yangilanadi.
  const { state: session } = useSession();
  const active = session.status === 'authenticated' && !session.lost;
  const paused = useRef(false);
  useEffect(() => {
    if (!active) {
      paused.current = true;
      return;
    }
    if (paused.current) {
      paused.current = false;
      reload(true);
    }
    const onTick = () => {
      if (document.visibilityState === 'visible') reload(true);
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastLoaded.current > REFRESH_ON_RETURN_MS) {
        reload(true);
      }
    };
    const timer = window.setInterval(onTick, LIST_POLL_MS);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onVisible);
    };
  }, [active, reload]);

  // Menyudagi «Yangi» soni o'zgardi (yangi buyurtma keldi yoki boshqa menejer tasdiqladi) — ro'yxat ham
  const { count } = useNewOrders();
  const seenCount = useRef(count);
  useEffect(() => {
    const previous = seenCount.current;
    seenCount.current = count;
    // O'z o'zgarishimiz (holat saqlandi) yoki oyna qaytishi — ro'yxat hozirgina so'ralgan, yana so'ralmaydi
    if (
      previous !== null &&
      count !== null &&
      previous !== count &&
      Date.now() - lastStarted.current > COUNT_RELOAD_GAP_MS
    ) {
      reload(true);
    }
  }, [count, reload]);

  const patchItem = useCallback((id: number, patch: Partial<OrderListItem>) => {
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

  const pending = result.request !== request;
  // Jim yangilanish — faqat shu filtr va sahifaning ro'yxati turgan bo'lsa (aks holda yangi filtr kutilyapti)
  const loading = pending && !(tick.silent && result.data?.key === key);
  return { data: result.data, key, loading, error: pending ? null : result.error, reload, patchItem };
}
