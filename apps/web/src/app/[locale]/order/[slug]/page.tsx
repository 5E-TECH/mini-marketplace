import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { OrderLanding } from '@/components/order-page/OrderLanding';
import { OrderPageError } from '@/components/order-page/OrderPageError';
import { OrderSoldOut } from '@/components/order-page/OrderSoldOut';
import { ProductViewTracker } from '@/components/product/ProductViewTracker';
import { JsonLd } from '@/components/seo/JsonLd';
import { ProductOgMeta } from '@/components/seo/ProductOgMeta';
import { getT, isLocale } from '@/i18n';
import type { Locale } from '@/i18n/config';
import { formatPrice } from '@/lib/format';
import { getOrderPage } from '@/lib/order-page/load';
import { orderPath } from '@/lib/order-page/paths';
import { currentPrice, productUrl, toQueryString } from '@/lib/product';
import { isSaleActive } from '@/lib/sale';
import { canonicalLocale } from '@/lib/seo/alternates';
import { robotsFor } from '@/lib/seo/indexing';
import { productJsonLd } from '@/lib/seo/json-ld';
import { errorMetadata, ogLocale, pageMetadata } from '@/lib/seo/metadata';
import { defaultOgImage } from '@/lib/seo/open-graph';
import { productOgImage, productPageLanguages, productShareTitle } from '@/lib/seo/product';

type Params = Promise<{ locale: string; slug: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * Ulashish ko'rinishi (TC8, META-01): rasm, nom va narx; og:url — shu buyurtma sahifasi (reklama havolasi), kanonik —
 * mahsulot sahifasi (bir mahsulot ikki manzilda indekslanmasin). `og:type=product`, narx, mavjudlik va katalog id si —
 * sahifada (`ProductOgMeta`). Sotuvdan olingan mahsulot — `noindex`, nom va standart rasm bilan (mahsulot teglarisiz).
 */
export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isLocale(locale)) return {};
  // API xatosi — sahifaning o'zi xato sahifasini ko'rsatadi (404 emas), sarlavha ham shuniki. Til tekshiruvi buyurtma
  // sahifasi so'rovi bilan bir vaqtda (faqat slug kerak) — reklama sahifasi javobni ketma-ket kutmaydi
  const [data, languages] = await Promise.all([
    getOrderPage(locale, slug).catch(() => undefined),
    productPageLanguages(slug, locale),
  ]);
  if (data === undefined) return errorMetadata(locale);
  // Bunday mahsulot yo'q — metadata'ning o'zi ham 404: Next `[locale]/not-found` metadata'sini («Bu sahifa
  // topilmadi — Tarvuz market», kanoniksiz) RSC payload'ga ham qo'yadi. `{}` qaytarilsa gidratsiyadan keyin head bosh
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
        title: data.product.name,
        images: [defaultOgImage(locale)],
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

  // TC4: kanonik va hreflang — mahsulot sahifasi (tarjimasiz mahsulotda `/uz/product/…`), og:url — shu buyurtma
  // sahifasi (reklama havolasi shu manzil bilan ulashiladi). Rasmsiz mahsulot — logotipli standart rasm
  return {
    ...pageMetadata({
      locale,
      path: `/order/${product.slug}`,
      canonicalPath: `/product/${product.slug}`,
      title: data.seo.title,
      description,
      languages,
      og: { type: 'product', url: orderPath(locale, product.slug), title: ogTitle, image: productOgImage(product) },
    }),
    twitter: { card: 'summary_large_image', title: ogTitle, description },
  };
}

/**
 * Reklama buyurtma sahifasi (FE-08, TZ 4.1): `/uz/order/<slug>` — do'kon menyusi, qidiruv va savatsiz, bitta mahsulot
 * va forma. Do'kon sarlavhasi (`(site)` guruhi) yo'q — o'z sarlavhasi va footeri.
 *
 * - Eski slug: API 301 beradi, `fetch` yangisiga o'tadi → bu yerda 308 bilan yangi manzilga, utm va fbclid saqlanadi.
 * - Hech qachon bo'lmagan slug → 404. Tugagan yoki sotuvdan olingan mahsulot 404 emas: «Tugadi», Telegram va boshqa
 *   mahsulotlar (reklama havolasi o'lik sahifaga olib bormasin).
 * - API ishlamadi (5xx, 429, tarmoq, vaqt tugadi) — xato ko'rinishi shu yerda, HTML ning o'zida (`OrderPageError`):
 *   xatoni tashlab `error.tsx` ga qoldirilsa, Next HTML ni bo'sh `__next_error__` qobig'i bilan berardi — JavaScript'siz
 *   oq sahifa (werr-new-02). Hujjat so'rovida HTTP 503 ni proxy qo'yadi (`proxy.ts`, `order-page/handoff.ts`).
 */
export default async function OrderPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const { locale, slug } = await params;
  if (!isLocale(locale)) notFound();

  // Til tekshiruvi (schema.org dagi kanonik manzil uchun) buyurtma sahifasi so'rovi bilan bir vaqtda; metadata bilan
  // bitta natija (`cache`)
  const [result, languages] = await Promise.all([
    getOrderPage(locale, slug).then(
      (data) => ({ data }),
      (error: unknown) => ({ error }),
    ),
    productPageLanguages(slug, locale),
  ]);
  if ('error' in result) return <OrderPageError code={reportError(result.error, locale, slug)} />;
  const { data } = result;
  if (!data) notFound();
  if (data.product.slug !== slug)
    permanentRedirect(`${orderPath(locale, data.product.slug)}${toQueryString(await searchParams)}`);

  // Sotuvdan olingan — mahsulot ID si yo'q (katalogda ham yo'q): ViewContent yuborilmaydi
  if (data.status === 'UNAVAILABLE') return <OrderSoldOut data={data} locale={locale} />;

  const now = Date.now();
  const price = currentPrice(data.product, now);
  // og:type=product, narx, mavjudlik (tugagan — «out of stock»), katalog id si — `<head>` ga (TZ 7.1)
  const ogTags = <ProductOgMeta product={data.product} price={price} />;
  // Meta ViewContent (META-06 TC1, C): sotuvda ham, tugagan bo'lsa ham (reklama shu sahifaga olib keldi). Ikki holatda
  // ham birinchi bola — forma ochiq turganda mahsulot tugab `router.refresh()` «Tugadi» ni chizsa, kuzatuvchi o'sha
  // qoladi va hodisa ikkinchi marta ketmaydi
  const view = <ProductViewTracker productId={data.product.id} value={price} />;
  if (data.status === 'SOLD_OUT') {
    return (
      <>
        {view}
        {ogTags}
        <OrderSoldOut data={data} locale={locale} />
      </>
    );
  }
  // schema.org dagi manzil — kanonik mahsulot sahifasi (tarjimasiz mahsulotda `/uz/…`)
  return (
    <>
      {view}
      <JsonLd
        data={productJsonLd(data.product, {
          price,
          onSale: isSaleActive(data.product, now),
          url: productUrl(canonicalLocale(locale, languages), data.product.slug),
        })}
      />
      {ogTags}
      <OrderLanding data={data} locale={locale} now={now} />
    </>
  );
}

/**
 * API xatosi server logiga, xato kodi bilan — sahifadagi «Xato kodi: …» shu yozuvni topishga yordam beradi (Next
 * `digest` i kabi raqam).
 */
function reportError(error: unknown, locale: Locale, slug: string): string {
  const code = String(crypto.getRandomValues(new Uint32Array(1))[0]);
  console.error(`[buyurtma sahifasi] /${locale}/order/${slug}: API dan olinmadi (xato kodi ${code})`, error);
  return code;
}
