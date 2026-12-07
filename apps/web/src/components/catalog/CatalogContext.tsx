'use client';

import { useRouter } from 'next/navigation';
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useOptimistic,
  useRef,
  useTransition,
  type ReactNode,
} from 'react';
import { catalogHref, type CatalogFilters } from '@/lib/catalog/params';

export interface NavigateOptions {
  /** Tarixda yangi yozuv emas, joriysining o'rniga (filtr oynasi o'z yozuvini almashtiradi) */
  replace?: boolean;
  /** Sahifa tepasiga surish (standart — joyida qoladi) */
  scroll?: boolean;
}

interface CatalogContextValue {
  /** Joriy sahifa yo'li, so'rovsiz: `/uz/catalog/kiyim` */
  path: string;
  /**
   * Tanlov: URL'dagi, server javobi kelguncha esa — oxirgi bosilgani (optimistik). Keyingi o'zgarish shundan
   * quriladi: tez-tez ikki katakcha belgilansa, ikkalasi ham qo'llanadi; tugma va katakchalar orqaga sakramaydi.
   */
  filters: CatalogFilters;
  /** Yangi natija serverdan kelyapti (ro'yxat xiralashadi) */
  isPending: boolean;
  navigate: (href: string, options?: NavigateOptions) => void;
  /** Shu sahifaning o'zida boshqa filtrlar bilan */
  apply: (filters: CatalogFilters, options?: NavigateOptions) => void;
  /** Katalog ichidagi navigatsiyalar soni — kech kelgan javob (masalan «Yana yuklash») yangisini buzmasligi uchun */
  navigationCount: () => number;
}

const CatalogContext = createContext<CatalogContextValue | null>(null);

/**
 * Katalog sahifasining umumiy holati: filtrlar URL'da, o'zgarganda sahifa serverdan qayta chiziladi
 * (`router.push` — tarixda yozuv: «Orqaga» oldingi filtrlarga qaytaradi). Kutish paytida eski natija
 * xira ko'rinadi (`isPending`), bosilgan tugma qotib qolgandek bo'lmaydi.
 */
export function CatalogProvider({
  path,
  filters,
  children,
}: {
  path: string;
  filters: CatalogFilters;
  children: ReactNode;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [intended, setIntended] = useOptimistic(filters);
  const navigations = useRef(0);

  const go = useCallback(
    (href: string, { replace = false, scroll = false }: NavigateOptions, next?: CatalogFilters) => {
      navigations.current += 1;
      startTransition(() => {
        if (next) setIntended(next);
        if (replace) router.replace(href, { scroll });
        else router.push(href, { scroll });
      });
    },
    [router, setIntended],
  );

  const navigationCount = useCallback(() => navigations.current, []);

  const value = useMemo<CatalogContextValue>(
    () => ({
      path,
      filters: intended,
      isPending,
      navigate: (href, options = {}) => go(href, options),
      apply: (next, options = {}) => go(catalogHref(path, next), options, next),
      navigationCount,
    }),
    [path, intended, isPending, go, navigationCount],
  );

  return <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>;
}

export function useCatalog(): CatalogContextValue {
  const value = useContext(CatalogContext);
  if (!value) throw new Error('CatalogProvider topilmadi');
  return value;
}
