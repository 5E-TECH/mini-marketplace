'use client';

import { useEffect, useRef, useState } from 'react';
import type { Locale } from '@/i18n/config';
import { fetchSuggestions, type SearchSuggestions } from '@/lib/search/api';
import { suggestQuery } from '@/lib/search/key';

/** Yozish to'xtagandan keyin shuncha kutib so'raladi (docs/search.md: 150–200 ms; TC1 — 300 ms ichida) */
export const SUGGEST_DEBOUNCE_MS = 150;

export interface SuggestionsState {
  /** Ko'rsatiladigan takliflar: hozirgi matnniki yoki (yangisi kelguncha) oldingi javob */
  data: SearchSuggestions | null;
  /** `data` hozirgi matnga tegishli emas — yangi javob kutilmoqda (ro'yxat xira, soni aytilmaydi) */
  stale: boolean;
}

/**
 * Yozish paytidagi takliflar. Har harfda emas — yozish to'xtaganda (debounce) so'raladi, oldingi so'rov bekor
 * qilinadi. Javobdagi `query` hozirgi matnga teng bo'lmasa — eski javob, tashlanadi (C: kechikkan javob yangisining
 * o'rnini egallamaydi). Bo'sh yoki faqat bo'sh joy — so'rov ketmaydi.
 *
 * Yangi javob kelguncha oxirgi javob qoladi (`stale`): «fut» → «futb», Backspace, xato tuzatish («futbolkx» →
 * «futbolka») — ro'yxat va xira fon o'chib-yonmaydi, faqat xiralashadi. Matn butunlay o'chirilsa (×, Esc Esc,
 * Backspace) yoki oyna boshqa matn bilan yopilsa — eski javob unutiladi: keyingi so'rovda eski takliflar chiqmaydi.
 */
export function useSuggestions(locale: Locale, value: string, enabled: boolean): SuggestionsState {
  const [data, setData] = useState<SearchSuggestions | null>(null);
  const latest = useRef('');
  const q = suggestQuery(value);

  // Render paytida (React: «oldingi chizilishdagi qiymatga moslash»): bo'sh matn yoki yopiq oynadagi boshqa matn
  if (data && (!q || (!enabled && data.query !== q))) setData(null);

  useEffect(() => {
    latest.current = q;
    if (!enabled || !q) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      fetchSuggestions(locale, q, controller.signal).then(
        (response) => {
          if (!controller.signal.aborted && response.query === latest.current) setData(response);
        },
        // API ishlamasa — takliflar yo'q (eskisi xira holda qolib ketmaydi), qidiruvning o'zi (Enter) baribir ishlaydi
        () => {
          if (!controller.signal.aborted) setData(null);
        },
      );
    }, SUGGEST_DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [locale, q, enabled]);

  if (!q || !data) return { data: null, stale: false };
  return { data, stale: data.query !== q };
}
