import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { OrderLanding } from '@/components/order-page/OrderLanding';
import { OrderSoldOut } from '@/components/order-page/OrderSoldOut';
import { JsonLd } from '@/components/seo/JsonLd';
import { getT, isLocale } from '@/i18n';
import { formatPrice } from '@/lib/format';
import { getOrderPage } from '@/lib/order-page/load';
import { orderPath } from '@/lib/order-page/paths';
import { currentPrice, productUrl, toQueryString } from '@/lib/product';
import { isSaleActive } from '@/lib/sale';
import { canonicalLocale } from '@/lib/seo/alternates';
import { robotsFor } from '@/lib/seo/indexing';
import { productJsonLd } from '@/lib/seo/json-ld';
import { ogLocale, pageMetadata } from '@/lib/seo/metadata';
import { productOgImage, productPageLanguages, productShareTitle } from '@/lib/seo/product';

type Params = Promise<{ locale: string; slug: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * Ulashish ko'rinishi (TC8): rasm, nom va narx; og:url — shu buyurtma sahifasi (reklama havolasi), kanonik — mahsulot
 * sahifasi (bir mahsulot ikki manzilda indekslanmasin). Sotuvdan olingan mahsulot — `noindex`.
 */
export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isLocale(locale)) return {};
  // API xatosi — sahifaning o'zi xato sahifasini ko'rsatadi (404 emas). Til tekshiruvi buyurtma sahifasi so'rovi
  // bilan bir vaqtda (faqat slug kerak) — reklama sahifasi javobni ketma-ket kutmaydi
  const [data, languages] = await Promise.all([
    getOrderPage(locale, slug).catch(() => undefined),
    productPageLanguages(slug, locale),
  ]);
  if (data === undefined) return {};
  // Bunday mahsulot yo'q — metadata'ning o'zi ham 404: Next `[locale]/not-found` metadata'sini («Bu sahifa
  // topilmadi — Nafis», kanoniksiz) RSC payload'ga ham qo'yadi. `{}` qaytarilsa gidratsiyadan keyin head bosh
  // sahifaniki bo'lib qolardi (sarlavha, kanonik, hreflang) — faqat SSR HTML to'g'ri bo'lardi.
  if (data === null) notFound();
  const t = getT(locale);

  if (data.status === 'UNAVAILABLE') {
    return {
      title: data.seo.title,
      robots: robotsFor('noindex'),
      // Kanonik va hreflang yo'q (mahsulot sahifasi 404)
      alternates: {},
      openGraph: {
        type: 'website',
        siteName: t('meta.siteName'),
        locale: ogLocale(locale),
        url: orderPath(locale, data.product.slug),
      },
    };
  }

  const { product } = data;
  const now = Date.now();
  const onSale = isSaleActive(product, now);
  const price = currentPrice(product, now);
  const priceText = onSale
    ? t('orderPage.ogSalePrice', { price: formatPrice(price, locale), old: formatPrice(product.price, locale) })
    : t('orderPage.ogPrice', { price: formatPrice(price, locale) });
  const about = data.seo.description ?? product.shortDescription ?? t('meta.description');
  const description = `${priceText} · ${about}`;
  const ogTitle = productShareTitle(product, locale, price);
  const image = productOgImage(product);

  // TC4: kanonik va hreflang — mahsulot sahifasi (tarjimasiz mahsulotda `/uz/product/…`), og:url — shu buyurtma
  // sahifasi (reklama havolasi shu manzil bilan ulashiladi)
  return {
    ...pageMetadata({
      locale,
      path: `/order/${product.slug}`,
      canonicalPath: `/product/${product.slug}`,
      title: data.seo.title,
      description,
      languages,
      og: { url: orderPath(locale, product.slug), title: ogTitle, image },
    }),
    twitter: { card: image ? 'summary_large_image' : 'summary', title: ogTitle, description },
    other: { 'product:price:amount': String(price), 'product:price:currency': 'UZS' },
  };
}

/**
 * Reklama buyurtma sahifasi (FE-08, TZ 4.1): `/uz/order/<slug>` — do'kon menyusi, qidiruv va savatsiz, bitta mahsulot
 * va forma. Do'kon sarlavhasi (`(site)` guruhi) yo'q — o'z sarlavhasi va footeri.
 *
 * - Eski slug: API 301 beradi, `fetch` yangisiga o'tadi → bu yerda 308 bilan yangi manzilga, utm va fbclid saqlanadi.
 * - Hech qachon bo'lmagan slug → 404. Tugagan yoki sotuvdan olingan mahsulot 404 emas: «Tugadi», Telegram va boshqa
 *   mahsulotlar (reklama havolasi o'lik sahifaga olib bormasin).
 */
export default async function OrderPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const { locale, slug } = await params;
  if (!isLocale(locale)) notFound();

  // Til tekshiruvi (schema.org dagi kanonik manzil uchun) buyurtma sahifasi so'rovi bilan bir vaqtda; metadata bilan
  // bitta natija (`cache`)
  const [data, languages] = await Promise.all([getOrderPage(locale, slug), productPageLanguages(slug, locale)]);
  if (!data) notFound();
  if (data.product.slug !== slug)
    permanentRedirect(`${orderPath(locale, data.product.slug)}${toQueryString(await searchParams)}`);

  if (data.status === 'AVAILABLE') {
    const now = Date.now();
    // schema.org dagi manzil — kanonik mahsulot sahifasi (tarjimasiz mahsulotda `/uz/…`)
    return (
      <>
        <JsonLd
          data={productJsonLd(data.product, {
            price: currentPrice(data.product, now),
            onSale: isSaleActive(data.product, now),
            url: productUrl(canonicalLocale(locale, languages), data.product.slug),
          })}
        />
        <OrderLanding data={data} locale={locale} now={now} />
      </>
    );
  }
  return <OrderSoldOut data={data} locale={locale} />;
}
