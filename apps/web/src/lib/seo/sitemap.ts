import { DEFAULT_LOCALE, localePath } from '@/i18n/config';
import { canonicalLocale } from './alternates';
import { normalizeLanguages, type Languages } from './languages';

/**
 * Sitemap (sitemaps.org 0.9): `/sitemap.xml` — indeks, `/sitemap/pages.xml` — sahifalar va kategoriyalar,
 * `/sitemap/products-N.xml` — mahsulotlar, har faylda {@link PRODUCTS_PER_SITEMAP} tadan.
 *
 * Cheklov — fayl boshiga 50 000 manzil va 50 MB. 1000 mahsulot × 2 til = 2000 manzil, eng uzun slug (200 belgi)
 * bilan ham ~2 MB: 5 000 mahsulot 5 faylga bo'linadi, har biri chegaradan ancha kichik. Bitta mahsulotlar
 * faylini yasash API ga 20 × til so'rov (sahifa 50 tadan) — Googlebot kutib qolmaydi.
 */
export const PRODUCTS_PER_SITEMAP = 1000;
/** API dan mahsulotlar shu o'lchamdagi sahifalar bilan olinadi (API: 1–60); PRODUCTS_PER_SITEMAP ga bo'linadi */
export const SITEMAP_API_PAGE_SIZE = 50;
export const SITEMAP_MAX_URLS = 50_000;
export const SITEMAP_MAX_BYTES = 50 * 1024 * 1024;

export interface SitemapEntry {
  /** Til prefiksi bilan yo'l: `/uz/product/paxta-futbolka` */
  path: string;
  /** hreflang → yo'l (o'zi ham, `x-default` ham); bitta tilli sahifada yo'q */
  alternates?: Record<string, string>;
  /** ISO sana (bilinsa): `2026-12-07T15:04:14.900Z` */
  lastModified?: string;
}

/**
 * Bitta sahifaning sitemap yozuvlari: berilgan har til uchun bittadan (faqat kanonik manzillar). Ikkala tilda
 * bo'lsa — har yozuvda hreflang to'plami. Statik sahifada va nomi ikki tilda farqli mahsulotda u sahifadagi
 * `<link rel="alternate">` bilan bir xil. Nomi bir xil mahsulot sitemap'da faqat `uz` bilan beriladi (ro'yxatda
 * tavsif yo'q), sahifa esa tavsifi ruscha bo'lsa ikkala tilda — `/ru/…` sitemap'da yo'q, lekin `/uz/…` hreflang'i
 * orqali topiladi (`productSitemapEntries`).
 *
 * @param path til prefiksisiz yo'l
 */
export function sitemapEntries(path: string, languages: Languages, lastModified?: string): SitemapEntry[] {
  const list = normalizeLanguages(languages);
  let alternates: Record<string, string> | undefined;
  if (list.length > 1) {
    alternates = {};
    for (const locale of list) alternates[locale] = localePath(locale, path);
    alternates['x-default'] = localePath(canonicalLocale(DEFAULT_LOCALE, list), path);
  }
  return list.map((locale) => ({
    path: localePath(locale, path),
    ...(alternates ? { alternates } : {}),
    ...(lastModified ? { lastModified } : {}),
  }));
}

const XML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };

export function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => XML_ESCAPES[char] ?? char);
}

/** Saytning to'liq manzili + yo'l (slug'dagi bo'shliq va boshqa belgilar URL-kodlanadi) */
function absolute(base: string, path: string): string {
  return escapeXml(encodeURI(`${base.replace(/\/+$/, '')}${path}`));
}

export function urlsetXml(base: string, entries: readonly SitemapEntry[]): string {
  const urls = entries.map((entry) => {
    const links = Object.entries(entry.alternates ?? {}).map(
      ([lang, path]) => `<xhtml:link rel="alternate" hreflang="${lang}" href="${absolute(base, path)}"/>`,
    );
    const lastmod = entry.lastModified ? `<lastmod>${escapeXml(entry.lastModified)}</lastmod>` : '';
    return `<url><loc>${absolute(base, entry.path)}</loc>${lastmod}${links.join('')}</url>`;
  });
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n' +
    urls.join('\n') +
    (urls.length ? '\n' : '') +
    '</urlset>\n'
  );
}

/** @param files indeksdagi fayllar yo'li: `/sitemap/pages.xml` */
export function sitemapIndexXml(base: string, files: readonly string[]): string {
  const items = files.map((file) => `<sitemap><loc>${absolute(base, file)}</loc></sitemap>`);
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    items.join('\n') +
    (items.length ? '\n' : '') +
    '</sitemapindex>\n'
  );
}

/** Mahsulotlar fayllari soni (mahsulot yo'q bo'lsa ham bitta — bo'sh, indeks barqaror) */
export function productSitemapCount(total: number): number {
  return Math.max(1, Math.ceil(Math.max(0, total) / PRODUCTS_PER_SITEMAP));
}

export const PAGES_SITEMAP = '/sitemap/pages.xml';

export function productSitemapPath(part: number): string {
  return `/sitemap/products-${part}.xml`;
}

/** Indeksdagi hamma fayllar */
export function sitemapFiles(productTotal: number): string[] {
  const files = [PAGES_SITEMAP];
  for (let part = 1; part <= productSitemapCount(productTotal); part += 1) files.push(productSitemapPath(part));
  return files;
}

export type SitemapFile = { kind: 'pages' } | { kind: 'products'; part: number };

/** `/sitemap/<file>` dagi nom: `pages.xml` yoki `products-3.xml`; boshqasi — null (404) */
export function parseSitemapFile(file: string): SitemapFile | null {
  if (file === 'pages.xml') return { kind: 'pages' };
  const match = /^products-([1-9]\d{0,5})\.xml$/.exec(file);
  return match ? { kind: 'products', part: Number(match[1]) } : null;
}

/** API sahifalari: N-mahsulotlar fayli uchun (1 dan boshlab) */
export function productApiPages(part: number): number[] {
  const perFile = PRODUCTS_PER_SITEMAP / SITEMAP_API_PAGE_SIZE;
  return Array.from({ length: perFile }, (_, index) => (part - 1) * perFile + index + 1);
}
