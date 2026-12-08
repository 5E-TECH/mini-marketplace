import { cache } from 'react';
import { getT } from '@/i18n';
import type { Locale } from '@/i18n/config';
import { apiFetch } from '@/lib/api/client';
import type { ProductDetail } from '@/lib/api/types';
import { formatPrice } from '@/lib/format';
import { intersectLanguages, productLanguages, siteLanguages } from './languages';
import type { OgImage } from './metadata';

/** Nomlar keshda turadigan vaqt, s: tarjima kamdan-kam o'zgaradi */
const NAME_PROBE_REVALIDATE = 300;

/**
 * Mahsulot nomi shu tilda (tarjima bormi — hreflang uchun). Next ma'lumot keshi bilan (5 daqiqa): har ko'rishda API ga
 * qo'shimcha to'liq so'rov ketmaydi. Xato bo'lsa — null.
 */
async function probeName(locale: Locale, slug: string): Promise<string | null> {
  try {
    const data = await apiFetch<{ name?: unknown }>(`/catalog/products/${encodeURIComponent(slug)}`, {
      locale,
      next: { revalidate: NAME_PROBE_REVALIDATE },
    });
    return typeof data.name === 'string' ? data.name : null;
  } catch {
    return null;
  }
}

/**
 * Bitta so'rov ichida metadata va sahifa bitta natijani oladi (React `cache`, argumentlar — oddiy qiymatlar).
 * Ikkala nom bir keshdan, birga olinadi va birga yangilanadi: sahifaning yangi nomi keshdagi eski nom bilan
 * solishtirilsa, admin nomni o'zgartirgach 5 daqiqagacha tarjimasiz mahsulot «tarjimali» bo'lib qolardi.
 * Nom olinmasa (API xatosi) — ikkala til (avvalgi holat), noto'g'ri kanonik berilmaydi.
 */
const languagesFor = cache(async (locale: Locale, slug: string): Promise<Locale[]> => {
  const [site, uz, ru] = await Promise.all([siteLanguages(locale), probeName('uz', slug), probeName('ru', slug)]);
  const names = uz === null || ru === null ? { uz: '', ru: null } : { uz, ru };
  return intersectLanguages(productLanguages(names), site);
});

/**
 * Mahsulot sahifasi qaysi tillarda bor: ruscha nom kiritilmagan bo'lsa — faqat `uz` (`/ru/…` → kanonik `/uz/…`),
 * admin rus tilini o'chirgan bo'lsa ham faqat `uz`. Sitemap ham shu qoida bilan (`productLanguages`).
 */
export function productPageLanguages(product: Pick<ProductDetail, 'slug'>, locale: Locale) {
  return languagesFor(locale, product.slug);
}

/** Ulashish rasmi: API tayyorlagan 1200×630 (`seo.ogImage`), bo'lmasa asosiy rasm */
export function productOgImage(product: Pick<ProductDetail, 'images' | 'seo' | 'name'>): OgImage | null {
  const photo = product.images[0];
  const image = product.seo.ogImage ?? (photo ? { url: photo.url, width: photo.width, height: photo.height } : null);
  return image ? { url: image.url, width: image.width, height: image.height, alt: product.name } : null;
}

/** Havola ko'rinishi sarlavhasi (maket «Qidiruv va ulashishda ko'rinishi»): «Nom — 189 000 so'm» */
export function productShareTitle(product: Pick<ProductDetail, 'name'>, locale: Locale, price: number): string {
  return `${product.name} — ${formatPrice(price, locale)}`;
}

/**
 * Meta description: admin SEO tavsifi, bo'lmasa qisqa tavsif, bo'lmasa nom va sayt tavsifi
 * (sahifa tavsifsiz qolmasin).
 */
export function productDescription(
  product: Pick<ProductDetail, 'name' | 'shortDescription' | 'seo'>,
  locale: Locale,
): string {
  return product.seo.description ?? product.shortDescription ?? `${product.name}. ${getT(locale)('meta.description')}`;
}
