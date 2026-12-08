import { DEFAULT_LOCALE, LOCALES, type Locale } from '@/i18n/config';
import { ApiError, apiFetch } from '@/lib/api/client';
import type { MenuCategory, ProductList, SiteConfig, SitePage } from '@/lib/api/types';
import { configLanguages, intersectLanguages, sameProductName, type Languages } from './languages';
import {
  productApiPages,
  productSitemapCount,
  SITEMAP_API_PAGE_SIZE,
  sitemapEntries,
  type SitemapEntry,
} from './sitemap';

/** API javoblari xotirada turadigan eng ko'p vaqt, s (sitemap javobining `max-age` i ham shu) */
export const SITEMAP_REVALIDATE = 900;
/** Bir vaqtda API ga ketadigan so'rovlar */
const CONCURRENCY = 4;

const memo = new Map<string, { at: number; value: Promise<unknown> }>();

/**
 * API javobi xotirada 15 daqiqagacha: sitemap har so'ralganda API ga o'nlab so'rov ketmaydi va ro'yxat hech qachon
 * 15 daqiqadan eski bo'lmaydi. Next ma'lumot keshi (`next.revalidate`) bunday emas — muddati o'tgan javobni beradi
 * va fonda yangilaydi: bot kuniga bir kelsa, har safar oldingi kelganidagi ro'yxatni olardi. Xato keshlanmaydi.
 */
function cached<T>(path: string, locale: Locale, query?: Record<string, string | number | boolean>): Promise<T> {
  const key = JSON.stringify([path, locale, query ?? null]);
  const now = Date.now();
  const hit = memo.get(key);
  if (hit && now - hit.at < SITEMAP_REVALIDATE * 1000) return hit.value as Promise<T>;
  const value = apiFetch<T>(path, { locale, query, cache: 'no-store' });
  memo.set(key, { at: now, value });
  value.catch(() => {
    if (memo.get(key)?.value === value) memo.delete(key);
  });
  return value;
}

/** Testlar uchun: xotiradagi API javoblarini tozalash */
export function clearSitemapCache() {
  memo.clear();
}

async function mapLimit<T, R>(items: readonly T[], limit: number, run: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await run(items[index] as T);
    }
  });
  await Promise.all(workers);
  return results;
}

async function enabledLanguages(): Promise<Locale[]> {
  return configLanguages(await cached<SiteConfig>('/site/config', DEFAULT_LOCALE));
}

/**
 * Nashr etilgan va saytda ko'rinadigan mahsulotlar soni (katalog bilan bir xil filtr: yashirilgan kategoriyadagi
 * va qoralama mahsulotlar kirmaydi).
 */
export async function productTotal(): Promise<number> {
  const list = await cached<ProductList>('/catalog/products', DEFAULT_LOCALE, { pageSize: 1 });
  return list.total;
}

/** Statik sahifa qaysi tillarda bor: ruscha matn yo'q bo'lsa API `fallback: true` beradi */
async function pageLanguages(slug: string, site: Languages): Promise<{ languages: Locale[]; updatedAt?: string }> {
  if (!site.includes('ru')) {
    const page = await cached<SitePage>(`/site/pages/${encodeURIComponent(slug)}`, 'uz');
    return { languages: ['uz'], updatedAt: page.updatedAt };
  }
  const page = await cached<SitePage>(`/site/pages/${encodeURIComponent(slug)}`, 'ru');
  return { languages: page.fallback ? ['uz'] : intersectLanguages(['uz', 'ru'], site), updatedAt: page.updatedAt };
}

/**
 * `/sitemap/pages.xml`: bosh sahifa, katalog, aksiyalar, ko'rinadigan (bo'sh bo'lmagan) kategoriyalar va
 * nashr etilgan footer sahifalari. Qidiruv, savat, buyurtma sahifalari (kanonik — mahsulot) kirmaydi.
 */
export async function pageSitemapEntries(): Promise<SitemapEntry[]> {
  const [config, categories] = await Promise.all([
    cached<SiteConfig>('/site/config', DEFAULT_LOCALE),
    cached<{ items: MenuCategory[] }>('/catalog/categories', DEFAULT_LOCALE),
  ]);
  const site = configLanguages(config);
  const entries: SitemapEntry[] = [];
  for (const path of ['/', '/catalog', '/promotions']) entries.push(...sitemapEntries(path, site));
  for (const parent of categories.items) {
    entries.push(...sitemapEntries(`/catalog/${parent.slug}`, site));
    for (const child of parent.children) entries.push(...sitemapEntries(`/catalog/${child.slug}`, site));
  }
  const pages = await mapLimit(config.footerPages, CONCURRENCY, async (page) => {
    try {
      const { languages, updatedAt } = await pageLanguages(page.slug, site);
      return sitemapEntries(`/page/${page.slug}`, languages, updatedAt);
    } catch (error) {
      // Footerda bor, lekin hozir ochilmaydi (qoralamaga qaytarilgan) — sitemap'ga kirmaydi
      if (error instanceof ApiError && error.isNotFound) return [];
      throw error;
    }
  });
  for (const list of pages) entries.push(...list);
  return entries;
}

/**
 * `/sitemap/products-N.xml`: N-ming mahsulot (yangi → eski). Har mahsulot sahifasi bor tillarda — ruscha matni
 * kiritilmagan mahsulot faqat `/uz/…` bilan. `null` — bunday fayl yo'q.
 *
 * Faqat ro'yxat ma'lumoti bilan (fayl uchun tilga ~20 so'rov, mahsulot boshiga so'rov yo'q). Ro'yxatda mahsulotning
 * faqat nomi bor, shuning uchun: nomi ikki tilda farqli — ikkala til; bir xil — faqat `uz`. Sahifaning o'zi nom,
 * qisqa tavsif va tavsifni solishtiradi (`productLanguages`): nomi bir xil, lekin tavsifi tarjima qilingan mahsulot
 * (brend, model nomi) sahifada ikkala tilda, sitemap'da esa faqat `/uz/…` bilan — `/ru/…` sahifa o'z kanonigi va
 * hreflang'i bilan baribir topiladi. Tarjimasiz katalog (nomi bir xil mahsulotlar ko'p) mahsulot boshiga ikki to'liq
 * so'rovsiz shu qoida bilan tez qoladi.
 */
export async function productSitemapEntries(part: number): Promise<SitemapEntry[] | null> {
  const [site, total] = await Promise.all([enabledLanguages(), productTotal()]);
  // Indeksda yo'q fayl (products-999.xml) — API ga ro'yxat so'rovlari ketmaydi
  if (part > productSitemapCount(total)) return null;
  // Oxirgi fayl to'liq emas — faqat mahsuloti bor API sahifalari
  const lastPage = Math.ceil(total / SITEMAP_API_PAGE_SIZE);
  const pages = productApiPages(part).filter((page) => page <= lastPage);
  const load = (locale: Locale) =>
    mapLimit(pages, CONCURRENCY, (page) =>
      cached<ProductList>('/catalog/products', locale, { sort: 'new', page, pageSize: SITEMAP_API_PAGE_SIZE }),
    );
  const [uz, ru] = await Promise.all([load('uz'), site.includes('ru') ? load('ru') : Promise.resolve(null)]);

  const ruNames = new Map<string, string>();
  for (const list of ru ?? []) for (const item of list.items) ruNames.set(item.slug, item.name);
  const entries: SitemapEntry[] = [];
  const seen = new Set<string>();
  for (const list of uz) {
    for (const item of list.items) {
      // Sahifalar orasida mahsulot surilsa (yangisi qo'shildi) — takrorlanmasin
      if (seen.has(item.slug)) continue;
      seen.add(item.slug);
      const ruName = ruNames.get(item.slug);
      // Ruscha ro'yxatda hali yo'q (yuklash orasida qo'shilgan) yoki nomi farqli — tarjimali
      const languages: Languages =
        ru && (ruName === undefined || !sameProductName(item.name, ruName))
          ? intersectLanguages(LOCALES, site)
          : ['uz'];
      entries.push(...sitemapEntries(`/product/${item.slug}`, languages));
    }
  }
  return entries;
}
