import { useEffect, useRef, useState } from 'react';
import { ApiError, isAbortError } from '@/api/client';
import { fetchCategoryTree, type CategoryNode } from '@/api/products';
import type { Promotion, PromotionStatus } from '@/api/promotions';
import { ErrorCode } from '@/api/types';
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

/** Vaqtinchalik xatodan keyin qayta so'rash: 1,5 s, 3 s, 4,5 s (keyin — kalitlar o'zgarganda) */
export const LAZY_RETRY_MS = 1_500;
const LAZY_RETRIES = 3;

/**
 * Ko'rinib turgan kalitlar uchun qiymatni `parallel` tadan so'raydi va eslab qoladi (`undefined` — hali kelmadi,
 * `null` — yo'q: server 404 qaytardi). Bitta javob kelishi qolgan so'rovlarni bekor qilmaydi: so'rovlar faqat
 * kalitlar ro'yxati o'zgarganda yoki sahifadan chiqilganda to'xtaydi, bekor bo'lganlari keyingi safar qayta so'raladi.
 * Vaqtinchalik xato (5xx, tarmoq) «yo'q» deb eslab qolinmaydi — biroz kutib qayta so'raladi.
 * `load` — o'zgarmas (modul darajasidagi) funksiya bo'lsin.
 */
export function useLazyValues<T>(
  keys: readonly string[],
  load: (key: string, signal: AbortSignal) => Promise<T>,
  parallel = 3,
): ReadonlyMap<string, T | null> {
  const [values, setValues] = useState<ReadonlyMap<string, T | null>>(new Map());
  /** Qayta urinish raqami — vaqtinchalik xatodan keyin oshadi va effektni qayta ishga tushiradi */
  const [round, setRound] = useState(0);
  /** So'ralayotgan yoki kelgan kalitlar */
  const claimed = useRef(new Set<string>());
  const joined = keys.join(',');

  useEffect(() => {
    if (!joined) return;
    const controller = new AbortController();
    const taken = claimed.current;
    const queue = joined.split(',').filter((key) => !taken.has(key));
    // Shu effekt olgan, hali javobi kelmagan kalitlar — bekor qilinsa qaytariladi
    const owned = new Set(queue);
    for (const key of queue) taken.add(key);
    let failed = false;
    let timer: number | undefined;
    const save = (key: string, value: T | null) => {
      owned.delete(key);
      setValues((previous) => new Map(previous).set(key, value));
    };
    const worker = async () => {
      for (let key = queue.shift(); key !== undefined && !controller.signal.aborted; key = queue.shift()) {
        try {
          save(key, await load(key, controller.signal));
        } catch (reason) {
          if (controller.signal.aborted || isAbortError(reason)) return;
          if (reason instanceof ApiError && reason.code === ErrorCode.NotFound) {
            save(key, null);
          } else {
            // Vaqtinchalik xato — kalit bo'shatiladi, keyingi urinishda yana so'raladi
            owned.delete(key);
            taken.delete(key);
            failed = true;
          }
        }
      }
    };
    void Promise.all(Array.from({ length: parallel }, worker)).then(() => {
      if (failed && !controller.signal.aborted && round < LAZY_RETRIES) {
        timer = window.setTimeout(() => setRound((value) => value + 1), LAZY_RETRY_MS * (round + 1));
      }
    });
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      for (const key of owned) taken.delete(key);
    };
  }, [joined, load, parallel, round]);

  return values;
}
