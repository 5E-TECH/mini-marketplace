import { PROMOTION_STATUSES, type PromotionStatus } from '@/api/promotions';

export const PROMOTIONS_PATH = '/promotions';
export const STATUS_PARAM = 'status';
export const PAGE_PARAM = 'page';
const COPY_PARAM = 'copy';
/** Qo'lda yozilgan `?page=999999999` sahifani osib qo'ymasin */
const MAX_PAGE = 10_000;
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

/** Ro'yxat sahifasi URL'da: `/promotions?status=ENDED&page=2` (yo'q yoki noto'g'ri — 1) */
export function parsePage(params: URLSearchParams): number {
  const raw = params.get(PAGE_PARAM) ?? '';
  return /^\d{1,9}$/.test(raw) && Number(raw) > 1 ? Math.min(Number(raw), MAX_PAGE) : 1;
}

export function listPath(status: PromotionStatus | undefined, page = 1): string {
  const search = new URLSearchParams();
  if (status) search.set(STATUS_PARAM, status);
  if (page > 1) search.set(PAGE_PARAM, String(page));
  const query = search.toString();
  return query ? `${PROMOTIONS_PATH}?${query}` : PROMOTIONS_PATH;
}

/** Ro'yxatning oxirgi tabi va sahifasi — formadan qaytganda («Bekor qilish», saqlash, yo'lak) shu joy ochiladi */
export function rememberListPlace(status: PromotionStatus | undefined, page: number) {
  try {
    const path = listPath(status, page);
    if (path === PROMOTIONS_PATH) sessionStorage.removeItem(LIST_KEY);
    else sessionStorage.setItem(LIST_KEY, path.slice(PROMOTIONS_PATH.length + 1));
  } catch {
    // sessionStorage yopiq (maxfiy rejim) — joy eslab qolinmaydi
  }
}

export function promotionsListPath(): string {
  let saved: URLSearchParams;
  try {
    saved = new URLSearchParams(sessionStorage.getItem(LIST_KEY) ?? '');
  } catch {
    saved = new URLSearchParams();
  }
  return listPath(parseStatus(saved), parsePage(saved));
}

/**
 * «Bosh sahifaga banner qoʻshish»: aksiya saqlangach bannerlar bo'limiga (ADM-10) o'tiladi. Kelishuv:
 * `/banners?promotion=<id>` — bannerlar sahifasi yangi banner formasini «Qayerga: aksiya» (`targetType: 'PROMOTION'`,
 * `promotionId`) bilan ochadi. Banner rasmi (1440×560 va 750×560) o'sha yerda yuklanadi.
 */
export const bannerForPromotionPath = (id: number) => `/banners?promotion=${id}`;
