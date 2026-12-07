/**
 * API javoblari tiplari (apps/api dagi Swagger misollariga mos).
 * Har bir sahifa kartasi o'ziga kerakli tiplarni shu yerga qo'shadi.
 */

/** API ning yagona xato formati (apps/api/src/common/errors.ts). */
export interface ApiErrorBody {
  statusCode: number;
  code: string;
  message: string;
  fields?: { field: string; message: string }[];
  details?: Record<string, unknown>;
  path?: string;
  requestId?: string;
  timestamp?: string;
}

export interface ShopInfo {
  name: string;
  phone: string | null;
  telegram: string | null;
  instagram: string | null;
  facebook: string | null;
  youtube: string | null;
  tiktok: string | null;
  address: string | null;
  workingHours: string | null;
}

export interface DeliveryPrices {
  /** null — «Menejer bilan kelishiladi» */
  tashkentCity: number | null;
  tashkentRegion: number | null;
  otherRegions: number | null;
  freeFrom: number | null;
  pickupAddress: string | null;
}

/** GET /site/config — header, footer va umumiy sozlamalar. */
export interface SiteConfig {
  shop: ShopInfo;
  announcement: { text: string; path: string | null } | null;
  footerPages: { slug: string; title: string }[];
  languages: { default: string; available: string[] };
  delivery: DeliveryPrices;
  meta: { pixelId: string | null; domainVerification: string | null };
}

export type AvailabilityCode = 'IN_STOCK' | 'LOW_STOCK' | 'MADE_TO_ORDER' | 'OUT_OF_STOCK';

export interface Availability {
  code: AvailabilityCode;
  label: string;
  /** Buyurtma berish mumkinmi */
  canOrder: boolean;
  /** Savatda tanlash mumkin bo'lgan eng ko'p miqdor */
  maxQuantity: number;
}

export interface ProductImage {
  url: string;
  alt: string | null;
  width: number | null;
  height: number | null;
}

/** Katalog, qidiruv va bloklardagi mahsulot kartochkasi. */
export interface ProductCardData {
  id: number;
  slug: string;
  name: string;
  price: number;
  /** Chegirmali narx; chegirma bo'lmasa — null */
  salePrice: number | null;
  discountPercent: number | null;
  saleEndsAt: string | null;
  availability: Availability;
  isNew: boolean;
  isHit: boolean;
  image: ProductImage | null;
  category: { slug: string; name: string } | null;
}

/** GET /catalog/categories — menyu daraxti (bo'sh kategoriyalar chiqmaydi). */
export interface MenuCategory {
  slug: string;
  name: string;
  /** Kategoriya ikonkasi (MinIO dagi rasm) */
  icon: { url: string } | null;
  showOnHome: boolean;
  /** Nashr etilgan mahsulotlar soni (ota — o'zi va bolalari) */
  count: number;
  children: { slug: string; name: string; icon: { url: string } | null; count: number }[];
}

export type PromotionType = 'PERCENT' | 'AMOUNT' | 'FIXED_PRICE';

/** Faol aksiya (aksiyalar sahifasi, menyu kartasi). */
export interface PromotionCard {
  id: number;
  name: string;
  description: string | null;
  /** «−20%» */
  badge: string;
  type: PromotionType;
  value: number;
  startsAt: string;
  endsAt: string;
  showTimer: boolean;
  showOnHome: boolean;
  productCount: number;
}

/** GET /catalog/promotions — faollari faqat mahsuloti borlari */
export interface PromotionsList {
  active: PromotionCard[];
  /** «Tez orada» — hali boshlanmagan */
  upcoming: Omit<PromotionCard, 'productCount'>[];
  totals: { active: number; products: number };
}
