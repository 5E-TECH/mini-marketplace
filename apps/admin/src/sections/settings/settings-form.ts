import type {
  AllSettings,
  DeliveryPatch,
  DeliverySettings,
  DeliveryTermsPatch,
  EditorDoc,
  LanguagesPatch,
  Localized,
  MetaPatch,
  MetaSettings,
  SeoPatch,
  SeoSettings,
  ShopPatch,
  ShopSettings,
  TelegramPatch,
  TelegramSettings,
} from '@/api/settings';
import { sameJson } from './editor-doc';

/**
 * Sozlamalar formasi: bitta forma, ichida API bo'limlari (`shop.phone`, `delivery.pickupAddress.uz`…) — server maydon
 * xatosi `[bo'lim, ...apiFieldName(field)]` nomiga to'g'ridan-to'g'ri tushadi. «Saqlash» faqat o'zgargan bo'limlarni
 * va ulardagi o'zgargan maydonlarni yuboradi (boshqa admin bir vaqtda o'zgartirgan maydon ustidan yozilmaydi).
 */

export interface LocalizedValues {
  uz: string;
  ru: string;
}

export interface ShopValues {
  name: string;
  phone: string;
  telegram: string;
  instagram: string;
  facebook: string;
  youtube: string;
  tiktok: string;
  address: LocalizedValues;
  workingHours: LocalizedValues;
}

export interface DeliveryValues {
  tashkentCity: number | null;
  tashkentRegion: number | null;
  otherRegions: number | null;
  freeFrom: number | null;
  pickupAddress: LocalizedValues;
}

export interface MetaValues {
  pixelId: string;
  domainVerification: string;
  testEventCode: string;
  /** Yangi token («Almashtirish» bosilganda); bo'sh — o'zgarmaydi */
  capiToken: string;
}

export interface TelegramValues {
  /** Yangi token («Almashtirish» bosilganda); bo'sh — o'zgarmaydi */
  botToken: string;
  chatId: string;
  notifyNewOrder: boolean;
  notifyLowStock: boolean;
}

/** Bosh sahifa: Google sarlavhasi va tavsifi (bo'sh — saytdagi standart matn) */
export interface SeoValues {
  seoTitleUz: string;
  seoTitleRu: string;
  seoDescriptionUz: string;
  seoDescriptionRu: string;
}

export interface SettingsFormValues {
  shop: ShopValues;
  seo: SeoValues;
  delivery: DeliveryValues;
  deliveryTerms: { uz: EditorDoc | null; ru: EditorDoc | null };
  meta: MetaValues;
  languages: { ruEnabled: boolean };
  telegram: TelegramValues;
}

export type FormSection = keyof SettingsFormValues;

/** Saqlash tartibi va xabarlardagi nomi */
export const SECTION_LABEL: Record<FormSection, string> = {
  shop: 'Doʻkon maʼlumotlari',
  seo: 'Bosh sahifa: Googleʼdagi koʻrinishi',
  deliveryTerms: 'Toʻlov va yetkazish matni',
  delivery: 'Yetkazib berish narxlari',
  meta: 'Meta',
  telegram: 'Telegram bildirishnomalar',
  languages: 'Tillar',
};

export const FORM_SECTIONS = Object.keys(SECTION_LABEL) as FormSection[];

export interface SettingsPatchSet {
  shop?: ShopPatch;
  seo?: SeoPatch;
  delivery?: DeliveryPatch;
  deliveryTerms?: DeliveryTermsPatch;
  meta?: MetaPatch;
  languages?: LanguagesPatch;
  telegram?: TelegramPatch;
}

// --- API → forma ------------------------------------------------------------------

const text = (value: string | null | undefined) => value ?? '';
const localized = (value: Localized | null | undefined): LocalizedValues => ({
  uz: value?.uz ?? '',
  ru: value?.ru ?? '',
});

/** +998712000000 → «+998 71 200 00 00» (boshqa ko'rinish o'zgarmaydi) */
export function formatPhone(phone: string | null | undefined): string {
  const match = /^\+998(\d{2})(\d{3})(\d{2})(\d{2})$/.exec(phone ?? '');
  return match ? `+998 ${match[1]} ${match[2]} ${match[3]} ${match[4]}` : text(phone);
}

export const shopValues = (shop: ShopSettings): ShopValues => ({
  name: shop.name ?? '',
  phone: formatPhone(shop.phone),
  telegram: text(shop.telegram),
  instagram: text(shop.instagram),
  facebook: text(shop.facebook),
  youtube: text(shop.youtube),
  tiktok: text(shop.tiktok),
  address: localized(shop.address),
  workingHours: localized(shop.workingHours),
});

const SEO_KEYS = ['seoTitleUz', 'seoTitleRu', 'seoDescriptionUz', 'seoDescriptionRu'] as const;

export const seoValues = (seo: SeoSettings): SeoValues => ({
  seoTitleUz: text(seo.seoTitleUz),
  seoTitleRu: text(seo.seoTitleRu),
  seoDescriptionUz: text(seo.seoDescriptionUz),
  seoDescriptionRu: text(seo.seoDescriptionRu),
});

export const deliveryValues = (delivery: DeliverySettings): DeliveryValues => ({
  tashkentCity: delivery.tashkentCity ?? null,
  tashkentRegion: delivery.tashkentRegion ?? null,
  otherRegions: delivery.otherRegions ?? null,
  freeFrom: delivery.freeFrom ?? null,
  pickupAddress: localized(delivery.pickupAddress),
});

export const metaValues = (meta: MetaSettings): MetaValues => ({
  pixelId: text(meta.pixelId),
  domainVerification: text(meta.domainVerification),
  testEventCode: text(meta.testEventCode),
  capiToken: '',
});

export const telegramValues = (telegram: TelegramSettings): TelegramValues => ({
  botToken: '',
  chatId: text(telegram.chatId),
  notifyNewOrder: telegram.notifyNewOrder,
  notifyLowStock: telegram.notifyLowStock,
});

export function formValues(settings: AllSettings, telegram: TelegramSettings): SettingsFormValues {
  return {
    shop: shopValues(settings.shop),
    seo: seoValues(settings.seo),
    delivery: deliveryValues(settings.delivery),
    deliveryTerms: { uz: settings.deliveryTerms.uz ?? null, ru: settings.deliveryTerms.ru ?? null },
    meta: metaValues(settings.meta),
    languages: { ruEnabled: settings.languages.ruEnabled !== false },
    telegram: telegramValues(telegram),
  };
}

// --- forma → o'zgarishlar ------------------------------------------------------------

const clean = (value: string | undefined | null) => (value ?? '').trim();
/** Bo'sh satr — null (API ham shunday saqlaydi) */
const orNull = (value: string | undefined | null) => clean(value) || null;
const withoutAt = (value: string | undefined | null) => clean(value).replace(/^@/, '');
/** Raqamning o'zi (9 ta): «+998 71 200 00 00», «712000000», «8 71 200 00 00» — bir xil */
const phoneDigits = (value: string | undefined | null) =>
  clean(value)
    .replace(/\D/g, '')
    .replace(/^998(?=\d{9}$)/, '')
    .replace(/^8(?=\d{9}$)/, '');

/** uz/ru juftligi: ikkalasi bo'sh — null; aks holda `{ uz, ru|null }` (uz bo'sh bo'lsa API xato beradi) */
function localizedPatch(value: LocalizedValues | undefined): Localized | null {
  const uz = clean(value?.uz);
  const ru = orNull(value?.ru);
  return uz || ru ? { uz, ru } : null;
}

const localizedChanged = (current: LocalizedValues | undefined, saved: LocalizedValues) =>
  clean(current?.uz) !== clean(saved.uz) || clean(current?.ru) !== clean(saved.ru);

export function shopPatch(current: ShopValues | undefined, saved: ShopValues): ShopPatch {
  if (!current) return {};
  const patch: ShopPatch = {};
  if (clean(current.name) !== clean(saved.name)) patch.name = clean(current.name);
  // Telefon raqamlari bo'yicha: «+998 71 200 00 00» va «712000000» — bir xil raqam
  if (phoneDigits(current.phone) !== phoneDigits(saved.phone)) patch.phone = clean(current.phone);
  if (withoutAt(current.telegram) !== withoutAt(saved.telegram)) patch.telegram = orNull(current.telegram);
  if (withoutAt(current.instagram) !== withoutAt(saved.instagram)) patch.instagram = orNull(current.instagram);
  for (const key of ['facebook', 'youtube', 'tiktok'] as const) {
    if (clean(current[key]) !== clean(saved[key])) patch[key] = orNull(current[key]);
  }
  // Manzilni o'chirib bo'lmaydi (API: uz majburiy) — bo'sh qolsa ham yuboriladi, xato maydon ostida chiqadi
  if (localizedChanged(current.address, saved.address)) {
    patch.address = localizedPatch(current.address) ?? { uz: '', ru: null };
  }
  if (localizedChanged(current.workingHours, saved.workingHours)) {
    patch.workingHours = localizedPatch(current.workingHours);
  }
  return patch;
}

export function seoPatch(current: SeoValues | undefined, saved: SeoValues): SeoPatch {
  if (!current) return {};
  const patch: SeoPatch = {};
  for (const key of SEO_KEYS) {
    if (clean(current[key]) !== clean(saved[key])) patch[key] = orNull(current[key]);
  }
  return patch;
}

const PRICE_KEYS = ['tashkentCity', 'tashkentRegion', 'otherRegions', 'freeFrom'] as const;

export function deliveryPatch(current: DeliveryValues | undefined, saved: DeliveryValues): DeliveryPatch {
  if (!current) return {};
  const patch: DeliveryPatch = {};
  for (const key of PRICE_KEYS) {
    const value = current[key] ?? null;
    if (value !== saved[key]) patch[key] = value;
  }
  if (localizedChanged(current.pickupAddress, saved.pickupAddress)) {
    patch.pickupAddress = localizedPatch(current.pickupAddress);
  }
  return patch;
}

export function deliveryTermsPatch(
  current: SettingsFormValues['deliveryTerms'] | undefined,
  saved: SettingsFormValues['deliveryTerms'],
): DeliveryTermsPatch {
  if (!current) return {};
  const patch: DeliveryTermsPatch = {};
  for (const lang of ['uz', 'ru'] as const) {
    if (!sameJson(current[lang] ?? null, saved[lang])) patch[lang] = current[lang] ?? null;
  }
  return patch;
}

export function metaPatch(current: MetaValues | undefined, saved: MetaValues): MetaPatch {
  if (!current) return {};
  const patch: MetaPatch = {};
  for (const key of ['pixelId', 'domainVerification', 'testEventCode'] as const) {
    if (clean(current[key]) !== clean(saved[key])) patch[key] = orNull(current[key]);
  }
  if (clean(current.capiToken)) patch.capiToken = clean(current.capiToken);
  return patch;
}

export function telegramPatch(current: TelegramValues | undefined, saved: TelegramValues): TelegramPatch {
  if (!current) return {};
  const patch: TelegramPatch = {};
  if (clean(current.botToken)) patch.botToken = clean(current.botToken);
  if (clean(current.chatId) !== clean(saved.chatId)) patch.chatId = orNull(current.chatId);
  if (current.notifyNewOrder !== saved.notifyNewOrder) patch.notifyNewOrder = current.notifyNewOrder;
  if (current.notifyLowStock !== saved.notifyLowStock) patch.notifyLowStock = current.notifyLowStock;
  return patch;
}

/** Faqat o'zgargan bo'limlar (bo'sh bo'limlar yo'q) */
export function settingsPatches(
  current: Partial<SettingsFormValues> | undefined,
  saved: SettingsFormValues,
): SettingsPatchSet {
  if (!current) return {};
  const all: SettingsPatchSet = {
    shop: shopPatch(current.shop, saved.shop),
    seo: seoPatch(current.seo, saved.seo),
    deliveryTerms: deliveryTermsPatch(current.deliveryTerms, saved.deliveryTerms),
    delivery: deliveryPatch(current.delivery, saved.delivery),
    meta: metaPatch(current.meta, saved.meta),
    telegram: telegramPatch(current.telegram, saved.telegram),
    languages:
      current.languages && current.languages.ruEnabled !== saved.languages.ruEnabled
        ? { ruEnabled: current.languages.ruEnabled }
        : {},
  };
  return Object.fromEntries(
    Object.entries(all).filter(([, patch]) => patch && Object.keys(patch).length > 0),
  ) as SettingsPatchSet;
}

// --- tekshiruv (API bilan bir xil: apps/api/src/settings/settings.schemas.ts, telegram-settings.schemas.ts) ---------

export const PATTERNS = {
  /** Telegram foydalanuvchi nomi (@ bilan yoki @ siz) */
  telegram: /^@?[A-Za-z][A-Za-z0-9_]{4,31}$/,
  instagram: /^@?[A-Za-z0-9._]{1,30}$/,
  pixelId: /^\d{10,20}$/,
  domainVerification: /^[a-z0-9]{20,40}$/,
  testEventCode: /^[A-Za-z0-9]{4,30}$/,
  capiToken: /^\S{20,500}$/,
  botToken: /^\d{5,15}:[A-Za-z0-9_-]{30,64}$/,
  chatId: /^(-?\d{5,20}|@[A-Za-z][A-Za-z0-9_]{4,31})$/,
} as const;

export const MESSAGES = {
  telegram: 'Telegram nomi: 5–32 belgi, masalan tarvuz_market',
  instagram: 'Instagram nomi, masalan tarvuz.market',
  httpsUrl: 'Havola https:// bilan boshlanishi kerak',
  phone: 'Telefon raqam notoʻgʻri. Masalan: +998 71 200 00 00',
  pixelId: 'Pixel ID — 10–20 ta raqam (Events Managerʼdan)',
  domainVerification: 'Domen tasdiqlash kodi — 20–40 ta kichik harf va raqam',
  testEventCode: 'Test Events kodi — 4–30 ta lotin harf va raqam (masalan, TEST12345)',
  capiTokenShort: 'Token juda qisqa',
  capiTokenSpace: 'Token ichida boʻsh joy boʻlmaydi',
  botToken: 'Bot tokeni koʻrinishi notoʻgʻri: BotFather bergan toʻliq satrni kiriting (123456789:AA… koʻrinishida)',
  chatId: 'Chat ID notoʻgʻri: guruh IDʼsi raqam boʻladi, odatda -100 bilan boshlanadi (masalan, -1001234567890)',
} as const;

/** https:// havola (API: `z.url({ protocol: /^https$/ })`, 300 belgigacha) */
export function validHttpsUrl(value: string): boolean {
  if (value.length > 300 || /\s/.test(value)) return false;
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * O'zbekiston raqami — API `normalizeUzPhone` bilan bir xil: «901234567», «+998 90 123-45-67», «998901234567»,
 * «8 90 123 45 67». Harf yoki ortiqcha/kam raqam — noto'g'ri.
 */
export function validPhone(value: string): boolean {
  if (/[^\d\s()+-]/.test(value)) return false;
  const digits = value.replace(/\D/g, '');
  return (
    digits.length === 9 ||
    (digits.length === 12 && digits.startsWith('998')) ||
    (digits.length === 10 && digits.startsWith('8'))
  );
}

/** 30000 → «30 000» (maydonda) */
export const formatAmount = (value: number | string | undefined) =>
  value === undefined || value === '' ? '' : String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

export const parseAmount = (value: string | undefined) => (value ?? '').replace(/\D/g, '');
