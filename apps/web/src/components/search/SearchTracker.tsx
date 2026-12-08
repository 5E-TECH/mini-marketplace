'use client';

import { useEffect } from 'react';
import { useLocale } from '@/i18n/provider';
import { trackSearch } from '@/lib/search/track';

/** Shu sahifada sanalgan oxirgi so'rov (React dev rejimidagi ikki marta chaqiruv va saralash almashganda takrorlanmaydi) */
let lastTracked: string | null = null;

/** Natijalar sahifasi brauzerda ochilganda `POST /track/search` (docs/search.md): har yangi so'rov uchun bir marta */
export function SearchTracker({ query }: { query: string }) {
  const locale = useLocale();
  useEffect(() => {
    const key = `${locale}:${query}`;
    if (!query || lastTracked === key) return;
    lastTracked = key;
    trackSearch(query, locale);
  }, [locale, query]);
  return null;
}
