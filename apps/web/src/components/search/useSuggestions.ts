'use client';

import { useEffect, useRef, useState } from 'react';
import type { Locale } from '@/i18n/config';
import { fetchSuggestions, type SearchSuggestions } from '@/lib/search/api';
import { suggestQuery } from '@/lib/search/key';

/** Yozish to'xtagandan keyin shuncha kutib so'raladi (docs/search.md: 150–200 ms; TC1 — 300 ms ichida) */
export const SUGGEST_DEBOUNCE_MS = 150;

/**
 * Yozish paytidagi takliflar. Har harfda emas — yozish to'xtaganda (debounce) so'raladi, oldingi so'rov bekor
 * qilinadi. Javobdagi `query` hozirgi matnga teng bo'lmasa — eski javob, tashlanadi (C: tez yozib o'chirsa eski
 * takliflar miltillamaydi). Bo'sh yoki faqat bo'sh joy — so'rov ketmaydi.
 *
 * Qaytaradi: hozirgi matnga tegishli takliflar yoki null. Yangisi kelguncha oldingisi matn uning davomi yoki boshi
 * bo'lsa ko'rinadi: «fut» → «futb» ham, Backspace bilan «futbolka» → «futbolk» ham — ro'yxat va xira fon o'chib-yonmaydi.
 * Boshqa matnniki («fut» → «velo») — yashiriladi.
 */
export function useSuggestions(locale: Locale, value: string, enabled: boolean): SearchSuggestions | null {
  const [data, setData] = useState<SearchSuggestions | null>(null);
  const latest = useRef('');
  const q = suggestQuery(value);

  useEffect(() => {
    latest.current = q;
    if (!enabled || !q) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      fetchSuggestions(locale, q, controller.signal).then(
        (response) => {
          if (!controller.signal.aborted && response.query === latest.current) setData(response);
        },
        // API ishlamasa — takliflar yo'q, qidiruvning o'zi (Enter) baribir ishlaydi
        () => undefined,
      );
    }, SUGGEST_DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [locale, q, enabled]);

  if (!q || !data) return null;
  if (data.query === q) return data;
  return q.startsWith(data.query) || data.query.startsWith(q) ? data : null;
}
