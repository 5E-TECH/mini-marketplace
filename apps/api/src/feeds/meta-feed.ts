import { toTashkentInput } from '../common/time.js';

/**
 * Meta katalog mahsuloti identifikatori — feed'dagi `g:id` va Pixel / Conversions API'dagi `content_ids`
 * bir xil bo'lishi shart (aks holda reklama hodisasi mahsulotga bog'lanmaydi). Qoida: mahsulot ID si (o'zgarmaydi).
 */
export const metaContentId = (productId: number): string => String(productId);

export interface FeedItem {
  id: string;
  title: string;
  description: string;
  availability: 'in stock' | 'out of stock' | 'available for order';
  price: number;
  salePrice: number | null;
  /** «2026-12-01T00:00+05:00/2026-12-31T23:59+05:00» */
  saleEffectiveDate: string | null;
  link: string;
  imageLink: string;
  additionalImageLinks: string[];
  brand: string;
  productType: string | null;
}

export interface FeedChannel {
  title: string;
  link: string;
  description: string;
}

const MAX_TITLE = 200;
const MAX_DESCRIPTION = 5000;

/** XML 1.0 da taqiqlangan belgilar (boshqaruv belgilari va h.k.) */
// eslint-disable-next-line no-control-regex -- XML'da ruxsat etilmagan belgilar
const INVALID_XML = /[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g;

export function xmlEscape(value: string): string {
  return value
    .replace(INVALID_XML, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** Oddiy matn: HTML teglari va boshqaruv belgilari olib tashlanadi, bo'sh joylar yig'iladi, uzunligi chegaralanadi */
export function feedText(value: string | null | undefined, max: number): string {
  if (!value) return '';
  const text = value
    .replace(/<[^>]*>/g, ' ')
    .replace(INVALID_XML, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/** Saytdagi mavjudlik bilan bir xil: qoldiq bor — sotuvda; yo'q, lekin «Buyurtma asosida» — buyurtmaga; aks holda — tugagan */
export function metaAvailability(product: { stock: number; isMadeToOrder: boolean }): FeedItem['availability'] {
  if (product.stock > 0) return 'in stock';
  return product.isMadeToOrder ? 'available for order' : 'out of stock';
}

/** Narx: «239000 UZS» (so'mda tiyin yo'q) */
export const metaPrice = (amount: number) => `${amount} UZS`;

/** Chegirma muddati Toshkent vaqtida: «2026-12-01T00:00+05:00/2026-12-31T23:59+05:00» */
export function saleEffectiveDate(startsAt: Date | null | undefined, endsAt: Date | null | undefined): string | null {
  if (!startsAt || !endsAt) return null;
  return `${toTashkentInput(startsAt)}+05:00/${toTashkentInput(endsAt)}+05:00`;
}

export function feedTitle(name: string): string {
  return feedText(name, MAX_TITLE);
}

export function feedDescription(...candidates: (string | null | undefined)[]): string {
  for (const candidate of candidates) {
    const text = feedText(candidate, MAX_DESCRIPTION);
    if (text) return text;
  }
  return '';
}

const tag = (name: string, value: string) => `      <g:${name}>${xmlEscape(value)}</g:${name}>\n`;

/** RSS 2.0 + `g:` nomlar maydoni — Meta Commerce Manager qabul qiladigan format */
export function buildMetaFeed(channel: FeedChannel, items: FeedItem[]): string {
  const parts = [
    '<?xml version="1.0" encoding="UTF-8"?>\n',
    '<rss xmlns:g="http://base.google.com/ns/1.0" version="2.0">\n',
    '  <channel>\n',
    `    <title>${xmlEscape(channel.title)}</title>\n`,
    `    <link>${xmlEscape(channel.link)}</link>\n`,
    `    <description>${xmlEscape(channel.description)}</description>\n`,
  ];
  for (const item of items) {
    parts.push('    <item>\n');
    parts.push(tag('id', item.id));
    parts.push(tag('title', item.title));
    parts.push(tag('description', item.description));
    parts.push(tag('availability', item.availability));
    parts.push(tag('condition', 'new'));
    parts.push(tag('price', metaPrice(item.price)));
    if (item.salePrice !== null && item.salePrice < item.price) {
      parts.push(tag('sale_price', metaPrice(item.salePrice)));
      if (item.saleEffectiveDate) parts.push(tag('sale_price_effective_date', item.saleEffectiveDate));
    }
    parts.push(tag('link', item.link));
    parts.push(tag('image_link', item.imageLink));
    for (const link of item.additionalImageLinks) parts.push(tag('additional_image_link', link));
    parts.push(tag('brand', item.brand));
    if (item.productType) parts.push(tag('product_type', item.productType));
    parts.push('    </item>\n');
  }
  parts.push('  </channel>\n</rss>\n');
  return parts.join('');
}
