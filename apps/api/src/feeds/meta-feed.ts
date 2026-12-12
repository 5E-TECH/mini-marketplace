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

/** Bo'sh (yopilmaydigan) HTML elementlari — doim teg: «<br>», «<br/>», «<hr>», «<img src="…">» */
const VOID_ELEMENTS = ['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr'];
/** Juftli HTML elementlari — atributi bo'lsa («<a href="…">») yoki jufti ham matnda bo'lsa («<b>…</b>») teg */
const PAIRED_ELEMENTS = [
  'a', 'abbr', 'address', 'article', 'aside', 'audio', 'b', 'bdi', 'bdo', 'big', 'blockquote', 'body', 'button', 'canvas', 'caption', 'center', 'cite',
  'code', 'colgroup', 'dd', 'del', 'details', 'dfn', 'div', 'dl', 'dt', 'em', 'figcaption', 'figure', 'font', 'footer', 'form', 'h1', 'h2', 'h3', 'h4',
  'h5', 'h6', 'head', 'header', 'html', 'i', 'iframe', 'ins', 'kbd', 'label', 'li', 'main', 'mark', 'nav', 'noscript', 'object', 'ol', 'option', 'p',
  'picture', 'pre', 'q', 's', 'samp', 'script', 'section', 'select', 'small', 'span', 'strike', 'strong', 'style', 'sub', 'summary', 'sup', 'svg',
  'table', 'tbody', 'td', 'template', 'textarea', 'tfoot', 'th', 'thead', 'title', 'tr', 'tt', 'u', 'ul', 'var', 'video',
];
const VOID = new Set(VOID_ELEMENTS);
const PAIRED = new Set(PAIRED_ELEMENTS);
/** Teg ko'rinishidagi bo'lak («<b>», «</p>», «<br/>», «<a href="…">») yoki izoh («<!-- … -->») */
const TAG_LIKE = /<!--[\s\S]*?-->|<(\/?)([a-z][a-z0-9]*)(?=[\s/>])((?:"[^"]*"|'[^']*'|[^'"<>])*)>/gi;
/** Atribut: « href=», « class =» */
const HAS_ATTRIBUTE = /\s[a-z_:][-a-z0-9_:.]*\s*=/i;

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
 * Haqiqiy HTML teglari olib tashlanadi. Teg — izoh, bo'sh element («<br>», «<img …>») yoki atributli / jufti bor juftli element
 * («<a href="…">», «<b>…</b>», «<script>…</script>»). «<2 m>», «<sumka>», «<S>» o'lcham, «<B>» sinf, «<i love>» — matn, saytdagidek qoladi.
 * Teg topilgan bo'lsa matn HTML manbasi — belgilari bir marta ochiladi; topilmasa — oddiy matn, «&amp;» ham saytdagidek qoladi.
 */
function stripHtml(value: string): string {
  const lower = value.toLowerCase();
  const pairs = new Map<string, boolean>();
  /** Element ochilishi ham, yopilishi ham matnda bormi («<b>…</b>») */
  const paired = (name: string) => {
    let found = pairs.get(name);
    if (found === undefined) {
      found = new RegExp(`<${name}(?=[\\s/>])`).test(lower) && new RegExp(`</${name}\\s*>`).test(lower);
      pairs.set(name, found);
    }
    return found;
  };
  let stripped = false;
  const text = value.replace(TAG_LIKE, (match: string, slash: string | undefined, rawName: string | undefined, rest: string | undefined) => {
    const name = rawName?.toLowerCase();
    const isTag = name === undefined || VOID.has(name) || (PAIRED.has(name) && ((!slash && HAS_ATTRIBUTE.test(rest ?? '')) || paired(name)));
    if (!isTag) return match;
    stripped = true;
    return ' ';
  });
  return stripped ? decodeEntities(text) : text;
}

/** Boshqaruv belgilari olib tashlanadi, bo'sh joylar yig'iladi, uzunligi chegaralanadi */
function clip(value: string, max: number): string {
  const text = value.replace(INVALID_XML, '').replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/**
 * Tavsif matni (META-04 C): faqat haqiqiy HTML teglari olib tashlanadi (`stripHtml`) — matndagi «<», «>» va «&» saytdagidek qoladi
 * («Kabel <2 m>», «5 < 10 va 20 > 3»), XML uchun `xmlEscape` bir marta qochiradi.
 */
export function feedText(value: string | null | undefined, max: number): string {
  if (!value) return '';
  return clip(stripHtml(value), max);
}

/** Oddiy maydon (nom, brend) — saytda qanday yozilgan bo'lsa shunday: teglar olinmaydi, belgilar ochilmaydi («Futbolka <S>», «AT&amp;T») */
export function feedPlainText(value: string | null | undefined, max: number): string {
  if (!value) return '';
  return clip(value, max);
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

/** Nom — saytdagi bilan bir xil (META-04 Q): oddiy matn maydoni, HTML sifatida o'qilmaydi */
export function feedTitle(name: string): string {
  return feedPlainText(name, MAX_TITLE);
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
