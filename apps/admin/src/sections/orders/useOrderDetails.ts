import { useCallback, useEffect, useRef, useState } from 'react';
import { isAbortError } from '@/api/client';
import { fetchOrder, type OrderDetails } from '@/api/orders';

export interface OrderDetailsResult {
  /** Shu buyurtmaning oxirgi ma'lumoti (boshqa buyurtma ochilganda — u yuklanguncha `null`) */
  order: OrderDetails | null;
  loading: boolean;
  error: unknown;
  /** Qayta so'rash (to'qnashuvdan keyin yoki ro'yxatda yangi versiya ko'rinsa) */
  reload(): void;
  /** Server javobini darhol qo'yish (PATCH javobi — to'liq tafsilot) */
  set(order: OrderDetails): void;
}

/** Bitta buyurtma tafsiloti: mijoz, mahsulotlar, yetkazish, UTM, ruxsat etilgan holatlar, tarix. */
export function useOrderDetails(id: number | null): OrderDetailsResult {
  const [attempt, setAttempt] = useState(0);
  const request = id === null ? '' : `${id}|${attempt}`;
  const [result, setResult] = useState<{ request: string; order: OrderDetails | null; error: unknown }>({
    request: '',
    order: null,
    error: null,
  });

  useEffect(() => {
    if (id === null) return;
    const controller = new AbortController();
    fetchOrder(id, controller.signal).then(
      (order) => {
        if (controller.signal.aborted) return;
        // PATCH javobi (yangiroq versiya) bu so'rovdan oldin kelgan bo'lsa — u qoladi
        setResult((previous) => ({
          request,
          order: previous.order?.id === order.id && previous.order.version > order.version ? previous.order : order,
          error: null,
        }));
      },
      (error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return;
        // Shu buyurtma ko'rinib turgan bo'lsa — u qoladi, xato alohida ko'rsatiladi
        setResult((previous) => ({
          request,
          order: previous.order?.id === id ? previous.order : null,
          error,
        }));
      },
    );
    return () => controller.abort();
  }, [id, request]);

  /** Hozir ochiq buyurtma — kech kelgan PATCH javobi (oldingi buyurtmaniki) yangisining o'rnini egallamasin */
  const currentId = useRef(id);
  useEffect(() => {
    currentId.current = id;
  }, [id]);

  const reload = useCallback(() => setAttempt((value) => value + 1), []);
  const set = useCallback((order: OrderDetails) => {
    if (order.id !== currentId.current) return;
    setResult((previous) => ({ request: previous.request, order, error: null }));
  }, []);

  const order = result.order && result.order.id === id ? result.order : null;
  const loading = id !== null && result.request !== request;
  return { order, loading, error: loading ? null : result.error, reload, set };
}
