import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { Suspense } from 'react';
import { preconnect, preload } from 'react-dom';
import { RefreshOnExpiry } from '@/components/home/RefreshOnExpiry';
import { Breadcrumbs } from '@/components/product/Breadcrumbs';
import { FloatingContactGuard } from '@/components/product/FloatingContactGuard';
import { ProductActions } from '@/components/product/ProductActions';
import { ProductGallery } from '@/components/product/ProductGallery';
import { ProductInfo } from '@/components/product/ProductInfo';
import { ProductRichText } from '@/components/product/ProductRichText';
import { ProductViewTracker } from '@/components/product/ProductViewTracker';
import { SimilarProducts, SimilarProductsSkeleton } from '@/components/product/SimilarProducts';
import { QuickOrder } from '@/components/quick-order/QuickOrder';
import { hasRichContent } from '@/components/rich-text/RichText';
import { JsonLd } from '@/components/seo/JsonLd';
import { ProductOgMeta } from '@/components/seo/ProductOgMeta';
import { ProductShare } from '@/components/share/ProductShare';
import { Badge } from '@/components/ui/Badge';
import { RememberViewed } from '@/components/viewed/RememberViewed';
import { getT, isLocale } from '@/i18n';
import type { Locale } from '@/i18n/config';
import { getProduct } from '@/lib/api/product';
import { getSiteConfig } from '@/lib/api/site';
import type { ProductDetail, ProductPhoto } from '@/lib/api/types';
import { cartThumbnail } from '@/lib/cart/thumbnail';
import { cn } from '@/lib/cn';
import { telegramUrl } from '@/lib/contacts';
import { formatDiscount } from '@/lib/format';
import { currentPrice, GALLERY_MAIN_SIZES, parseVideo, productPath, productUrl, toQueryString } from '@/lib/product';
import { quickOrderPrice, quickOrderProduct } from '@/lib/quick-order/product';
import { isSaleActive, nextExpiry } from '@/lib/sale';
import { canonicalLocale } from '@/lib/seo/alternates';
import { productJsonLd } from '@/lib/seo/json-ld';
import { errorMetadata, notFoundMetadata, pageMetadata } from '@/lib/seo/metadata';
import { productDescription, productOgImage, productPageLanguages, productShareTitle } from '@/lib/seo/product';
import { shareProduct } from '@/lib/share/product';
import type { ViewedInput } from '@/lib/viewed/store';

type Params = Promise<{ locale: string; slug: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isLocale(locale)) return {};
  // API xatosi — sahifaning o'zi xato sahifasini ko'rsatadi, sarlavha ham xato sahifasiniki. Til tekshiruvi mahsulot
  // so'rovi bilan bir vaqtda (faqat slug kerak) — javobni ketma-ket kutmaydi
  const [product, languages] = await Promise.all([
    getProduct(locale, slug).catch(() => undefined),
    productPageLanguages(slug, locale),
  ]);
  if (product === undefined) return errorMetadata(locale);
  // Yo'q yoki yashirilgan — sahifa 404: bosh sahifaning kanonik/hreflang'i meros qolmaydi
  if (product === null) return notFoundMetadata(locale);
  const price = currentPrice(product, Date.now());
  // Ulashishda (Telegram, Instagram, Facebook) maket bo'yicha «Nom — narx», rasm (rasmsiz — logotipli standart) va
  // tavsif. `og:type=product` va `product:*` teglari — sahifada (`ProductOgMeta`, TZ 7.1).
  // Ruscha nomi kiritilmagan mahsulot faqat uz: `/ru/…` kanonik bilan `/uz/…` ga, hreflang `ru` yo'q
  return pageMetadata({
    locale,
    path: `/product/${product.slug}`,
    title: product.seo.title,
    description: productDescription(product, locale),
    languages,
    og: { type: 'product', title: productShareTitle(product, locale, price), image: productOgImage(product) },
  });
}

/**
 * Mahsulot sahifasi (FE-07, TZ 4) — reklamadan kelgan mijoz birinchi ko'radigan sahifa.
 *
 * Asosiy qism (galereya, nom, narx, taymer, mavjudlik, tugmalar, tavsif) bitta so'rov bilan serverda to'liq
 * chiziladi — `Suspense` yo'q: JS yuklanmasa ham narx va telefon ko'rinadi, manbada nom, narx va tavsif bor.
 * Faqat «Sizga yoqishi mumkin» oqim bilan keladi (sekin bo'lsa asosiy qismni kutdirmaydi).
 *
 * - Eski slug: API 301 beradi, `fetch` yangisiga o'tadi → bu yerda 308 bilan yangi manzilga, so'rov parametrlari
 *   (utm, fbclid) saqlanadi.
 * - Yashirilgan, qoralama yoki yo'q mahsulot → `notFound()` (404 sahifasi — FE-11).
 * - Aksiya tugaganda sahifa o'zi yangilanadi (`RefreshOnExpiry`), muddati o'tgan chegirma oddiy narx bilan.
 */
export default async function ProductPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const { locale, slug } = await params;
  if (!isLocale(locale)) notFound();

  // Til tekshiruvi (schema.org dagi kanonik manzil uchun) mahsulot so'rovi bilan bir vaqtda; metadata bilan bitta
  // natija (`cache`)
  const [product, config, languages] = await Promise.all([
    getProduct(locale, slug),
    getSiteConfig(locale),
    productPageLanguages(slug, locale),
  ]);
  if (!product) notFound();
  if (product.slug !== slug)
    permanentRedirect(`${productPath(locale, product.slug)}${toQueryString(await searchParams)}`);

  const t = getT(locale);
  const now = Date.now();
  const onSale = isSaleActive(product, now);
  const price = currentPrice(product, now);
  const video = parseVideo(product.videoUrl);
  const outOfStock = product.availability.code === 'OUT_OF_STOCK';
  const textContext = { locale, fallbackAlt: product.name };
  const description = hasRichContent(product.description) ? product.description : null;
  const delivery = hasRichContent(product.deliveryTerms.content) ? product.deliveryTerms.content : null;
  preloadMainImage(product.images[0]);

  const badge = outOfStock ? (
    <Badge variant="out" className="h-7 text-[13px] md:h-[30px] md:px-3 md:text-sm">
      {t('badge.outOfStock')}
    </Badge>
  ) : onSale && product.discountPercent ? (
    <Badge variant="sale" className="h-7 text-[13px] md:h-[30px] md:px-3 md:text-sm">
      {formatDiscount(product.discountPercent)}
    </Badge>
  ) : null;

  const sectionTitle = 'font-display text-h2 font-extrabold md:text-[28px] md:leading-[34px]';

  return (
    <main className="mx-auto flex w-full max-w-[1280px] flex-1 flex-col gap-8 pb-10 md:gap-14 md:px-8 md:pt-5 md:pb-16">
      <JsonLd
        data={productJsonLd(product, {
          price,
          onSale,
          url: productUrl(canonicalLocale(locale, languages), product.slug),
        })}
      />
      {/* og:type=product, narx, mavjudlik, katalog id si — `<head>` ga (TZ 7.1) */}
      <ProductOgMeta product={product} price={price} />
      {/*
        Mobil: galereya → non ushoqlari → ma'lumot → tavsif → xususiyatlar → to'lov va yetkazish.
        Desktop (maket): non ushoqlari tepada; chapda galereya, o'ngda ma'lumot va to'lov sharti;
        pastda tavsif va yonida xususiyatlar.
      */}
      <div className="flex flex-col md:grid md:grid-cols-[minmax(0,1fr)_minmax(320px,0.8fr)] md:grid-rows-[auto_auto_1fr_auto] md:gap-x-8 lg:gap-x-10 md:[grid-template-areas:'crumbs_crumbs'_'gallery_info'_'gallery_delivery'_'desc_attrs']">
        <div className="md:[grid-area:gallery] md:self-start">
          <ProductGallery images={product.images} video={video} name={product.name} badge={badge} />
        </div>

        <Breadcrumbs
          items={product.breadcrumbs}
          locale={locale}
          className="px-4 pt-[18px] md:mb-[18px] md:px-0 md:pt-0 md:[grid-area:crumbs]"
        />

        <div className={'px-4 pt-1.5 md:px-0 md:pt-0 md:[grid-area:info]'}>
          <ProductInfo product={product} locale={locale} onSale={onSale} now={now}>
            {/* Tugmalar ekranda — suzuvchi Telegram tugmasi ularni yopmasin (yashiriladi) */}
            <FloatingContactGuard>
              <ProductActions
                product={product}
                unitPrice={price}
                shop={config.shop}
                locale={locale}
                quickOrder={
                  <QuickOrder
                    product={quickOrderProduct(product)}
                    unitPrice={quickOrderPrice(product)}
                    maxQuantity={product.availability.maxQuantity}
                    telegram={telegramUrl(config.shop.telegram)}
                  />
                }
                share={<ProductShare product={shareProduct(product, locale, price, languages)} />}
              />
            </FloatingContactGuard>
          </ProductInfo>
        </div>

        {description && (
          <section
            aria-labelledby="product-description"
            className="mt-7 border-t-8 border-surface px-4 pt-6 md:mt-14 md:max-w-[780px] md:border-0 md:px-0 md:pt-0 md:[grid-area:desc]"
          >
            <h2 id="product-description" className={cn(sectionTitle, 'mb-3 md:mb-4')}>
              {t('product.description')}
            </h2>
            <ProductRichText doc={description} {...textContext} />
          </section>
        )}

        {product.attributes.length > 0 && (
          <section
            aria-labelledby="product-attributes"
            className="px-4 pt-7 md:mt-14 md:self-start md:rounded-[18px] md:bg-surface md:p-[22px] md:[grid-area:attrs]"
          >
            <h2 id="product-attributes" className={cn(sectionTitle, 'mb-2 md:text-xl md:leading-7 md:font-bold')}>
              {t('product.attributes')}
            </h2>
            <dl className="text-sm leading-5 md:text-[15px] md:leading-[22px]">
              {product.attributes.map((attribute, index) => (
                <div
                  key={`${attribute.name}-${index}`}
                  className="flex justify-between gap-4 border-b border-line-soft py-3 last:border-0 md:border-line"
                >
                  <dt className="max-w-[45%] shrink-0 break-words text-muted">{attribute.name}</dt>
                  <dd className="min-w-0 text-right font-medium break-words">{attribute.value}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}

        {delivery && (
          <section
            aria-labelledby="product-delivery"
            className="px-4 pt-6 md:mt-6 md:self-start md:px-0 md:pt-0 md:[grid-area:delivery]"
          >
            <h2 id="product-delivery" className={cn(sectionTitle, 'mb-3 md:text-xl md:leading-7 md:font-bold')}>
              {t('product.delivery')}
            </h2>
            <ProductRichText
              doc={delivery}
              {...textContext}
              className="rounded-2xl bg-surface p-4 text-sm leading-[21px] md:border md:border-line md:bg-white md:text-[15px] md:leading-[23px]"
            />
          </section>
        )}
      </div>

      <Suspense fallback={<SimilarProductsSkeleton />}>
        <SimilarProducts locale={locale} slug={product.slug} productId={product.id} title={t('product.similar')} />
      </Suspense>

      <ProductViewTracker productId={product.id} value={price} />
      <RememberViewed product={viewedEntry(product, locale)} />
      <RefreshOnExpiry at={nextExpiry([product.saleEndsAt, product.promotion?.endsAt], now)} renderedAt={now} />
    </main>
  );
}

/**
 * Birinchi rasm — sahifaning LCP: `<head>` da preload (HTML tahlili `<picture>` gacha yetishini kutmaydi) va media
 * serveriga oldindan ulanish. Preload AVIF varianti uchun, galereyadagi `srcset`/`sizes` bilan aynan bir xil — brauzer
 * bitta nusxani yuklaydi; AVIF ni bilmaydigan brauzer `type` ni ko'rib preload'ni o'tkazib yuboradi (`<picture>` WebP
 * ni oladi).
 */
function preloadMainImage(image: ProductPhoto | undefined) {
  if (!image) return;
  try {
    preconnect(new URL(image.url).origin);
  } catch {
    // Nisbiy yoki buzuq manzil — ulanish shart emas
  }
  const source = image.sources.find((item) => item.type === 'image/avif') ?? image.sources[0];
  if (source) {
    preload(image.url, {
      as: 'image',
      fetchPriority: 'high',
      imageSrcSet: source.srcset,
      imageSizes: GALLERY_MAIN_SIZES,
      type: source.type,
    });
  } else {
    preload(image.url, { as: 'image', fetchPriority: 'high' });
  }
}

/** «Siz koʻrgan mahsulotlar» yozuvi (bo'sh savatda ko'rinadi, FE-13) */
function viewedEntry(product: ProductDetail, locale: Locale): ViewedInput {
  return {
    productId: product.id,
    slug: product.slug,
    name: product.name,
    locale,
    price: product.price,
    salePrice: product.salePrice ?? undefined,
    saleEndsAt: product.saleEndsAt ?? undefined,
    image: cartThumbnail(product.image),
  };
}
