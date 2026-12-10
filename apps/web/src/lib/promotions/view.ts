import type { CatalogQuery, CatalogSort, PromotionCard, PromotionsList } from '@/lib/api/types';
import {
  catalogApiQuery,
  catalogHref,
  DEFAULT_SORT,
  parseCatalogParams,
  type CatalogFilters,
  type SearchParamsInput,
} from '@/lib/catalog/params';

/**
 * Aksiyalar sahifasidagi saralashlar (DesktopPromo maketi): standarti — «Chegirmasi kattalari», «Ommabop» yo'q.
 * URL'da `sort` bo'lmasa (bosh sahifa, footer, banner havolalari: `/promotions?promotion=1`) — chegirma bo'yicha.
 */
export const PROMOTION_SORTS = ['discount', 'cheap', 'expensive', 'new'] as const satisfies readonly CatalogSort[];
export const PROMOTION_DEFAULT_SORT: CatalogSort = 'discount';

/** «Tez orada» aksiyasi (mahsulotlar soni hali yo'q) */
export type UpcomingPromotion = PromotionsList['upcoming'][number];

export interface LivePromotions {
  active: PromotionCard[];
  upcoming: UpcomingPromotion[];
  /**
   * Faol aksiyalardagi mahsulotlar (TC1). API har mahsulotni faqat eng katta chegirmali aksiyasida sanaydi,
   * shuning uchun yig'indi = «Hammasi» ro'yxati (mahsulot ikki aksiyada bo'lsa ham bir marta).
   */
  products: number;
}

/**
 * Ko'rsatiladigan aksiyalar. API aksiyalarni har 30 soniyada qayta hisoblaydi va tugaganini shu orada «faol»
 * qaytarishi mumkin — muddati o'tgani ko'rsatilmaydi (bosh sahifadagi kabi), son ham ularsiz.
 */
export function livePromotions(list: PromotionsList, now: number = Date.now()): LivePromotions {
  const active = list.active.filter((item) => item.productCount > 0 && Date.parse(item.endsAt) > now);
  const upcoming = list.upcoming.filter((item) => Date.parse(item.endsAt) > now);
  return { active, upcoming, products: active.reduce((sum, item) => sum + item.productCount, 0) };
}

export interface PromotionsParams {
  /** URL'dagi tanlov: aksiya (faqat faollaridan) va saralash */
  filters: CatalogFilters;
  /** Yuklangan sahifalar soni (`?page=`) */
  page: number;
  /** URL'dagi aksiya faol emas (tugagan, o'chirilgan yoki yo'q) — hamma aksiyalar ko'rsatiladi, xabar bilan */
  ended: boolean;
  /** URL'dagi aksiya hali boshlanmagan (bannerdagi havola) — «… dan boshlanadi» xabari, hamma aksiyalar */
  scheduled: UpcomingPromotion | null;
}

/** URL → sahifa tanlovi. Boshqa katalog filtrlari (narx, mavjudlik) bu sahifada yo'q — tashlanadi */
export function parsePromotionsParams(
  input: SearchParamsInput,
  active: readonly PromotionCard[],
  upcoming: readonly UpcomingPromotion[] = [],
): PromotionsParams {
  const { filters, page } = parseCatalogParams(input);
  const sort = (PROMOTION_SORTS as readonly CatalogSort[]).includes(filters.sort)
    ? filters.sort
    : PROMOTION_DEFAULT_SORT;
  const wanted = filters.promotion;
  const selected = wanted !== undefined && active.some((item) => item.id === wanted) ? wanted : undefined;
  const scheduled = selected === undefined ? (upcoming.find((item) => item.id === wanted) ?? null) : null;
  return {
    filters: selected === undefined ? { sort } : { sort, promotion: selected },
    page,
    ended: wanted !== undefined && selected === undefined && scheduled === null,
    scheduled,
  };
}

/**
 * API so'rovi: aksiyadagi mahsulotlar. Chegirma narxini faqat aksiya qo'yadi (BE-08), shuning uchun
 * `onSale` = «hozir faol aksiyada»; aksiya tanlansa — faqat uniki (`promotion`).
 */
export function promotionsApiQuery(filters: CatalogFilters): CatalogQuery {
  return catalogApiQuery({ ...filters, onSale: true });
}

/**
 * Sahifa havolasi (chiplar, kartadagi tugma). Standart saralash URL'ga yozilmaydi — havola bosh sahifa, footer va
 * bannerdagi bilan bir xil: `/uz/promotions?promotion=1` (katalogdagi `catalogHref` faqat «Ommabop»ni tashlaydi).
 */
export function promotionsHref(path: string, filters: CatalogFilters): string {
  return catalogHref(path, filters.sort === PROMOTION_DEFAULT_SORT ? { ...filters, sort: DEFAULT_SORT } : filters);
}
