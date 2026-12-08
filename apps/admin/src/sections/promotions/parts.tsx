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

/** Vaqtinchalik xatodan keyin qayta so'rash: 1,5 s, keyin 3 s */
export const LAZY_RETRY_MS = 1_500;
/** Bitta kalit uchun ketma-ket urinishlar (birinchi so'rov bilan) — keyin keyingi yangilanishgacha so'ralmaydi */
export const LAZY_ATTEMPTS = 3;

export interface LazyOptions<T> {
  /** Bir vaqtda nechta so'rov */
  parallel?: number;
  /** Urinishlar xato bilan tugagach yoziladigan qiymat; berilmasa kalit `undefined` bo'lib qoladi */
  fallback?: T | null;
  /** O'zgarsa (masalan ro'yxat qayta keldi), urinishlari tugagan kalitlar yana so'raladi */
  refresh?: unknown;
}

/**
 * Ko'rinib turgan kalitlar uchun qiymatni `parallel` tadan so'raydi va eslab qoladi (`undefined` — hali kelmadi,
 * `null` — yo'q: server 404 qaytardi). Bitta javob kelishi qolgan so'rovlarni bekor qilmaydi: so'rovlar faqat
 * kalitlar ro'yxati o'zgarganda yoki sahifadan chiqilganda to'xtaydi, bekor bo'lganlari keyingi safar qayta so'raladi.
 * Vaqtinchalik xato (5xx, tarmoq) «yo'q» deb eslab qolinmaydi — biroz kutib qayta so'raladi. `LAZY_ATTEMPTS` ta
 * urinish ham xato bo'lsa, kalitga `fallback` yoziladi (berilmagan bo'lsa — `undefined` qoladi) va u kalitlar
 * ro'yxati yoki `refresh` o'zgarguncha so'ralmaydi; o'zgarganda urinishlar boshidan sanaladi.
 * `load` — o'zgarmas (modul darajasidagi) funksiya bo'lsin.
 */
export function useLazyValues<T>(
  keys: readonly string[],
  load: (key: string, signal: AbortSignal) => Promise<T>,
  { parallel = 3, fallback, refresh }: LazyOptions<T> = {},
): ReadonlyMap<string, T | null> {
  const [values, setValues] = useState<ReadonlyMap<string, T | null>>(new Map());
  /** Qayta urinish raqami — vaqtinchalik xatodan keyin oshadi va effektni qayta ishga tushiradi */
  const [round, setRound] = useState(0);
  /** So'ralayotgan, kelgan yoki urinishlari tugagan kalitlar */
  const claimed = useRef(new Set<string>());
  /** Kalit bo'yicha ketma-ket xatolar soni */
  const failures = useRef(new Map<string, number>());
  /** Urinishlari tugagan kalitlar — keyingi yangilanishda bo'shatiladi */
  const gaveUp = useRef(new Set<string>());
  /** Oxirgi yangilanish: kalitlar va `refresh` */
  const batch = useRef<{ joined: string; refresh: unknown } | null>(null);
  const joined = keys.join(',');

  useEffect(() => {
    const taken = claimed.current;
    const last = batch.current;
    if (!last || last.joined !== joined || last.refresh !== refresh) {
      // Kalitlar o'zgardi yoki ro'yxat qayta keldi: urinishlari tugaganlar yana so'raladi, sanoq boshidan
      for (const key of gaveUp.current) taken.delete(key);
      gaveUp.current.clear();
      failures.current.clear();
      batch.current = { joined, refresh };
    }
    if (!joined) return;
    const controller = new AbortController();
    const queue = joined.split(',').filter((key) => !taken.has(key));
    // Shu effekt olgan, hali javobi kelmagan kalitlar — bekor qilinsa qaytariladi
    const owned = new Set(queue);
    for (const key of queue) taken.add(key);
    /** Shu urinishdagi eng ko'p ketma-ket xato — keyingi urinishgacha kutish shunga qarab */
    let retry = 0;
    let timer: number | undefined;
    const save = (key: string, value: T | null) => {
      owned.delete(key);
      setValues((previous) => new Map(previous).set(key, value));
    };
    const worker = async () => {
      for (let key = queue.shift(); key !== undefined && !controller.signal.aborted; key = queue.shift()) {
        try {
          const value = await load(key, controller.signal);
          failures.current.delete(key);
          save(key, value);
        } catch (reason) {
          if (controller.signal.aborted || isAbortError(reason)) return;
          if (reason instanceof ApiError && reason.code === ErrorCode.NotFound) {
            save(key, null);
            continue;
          }
          owned.delete(key);
          const tries = (failures.current.get(key) ?? 0) + 1;
          if (tries < LAZY_ATTEMPTS) {
            // Vaqtinchalik xato — kalit bo'shatiladi, keyingi urinishda yana so'raladi
            failures.current.set(key, tries);
            taken.delete(key);
            retry = Math.max(retry, tries);
          } else {
            // Urinishlar tugadi — kalit band qoladi (keyingi yangilanishgacha so'ralmaydi)
            failures.current.delete(key);
            gaveUp.current.add(key);
            if (fallback !== undefined) save(key, fallback);
          }
        }
      }
    };
    void Promise.all(Array.from({ length: parallel }, worker)).then(() => {
      if (retry > 0 && !controller.signal.aborted) {
        timer = window.setTimeout(() => setRound((value) => value + 1), LAZY_RETRY_MS * retry);
      }
    });
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      for (const key of owned) taken.delete(key);
    };
  }, [joined, load, parallel, fallback, refresh, round]);

  return values;
}
