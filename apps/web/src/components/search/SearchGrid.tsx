'use client';

import { useMemo } from 'react';
import { ProductGrid, type ProductGridSource } from '@/components/catalog/ProductGrid';
import { useLocale } from '@/i18n/provider';
import type { ProductCardData } from '@/lib/api/types';
import { DEFAULT_SORT } from '@/lib/catalog/params';
import { loadSearchRange, searchFetcher } from '@/lib/search/api';
import { searchApiQuery, searchHref, searchPath, type SearchState } from '@/lib/search/params';

interface Props {
  state: SearchState;
  initialItems: ProductCardData[];
  total: number;
  initialPages: number;
  renderedAt: number;
}

/**
 * Natijalar to'ri — katalogdagi `ProductGrid` (kartochkalar, «Yana yuklash», «N tadan M tasi», `?page=`, «Orqaga»
 * qaytganda joyi). Keyingi sahifalar brauzerdan `GET /catalog/search` bilan, URL — qidiruv havolasi.
 */
export function SearchGrid({ state, initialItems, total, initialPages, renderedAt }: Props) {
  const locale = useLocale();
  const key = searchHref(locale, state);
  const source = useMemo<ProductGridSource>(
    () => ({
      load: async (offset, limit, signal) => {
        const { first, items } = await loadSearchRange(
          searchFetcher(locale, searchApiQuery(state), { signal }),
          offset,
          limit,
        );
        return { items, total: first.total };
      },
      href: (pages) => searchHref(locale, state, pages),
    }),
    // `state` serverdan har safar yangi obyekt — tanlov o'zgarmasa manba ham o'zgarmaydi
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  );
  return (
    <ProductGrid
      // Katalog so'rovi va filtrlari ishlatilmaydi — ro'yxat `source` dan
      query={{}}
      path={searchPath(locale)}
      filters={{ sort: DEFAULT_SORT }}
      initialItems={initialItems}
      total={total}
      initialPages={initialPages}
      renderedAt={renderedAt}
      source={source}
    />
  );
}
