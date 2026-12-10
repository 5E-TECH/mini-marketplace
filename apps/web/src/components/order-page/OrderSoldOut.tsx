import { ImageIcon, PhoneIcon, TelegramIcon } from '@/components/icons';
import { ContactLink } from '@/components/layout/ContactLink';
import { ProductPicture } from '@/components/product/ProductPicture';
import { Badge } from '@/components/ui/Badge';
import { buttonClass, ButtonLink } from '@/components/ui/Button';
import { ProductCard } from '@/components/ui/ProductCard';
import { getT } from '@/i18n';
import { localePath, type Locale } from '@/i18n/config';
import type { OrderPageData } from '@/lib/api/types';
import { telegramUrl, telHref } from '@/lib/contacts';
import { orderUrl } from '@/lib/order-page/paths';
import { telegramMessageHref } from '@/lib/product';
import { OrderFooter } from './OrderFooter';
import { OrderHeader } from './OrderHeader';

const IMAGE_SIZES = '(min-width: 1200px) 560px, (min-width: 900px) 50vw, 100vw';
const CARD_SIZES = '(min-width: 1200px) 270px, (min-width: 900px) 25vw, 50vw';

/**
 * Mahsulot tugagan yoki sotuvdan olingan (TZ 4.1, maket MobileOrderSoldout): reklama havolasi 404 bermaydi —
 * «Tugadi» holati, «Telegramda so'rash» (nom va havola bilan), qo'ng'iroq va hozir sotuvdagi boshqa mahsulotlar.
 * Tugagan mahsulotda Meta ViewContent baribir ketadi (sahifada — `order/[slug]/page.tsx`), forma yo'q — Purchase imkonsiz.
 */
export function OrderSoldOut({ data, locale }: { data: OrderPageData; locale: Locale }) {
  const t = getT(locale);
  const { product, contacts } = data;
  const image = data.status === 'UNAVAILABLE' ? null : (data.product.images[0] ?? null);
  const telegram = telegramUrl(contacts.telegram);
  const phone = telHref(contacts.phone);
  const ask = telegram
    ? telegramMessageHref(
        telegram,
        t('orderPage.soldOut.telegramMessage', { name: product.name, url: orderUrl(locale, product.slug) }),
      )
    : null;
  const title =
    data.status === 'UNAVAILABLE'
      ? t('orderPage.soldOut.titleUnavailable', { name: product.name })
      : t('orderPage.soldOut.title', { name: product.name });

  return (
    <>
      <OrderHeader locale={locale} contacts={contacts} />
      <main className="mx-auto w-full max-w-[1200px] flex-1 pb-7 md:px-6 md:pt-8 md:pb-14">
        <div className="md:grid md:grid-cols-2 md:items-center md:gap-10 lg:gap-12">
          <div className="relative flex h-[260px] items-center justify-center overflow-hidden bg-line-soft text-placeholder-ink md:h-[420px] md:rounded-panel">
            {image ? (
              <ProductPicture
                image={image}
                alt={image.alt || product.name}
                sizes={IMAGE_SIZES}
                priority
                className="size-full object-cover opacity-70 grayscale-[35%]"
              />
            ) : (
              <ImageIcon size={56} strokeWidth={1.3} />
            )}
            <Badge variant="out" className="absolute top-3.5 left-4 h-7 bg-out-ink text-[13px] font-bold text-white">
              {data.status === 'UNAVAILABLE' ? t('product.notOnSale') : t('badge.outOfStock')}
            </Badge>
          </div>
          <section className="flex flex-col gap-3 px-4 pt-5 md:px-0 md:pt-0">
            <h1 className="font-display text-[22px] leading-7 font-extrabold break-words md:text-[30px] md:leading-[38px]">
              {title}
            </h1>
            <p className="text-[15px] leading-[23px] text-ink-2">{t('orderPage.soldOut.text')}</p>
            <div className="mt-1 flex flex-col gap-3 md:max-w-[400px]">
              {ask && (
                <ContactLink href={ask} className={buttonClass({ block: true })}>
                  <TelegramIcon size={20} className="shrink-0" />
                  {t('orderPage.soldOut.askTelegram')}
                </ContactLink>
              )}
              {phone && (
                <ContactLink href={phone} className={buttonClass({ variant: 'outline', block: true })}>
                  <PhoneIcon size={20} className="shrink-0" />
                  {t('orderPage.soldOut.call')}
                </ContactLink>
              )}
            </div>
          </section>
        </div>

        {data.suggestions.length > 0 && (
          <section aria-labelledby="order-suggestions" className="flex flex-col gap-3.5 px-4 pt-7 md:px-0 md:pt-14">
            <h2 id="order-suggestions" className="font-display text-h2 font-extrabold md:text-[28px] md:leading-[34px]">
              {t('orderPage.soldOut.onSale')}
            </h2>
            <ul className="grid grid-cols-2 gap-x-3 gap-y-5 md:grid-cols-4 md:gap-x-5">
              {data.suggestions.map((item) => (
                <li key={item.id} className="min-w-0">
                  <ProductCard product={item} locale={locale} sizes={CARD_SIZES} />
                </li>
              ))}
            </ul>
            <ButtonLink
              href={localePath(locale, '/promotions')}
              variant="outline"
              block
              className="mt-1 md:w-auto md:self-start"
            >
              {t('orderPage.soldOut.allPromotions')}
            </ButtonLink>
          </section>
        )}
      </main>
      <OrderFooter locale={locale} contacts={contacts} legalPages={data.legalPages} />
    </>
  );
}
