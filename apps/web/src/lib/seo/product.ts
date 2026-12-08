import { cache } from 'react';
import { getT } from '@/i18n';
import { LOCALES, type Locale } from '@/i18n/config';
import { apiFetch } from '@/lib/api/client';
import type { ProductDetail } from '@/lib/api/types';
import { formatPrice } from '@/lib/format';
import { intersectLanguages, productLanguages, siteLanguages, type ProductTexts } from './languages';
import type { OgImage } from './metadata';
import { unlessMissing } from './probe-misses';

/** Matnlar keshda turadigan vaqt, s: tarjima kamdan-kam o'zgaradi */
const TEXT_PROBE_REVALIDATE = 300;

/**
 * Mahsulot matnlari shu tilda (nom, qisqa tavsif, tavsif — tarjima bormi, hreflang uchun). Next ma'lumot keshi
 * bilan (5 daqiqa): har ko'rishda API ga qo'shimcha to'liq so'rov ketmaydi. Yo'q mahsulot (404) 1 daqiqa eslab
 * qolinadi (`unlessMissing`) — Next keshi uni saqlamaydi. Xato bo'lsa — null.
 */
async function probeTexts(locale: Locale, slug: string): Promise<ProductTexts | null> {
  try {
    const path = `/catalog/products/${encodeURIComponent(slug)}`;
    const data = await unlessMissing(`${locale}:${path}`, () =>
      apiFetch<{ name?: unknown; shortDescription?: unknown; description?: unknown }>(path, {
        locale,
        next: { revalidate: TEXT_PROBE_REVALIDATE },
      }),
    );
    if (typeof data?.name !== 'string') return null;
    return {
      name: data.name,
      shortDescription: typeof data.shortDescription === 'string' ? data.shortDescription : null,
      description: data.description ?? null,
    };
  } catch {
    return null;
  }
}

/**
 * Bitta so'rov ichida metadata va sahifa bitta natijani oladi (React `cache`, argumentlar — oddiy qiymatlar).
 * Ikkala til matni bir keshdan, birga olinadi va birga yangilanadi: sahifaning yangi matni keshdagi eski matn bilan
 * solishtirilsa, admin matnni o'zgartirgach 5 daqiqagacha tarjimasiz mahsulot «tarjimali» bo'lib qolardi.
 * Matn olinmasa (API xatosi, yo'q slug) — ikkala til (avvalgi holat), noto'g'ri kanonik berilmaydi.
 */
const languagesFor = cache(async (locale: Locale, slug: string): Promise<Locale[]> => {
  const [site, uz, ru] = await Promise.all([siteLanguages(locale), probeTexts('uz', slug), probeTexts('ru', slug)]);
  return intersectLanguages(uz && ru ? productLanguages({ uz, ru }) : [...LOCALES], site);
});

/**
 * Mahsulot sahifasi qaysi tillarda bor: ruscha matn kiritilmagan bo'lsa (nom, qisqa tavsif va tavsif o'zbekchasi
 * bilan bir xil) — faqat `uz` (`/ru/…` → kanonik `/uz/…`), admin rus tilini o'chirgan bo'lsa ham faqat `uz`.
 * Sitemap ham shu qoida bilan (`productLanguages`).
 *
 * Faqat so'ralgan slug kerak — sahifa uni mahsulot so'rovi bilan bir vaqtda boshlaydi (API javobini kutmaydi).
 * Eski slug: API yangisiga yo'naltiradi, matnlar o'sha mahsulotniki (sahifa baribir yangi manzilga 308 beradi).
 */
export function productPageLanguages(slug: string, locale: Locale) {
  return languagesFor(locale, slug);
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
