import { useCallback, useEffect, useRef, useState } from 'react';
import { isAbortError } from '@/api/client';
import {
  fetchPromotion,
  fetchPromotions,
  type Promotion,
  type PromotionList,
  type PromotionListItem,
} from '@/api/promotions';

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
  const retry = useCallback(() => {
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

  const patch = useCallback((promotion: Promotion) => {
    setData((previous) =>
      previous
        ? {
            ...previous,
            items: previous.items.map((item) =>
              item.id === promotion.id ? { ...item, ...pickView(promotion) } : item,
            ),
          }
        : previous,
    );
  }, []);

  const remove = useCallback((id: number) => {
    setData((previous) =>
      previous ? { ...previous, items: previous.items.filter((item) => item.id !== id) } : previous,
    );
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
const PARALLEL = 3;

/**
 * «Mahsulotlar» ustuni: faol aksiyada — hozir saytda shu aksiya narxi qo'yilgan mahsulotlar (`appliedCount`);
 * qolganlarida — qo'llansa nechta mahsulotga tegishi (forma «Natija» blokidagi son, `GET /admin/promotions/:id`).
 * Faqat ko'rinib turgan qatorlar uchun so'raladi, natija aksiya o'zgarmaguncha eslab qolinadi.
 * `undefined` — hali kelmadi, `null` — olib bo'lmadi.
 */
export function useProductCounts(
  rows: readonly PromotionListItem[],
): (row: PromotionListItem) => number | null | undefined {
  const [counts, setCounts] = useState<ReadonlyMap<string, number | null>>(new Map());
  const pendingKey = rows
    .filter((row) => row.status !== 'ACTIVE' && !counts.has(countKey(row)))
    .map(countKey)
    .join(',');

  useEffect(() => {
    if (!pendingKey) return;
    const controller = new AbortController();
    const queue = pendingKey.split(',');
    const save = (key: string, value: number | null) => setCounts((previous) => new Map(previous).set(key, value));
    const worker = async () => {
      for (let key = queue.shift(); key !== undefined && !controller.signal.aborted; key = queue.shift()) {
        try {
          const details = await fetchPromotion(Number(key.split(':')[0]), controller.signal);
          save(key, details.analysis.affectedCount);
        } catch (reason) {
          if (controller.signal.aborted || isAbortError(reason)) return;
          save(key, null);
        }
      }
    };
    for (let index = 0; index < PARALLEL; index++) void worker();
    return () => controller.abort();
  }, [pendingKey]);

  return (row) => (row.status === 'ACTIVE' ? row.appliedCount : counts.get(countKey(row)));
}
