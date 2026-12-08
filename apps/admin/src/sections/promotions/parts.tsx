import { useEffect, useState } from 'react';
import { fetchCategoryTree, type CategoryNode } from '@/api/products';
import type { Promotion, PromotionStatus } from '@/api/promotions';
import { STATUS_LABEL } from './format';

/** Holat belgisi (maket ranglari: faol — yashil, rejalashtirilgan — ko'k, tugagan — kulrang, o'chirilgan — qizg'ish) */
export function StatusTag({ status }: { status: PromotionStatus }) {
  return <span className={`adm-promo-status adm-promo-status--${status.toLowerCase()}`}>{STATUS_LABEL[status]}</span>;
}

/** Qizil chegirma belgisi: «−20%» */
export function DiscountPill({ children }: { children: string }) {
  return <span className="adm-promo-pill">{children}</span>;
}

/** Hozirgi vaqt — har `stepMs` da yangilanadi (qolgan vaqt, «Faol»/«Tez orada») */
export function useNow(stepMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), stepMs);
    return () => window.clearInterval(timer);
  }, [stepMs]);
  return now;
}

export interface CategoryInfo {
  id: number;
  parentId: number | null;
  /** «Kiyim» yoki «Kiyim › Futbolkalar» */
  label: string;
  name: string;
  productCount: number;
}

export interface CategoryCatalog {
  tree: CategoryNode[];
  byId: Map<number, CategoryInfo>;
  status: 'loading' | 'ready' | 'error';
  reload(): void;
}

function index(tree: CategoryNode[]): Map<number, CategoryInfo> {
  const map = new Map<number, CategoryInfo>();
  const walk = (nodes: CategoryNode[], parent: CategoryInfo | null) => {
    for (const node of nodes) {
      const info: CategoryInfo = {
        id: node.id,
        parentId: node.parentId,
        name: node.nameUz,
        label: parent ? `${parent.label} › ${node.nameUz}` : node.nameUz,
        productCount: node.productCount,
      };
      map.set(node.id, info);
      walk(node.children, info);
    }
  };
  walk(tree, null);
  return map;
}

/** Kategoriyalar daraxti (qamrov nomlari va tanlash oynasi uchun) */
export function useCategoryCatalog(): CategoryCatalog {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<Omit<CategoryCatalog, 'reload'>>({
    tree: [],
    byId: new Map(),
    status: 'loading',
  });
  useEffect(() => {
    const controller = new AbortController();
    fetchCategoryTree(controller.signal).then(
      (tree) => setState({ tree, byId: index(tree), status: 'ready' }),
      () => {
        if (!controller.signal.aborted) setState((previous) => ({ ...previous, status: 'error' }));
      },
    );
    return () => controller.abort();
  }, [attempt]);
  return { ...state, reload: () => setAttempt((value) => value + 1) };
}

/** Ro'yxatdagi «Qamrov»: «Tanlangan mahsulotlar», «Sumkalar» kategoriyasi, «3 ta kategoriya», «Barcha mahsulotlar» */
export function scopeText(promotion: Pick<Promotion, 'scope' | 'categoryIds'>, categories: CategoryCatalog): string {
  if (promotion.scope === 'ALL') return 'Barcha mahsulotlar';
  if (promotion.scope === 'PRODUCTS') return 'Tanlangan mahsulotlar';
  const names = promotion.categoryIds.map((id) => categories.byId.get(id)?.name);
  if (names.length === 1 && names[0]) return `«${names[0]}» kategoriyasi`;
  if (names.length === 2 && names.every(Boolean)) return `«${names[0]}», «${names[1]}» kategoriyalari`;
  return `${names.length} ta kategoriya`;
}
