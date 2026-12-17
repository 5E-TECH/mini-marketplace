import { asNumber, type Lang, type ProductFormValues } from './values';

/**
 * «Qidiruv va ulashishda koʻrinishi» — saytdagi qoidalar bilan bir xil (TC10):
 * - og:title — «Nom — 189 000 soʻm» (apps/web/src/lib/seo/product.ts `productShareTitle`, aksiyada chegirmali narx);
 * - og:description — SEO tavsif, bo'lmasa qisqa tavsif, bo'lmasa «Nom. <sayt tavsifi>» (`productDescription`);
 * - og:image — asosiy rasm (API 1200×630 kesib beradi);
 * - qidiruvdagi sarlavha — SEO sarlavha, bo'lmasa nom, « — Tarvuz market» bilan (layout shabloni).
 * Ruscha matn kiritilmagan bo'lsa ruscha sahifada o'zbekchasi chiqadi (API `localized`).
 */

const NBSP = '\u00A0';
const CURRENCY: Record<Lang, string> = { uz: 'soʻm', ru: 'сум' };
/** Sayt lug'atidagi `meta.siteName` (apps/web/src/i18n/messages) */
export const SITE_NAME = 'Tarvuz market';
/** Sayt lug'atidagi `meta.description` (apps/web/src/i18n/messages) */
const SITE_DESCRIPTION: Record<Lang, string> = {
  uz: 'Sifatli mahsulotlar — toʻgʻridan-toʻgʻri sotuvchidan. Toshkent va viloyatlarga yetkazib berish. Koʻrib, keyin toʻlaysiz.',
  ru: 'Качественные товары — напрямую от продавца. Доставка по Ташкенту и регионам. Сначала смотрите, потом платите.',
};

export function formatSitePrice(value: number, lang: Lang): string {
  return `${String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP)}${NBSP}${CURRENCY[lang]}`;
}

const blank = (value: string | null | undefined) => !value || value.trim() === '';

/** API `localized`: ruscha bo'sh bo'lsa — o'zbekchasi */
const localized = (uz: string, ru: string, lang: Lang) => (lang === 'ru' && !blank(ru) ? ru.trim() : uz.trim());

export interface SharePreview {
  title: string;
  description: string;
  imageUrl: string | null;
  searchTitle: string;
}

export interface PriceSource {
  /** Saqlangan narx va aksiyadagi narx (faol aksiya bo'lsa) */
  savedPrice: number | null;
  salePrice: number | null;
}

/**
 * Saytdagi narx: aksiya bo'lsa — chegirmali (narx o'zgarmagan bo'lsa; o'zgarsa server saqlashda qayta hisoblaydi),
 * aks holda formadagi narx.
 */
export function sitePrice(values: ProductFormValues, source: PriceSource): number | null {
  const price = asNumber(values.price);
  if (source.salePrice !== null && price === source.savedPrice) return source.salePrice;
  return price;
}

export function sharePreview(values: ProductFormValues, lang: Lang, source: PriceSource): SharePreview {
  const name = localized(values.nameUz, values.nameRu, lang) || (lang === 'ru' ? 'Название товара' : 'Mahsulot nomi');
  const price = sitePrice(values, source);
  const seoTitle = localized(values.seoTitleUz, values.seoTitleRu, lang);
  const description =
    localized(values.seoDescriptionUz, values.seoDescriptionRu, lang) ||
    localized(values.shortDescriptionUz, values.shortDescriptionRu, lang) ||
    `${name}. ${SITE_DESCRIPTION[lang]}`;
  const image = values.images[0];
  return {
    title: price === null ? name : `${name} — ${formatSitePrice(price, lang)}`,
    description,
    imageUrl: image ? image.url : null,
    searchTitle: `${seoTitle || name} — ${SITE_NAME}`,
  };
}

/** `http://localhost:3000` → `localhost:3000`, `https://tarvuz.uz` → `tarvuz.uz` */
export function siteHost(siteUrl: string): string {
  try {
    return new URL(siteUrl).host;
  } catch {
    return siteUrl;
  }
}
