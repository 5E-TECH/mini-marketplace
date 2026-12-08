import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { fetchNewOrdersCount } from '@/api/orders';
import { useSession } from '@/auth/session';

/** Yangi buyurtmalar shuncha vaqtda bir tekshiriladi (ADM-09 TC1: «30 s ichida») */
export const NEW_ORDERS_POLL_MS = 30_000;

interface NewOrdersValue {
  /** «Yangi» holatdagi buyurtmalar; `null` — hali yuklanmagan */
  count: number | null;
  /** Darhol qayta so'rash (masalan buyurtma holati o'zgargach — ADM-09) */
  refresh(): Promise<void>;
}

const NewOrdersContext = createContext<NewOrdersValue>({ count: null, refresh: () => Promise.resolve() });

/**
 * Menyudagi yangi buyurtmalar soni (TC4): oyna ko'rinib turganda har 30 s, oyna qaytganda va internet
 * ulanganda yangilanadi. Sessiya yo'qolsa so'rash to'xtaydi.
 */
export function NewOrdersProvider({ children }: { children: ReactNode }) {
  const { state } = useSession();
  const active = state.status === 'authenticated' && !state.lost;
  const [count, setCount] = useState<number | null>(null);
  const inFlight = useRef<AbortController | null>(null);

  const refresh = useCallback(() => {
    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;
    return fetchNewOrdersCount(controller.signal).then(
      (next) => {
        if (!controller.signal.aborted) setCount(next);
      },
      // Xatoda (bekor qilinganda ham) oxirgi ma'lum son qoladi; aloqa uzilgani haqida qobiq alohida xabar beradi
      () => undefined,
    );
  }, []);

  useEffect(() => {
    if (!active) return;
    void refresh();
    const onTick = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    const timer = window.setInterval(onTick, NEW_ORDERS_POLL_MS);
    document.addEventListener('visibilitychange', onTick);
    window.addEventListener('online', onTick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onTick);
      window.removeEventListener('online', onTick);
      inFlight.current?.abort();
    };
  }, [active, refresh]);

  const value = useMemo(() => ({ count, refresh }), [count, refresh]);
  return <NewOrdersContext value={value}>{children}</NewOrdersContext>;
}

export const useNewOrders = () => use(NewOrdersContext);

export const newOrdersLabel = (count: number) => `${count} ta yangi buyurtma`;
