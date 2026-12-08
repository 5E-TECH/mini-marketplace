import {
  PROMOTION_LIMITS,
  type DiscountType,
  type Promotion,
  type PromotionInput,
  type PromotionPreviewInput,
  type PromotionScope,
  type Rounding,
} from '@/api/promotions';
import { isTashkentTime, tashkentToMs } from './format';

/** Aksiya formasi qiymatlari (antd Form). Bo'sh sana — `''`. */
export interface PromotionFormValues {
  nameUz: string;
  nameRu: string;
  descriptionUz: string;
  descriptionRu: string;
  type: DiscountType;
  value: number | null;
  rounding: Rounding;
  scope: PromotionScope;
  productIds: number[];
  categoryIds: number[];
  /** Toshkent vaqti «2026-12-01T00:00» */
  startsAt: string;
  endsAt: string;
  showTimer: boolean;
  showOnHome: boolean;
  /** Saqlangach banner qo'shishga o'tish (API maydoni emas — banner ADM-10 bo'limida) */
  addBanner: boolean;
}

/** Yangi aksiya. «Chegirma berish» dan kelsa — tanlangan mahsulotlar bilan */
export function emptyValues(productIds: number[] = []): PromotionFormValues {
  return {
    nameUz: '',
    nameRu: '',
    descriptionUz: '',
    descriptionRu: '',
    type: 'PERCENT',
    value: null,
    rounding: 1_000,
    scope: 'PRODUCTS',
    productIds,
    categoryIds: [],
    startsAt: '',
    endsAt: '',
    showTimer: true,
    showOnHome: true,
    addBanner: false,
  };
}

/** Mavjud aksiya (tahrirlash) yoki nusxa — nusxada sanalar bo'sh va nomiga «(nusxa)» (TC8) */
export function valuesFromPromotion(promotion: Promotion, options: { copy?: boolean } = {}): PromotionFormValues {
  const copy = options.copy ?? false;
  const suffix = ' (nusxa)';
  return {
    nameUz: copy ? `${promotion.nameUz.slice(0, PROMOTION_LIMITS.name - suffix.length)}${suffix}` : promotion.nameUz,
    nameRu: promotion.nameRu ?? '',
    descriptionUz: promotion.descriptionUz ?? '',
    descriptionRu: promotion.descriptionRu ?? '',
    type: promotion.type,
    value: promotion.value,
    rounding: promotion.rounding,
    scope: promotion.scope,
    productIds: promotion.scope === 'PRODUCTS' ? [...promotion.productIds] : [],
    categoryIds: promotion.scope === 'CATEGORIES' ? [...promotion.categoryIds] : [],
    startsAt: copy ? '' : promotion.startsAtLocal,
    endsAt: copy ? '' : promotion.endsAtLocal,
    showTimer: promotion.showTimer,
    showOnHome: promotion.showOnHome,
    addBanner: false,
  };
}

// --- tekshiruv (API draftErrors bilan bir xil) ----------------------------------------------------

/** Chegirma qiymati: foiz 1–99 (C: 0 yoki 100 → xabar), summa va narx — musbat butun son */
export function valueError(type: DiscountType, value: number | null | undefined): string | null {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return type === 'FIXED_PRICE' ? 'Yangi narxni kiriting' : 'Chegirmani kiriting';
  }
  if (!Number.isInteger(value)) return 'Butun son kiriting';
  if (type === 'PERCENT') return value >= 1 && value <= 99 ? null : 'Foiz 1 dan 99 gacha boʻlishi kerak';
  if (value <= 0) return '0 dan katta boʻlishi kerak';
  if (value > PROMOTION_LIMITS.maxValue) return 'Juda katta qiymat';
  return null;
}

/** Qamrov bo'sh emas (C: mahsulotsiz saqlash → xabar) */
export function scopeError(values: Pick<PromotionFormValues, 'scope' | 'productIds' | 'categoryIds'>): {
  field: 'productIds' | 'categoryIds';
  message: string;
} | null {
  if (values.scope === 'PRODUCTS' && !values.productIds.length) {
    return { field: 'productIds', message: 'Kamida bitta mahsulot tanlang' };
  }
  if (values.scope === 'CATEGORIES' && !values.categoryIds.length) {
    return { field: 'categoryIds', message: 'Kamida bitta kategoriya tanlang' };
  }
  return null;
}

/** Tugash boshlanishdan keyin (C: tugash < boshlanish → xabar) */
export function endsAtError(startsAt: string, endsAt: string): string | null {
  if (!isTashkentTime(startsAt) || !isTashkentTime(endsAt)) return null;
  return tashkentToMs(endsAt) > tashkentToMs(startsAt) ? null : 'Tugash vaqti boshlanishdan keyin boʻlishi kerak';
}

// --- API so'rovlari -------------------------------------------------------------------------------

const optionalText = (text: string) => {
  const trimmed = text.trim();
  return trimmed === '' ? null : trimmed;
};

/** Yaratish uchun to'liq so'rov (qamrovga tegishli ro'yxat bilan) */
export function toInput(values: PromotionFormValues): PromotionInput {
  return {
    nameUz: values.nameUz.trim(),
    nameRu: optionalText(values.nameRu),
    descriptionUz: optionalText(values.descriptionUz),
    descriptionRu: optionalText(values.descriptionRu),
    type: values.type,
    value: values.value ?? 0,
    rounding: values.rounding,
    scope: values.scope,
    ...(values.scope === 'PRODUCTS' ? { productIds: values.productIds } : {}),
    ...(values.scope === 'CATEGORIES' ? { categoryIds: values.categoryIds } : {}),
    startsAt: values.startsAt,
    endsAt: values.endsAt,
    showTimer: values.showTimer,
    showOnHome: values.showOnHome,
  };
}

function sameIds(a: readonly number[] = [], b: readonly number[] = []): boolean {
  if (a.length !== b.length) return false;
  const sortedB = [...b].sort((x, y) => x - y);
  return [...a].sort((x, y) => x - y).every((id, index) => id === sortedB[index]);
}

/**
 * Tahrirlash: faqat o'zgargan maydonlar (API qolganini saqlangan qiymatdan oladi). Qamrov o'zgarsa — yangi
 * qamrovning ro'yxati ham yuboriladi. O'zgarish yo'q — bo'sh obyekt.
 */
export function changedFields(initial: PromotionFormValues, values: PromotionFormValues): Partial<PromotionInput> {
  const before = toInput(initial);
  const after = toInput(values);
  const changes: Partial<PromotionInput> = {};
  const set = <K extends keyof PromotionInput>(key: K) => {
    changes[key] = after[key];
  };
  for (const key of [
    'nameUz',
    'nameRu',
    'descriptionUz',
    'descriptionRu',
    'type',
    'value',
    'rounding',
    'scope',
    'startsAt',
    'endsAt',
    'showTimer',
    'showOnHome',
  ] as const) {
    if (before[key] !== after[key]) set(key);
  }
  const scopeChanged = before.scope !== after.scope;
  if (after.scope === 'PRODUCTS' && (scopeChanged || !sameIds(before.productIds, after.productIds))) {
    set('productIds');
  }
  if (after.scope === 'CATEGORIES' && (scopeChanged || !sameIds(before.categoryIds, after.categoryIds))) {
    set('categoryIds');
  }
  return changes;
}

/**
 * «Natija» bloki uchun so'rov — forma yetarli to'ldirilgandagina (chegirma to'g'ri va qamrov bo'sh emas).
 * Sanalar ikkalasi ham to'g'ri bo'lsa yuboriladi: to'qnashuv shu muddat bo'yicha hisoblanadi.
 */
export function previewInput(values: PromotionFormValues, excludePromotionId?: number): PromotionPreviewInput | null {
  if (valueError(values.type, values.value) || scopeError(values)) return null;
  const dates =
    isTashkentTime(values.startsAt) && isTashkentTime(values.endsAt) && !endsAtError(values.startsAt, values.endsAt)
      ? { startsAt: values.startsAt, endsAt: values.endsAt }
      : {};
  return {
    type: values.type,
    value: values.value ?? 0,
    rounding: values.rounding,
    scope: values.scope,
    ...(values.scope === 'PRODUCTS' ? { productIds: values.productIds } : {}),
    ...(values.scope === 'CATEGORIES' ? { categoryIds: values.categoryIds } : {}),
    ...dates,
    ...(excludePromotionId ? { excludePromotionId } : {}),
  };
}

/** Saqlanmagan o'zgarish bormi (forma boshlang'ich qiymatidan farq qiladi) */
export function isDirty(initial: PromotionFormValues, values: PromotionFormValues): boolean {
  return Object.keys(changedFields(initial, values)).length > 0 || initial.addBanner !== values.addBanner;
}
