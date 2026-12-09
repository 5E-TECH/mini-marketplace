import { api } from './client';

/**
 * Reklama havolalari (TZ 7.4, `apps/api/src/analytics/admin-ad-links.controller.ts`, BE-14). Faqat Administrator —
 * Menejerga 403. Havola: `SITE_URL/<til>/<sahifa>?utm_source=…&utm_medium=…&utm_campaign=…[&utm_content={{ad.name}}]`.
 */

export type AdLinkTargetType = 'ORDER_PAGE' | 'PRODUCT_PAGE' | 'CATEGORY' | 'PROMOTION' | 'HOME';
export type AdLinkSource = 'instagram' | 'facebook' | 'telegram';
export type AdLinkLocale = 'uz' | 'ru';

/** Qaysi sahifaga (API `target`) */
export type AdLinkTargetInput =
  | { type: 'ORDER_PAGE' | 'PRODUCT_PAGE'; productId: number }
  | { type: 'CATEGORY'; categoryId: number }
  | { type: 'PROMOTION'; promotionId: number }
  | { type: 'HOME' };

export interface AdLinkInput {
  target: AdLinkTargetInput;
  source: AdLinkSource;
  /** Server xavfsiz ko'rinishga o'tkazadi («Kuzgi aksiya» → `kuzgi_aksiya`) */
  campaign: string;
  /** `utm_content={{ad.name}}` (Telegram uchun server qo'ymaydi) */
  adName: boolean;
  locale?: AdLinkLocale;
}

export type ReadinessCode = 'TARGET' | 'OPEN_GRAPH' | 'PIXEL' | 'DOMAIN' | 'LEGAL';

export interface ReadinessCheck {
  code: ReadinessCode;
  ok: boolean;
  message: string;
}

/** «Reklamaga tayyorlik»: hammasi `ok` — `ready: true` */
export interface Readiness {
  ready: boolean;
  checks: ReadinessCheck[];
}

export interface AdLinkUtm {
  source: string;
  medium: string;
  campaign: string;
  /** `{{ad.name}}` yoki `null` */
  content: string | null;
}

export interface AdLinkTarget {
  type: AdLinkTargetType;
  typeLabel: string;
  name: string;
  /** Tilsiz yo'l: `/order/paxta-futbolka`, `/promotions?promotion=3`, bosh sahifa — `''`; o'chirilgan — `null` */
  path: string | null;
  /** Ro'yxatda: mahsulot/kategoriya/aksiya o'chirilgan bo'lsa `false` (natijalar saqlanadi) */
  exists?: boolean;
}

export interface AdLinkPreview {
  url: string;
  target: AdLinkTarget;
  locale: AdLinkLocale;
  utm: AdLinkUtm;
  readiness: Readiness;
}

export interface AdLinkStats {
  clicks: number;
  orders: number;
  /** Bekor qilinmagan buyurtmalar, so'm */
  revenue: number;
  /** Buyurtma / bosish, % (bir xona); bosish 0 — `null` («—») */
  conversion: number | null;
}

export interface AdLinkItem {
  id: number;
  /** `null` — sahifa o'chirilgan */
  url: string | null;
  target: AdLinkTarget;
  locale: AdLinkLocale;
  utm: AdLinkUtm;
  createdAt: string;
  stats: AdLinkStats;
}

export interface SavedAdLink extends Omit<AdLinkItem, 'stats'> {
  /** `false` — xuddi shu havola avval saqlangan (takror yozuv yaratilmadi) */
  created: boolean;
  readiness: Readiness;
}

export type AdLinkPeriod = 'today' | '7d' | '30d';

export interface AdLinkList {
  period: { key: AdLinkPeriod; from: string; to: string };
  items: AdLinkItem[];
  totals: AdLinkStats;
}

/** Saqlamasdan: tayyor havola va reklamaga tayyorlik */
export const previewAdLink = (body: AdLinkInput, signal?: AbortSignal) =>
  api.post<AdLinkPreview>('/admin/ad-links/preview', body, { signal });

/** «Nusxalash va saqlash»: bir xil havola ikkinchi marta yaratilmaydi — o'sha qaytadi (`created: false`) */
export const createAdLink = (body: AdLinkInput) => api.post<SavedAdLink>('/admin/ad-links', body);

/** Havolalar va natijalar (yangisi tepada) — dashboard davrlari bilan bir xil */
export const fetchAdLinks = (period: AdLinkPeriod, signal?: AbortSignal) =>
  api.get<AdLinkList>('/admin/ad-links', { query: { period }, signal });

/** Buyurtmalar va dashboard o'zgarmaydi (UTM buyurtmada saqlangan) */
export const deleteAdLink = (id: number) => api.delete<void>(`/admin/ad-links/${id}`);

// --- «Qaysi sahifaga» uchun ro'yxatlar (slug bilan — havola darhol yasaladi) -----------------------

export interface PageOption {
  id: number;
  label: string;
  /** Mahsulot va kategoriya slug'i */
  slug: string;
  /** Saytda ochilmasligi mumkin: «Qoralama», «Yashirin», «Tugagan» … */
  note?: string;
  /** Kategoriya: ota kategoriya yashirin — sayt bu sahifani ochmaydi (API tayyorlik tekshiruvi buni hali bilmaydi) */
  parentHidden?: boolean;
}

const PRODUCT_STATUS_NOTE: Record<string, string> = { DRAFT: 'Qoralama', HIDDEN: 'Yashirin' };

interface ProductRow {
  id: number;
  nameUz: string;
  sku: string | null;
  slug: string;
  status: string;
}

const productOption = (row: ProductRow): PageOption => ({
  id: row.id,
  label: row.sku ? `${row.nameUz} · ${row.sku}` : row.nameUz,
  slug: row.slug,
  note: row.status === 'PUBLISHED' ? undefined : (PRODUCT_STATUS_NOTE[row.status] ?? row.status),
});

/** Mahsulot qidiruvi (nomi yoki artikuli) — birinchi 20 tasi */
export async function searchProductPages(q: string, signal?: AbortSignal): Promise<PageOption[]> {
  const { items } = await api.get<{ items: ProductRow[] }>('/admin/products', {
    query: { q: q.trim() || undefined, pageSize: 20, sort: 'name' },
    signal,
  });
  return items.map(productOption);
}

/** Bitta mahsulot (mahsulot formasidan `?product=` bilan ochilganda) */
export async function fetchProductPage(id: number, signal?: AbortSignal): Promise<PageOption> {
  return productOption(await api.get<ProductRow>(`/admin/products/${id}`, { signal }));
}

interface CategoryRow {
  id: number;
  nameUz: string;
  slug: string;
  isVisible: boolean;
  children?: CategoryRow[];
}

export async function fetchCategoryPages(signal?: AbortSignal): Promise<PageOption[]> {
  const { items } = await api.get<{ items: CategoryRow[] }>('/admin/categories', { signal });
  return items.flatMap((parent) => [
    { id: parent.id, label: parent.nameUz, slug: parent.slug, note: parent.isVisible ? undefined : 'Yashirin' },
    ...(parent.children ?? []).map((child) => ({
      id: child.id,
      label: `${parent.nameUz} › ${child.nameUz}`,
      slug: child.slug,
      note: child.isVisible && parent.isVisible ? undefined : 'Yashirin',
      parentHidden: !parent.isVisible,
    })),
  ]);
}

interface PromotionRow {
  id: number;
  nameUz: string;
  status: string;
  statusLabel: string;
}

export async function fetchPromotionPages(signal?: AbortSignal): Promise<PageOption[]> {
  const { items } = await api.get<{ items: PromotionRow[] }>('/admin/promotions', { signal });
  return items.map((row) => ({
    id: row.id,
    label: row.nameUz,
    slug: '',
    note: row.status === 'ACTIVE' ? undefined : row.statusLabel,
  }));
}
