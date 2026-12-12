import { api } from './client';

/** apps/api/src/promotions — admin aksiyalari (BE-08). Vaqtlar Toshkent vaqtida: «2026-12-31T23:59». */

export type PromotionStatus = 'SCHEDULED' | 'ACTIVE' | 'ENDED' | 'DISABLED';
export const PROMOTION_STATUSES: readonly PromotionStatus[] = ['ACTIVE', 'SCHEDULED', 'ENDED', 'DISABLED'];

/** Foiz (1–99), qat'iy summa (so'm) yoki yangi narx (so'm) */
export type DiscountType = 'PERCENT' | 'AMOUNT' | 'FIXED_PRICE';
export type PromotionScope = 'PRODUCTS' | 'CATEGORIES' | 'ALL';
/** Yaxlitlash: 1 — yo'q, 1 000 yoki 10 000 so'mgacha (eng yaqin songa) */
export type Rounding = 1 | 1_000 | 10_000;

/** API cheklovlari (promotion.schemas.ts) */
export const PROMOTION_LIMITS = {
  name: 120,
  description: 300,
  maxValue: 2_000_000_000,
  products: 5_000,
  categories: 200,
} as const;

export interface PromotionListMeta {
  statusCounts: Record<PromotionStatus | 'all', number>;
}

export interface ProductBrief {
  id: number;
  nameUz: string;
  sku: string;
  price: number;
  salePrice: number | null;
  /** Tannarx summasi — faqat Administratorga (Menejer javobida maydon yo'q) */
  costPrice?: number | null;
}

export interface PromotionOverlap {
  id: number;
  name: string;
  status: PromotionStatus;
  /** API belgisi: «−15%», «−50 000 so'm», «Maxsus narx» */
  badge: string;
  sharedCount: number;
}

/** «Natija» bloki: qamrovdagi nashr etilgan mahsulotlarga shu aksiya alohida qo'llab ko'rilgan */
export interface PromotionAnalysis {
  /** Qamrovdagi nashr etilgan mahsulotlar */
  scopeCount: number;
  /** Shulardan chegirma tushadiganlari («N ta mahsulotga qoʻllanadi») */
  affectedCount: number;
  /** Yangi narx eskisidan kichik emas — ta'sir qilmaydi */
  notDiscountedCount: number;
  /** Saytda qanday ko'rinadi: birinchi 5 ta */
  sample: (ProductBrief & { discountPercent: number })[];
  /** Ko'pi bilan 20 tasi; jami — `belowCostCount` */
  belowCost: ProductBrief[];
  belowCostCount: number;
  /** Shu mahsulotlar muddati kesishgan boshqa faol yoki rejalashtirilgan aksiyada ham bor */
  overlaps: PromotionOverlap[];
}

export interface Promotion {
  id: number;
  nameUz: string;
  nameRu: string | null;
  descriptionUz: string | null;
  descriptionRu: string | null;
  type: DiscountType;
  value: number;
  rounding: Rounding;
  badge: string;
  scope: PromotionScope;
  productIds: number[];
  categoryIds: number[];
  status: PromotionStatus;
  statusLabel: string;
  /** «Saytda» tugmasi (o'chirilgan aksiya — `false`) */
  enabled: boolean;
  /** UTC (ISO) */
  startsAt: string;
  endsAt: string;
  /** Toshkent vaqti, formadagi qiymat: «2026-12-01T00:00» */
  startsAtLocal: string;
  endsAtLocal: string;
  showTimer: boolean;
  showOnHome: boolean;
  disabledAt: string | null;
  /** Hozir shu aksiya narxi qo'yilgan mahsulotlar (to'qnashuvda yutganlari) */
  appliedCount: number;
  createdAt: string;
  updatedAt: string;
}

/** Ro'yxat qatori: faol va rejalashtirilganlar uchun tannarx ogohlantirishi bilan */
export interface PromotionListItem extends Promotion {
  belowCostCount: number;
  /** Ko'pi bilan 5 tasi */
  belowCost: ProductBrief[];
}

export interface PromotionList extends PromotionListMeta {
  items: PromotionListItem[];
}

export interface PromotionWarning {
  code: 'SALE_BELOW_COST' | 'OVERLAP' | 'NOT_DISCOUNTED' | (string & {});
  message: string;
}

export interface PromotionDetails extends Promotion {
  analysis: PromotionAnalysis;
}

export interface SavedPromotion extends PromotionDetails {
  warnings: PromotionWarning[];
}

/** Yaratish (POST) va oldindan ko'rish. Tahrirlashda — faqat o'zgargan maydonlar */
export interface PromotionInput {
  nameUz: string;
  nameRu?: string | null;
  descriptionUz?: string | null;
  descriptionRu?: string | null;
  type: DiscountType;
  value: number;
  rounding: Rounding;
  scope: PromotionScope;
  productIds?: number[];
  categoryIds?: number[];
  startsAt: string;
  endsAt: string;
  showTimer?: boolean;
  showOnHome?: boolean;
}

export type PromotionPreviewInput = Omit<PromotionInput, 'nameUz' | 'startsAt' | 'endsAt'> & {
  nameUz?: string;
  startsAt?: string;
  endsAt?: string;
  /** Tahrirlashda — aksiya o'zi bilan to'qnashmaydi */
  excludePromotionId?: number;
};

/**
 * Hozir faol aksiyalar soni («Yana» menyusidagi «2 faol»). `statusCounts` filtrga bog'liq emas, shuning uchun
 * eng yengil ro'yxat so'raladi: API faol va rejalashtirilgan aksiyalarning har biri uchun narx tahlilini
 * hisoblaydi (barcha mahsulotlar bo'yicha), o'chirilganlari uchun esa yo'q.
 */
export async function fetchActivePromotionsCount(signal?: AbortSignal): Promise<number> {
  const list = await api.get<PromotionListMeta>('/admin/promotions', { query: { status: 'DISABLED' }, signal });
  return list.statusCounts.ACTIVE;
}

/** Hamma aksiyalar (API sahifalamaydi): holat tablari mijozda — sonlar va ro'yxat bitta javobdan */
export function fetchPromotions(signal?: AbortSignal): Promise<PromotionList> {
  return api.get<PromotionList>('/admin/promotions', { signal });
}

export function fetchPromotion(id: number, signal?: AbortSignal): Promise<PromotionDetails> {
  return api.get<PromotionDetails>(`/admin/promotions/${id}`, { signal });
}

/** Saqlamasdan: nechta mahsulotga, saytda qanday, tannarxdan past, to'qnashuv */
export function previewPromotion(body: PromotionPreviewInput, signal?: AbortSignal): Promise<PromotionAnalysis> {
  return api.post<PromotionAnalysis>('/admin/promotions/preview', body, { signal });
}

/** Boshlanish vaqti kelgan bo'lsa darhol «Faol» (narxlar darhol qayta hisoblanadi), aks holda «Rejalashtirilgan» */
export function createPromotion(body: PromotionInput): Promise<SavedPromotion> {
  return api.post<SavedPromotion>('/admin/promotions', body);
}

/** Faqat o'zgargan maydonlar; faol aksiya o'zgarishi saytda darhol ko'rinadi */
export function updatePromotion(id: number, body: Partial<PromotionInput>): Promise<SavedPromotion> {
  return api.patch<SavedPromotion>(`/admin/promotions/${id}`, body);
}

/**
 * «Saytda»: o'chirilsa — muddatidan qat'i nazar to'xtaydi, narxlar darhol qaytadi («Oʻchirilgan»);
 * yoqilsa — holat vaqt bo'yicha (faol, rejalashtirilgan yoki tugagan).
 */
export function setPromotionEnabled(id: number, enabled: boolean): Promise<SavedPromotion> {
  return api.post<SavedPromotion>(`/admin/promotions/${id}/${enabled ? 'enable' : 'disable'}`);
}

/** O'chirish: narxlar darhol qayta hisoblanadi, buyurtmalar tarixi qoladi */
export function deletePromotion(id: number): Promise<void> {
  return api.delete<void>(`/admin/promotions/${id}`);
}
