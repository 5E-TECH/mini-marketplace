import { config } from '@/config';
import { api } from './client';

/**
 * Sozlamalar (faqat Administrator): apps/api/src/settings, notifications/telegram-settings, meta, feeds.
 * Maxfiy qiymatlar (Conversions API va bot tokeni) hech qachon qaytmaydi — faqat bor-yo'qligi va oxirgi 4 belgisi.
 */

/** uz majburiy, ru ixtiyoriy (bo'sh bo'lsa saytda o'zbekcha chiqadi) */
export interface Localized {
  uz: string;
  ru: string | null;
}

/** Muharrir hujjati (TipTap JSON, docs/editor.md) */
export interface EditorNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: EditorNode[];
  marks?: { type: string; attrs?: Record<string, unknown> }[];
  text?: string;
}

export interface EditorDoc extends EditorNode {
  type: 'doc';
}

export interface ShopSettings {
  name: string;
  /** +998XXXXXXXXX ko'rinishida saqlanadi */
  phone: string | null;
  /** @ siz */
  telegram: string | null;
  instagram: string | null;
  facebook: string | null;
  youtube: string | null;
  tiktok: string | null;
  address: Localized | null;
  workingHours: Localized | null;
}

export interface DeliverySettings {
  /** so'm; null — saytda «Menejer bilan kelishiladi» */
  tashkentCity: number | null;
  tashkentRegion: number | null;
  otherRegions: number | null;
  /** Shu summadan yuqori buyurtmada kuryer bepul; null — bepul yetkazish yo'q */
  freeFrom: number | null;
  pickupAddress: Localized | null;
}

/** «To'lov va yetkazish» umumiy matni: alohida matni yo'q mahsulotlarda chiqadi */
export interface DeliveryTerms {
  uz: EditorDoc | null;
  ru: EditorDoc | null;
}

/** Maxfiy qiymat holati: qiymatning o'zi hech qachon kelmaydi */
export interface SecretState {
  set: boolean;
  /** «…x9Qa» — oxirgi 4 belgi */
  hint: string | null;
  /** Bazada bor, lekin o'qib bo'lmadi (server kaliti almashgan) — qayta kiritish kerak */
  unreadable: boolean;
}

export interface MetaSettings {
  pixelId: string | null;
  /** <meta name="facebook-domain-verification"> qiymati */
  domainVerification: string | null;
  /** Events Manager › Test events kodi: kiritilsa server hodisalari «Test events» ga tushadi */
  testEventCode: string | null;
  capiToken: SecretState;
}

export interface LanguagesSettings {
  ruEnabled: boolean;
}

/** Bosh sahifaning Google'dagi sarlavhasi va tavsifi; `null` — saytdagi standart matn (ru bo'sh — o'zbekchasi) */
export interface SeoSettings {
  seoTitleUz: string | null;
  seoTitleRu: string | null;
  seoDescriptionUz: string | null;
  seoDescriptionRu: string | null;
}

export interface AllSettings {
  shop: ShopSettings;
  delivery: DeliverySettings;
  deliveryTerms: DeliveryTerms;
  meta: MetaSettings;
  languages: LanguagesSettings;
  seo: SeoSettings;
}

/** `PATCH /admin/settings/:section` bo'limlari (bu sahifa tahrirlaydiganlari) */
export type SettingsSection = keyof AllSettings;

export type ShopPatch = Partial<ShopSettings>;
export type DeliveryPatch = Partial<DeliverySettings>;
export type DeliveryTermsPatch = Partial<DeliveryTerms>;
export interface MetaPatch {
  pixelId?: string | null;
  domainVerification?: string | null;
  testEventCode?: string | null;
  /** Yangi token (faqat yoziladi); null — o'chirish */
  capiToken?: string | null;
}
export type LanguagesPatch = Partial<LanguagesSettings>;
export type SeoPatch = Partial<SeoSettings>;

export interface SettingsPatches {
  shop: ShopPatch;
  delivery: DeliveryPatch;
  deliveryTerms: DeliveryTermsPatch;
  meta: MetaPatch;
  languages: LanguagesPatch;
  seo: SeoPatch;
}

export function fetchSettings(signal?: AbortSignal): Promise<AllSettings> {
  return api.get<AllSettings>('/admin/settings', { signal });
}

/** Faqat yuborilgan maydonlar o'zgaradi; javob — bo'limning yangi holati. Saytda 1 daqiqa ichida ko'rinadi */
export function updateSettings<S extends SettingsSection>(
  section: S,
  patch: SettingsPatches[S],
): Promise<AllSettings[S]> {
  return api.patch<AllSettings[S]>(`/admin/settings/${section}`, patch);
}

// --- Telegram ------------------------------------------------------------------

export type TelegramState = 'OK' | 'FAILING' | 'UNKNOWN';

export interface TelegramSettings {
  /** `source`: settings — shu sahifada kiritilgan, env — serverning muhit o'zgaruvchisidan */
  botToken: SecretState & { source: 'settings' | 'env' | null };
  botUsername: string | null;
  chatId: string | null;
  chatTitle: string | null;
  notifyNewOrder: boolean;
  notifyLowStock: boolean;
  /** «Mahsulot qoldig'i N tadan kam» */
  lowStockThreshold: number;
  status: {
    state: TelegramState;
    lastSuccessAt: string | null;
    /**
     * `message` — sabab (qanday tuzatish bilan); `note` — buyurtmalar va guruhga yetmagan xabarlar bilan hozir nima
     * bo'layapti (tepadagi ogohlantirish bilan bir manbadan: masalan, «… Telegram yana qabul qila boshlagach oʻzi yuboriladi»)
     */
    error: { kind: string | null; message: string | null; since: string | null; note: string | null } | null;
  };
}

export interface TelegramPatch {
  /** Yangi token; null — o'chirish; berilmasa o'zgarmaydi */
  botToken?: string | null;
  chatId?: string | null;
  notifyNewOrder?: boolean;
  notifyLowStock?: boolean;
}

export interface TelegramTestResult {
  ok: true;
  bot: { username: string | null };
  chat: { id: string; title: string | null; type: string };
}

/** Telegram rad etdi (token, guruh) — `fields` qaysi maydon ekanini ko'rsatadi */
export const TELEGRAM_REJECTED = 'TELEGRAM_REJECTED';
/** Telegram javob bermadi (502) — API'ning o'zi ishlayapti */
export const TELEGRAM_UNAVAILABLE = 'TELEGRAM_UNAVAILABLE';

export function fetchTelegram(signal?: AbortSignal): Promise<TelegramSettings> {
  return api.get<TelegramSettings>('/admin/settings/telegram', { signal });
}

export function updateTelegram(patch: TelegramPatch): Promise<TelegramSettings> {
  return api.patch<TelegramSettings>('/admin/settings/telegram', patch);
}

/** Test xabar: `botToken`/`chatId` berilsa — saqlamasdan sinaladi, berilmasa — saqlangani */
export function testTelegram(body: { botToken?: string; chatId?: string }): Promise<TelegramTestResult> {
  return api.post<TelegramTestResult>('/admin/settings/telegram/test', body);
}

// --- Meta ----------------------------------------------------------------------

export interface MetaCapiStatus {
  state: 'OK' | 'FAILING';
  /** TOKEN — token noto'g'ri, TEMPORARY — Meta javob bermadi, REQUEST — hodisa rad etildi */
  kind: 'TOKEN' | 'TEMPORARY' | 'REQUEST' | null;
  message: string | null;
  since: string | null;
  lastSuccessAt: string | null;
}

export interface MetaCapiOverview {
  /** Pixel ID va token kiritilgan */
  configured: boolean;
  testEventCode: string | null;
  status: MetaCapiStatus;
  queue: { waiting: number; delayed: number; active: number; failed: number };
  failed: {
    id: string | null;
    event: string;
    orderId: number | null;
    attempts: number;
    createdAt: string;
    failedAt: string | null;
    error: string | null;
  }[];
}

export function fetchMetaCapi(signal?: AbortSignal): Promise<MetaCapiOverview> {
  return api.get<MetaCapiOverview>('/admin/meta/capi', { signal });
}

export function retryMetaCapi(): Promise<{ retried: number; expired: number }> {
  return api.post<{ retried: number; expired: number }>('/admin/meta/capi/retry');
}

/** Feedga tushmaslik sababi (apps/api/src/feeds/meta-feed.service.ts → FEED_EXCLUSION) */
export type FeedExclusionCode = 'NO_IMAGE' | 'IMAGE_NOT_READY' | 'CATEGORY_HIDDEN';

/** Feedga tushmagan mahsulot (META-04 C: «ro'yxati adminda») */
export interface FeedExcludedProduct {
  id: number;
  sku: string;
  name: string;
  /** `message` — API matni (kod yangi bo'lsa shu ko'rsatiladi) */
  reasons: { code: FeedExclusionCode | (string & {}); message: string }[];
}

export interface MetaFeedStatus {
  /** Commerce Manager'ga qo'yiladigan manzil */
  url: string;
  published: number;
  /** Feeddagi mahsulotlar */
  items: number;
  excludedCount: number;
  excluded: FeedExcludedProduct[];
  generatedAt: string | null;
  /** true — yangisini yasab bo'lmadi, Meta'ga oxirgi tayyor nusxa berilmoqda */
  stale: boolean;
  /**
   * Oxirgi yasash xatosi (tuzalguncha turadi; ikkala til va API nusxalari uchun bitta). `stale` — o'sha xatoda Meta'ga
   * oxirgi tayyor nusxa berildi (false — nusxa yo'q, 503)
   */
  error: { message: string; since: string; stale?: boolean } | null;
}

export function fetchMetaFeed(signal?: AbortSignal): Promise<MetaFeedStatus> {
  return api.get<MetaFeedStatus>('/admin/feeds/meta', { signal });
}

/** `POST /track/meta` javobi: `accepted: false` — sabab bilan (xato emas) */
export interface TrackMetaResult {
  accepted: boolean;
  reason?: 'bot' | 'not_configured' | 'foreign_url';
}

/**
 * «Test hodisa yuborish»: API'da alohida test endpointi yo'q — saytdagi kabi `PageView` hodisasi Conversions API
 * navbatiga qo'yiladi (`POST /track/meta`). Test Events kodi saqlangan bo'lsa, Meta uni «Test events» oynasiga
 * qo'yadi va reklama statistikasiga kiritmaydi. Natija `GET /admin/meta/capi` holatidan kuzatiladi.
 */
export function sendMetaTestEvent(eventId: string): Promise<TrackMetaResult> {
  return api.post<TrackMetaResult>('/track/meta', { event: 'PageView', eventId, sourceUrl: `${config.siteUrl}/` });
}
