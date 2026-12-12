import { getT } from '@/i18n';
import type { Locale } from '@/i18n/config';
import type { AvailabilityCode, ProductDetail } from '@/lib/api/types';
import type { OgImage } from './metadata';

/**
 * Havola ko'rinishi (Open Graph, META-01, TZ 7.1).
 *
 * Mahsulot teglari (`og:type=product`, `product:*`) Meta katalog feed'i (META-04, `apps/api/src/feeds/meta-feed.ts`)
 * bilan bir xil qoidada: id, mavjudlik, holat — Meta sahifani ham, feed'ni ham bitta mahsulot deb taniydi.
 */

/**
 * Standart ulashish rasmi: do'kon logotipi, 1200×630 (`public/og-tarvuz-market.png`, manbasi
 * docs/brand/tarvuz/og-default-1200x630.png). Rasmsiz mahsulot, bosh sahifa, katalog, kategoriya va aksiyalar shu
 * rasm bilan ulashiladi. Manzil nisbiy — Next `metadataBase` (sayt domeni) bilan to'liq qiladi. Logotip almashsa fayl
 * nomini ham almashtiring: Meta va Telegram rasmni manzil bo'yicha keshlaydi (eski «nafis.» rasmi `og-default.png` edi).
 */
export const DEFAULT_OG_IMAGE = { url: '/og-tarvuz-market.png', width: 1200, height: 630 } as const;

export function defaultOgImage(locale: Locale): Required<{ [K in keyof OgImage]: NonNullable<OgImage[K]> }> {
  return { ...DEFAULT_OG_IMAGE, alt: getT(locale)('meta.siteName') };
}

/**
 * Meta App ID (`fb:app_id`): Sharing Debugger usiz «Missing Properties: fb:app_id» ogohlantirishini beradi (META-01
 * TC1). Runtime env `META_APP_ID` (Meta for Developers → ilova ID si, faqat raqamlar); bo'sh yoki noto'g'ri — teg yo'q.
 */
export function metaAppId(): string | undefined {
  const id = process.env.META_APP_ID?.trim();
  return id && /^\d{5,20}$/.test(id) ? id : undefined;
}

/** Meta qabul qiladigan mavjudlik qiymatlari (feed'dagi `g:availability` bilan bir xil) */
export type MetaAvailability = 'in stock' | 'out of stock' | 'available for order';

/**
 * Saytdagi mavjudlik → Meta: «Bor» va «Kam qoldi» — sotuvda, «Buyurtma asosida» — buyurtmaga, «Tugagan» — yo'q.
 * Feed (`metaAvailability`: qoldiq > 0 → in stock, 0 + buyurtma asosida → available for order) bilan aynan bir xil.
 */
const META_AVAILABILITY: Record<AvailabilityCode, MetaAvailability> = {
  IN_STOCK: 'in stock',
  LOW_STOCK: 'in stock',
  MADE_TO_ORDER: 'available for order',
  OUT_OF_STOCK: 'out of stock',
};

export function metaAvailability(code: AvailabilityCode): MetaAvailability {
  return META_AVAILABILITY[code];
}

/**
 * Meta katalogidagi mahsulot identifikatori: feed'dagi `g:id` (`metaContentId`) va Pixel `content_ids` bilan bir xil —
 * mahsulot ID si (slug yoki artikul emas: ular o'zgarishi mumkin).
 */
export function metaRetailerItemId(productId: number): string {
  return String(productId);
}

/** `<meta property="…" content="…">` */
export interface OgTag {
  property: string;
  content: string;
}

export type ProductOgInput = Pick<ProductDetail, 'id' | 'brand' | 'availability'>;

/**
 * Mahsulot va buyurtma sahifasining mahsulot teglari: `og:type=product`, narx (mijoz hozir to'laydigan —
 * chegirma amalda bo'lsa chegirmali, `currentPrice`), valyuta UZS, mavjudlik, katalog id si, holat va brend (bo'lsa).
 * Next `openGraph` `product` turini bilmaydi, `metadata.other` esa `name=` beradi — shuning uchun teglar sahifada
 * `<ProductOgMeta>` bilan `property=` atributi bilan chiziladi (React ularni `<head>` ga ko'taradi).
 */
export function productOgTags(product: ProductOgInput, price: number): OgTag[] {
  const brand = product.brand?.trim();
  return [
    { property: 'og:type', content: 'product' },
    { property: 'product:retailer_item_id', content: metaRetailerItemId(product.id) },
    { property: 'product:price:amount', content: String(price) },
    { property: 'product:price:currency', content: 'UZS' },
    { property: 'product:availability', content: metaAvailability(product.availability.code) },
    { property: 'product:condition', content: 'new' },
    ...(brand ? [{ property: 'product:brand', content: brand }] : []),
  ];
}
