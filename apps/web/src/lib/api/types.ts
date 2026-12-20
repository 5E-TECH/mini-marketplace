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
  /**
   * Bosh sahifaning Google sarlavhasi va tavsifi (admin «Sozlamalar»); null — kiritilmagan, lug'atdagi matn.
   * Ixtiyoriy: yangilanish paytida sayt bir muddat eski API bilan ishlashi mumkin.
   */
  seo?: { title: string | null; description: string | null };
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
  /** AVIF/WebP `srcset` (API siqgandan keyin; siqilguncha bo'sh) — `<picture>` uchun */
  sources?: SiteImage['sources'];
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

/** Katalog ro'yxati so'rovi: `GET /catalog/products`. */
export type CatalogSort = 'popular' | 'cheap' | 'expensive' | 'new' | 'discount';

/**
 * `GET /catalog/products` parametrlari — API sxemasi qat'iy (strict): faqat shu kalitlar.
 * Sahifa `searchParams` (utm va h.k.) hech qachon to'g'ridan-to'g'ri uzatilmaydi — API 400 qaytaradi.
 */
export interface CatalogQuery {
  /** Kategoriya slug'i */
  category?: string;
  priceFrom?: number;
  priceTo?: number;
  inStock?: boolean;
  onSale?: boolean;
  /** Aksiya id'si */
  promotion?: number;
  isNew?: boolean;
  isHit?: boolean;
  sort?: CatalogSort;
  /** 1 dan boshlanadi */
  page?: number;
  /** 1–60 (API cheklovi) */
  pageSize?: number;
  /**
   * «Yana yuklash»: saytda allaqachon ko'rsatilgan mahsulotlar id'lari vergul bilan (`12,5,7`, ko'pi bilan 500 ta) —
   * ro'yxatdan va `total` dan chiqariladi, `facets` ga ta'sir qilmaydi
   */
  exclude?: string;
}

/** GET /catalog/products — kartochkalar sahifasi. */
export interface ProductList {
  items: ProductCardData[];
  total: number;
  page: number;
  pageSize: number;
  /** Katalog filtrlari uchun (bosh sahifada ishlatilmaydi) */
  facets?: {
    price: { min: number; max: number };
    categories: { slug: string; name: string; count: number }[];
  };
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

/** Saytdagi rasm: asl fayl va siqilgan variantlar (siqilguncha `sources` bo'sh). */
export interface SiteImage {
  /** Asl rasm — har doim ishlaydi */
  url: string;
  width: number | null;
  height: number | null;
  /** AVIF/WebP: `srcset` — «… 400w, … 800w» */
  sources: { type: string; srcset: string }[];
}

/** Bosh sahifa bloklari (admin tartibida keladi). */
export type HomeBlockType = 'BANNERS' | 'PROMOTIONS' | 'CATEGORIES' | 'NEW_PRODUCTS' | 'HIT_PRODUCTS';

export interface HomeBlock {
  type: HomeBlockType;
  /** Admin bergan sarlavha; bo'sh bo'lsa — lug'atdagi nom */
  title: string | null;
}

/** Bosh sahifa banneri: muddati o'tgani API'da chiqmaydi. */
export interface HomeBanner {
  id: number;
  title: string;
  buttonText: string | null;
  /** '#RRGGBB'; bo'lmasa — brend rangi */
  backgroundColor: string | null;
  /** Sayt yo'li ('/promotions?promotion=1', '/catalog/<slug>') yoki 'https://…'; null — bosilmaydi */
  path: string | null;
  /** desktop 1440×560, mobil 750×560 (mobil bo'lmasa — desktop rasmi) */
  image: { desktop: SiteImage & { alt: string }; mobile: (SiteImage & { alt: string }) | null };
  endsAt: string | null;
}

/** GET /site/home — ko'rinadigan bloklar admin tartibida va faol bannerlar. */
export interface SiteHome {
  blocks: HomeBlock[];
  banners: HomeBanner[];
}

/** GET /catalog/categories/:slug — katalogdagi kategoriya sahifasi (FE-04). Eski slug → API 301 (yangi `slug`). */
export interface CategoryPage {
  slug: string;
  name: string;
  parent: { slug: string; name: string } | null;
  /** Ota › o'zi (Bosh sahifa yo'q) */
  breadcrumbs: { slug: string; name: string }[];
  /** Nashr etilgan mahsulotlar (ota — bolalari bilan) */
  count: number;
  children: { slug: string; name: string; count: number }[];
  /**
   * Google sarlavhasi (admin SEO sarlavhasi, bo'lmasa nom) va tavsifi (null — lug'atdagi umumiy matn).
   * Ixtiyoriy: yangilanish paytida sayt bir muddat eski API bilan ishlashi mumkin.
   */
  seo?: { title: string; description: string | null };
}

/** Muharrir (TipTap) hujjati — docs/editor.md. API saytga faqat tozalangan hujjat beradi. */
export interface EditorMark {
  type: string;
  attrs?: Record<string, unknown>;
}

export interface EditorNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: EditorNode[];
  text?: string;
  marks?: EditorMark[];
}

export interface EditorDoc extends EditorNode {
  type: 'doc';
  content: EditorNode[];
}

/** «Aloqa» sahifasidagi kontaktlar — `/site/config` dagi `shop` bilan bir xil */
export type SitePageContacts = ShopInfo;

/**
 * GET /site/pages/:slug — nashr etilgan statik sahifa (qoralama yoki yo'q — 404).
 * Ruscha matn yo'q bo'lsa o'zbekchasi keladi: `locale: 'uz'`, `fallback: true`.
 */
export interface SitePage {
  slug: string;
  title: string;
  /** Bo'sh bo'lsa — null */
  content: EditorDoc | null;
  /** Matn qaysi tilda keldi */
  locale: 'uz' | 'ru';
  fallback: boolean;
  seo: { title: string; description: string | null };
  updatedAt: string;
  /** Faqat «yetkazib-berish-va-tolov» sahifasida — sozlamalardagi narxlar */
  delivery?: DeliveryPrices;
  /** Faqat «aloqa» sahifasida */
  contacts?: SitePageContacts;
}

/*
 * Mahsulot sahifasi (FE-07): `GET /catalog/products/:slug`.
 */

/** Mahsulot rasmi: asl fayl, AVIF/WebP variantlar va alt (bo'sh bo'lsa — mahsulot nomi) */
export type ProductPhoto = SiteImage & { alt: string };

/** Non ushoqlari: ota kategoriya, keyin mahsulot kategoriyasi (yashirilgan kategoriya bo'lsa — bo'sh) */
export interface BreadcrumbItem {
  slug: string;
  name: string;
}

/** GET /catalog/products/:slug — mahsulot sahifasi */
export interface ProductDetail extends Omit<ProductCardData, 'image'> {
  image: (SiteImage & { alt: string | null }) | null;
  sku: string;
  brand: string | null;
  /** YouTube havolasi yoki video fayl (http/https) */
  videoUrl: string | null;
  shortDescription: string | null;
  description: EditorDoc | null;
  /** To'lov va yetkazish: mahsulotning o'z matni (`product`) yoki sozlamalardagi umumiy matn (`default`) */
  deliveryTerms: { source: 'product' | 'default'; content: EditorDoc | null };
  images: ProductPhoto[];
  attributes: { name: string; value: string }[];
  breadcrumbs: BreadcrumbItem[];
  /** Mahsulotga narx bergan faol aksiya (taymer `showTimer` bo'lsa) */
  promotion: { id: number; name: string; endsAt: string; showTimer: boolean } | null;
  seo: {
    title: string;
    description: string | null;
    /** og:image 1200×630 (rasm siqilguncha null) */
    ogImage: { url: string; width: number; height: number } | null;
  };
  publishedAt: string | null;
}

/*
 * Buyurtma sahifasi (FE-08): `GET /catalog/order-page/:slug` — reklama uchun bitta mahsulot va forma.
 */

/** AVAILABLE — buyurtma berish mumkin; SOLD_OUT — tugagan; UNAVAILABLE — sotuvdan olingan (faqat nomi) */
export type OrderPageStatus = 'AVAILABLE' | 'SOLD_OUT' | 'UNAVAILABLE';

/** Buyurtma sahifasidagi aloqa (sozlamalardan; kiritilmagani — null) */
export interface OrderPageContacts {
  phone: string | null;
  /** Nom (@ siz) */
  telegram: string | null;
  instagram: string | null;
  address: string | null;
  workingHours: string | null;
}

interface OrderPageCommon {
  /** Tugagan yoki sotuvdan olinganda — boshqa mahsulotlar (sotuvda bo'lsa bo'sh) */
  suggestions: ProductCardData[];
  /** Afzalliklar (sozlamalar → «Buyurtma sahifasi») */
  benefits: { title: string; text: string }[];
  faq: { question: string; answer: string }[];
  contacts: OrderPageContacts;
  /** Statik sahifa sluglari; nashr etilmagan bo'lsa — null (havola chiqmaydi) */
  legalPages: { offer: string | null; privacy: string | null; delivery: string | null };
  /** `path` — OG uchun shu sahifa, `canonicalPath` — mahsulot sahifasi */
  seo: { title: string; description: string | null; path: string; canonicalPath: string };
}

export type OrderPageData = OrderPageCommon &
  (
    | { status: 'AVAILABLE' | 'SOLD_OUT'; statusLabel: string | null; product: ProductDetail }
    | { status: 'UNAVAILABLE'; statusLabel: string; product: { slug: string; name: string } }
  );
