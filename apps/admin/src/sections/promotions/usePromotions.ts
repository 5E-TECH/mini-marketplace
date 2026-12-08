import { useCallback, useEffect, useRef, useState } from 'react';
import { isAbortError } from '@/api/client';
import {
  fetchPromotion,
  fetchPromotions,
  type Promotion,
  type PromotionList,
  type PromotionListItem,
} from '@/api/promotions';
import { useLazyValues } from './parts';

/** Holat vaqt bo'yicha o'zgaradi (API har 30 s da tekshiradi) — ochiq ro'yxat shu oraliqda yangilanadi */
const REFRESH_MS = 60_000;
/** Oyna fokusga qaytganda — ko'pi bilan shuncha vaqtda bir marta */
const FOCUS_REFRESH_MS = 10_000;

export interface PromotionsState {
  data: PromotionList | null;
  error: unknown;
  /** Birinchi yuklash yoki «Qayta yuklash» */
  loading: boolean;
  reload(): void;
  /** Amal javobini darhol qo'llash (ro'yxat qayta kelguncha tugma sakramasin) */
  patch(promotion: Promotion): void;
  remove(id: number): void;
}

/**
 * Hamma aksiyalar bitta so'rov bilan (API sahifalamaydi): tablar sonlari va ro'yxat bir javobdan — doim mos (TC7).
 * Orqa fonda yangilanadi: har daqiqada (sahifa ko'rinib turganda) va oyna fokusga qaytganda.
 */
export function usePromotions(): PromotionsState {
  const [data, setData] = useState<PromotionList | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const lastLoad = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    lastLoad.current = Date.now();
    fetchPromotions(controller.signal).then(
      (list) => {
        setData(list);
        setError(null);
        setLoading(false);
      },
      (reason: unknown) => {
        if (controller.signal.aborted || isAbortError(reason)) return;
        setError(reason);
        setLoading(false);
      },
    );
    return () => controller.abort();
  }, [attempt]);

  const reload = useCallback(() => setAttempt((value) => value + 1), []);
  // «Qayta yuklash»: xato o'rniga yuklanish ko'rinsin
  const retry = useCallback(() => {
    setError(null);
    setLoading(true);
    reload();
  }, [reload]);

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') reload();
    };
    const timer = window.setInterval(refresh, REFRESH_MS);
    const onFocus = () => {
      if (Date.now() - lastLoad.current >= FOCUS_REFRESH_MS) refresh();
    };
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [reload]);

  // Tab sonlari ham shu zahoti (TC7: sonlar va ro'yxat mos); keyingi `reload` serverdagi bilan tenglaydi
  const patch = useCallback((promotion: Promotion) => {
    setData((previous) => {
      const old = previous?.items.find((item) => item.id === promotion.id);
      if (!previous || !old) return previous;
      const statusCounts = { ...previous.statusCounts };
      statusCounts[old.status] -= 1;
      statusCounts[promotion.status] += 1;
      return {
        ...previous,
        statusCounts,
        items: previous.items.map((item) => (item.id === promotion.id ? { ...item, ...pickView(promotion) } : item)),
      };
    });
  }, []);

  const remove = useCallback((id: number) => {
    setData((previous) => {
      const old = previous?.items.find((item) => item.id === id);
      if (!previous || !old) return previous;
      const statusCounts = { ...previous.statusCounts, all: previous.statusCounts.all - 1 };
      statusCounts[old.status] -= 1;
      return { ...previous, statusCounts, items: previous.items.filter((item) => item.id !== id) };
    });
  }, []);

  return { data, error, loading: loading && !error, reload: error ? retry : reload, patch, remove };
}

/** Amal javobidagi (analysis, warnings bilan) aksiya maydonlari — ro'yxat qatori uchun */
function pickView(promotion: Promotion): Partial<PromotionListItem> {
  const view: Partial<Promotion> & { analysis?: unknown; warnings?: unknown } = { ...promotion };
  delete view.analysis;
  delete view.warnings;
  return view;
}

const countKey = (row: Pick<Promotion, 'id' | 'updatedAt'>) => `${row.id}:${row.updatedAt}`;
const loadCount = (key: string, signal: AbortSignal) =>
  fetchPromotion(Number(key.split(':')[0]), signal).then((details) => details.analysis.affectedCount);

/**
 * «Mahsulotlar» ustuni — hamma holatda bir xil maʼno: qo'llanadigan (saytda ko'rinadigan) mahsulotlar soni, forma
 * «Natija» blokidagi son bilan bir xil (`GET /admin/promotions/:id` → `analysis.affectedCount`). `appliedCount`
 * olinmaydi: u qoralama va yashirilgan mahsulotlarni ham sanaydi. Faqat ko'rinib turgan qatorlar uchun so'raladi,
 * natija aksiya o'zgarmaguncha (`updatedAt`) eslab qolinadi.
 * `undefined` — hali kelmadi (so'ralmoqda). `null` — olib bo'lmadi («—»): aksiya topilmadi (404) yoki `LAZY_ATTEMPTS`
 * ta urinish ham xato bilan tugadi. Xato bilan tugaganlari ro'yxat qayta kelganda (`refresh` — `usePromotions().data`:
 * har daqiqa, oyna fokusi, amaldan keyin) yoki ko'rinadigan qatorlar o'zgarganda (tab, sahifa) yana so'raladi.
 */
export function useProductCounts(
  rows: readonly PromotionListItem[],
  refresh: unknown,
): (row: PromotionListItem) => number | null | undefined {
  const counts = useLazyValues(rows.map(countKey), loadCount, { fallback: null, refresh });
  return (row) => counts.get(countKey(row));
}
