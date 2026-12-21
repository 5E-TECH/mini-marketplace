import type {
  EditorContent,
  ProductAttribute,
  ProductFull,
  ProductInput,
  ProductPatch,
  ProductStatus,
} from '@/api/products';
import { hasDocContent } from './editor-doc';

/**
 * Mahsulot formasi qiymatlari va API tanasi (apps/api/src/products/product.schemas.ts bilan bir xil chegaralar).
 * Matn maydonlari formada doim satr (bo'sh — ''), API'ga bo'sh satr `null` bo'lib ketadi.
 */

export type Lang = 'uz' | 'ru';
export const LANGS: readonly Lang[] = ['uz', 'ru'];
export const LANG_LABEL: Record<Lang, string> = { uz: 'Oʻzbekcha', ru: 'Русский' };

/** Pul va son maydoni: to'g'ri son; bo'sh — `null`; noto'g'ri yozilgan matn o'zicha qoladi (xatoni ko'rsatish uchun) */
export type NumberValue = number | string | null;

export interface FormImage {
  mediaId: number;
  url: string;
  thumbnailUrl: string | null;
  altUz: string | null;
  altRu: string | null;
}

export interface FormAttribute {
  nameUz: string;
  nameRu: string;
  valueUz: string;
  valueRu: string;
}

export type DeliveryMode = 'default' | 'custom';

export interface ProductFormValues {
  nameUz: string;
  nameRu: string;
  shortDescriptionUz: string;
  shortDescriptionRu: string;
  descriptionUz: EditorContent | null;
  descriptionRu: EditorContent | null;
  images: FormImage[];
  videoUrl: string;
  attributes: FormAttribute[];
  status: ProductStatus;
  isNew: boolean;
  isHit: boolean;
  price: NumberValue;
  costPrice: NumberValue;
  categoryId: number | null;
  sku: string;
  stock: NumberValue;
  isMadeToOrder: boolean;
  brand: string;
  /** «Umumiy matn» (sozlamalardagi) yoki «Shu mahsulot uchun alohida» */
  deliveryMode: DeliveryMode;
  deliveryTermsUz: EditorContent | null;
  deliveryTermsRu: EditorContent | null;
  seoTitleUz: string;
  seoTitleRu: string;
  seoDescriptionUz: string;
  seoDescriptionRu: string;
  slug: string;
  /** Qidiruv sinonimlari (vergul bilan): saytda ko'rinmaydi, tilga bog'liq emas — uz/ru tabi almashmaydi */
  searchKeywords: string;
}

/** API chegaralari */
export const LIMITS = {
  name: 200,
  shortDescription: 160,
  sku: 64,
  slug: 200,
  brand: 100,
  videoUrl: 500,
  seoTitle: 200,
  seoDescription: 500,
  searchKeywords: 500,
  attributeName: 100,
  attributeValue: 300,
  attributes: 50,
  images: 10,
  money: 2_000_000_000,
  stock: 1_000_000,
} as const;

export const SKU_PATTERN = /^[A-Z0-9][A-Z0-9._/-]{0,63}$/;
export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export function emptyValues(): ProductFormValues {
  return {
    nameUz: '',
    nameRu: '',
    shortDescriptionUz: '',
    shortDescriptionRu: '',
    descriptionUz: null,
    descriptionRu: null,
    images: [],
    videoUrl: '',
    attributes: [],
    status: 'DRAFT',
    isNew: false,
    isHit: false,
    price: null,
    costPrice: null,
    categoryId: null,
    sku: '',
    stock: 0,
    isMadeToOrder: false,
    brand: '',
    deliveryMode: 'default',
    deliveryTermsUz: null,
    deliveryTermsRu: null,
    seoTitleUz: '',
    seoTitleRu: '',
    seoDescriptionUz: '',
    seoDescriptionRu: '',
    slug: '',
    searchKeywords: '',
  };
}

export function fromProduct(product: ProductFull): ProductFormValues {
  return {
    nameUz: product.nameUz,
    nameRu: product.nameRu ?? '',
    shortDescriptionUz: product.shortDescriptionUz ?? '',
    shortDescriptionRu: product.shortDescriptionRu ?? '',
    descriptionUz: product.descriptionUz,
    descriptionRu: product.descriptionRu,
    images: product.images.map((image) => ({
      mediaId: image.mediaId,
      url: image.url,
      thumbnailUrl: image.thumbnailUrl,
      altUz: image.altUz,
      altRu: image.altRu,
    })),
    videoUrl: product.videoUrl ?? '',
    attributes: product.attributes.map((attribute) => ({
      nameUz: attribute.nameUz,
      nameRu: attribute.nameRu ?? '',
      valueUz: attribute.valueUz,
      valueRu: attribute.valueRu ?? '',
    })),
    status: product.status,
    isNew: product.isNew,
    isHit: product.isHit,
    price: product.price,
    costPrice: product.costPrice ?? null,
    categoryId: product.categoryId ?? product.category?.id ?? null,
    sku: product.sku,
    stock: product.stock,
    isMadeToOrder: product.isMadeToOrder,
    brand: product.brand ?? '',
    deliveryMode: product.deliveryTermsUz || product.deliveryTermsRu ? 'custom' : 'default',
    deliveryTermsUz: product.deliveryTermsUz,
    deliveryTermsRu: product.deliveryTermsRu,
    seoTitleUz: product.seoTitleUz ?? '',
    seoTitleRu: product.seoTitleRu ?? '',
    seoDescriptionUz: product.seoDescriptionUz ?? '',
    seoDescriptionRu: product.seoDescriptionRu ?? '',
    slug: product.slug,
    searchKeywords: product.searchKeywords ?? '',
  };
}

const STATUS_VALUES: readonly ProductStatus[] = ['PUBLISHED', 'DRAFT', 'HIDDEN'];
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isNumberValue = (value: unknown): value is NumberValue =>
  value === null || typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value));
const isDocValue = (value: unknown): value is EditorContent | null =>
  value === null || typeof value === 'string' || (isRecord(value) && value.type === 'doc');
const str = (value: unknown) => (typeof value === 'string' ? value : '');

function imageOf(value: unknown): FormImage | null {
  if (!isRecord(value) || typeof value.mediaId !== 'number' || typeof value.url !== 'string') return null;
  return {
    mediaId: value.mediaId,
    url: value.url,
    thumbnailUrl: typeof value.thumbnailUrl === 'string' ? value.thumbnailUrl : null,
    altUz: typeof value.altUz === 'string' ? value.altUz : null,
    altRu: typeof value.altRu === 'string' ? value.altRu : null,
  };
}

const attributeOf = (value: unknown): FormAttribute | null =>
  isRecord(value)
    ? { nameUz: str(value.nameUz), nameRu: str(value.nameRu), valueUz: str(value.valueUz), valueRu: str(value.valueRu) }
    : null;

/**
 * Qoralamadagi (server yoki brauzer xotirasidagi) qiymatlar: faqat formadagi kalitlar, turi noto'g'ri yoki yo'q
 * qiymat — standart. Boshqa versiyadagi admin panel yozgan qoralama ham formani buzmaydi.
 */
export function withDefaults(values: Partial<ProductFormValues> | Record<string, unknown>): ProductFormValues {
  const source = values as Record<string, unknown>;
  const result = emptyValues() as unknown as Record<string, unknown>;
  for (const [key, fallback] of Object.entries(result)) {
    if (!(key in source)) continue;
    const value = source[key];
    switch (key) {
      case 'images':
        if (Array.isArray(value)) result[key] = value.map(imageOf).filter((item) => item !== null);
        break;
      case 'attributes':
        if (Array.isArray(value)) result[key] = value.map(attributeOf).filter((item) => item !== null);
        break;
      case 'status':
        if (STATUS_VALUES.includes(value as ProductStatus)) result[key] = value;
        break;
      case 'deliveryMode':
        if (value === 'default' || value === 'custom') result[key] = value;
        break;
      case 'price':
      case 'costPrice':
      case 'stock':
        if (isNumberValue(value)) result[key] = value;
        break;
      case 'categoryId':
        if (value === null || (typeof value === 'number' && Number.isInteger(value))) result[key] = value;
        break;
      case 'descriptionUz':
      case 'descriptionRu':
      case 'deliveryTermsUz':
      case 'deliveryTermsRu':
        if (isDocValue(value)) result[key] = value;
        break;
      default:
        if (typeof value === typeof fallback) result[key] = value;
    }
  }
  return result as unknown as ProductFormValues;
}

// --- sonlar ---------------------------------------------------------------------

const SPACES = /[\s  ]/g;

/**
 * Maydonga yozilgan matn → qiymat: «239 000» → 239000, «239.000» va «239,000» (minglik ajratgich) ham.
 * Bo'sh → `null`. Harf, minus, kasr — matn o'zicha qoladi (`numberProblem` xabar beradi).
 */
export function parseNumberInput(raw: string): NumberValue {
  const compact = raw.replace(SPACES, '');
  if (compact === '') return null;
  if (/^\d+$/.test(compact)) return Number(compact);
  if (/^\d{1,3}([.,]\d{3})+$/.test(compact)) return Number(compact.replace(/[.,]/g, ''));
  return raw;
}

/** 239000 → «239 000» (oddiy bo'shliq — maydonda tahrirlash qulay) */
export const groupDigits = (value: number) => String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

export interface NumberRules {
  /** 0 mumkinmi (narx — yo'q, qoldiq va tannarx — ha) */
  allowZero: boolean;
  max: number;
  /** 0 bo'lsa xabar */
  zeroMessage?: string;
}

/** Son maydoni xatosi (C: «Narxga harf, manfiy, 0 → xabar»); to'g'ri bo'lsa — null. Bo'sh qiymat bu yerda tekshirilmaydi */
export function numberProblem(value: NumberValue, rules: NumberRules): string | null {
  if (value === null) return null;
  if (typeof value === 'string') {
    const compact = value.replace(SPACES, '');
    if (/^-\d/.test(compact)) return 'Manfiy boʻlmasligi kerak';
    if (/^\d+[.,]\d{1,2}$/.test(compact)) return 'Butun son kiriting';
    return 'Faqat raqam kiriting';
  }
  if (!Number.isSafeInteger(value) || value > rules.max) return 'Juda katta qiymat';
  if (value === 0 && !rules.allowZero) return rules.zeroMessage ?? '0 dan katta boʻlishi kerak';
  return null;
}

export const PRICE_RULES: NumberRules = {
  allowZero: false,
  max: LIMITS.money,
  zeroMessage: 'Narx 0 dan katta boʻlishi kerak',
};
export const COST_RULES: NumberRules = { allowZero: true, max: LIMITS.money };
export const STOCK_RULES: NumberRules = { allowZero: true, max: LIMITS.stock };

export const asNumber = (value: NumberValue): number | null => (typeof value === 'number' ? value : null);

// --- API tanasi -------------------------------------------------------------------

const text = (value: string | null | undefined) => {
  const trimmed = (value ?? '').trim();
  return trimmed === '' ? null : trimmed;
};

const doc = (value: EditorContent | null | undefined) => (hasDocContent(value) ? (value ?? null) : null);

/** To'liq bo'sh qator saqlanmaydi; yarim to'ldirilgani — forma xato beradi */
export const isEmptyAttribute = (row: Partial<FormAttribute> | undefined) =>
  !row || ![row.nameUz, row.nameRu, row.valueUz, row.valueRu].some((value) => value?.trim());

export interface BodyOptions {
  /** Tannarx faqat Administrator uchun: Menejer formasi uni yubormaydi (o'chirib yubormaydi ham) */
  withCost: boolean;
}

/**
 * Forma → API tanasi (yangi mahsulot). Maydonlar oldindan tekshirilgan bo'lishi kerak (narx — son).
 * Artikul va havola bo'sh bo'lsa yuborilmaydi: server o'zi yasaydi (tahrirlashda — eskisi qoladi).
 */
export function toInput(values: ProductFormValues, options: BodyOptions): ProductInput {
  const custom = values.deliveryMode === 'custom';
  const sku = values.sku.trim().toUpperCase();
  const slug = values.slug.trim().toLowerCase();
  const attributes: ProductAttribute[] = values.attributes
    .filter((row) => !isEmptyAttribute(row))
    .map((row) => ({
      nameUz: row.nameUz.trim(),
      nameRu: text(row.nameRu),
      valueUz: row.valueUz.trim(),
      valueRu: text(row.valueRu),
    }));
  return {
    nameUz: values.nameUz.trim(),
    nameRu: text(values.nameRu),
    ...(sku ? { sku } : {}),
    ...(slug ? { slug } : {}),
    categoryId: values.categoryId ?? null,
    shortDescriptionUz: text(values.shortDescriptionUz),
    shortDescriptionRu: text(values.shortDescriptionRu),
    descriptionUz: doc(values.descriptionUz),
    descriptionRu: doc(values.descriptionRu),
    deliveryTermsUz: custom ? doc(values.deliveryTermsUz) : null,
    deliveryTermsRu: custom ? doc(values.deliveryTermsRu) : null,
    brand: text(values.brand),
    videoUrl: text(values.videoUrl),
    price: asNumber(values.price) ?? 0,
    ...(options.withCost ? { costPrice: asNumber(values.costPrice) } : {}),
    stock: asNumber(values.stock) ?? 0,
    isMadeToOrder: values.isMadeToOrder,
    isNew: values.isNew,
    isHit: values.isHit,
    seoTitleUz: text(values.seoTitleUz),
    seoTitleRu: text(values.seoTitleRu),
    seoDescriptionUz: text(values.seoDescriptionUz),
    seoDescriptionRu: text(values.seoDescriptionRu),
    searchKeywords: text(values.searchKeywords),
    attributes,
    images: values.images.map((image) => ({ mediaId: image.mediaId, altUz: image.altUz, altRu: image.altRu })),
    status: values.status,
  };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Tahrirlash: faqat o'zgargan maydonlar (boshqa admin o'zgartirgan, bu forma tegmagan maydon bosib ketilmaydi).
 * `base` — ochilgandagi (yoki oxirgi saqlangan) holat. Bo'shatilgan artikul/havola yuborilmaydi — eskisi qoladi.
 */
export function toPatch(
  base: ProductFormValues,
  values: ProductFormValues,
  version: number,
  options: BodyOptions,
): ProductPatch {
  const before = toInput(base, options) as unknown as Record<string, unknown>;
  const after = toInput(values, options) as unknown as Record<string, unknown>;
  const patch: Record<string, unknown> = { version };
  for (const [key, value] of Object.entries(after)) {
    if (value === undefined || same(value, before[key])) continue;
    patch[key] = value;
  }
  return patch as ProductPatch;
}

/** O'zgargan maydonlar bormi (versiyadan tashqari) */
export const patchHasChanges = (patch: ProductPatch) => Object.keys(patch).some((key) => key !== 'version');

/**
 * Formani solishtirish uchun ko'rinish (saqlanmagan o'zgarish bormi): bo'shliqlar, bo'sh hujjat va «Umumiy matn»
 * tanlanganda yashirin qolgan alohida matn hisobga olinmaydi.
 */
export function comparable(values: ProductFormValues): string {
  return JSON.stringify(comparableFields(values));
}

/**
 * Har maydonning solishtiriladigan qiymati (`comparable` bilan bir xil qoida). Birlashtirish ham shunga qaraydi:
 * forma «toza» deb hisoblagan farq (bo'shliq, bo'sh qator, yashirin matn) boshqa adminning o'zgarishini to'smasin.
 */
export function comparableFields(values: ProductFormValues): Record<keyof ProductFormValues, unknown> {
  const custom = values.deliveryMode === 'custom';
  const trimmed = Object.fromEntries(
    Object.entries(values).map(([key, value]) => [key, typeof value === 'string' ? value.trim() : value]),
  ) as Record<keyof ProductFormValues, unknown>;
  return {
    ...trimmed,
    descriptionUz: doc(values.descriptionUz),
    descriptionRu: doc(values.descriptionRu),
    deliveryTermsUz: custom ? doc(values.deliveryTermsUz) : null,
    deliveryTermsRu: custom ? doc(values.deliveryTermsRu) : null,
    attributes: values.attributes.filter((row) => !isEmptyAttribute(row)),
  };
}

// --- ruscha nusxa (TC5) ------------------------------------------------------------

/** Ruscha maydonlar (nusxalashdan oldin «almashtirilsinmi?» so'rash uchun) */
export function hasRussianText(values: ProductFormValues): boolean {
  return Boolean(
    values.nameRu.trim() ||
    values.shortDescriptionRu.trim() ||
    hasDocContent(values.descriptionRu) ||
    values.seoTitleRu.trim() ||
    values.seoDescriptionRu.trim() ||
    (values.deliveryMode === 'custom' && hasDocContent(values.deliveryTermsRu)) ||
    values.attributes.some((row) => row.nameRu.trim() || row.valueRu.trim()),
  );
}

/** O'zbekcha matnlar ruscha maydonlarga (keyin tarjima qilinadi): nom, tavsiflar, xususiyatlar, SEO, to'lov matni */
export function copyUzToRu(values: ProductFormValues): Partial<ProductFormValues> {
  return {
    nameRu: values.nameUz,
    shortDescriptionRu: values.shortDescriptionUz,
    descriptionRu: values.descriptionUz,
    seoTitleRu: values.seoTitleUz,
    seoDescriptionRu: values.seoDescriptionUz,
    deliveryTermsRu: values.deliveryMode === 'custom' ? values.deliveryTermsUz : values.deliveryTermsRu,
    attributes: values.attributes.map((row) => ({ ...row, nameRu: row.nameUz, valueRu: row.valueUz })),
  };
}

// --- maydon nomlari (xatolar ro'yxati) --------------------------------------------

const FIELD_LABELS: Record<string, string> = {
  nameUz: 'Mahsulot nomi',
  nameRu: 'Mahsulot nomi (ruscha)',
  shortDescriptionUz: 'Qisqa tavsif',
  shortDescriptionRu: 'Qisqa tavsif (ruscha)',
  descriptionUz: 'Toʻliq tavsif',
  descriptionRu: 'Toʻliq tavsif (ruscha)',
  images: 'Rasmlar',
  videoUrl: 'Video havolasi',
  attributes: 'Xususiyatlar',
  status: 'Holat',
  isNew: '«Yangi» belgisi',
  isHit: '«Xit» belgisi',
  price: 'Narx',
  costPrice: 'Tannarx',
  categoryId: 'Kategoriya',
  sku: 'Artikul',
  stock: 'Qoldiq',
  isMadeToOrder: 'Buyurtma asosida',
  brand: 'Brend',
  deliveryMode: 'Toʻlov va yetkazish shartlari',
  deliveryTermsUz: 'Toʻlov va yetkazish matni',
  deliveryTermsRu: 'Toʻlov va yetkazish matni (ruscha)',
  seoTitleUz: 'SEO sarlavha',
  seoTitleRu: 'SEO sarlavha (ruscha)',
  seoDescriptionUz: 'SEO tavsif',
  seoDescriptionRu: 'SEO tavsif (ruscha)',
  slug: 'Sahifa havolasi',
  searchKeywords: 'Qidiruv soʻzlari',
};

const ATTRIBUTE_PART: Record<string, string> = {
  nameUz: 'nomi',
  nameRu: 'nomi (ruscha)',
  valueUz: 'qiymati',
  valueRu: 'qiymati (ruscha)',
};

/** `['attributes', 2, 'nameUz']` → «Xususiyatlar, 3-qator: nomi» */
export function fieldLabel(name: (string | number)[]): string {
  const [head, index, part] = name;
  if (head === 'attributes' && typeof index === 'number') {
    return `Xususiyatlar, ${index + 1}-qator${typeof part === 'string' && ATTRIBUTE_PART[part] ? `: ${ATTRIBUTE_PART[part]}` : ''}`;
  }
  if (head === 'images' && typeof index === 'number') return `Rasmlar, ${index + 1}-rasm`;
  return FIELD_LABELS[String(head)] ?? String(head);
}

/** Maydon qaysi tilga tegishli (xato ruscha maydonda bo'lsa — «Русский» tabi ochiladi) */
export function fieldLang(name: (string | number)[]): Lang | null {
  const last = [...name].reverse().find((part): part is string => typeof part === 'string');
  if (!last) return null;
  if (last.endsWith('Ru')) return 'ru';
  if (last.endsWith('Uz')) return 'uz';
  return null;
}
