import { PROMOTION_STATUSES, type PromotionStatus } from '@/api/promotions';

export const PROMOTIONS_PATH = '/promotions';
export const STATUS_PARAM = 'status';
const COPY_PARAM = 'copy';
const LIST_KEY = 'nafis-admin:promotions-list';

export const promotionPath = (id: number) => `${PROMOTIONS_PATH}/${id}`;

/** «Nusxa olish» — yangi aksiya formasi shu aksiya qiymatlari bilan, sanalar bo'sh (TC8). Saqlanmaguncha qoralama */
export const copyPromotionPath = (id: number) => `${PROMOTIONS_PATH}/new?${COPY_PARAM}=${id}`;

export function parseCopyId(params: URLSearchParams): number | null {
  const raw = params.get(COPY_PARAM) ?? '';
  return /^\d{1,9}$/.test(raw) && Number(raw) > 0 ? Number(raw) : null;
}

/** Ro'yxat tabi URL'da: `/promotions?status=ACTIVE` (yo'q yoki noto'g'ri — «Hammasi») */
export function parseStatus(params: URLSearchParams): PromotionStatus | undefined {
  const raw = params.get(STATUS_PARAM);
  return PROMOTION_STATUSES.find((status) => status === raw);
}

export const listPath = (status: PromotionStatus | undefined) =>
  status ? `${PROMOTIONS_PATH}?${STATUS_PARAM}=${status}` : PROMOTIONS_PATH;

/** Ro'yxatning oxirgi tabi — formadan qaytganda shu tab ochiladi */
export function rememberListStatus(status: PromotionStatus | undefined) {
  try {
    if (status) sessionStorage.setItem(LIST_KEY, status);
    else sessionStorage.removeItem(LIST_KEY);
  } catch {
    // sessionStorage yopiq (maxfiy rejim) — tab eslab qolinmaydi
  }
}

export function promotionsListPath(): string {
  let saved: string | null = null;
  try {
    saved = sessionStorage.getItem(LIST_KEY);
  } catch {
    saved = null;
  }
  return listPath(PROMOTION_STATUSES.find((status) => status === saved));
}

/**
 * «Bosh sahifaga banner qoʻshish»: aksiya saqlangach bannerlar bo'limiga (ADM-10) o'tiladi. Kelishuv:
 * `/banners?promotion=<id>` — bannerlar sahifasi yangi banner formasini «Qayerga: aksiya» (`targetType: 'PROMOTION'`,
 * `promotionId`) bilan ochadi. Banner rasmi (1440×560 va 750×560) o'sha yerda yuklanadi.
 */
export const bannerForPromotionPath = (id: number) => `/banners?promotion=${id}`;
