import { RefreshOnExpiry } from '@/components/home/RefreshOnExpiry';
import { TelegramIcon } from '@/components/icons';
import { ContactLink } from '@/components/layout/ContactLink';
import { ProductGallery } from '@/components/product/ProductGallery';
import { ProductJsonLd, productJsonLd } from '@/components/product/ProductJsonLd';
import { ProductRichText } from '@/components/product/ProductRichText';
import { ProductTimer } from '@/components/product/ProductTimer';
import { ProductViewTracker } from '@/components/product/ProductViewTracker';
import { hasRichContent } from '@/components/rich-text/RichText';
import { AvailabilityStatus } from '@/components/ui/AvailabilityStatus';
import { Badge } from '@/components/ui/Badge';
import { buttonClass } from '@/components/ui/Button';
import { getT } from '@/i18n';
import { localePath, type Locale } from '@/i18n/config';
import type { OrderPageData, ProductDetail } from '@/lib/api/types';
import { telegramUrl } from '@/lib/contacts';
import { formatDiscount, formatPrice } from '@/lib/format';
import { ORDER_FORM_ID, orderFieldId } from '@/lib/order-page/form';
import { orderUrl } from '@/lib/order-page/paths';
import { preloadMainImage } from '@/lib/order-page/preload';
import { currentPrice, parseVideo, stockCount, telegramMessageHref } from '@/lib/product';
import { isSaleActive, nextExpiry } from '@/lib/sale';
import { OrderBenefits } from './OrderBenefits';
import { OrderFaq } from './OrderFaq';
import { OrderFooter } from './OrderFooter';
import { OrderForm } from './OrderForm';
import { OrderHeader } from './OrderHeader';
import { OrderStickyBar } from './OrderStickyBar';
import { StickyAside } from './StickyAside';

interface OrderLandingProps {
  data: OrderPageData & { product: ProductDetail };
  locale: Locale;
  /** Server render qilgan payt — narx, taymer va «aksiya tugadimi» shu bilan */
  now: number;
}

const sectionTitle = 'font-display text-h2 font-extrabold';

/**
 * Reklama buyurtma sahifasi — mahsulot sotuvda (TZ 4.1, maket MobileOrderPage / DesktopOrderPage).
 *
 * Mobil: galereya → nom, narx, taymer, mavjudlik → forma → «Saytda to'lov olinmaydi» → afzalliklar → tavsif →
 * to'lov va yetkazish → savol-javob → Telegram → footer; pastda doimiy «Buyurtma berish».
 * Desktop: chapda galereya va matnlar, o'ngda nom, narx va forma — sahifa surilganda ko'rinib turadi.
 *
 * Hammasi serverda chiziladi (narx, taymer boshlang'ich qiymati, forma) — JS siz ham sahifa to'liq, botlar nom, narx
 * va rasmni manbadan o'qiydi. Do'kon menyusi, qidiruv va savat yo'q.
 */
export function OrderLanding({ data, locale, now }: OrderLandingProps) {
  const t = getT(locale);
  const { product, contacts, legalPages } = data;
  const onSale = isSaleActive(product, now);
  const price = currentPrice(product, now);
  // Formadagi narx — API buyurtmada oladigani: aksiya muddati o'tgach ham chegirmani aksiya tekshiruvi o'chirguncha
  // (≤30 s) server chegirmali narxni oladi (`OrderForm` ga qarang)
  const orderPrice = product.salePrice ?? product.price;
  const video = parseVideo(product.videoUrl);
  const count = stockCount(product.availability);
  // Taymer: aksiya taymeri yoqilgan bo'lsa; aksiyasiz chegirmada — chegirma muddati (mahsulot sahifasidagidek)
  const timerEnd = product.promotion
    ? product.promotion.showTimer
      ? product.promotion.endsAt
      : null
    : product.saleEndsAt;
  const telegram = telegramUrl(contacts.telegram);
  const telegramHref = telegram
    ? telegramMessageHref(
        telegram,
        t('orderPage.telegramMessage', { name: product.name, url: orderUrl(locale, product.slug) }),
      )
    : null;
  const legalHref = (slug: string | null) => (slug ? localePath(locale, `/page/${slug}`) : null);
  const description = hasRichContent(product.description) ? product.description : null;
  const delivery = hasRichContent(product.deliveryTerms.content) ? product.deliveryTerms.content : null;
  const textContext = { locale, fallbackAlt: product.name };
  preloadMainImage(product.images[0]);

  const badge =
    onSale && product.discountPercent ? (
      <Badge variant="sale" className="h-7 text-[13px]">
        {formatDiscount(product.discountPercent)}
      </Badge>
    ) : null;

  // Chap ustun bo'laklari (desktop) — mobilda forma ostida ketma-ket
  const left = 'px-4 md:col-start-1 md:px-0';

  return (
    <>
      <OrderHeader locale={locale} contacts={contacts} />
      <main className="mx-auto w-full max-w-[1200px] flex-1 md:px-6 md:pt-8 md:pb-14">
        <ProductJsonLd data={productJsonLd(product, locale, price, onSale)} />
        <div className="flex flex-col md:grid md:grid-cols-[minmax(0,1fr)_minmax(340px,400px)] md:items-start md:gap-x-10 lg:gap-x-12">
          <div className="md:col-start-1 md:row-start-1">
            <ProductGallery images={product.images} video={video} name={product.name} badge={badge} />
          </div>

          {/* O'ng ustun: 6 qatorni egallaydi (chapdagi bo'laklar soni), ichidagi blok yopishib turadi */}
          <div className="md:col-start-2 md:row-span-6 md:row-start-1 md:self-stretch">
            <StickyAside className="flex flex-col gap-4 px-4 pt-[18px] md:px-0 md:pt-0">
              <div className="flex flex-col">
                <h1 className="font-display text-[22px] leading-7 font-extrabold break-words md:text-[30px] md:leading-[38px]">
                  {product.name}
                </h1>
                <p className="mt-2.5 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                  <span
                    className={`font-display text-price font-extrabold whitespace-nowrap ${onSale ? 'text-sale' : 'text-ink'}`}
                  >
                    {onSale && <span className="sr-only">{t('price.current')} </span>}
                    {formatPrice(price, locale)}
                  </span>
                  {onSale && (
                    <s className="text-[15px] whitespace-nowrap text-muted">
                      <span className="sr-only">{t('price.old')} </span>
                      {formatPrice(product.price, locale)}
                    </s>
                  )}
                </p>
                {onSale && timerEnd && (
                  <ProductTimer endsAt={timerEnd} serverNow={now} name={product.promotion?.name} />
                )}
                <AvailabilityStatus locale={locale} code={product.availability.code} count={count} className="mt-3" />
                {product.availability.code === 'MADE_TO_ORDER' && (
                  <p className="mt-1.5 text-caption text-muted">{t('availability.madeToOrderHint')}</p>
                )}
              </div>

              <section
                id={ORDER_FORM_ID}
                aria-label={t('orderPage.form.region')}
                className="mt-1 scroll-mt-4 rounded-panel bg-surface px-4 py-5 md:mt-0 md:p-6"
              >
                <OrderForm
                  productId={product.id}
                  slug={product.slug}
                  unitPrice={orderPrice}
                  maxQuantity={product.availability.maxQuantity}
                  telegramHref={telegramHref}
                  offerHref={legalHref(legalPages.offer)}
                  privacyHref={legalHref(legalPages.privacy)}
                />
              </section>

              <p className="rounded-field bg-ok-soft px-3.5 py-3 text-caption leading-5 text-ink">
                {t('orderPage.noPayment')}
              </p>
            </StickyAside>
          </div>

          <OrderBenefits items={data.benefits} label={t('orderPage.benefits')} className={`${left} pt-3.5 md:pt-8`} />

          {description && (
            <section aria-labelledby="order-description" className={`${left} pt-7 md:pt-8`}>
              <h2 id="order-description" className={`${sectionTitle} mb-2.5`}>
                {t('product.description')}
              </h2>
              <ProductRichText doc={description} {...textContext} />
            </section>
          )}

          {delivery && (
            <section aria-labelledby="order-delivery" className={`${left} pt-7 md:pt-8`}>
              <h2 id="order-delivery" className={`${sectionTitle} mb-3`}>
                {t('product.delivery')}
              </h2>
              <ProductRichText
                doc={delivery}
                {...textContext}
                className="rounded-2xl bg-surface p-4 text-sm leading-[21px] md:border md:border-line md:bg-white md:text-[15px] md:leading-[23px]"
              />
            </section>
          )}

          <OrderFaq items={data.faq} title={t('orderPage.faq')} className={`${left} pt-7 md:pt-8`} />

          {telegramHref && (
            <section className="mx-4 mt-6 flex flex-col gap-3 rounded-2xl bg-brand-soft px-4 py-[18px] md:hidden">
              <p className="text-[15px] leading-[22px] font-semibold">{t('orderPage.help')}</p>
              <ContactLink href={telegramHref} className={buttonClass({ variant: 'outline', block: true })}>
                <TelegramIcon size={20} className="shrink-0" />
                {t('contact.writeTelegram')}
              </ContactLink>
            </section>
          )}
        </div>
      </main>
      <div className="mt-7 md:mt-0">
        <OrderFooter locale={locale} contacts={contacts} legalPages={legalPages} />
      </div>
      <OrderStickyBar
        formId={ORDER_FORM_ID}
        focusId={orderFieldId('name')}
        price={price}
        oldPrice={onSale ? product.price : null}
      />
      <ProductViewTracker productId={product.id} value={price} />
      <RefreshOnExpiry at={nextExpiry([product.saleEndsAt, product.promotion?.endsAt], now)} renderedAt={now} />
    </>
  );
}
