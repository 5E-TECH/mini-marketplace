/** «Turi» filtridagi bitta tanlov: bola kategoriya (yoki butun katalogda — asosiy kategoriya) */
export interface CatalogTypeOption {
  slug: string;
  name: string;
  /** Joriy filtrlar bo'yicha mahsulotlar soni; noma'lum bo'lsa — null (ko'rsatilmaydi) */
  count: number | null;
  /** Sahifa yo'li, so'rovsiz: `/uz/catalog/futbolkalar` */
  path: string;
}

/**
 * «Turi»: bitta tanlanadi (API bitta kategoriya qabul qiladi). Har bir tur — o'z sahifasi
 * (`/catalog/<slug>`, menyu ham shunday ochadi), filtrlar o'tishda saqlanadi.
 */
export interface CatalogTypes {
  /** «Hammasi»: ota kategoriya sahifasi (yoki butun katalog — `category: null`) */
  all: { path: string; category: string | null };
  options: CatalogTypeOption[];
  /** Tanlangan tur (bola kategoriya sahifasida); null — «Hammasi» */
  selected: string | null;
}

/** Narx chegaralari: filtr oynasidagi slayder (narx filtrisiz, qolgan filtrlar bilan) */
export interface PriceBounds {
  min: number;
  max: number;
}

/**
 * API `facets.categories` turlar sonini narx filtrisiz hisoblaydi (BE-05: `catalog.service.ts` dagi groupBy
 * `where` ida narx yo'q). Narx tanlanganda son natijaga mos kelmaydi («Koʻylaklar 4» → bo'sh sahifa), shuning
 * uchun API tuzatilguncha bu holatda son ko'rsatilmaydi.
 */
export function typeOptionsForPrice(
  options: CatalogTypeOption[],
  price: { priceFrom?: number; priceTo?: number },
): CatalogTypeOption[] {
  if (price.priceFrom === undefined && price.priceTo === undefined) return options;
  return options.map((option) => (option.count === null ? option : { ...option, count: null }));
}
