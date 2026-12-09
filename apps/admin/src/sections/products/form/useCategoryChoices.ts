import { useCallback, useEffect, useState } from 'react';
import { fetchCategoryTree, type CategoryNode } from '@/api/products';
import type { CategoryOption } from '../controls';

export interface CategoryChoices {
  options: CategoryOption[];
  /** So'rov ketyapti — ro'yxat hali bo'sh, «Topilmadi» emas */
  loading: boolean;
  /** Yuklanmadi — maydon ostida xabar va «Qayta urinish» */
  failed: boolean;
  retry(): void;
}

/** «Kiyim», «Kiyim › Futbolkalar» (ro'yxatdagi filtr bilan bir xil ko'rinish) */
const flatten = (tree: CategoryNode[]): CategoryOption[] =>
  tree.flatMap((parent) => [
    { value: parent.id, label: parent.nameUz },
    ...parent.children.map((child) => ({ value: child.id, label: `${parent.nameUz} › ${child.nameUz}` })),
  ]);

/**
 * Formadagi kategoriya tanlovi: yuklanish va xato holati bilan (ro'yxatdagi `useCategoryOptions` xatoni yutadi —
 * filtr uchun bu yetarli, lekin nashr uchun kategoriya majburiy: admin nega bo'shligini bilishi kerak).
 */
export function useCategoryChoices(): CategoryChoices {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({ options: [] as CategoryOption[], loading: true, failed: false });

  useEffect(() => {
    const controller = new AbortController();
    fetchCategoryTree(controller.signal).then(
      (tree) => setState({ options: flatten(tree), loading: false, failed: false }),
      () => {
        if (!controller.signal.aborted) setState((current) => ({ ...current, loading: false, failed: true }));
      },
    );
    return () => controller.abort();
  }, [attempt]);

  const retry = useCallback(() => {
    setState((current) => ({ ...current, loading: true, failed: false }));
    setAttempt((count) => count + 1);
  }, []);

  return { ...state, retry };
}
