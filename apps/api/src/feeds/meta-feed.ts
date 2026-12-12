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

/** HTML elementlari nomlari — faqat shular teg deb olinadi («<2 m>», «<sumka>» kabi matn teg emas) */
const HTML_ELEMENTS = [
  'a', 'abbr', 'address', 'article', 'aside', 'audio', 'b', 'bdi', 'bdo', 'big', 'blockquote', 'body', 'br', 'button', 'canvas', 'caption', 'center',
  'cite', 'code', 'col', 'colgroup', 'dd', 'del', 'details', 'dfn', 'div', 'dl', 'dt', 'em', 'embed', 'figcaption', 'figure', 'font', 'footer', 'form',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'head', 'header', 'hr', 'html', 'i', 'iframe', 'img', 'input', 'ins', 'kbd', 'label', 'li', 'link', 'main',
  'mark', 'meta', 'nav', 'noscript', 'object', 'ol', 'option', 'p', 'picture', 'pre', 'q', 's', 'samp', 'script', 'section', 'select', 'small',
  'source', 'span', 'strike', 'strong', 'style', 'sub', 'summary', 'sup', 'svg', 'table', 'tbody', 'td', 'template', 'textarea', 'tfoot', 'th',
  'thead', 'title', 'tr', 'tt', 'u', 'ul', 'var', 'video', 'wbr',
];
/** Haqiqiy HTML tegi («<b>», «</p>», «<br/>», «<a href="…">») va izoh («<!-- … -->») */
const HTML_TAG = new RegExp(`<!--[\\s\\S]*?-->|<\\/?(?:${HTML_ELEMENTS.join('|')})(?=[\\s/>])(?:"[^"]*"|'[^']*'|[^'"<>])*>`, 'gi');

const NAMED_ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const ENTITY = /&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|(amp|lt|gt|quot|apos|nbsp));/gi;

/** HTML belgilari («&lt;», «&amp;», «&#39;») bir marta ochiladi: «&amp;lt;» → «&lt;» (matn sifatida), «<» emas */
function decodeEntities(value: string): string {
  return value.replace(ENTITY, (entity: string, decimal: string | undefined, hex: string | undefined, name: string | undefined) => {
    if (name) return NAMED_ENTITIES[name.toLowerCase()];
    const code = decimal ? Number(decimal) : Number.parseInt(hex ?? '', 16);
    return code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff) ? String.fromCodePoint(code) : entity;
  });
}

/**
 * Oddiy matn (META-04 C): avval faqat haqiqiy HTML teglari olib tashlanadi, keyin HTML belgilari bir marta ochiladi —
 * matndagi «<», «>» va «&» saytdagidek qoladi («Kabel <2 m>», «5 < 10 va 20 > 3»), XML uchun `xmlEscape` bir marta qochiradi.
 * Boshqaruv belgilari olib tashlanadi, bo'sh joylar yig'iladi, uzunligi chegaralanadi.
 */
export function feedText(value: string | null | undefined, max: number): string {
  if (!value) return '';
  const text = decodeEntities(value.replace(HTML_TAG, ' '))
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
