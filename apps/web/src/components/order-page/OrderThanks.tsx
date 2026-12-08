import { CheckIcon, ImageIcon, PhoneIcon, TelegramIcon } from '@/components/icons';
import { ContactLink } from '@/components/layout/ContactLink';
import { ProductPicture } from '@/components/product/ProductPicture';
import { buttonClass, ButtonLink } from '@/components/ui/Button';
import { getT } from '@/i18n';
import { localePath, type Locale } from '@/i18n/config';
import type { ThankYou } from '@/lib/api/orders';
import type { OrderPageData } from '@/lib/api/types';
import { telegramUrl, telHref } from '@/lib/contacts';
import { formatPrice } from '@/lib/format';
import { telegramMessageHref } from '@/lib/product';
import { OrderFooter } from './OrderFooter';
import { OrderHeader } from './OrderHeader';
import { PurchaseTracker } from '@/components/meta/PurchaseTracker';

const NO_CONTACTS: OrderPageData['contacts'] = {
  phone: null,
  telegram: null,
  instagram: null,
  address: null,
  workingHours: null,
};
const NO_PAGES: OrderPageData['legalPages'] = { offer: null, privacy: null, delivery: null };

interface OrderThanksProps {
  locale: Locale;
  thanks: ThankYou;
  /** Buyurtma sahifasi ma'lumoti (rasm, tildagi nom, aloqa) — olinmasa sahifa baribir chiqadi */
  page: OrderPageData | null;
}

/**
 * Rahmat sahifasi (TZ 4.1, maket MobileOrderThanks): alohida manzil `/uz/order/<slug>/success`, buyurtma raqami,
 * mahsulot, keyingi qadamlar, Telegram va «Do'konni ko'rish». Ism, telefon va manzil ko'rsatilmaydi (API bermaydi).
 * Meta Purchase — faqat birinchi ochilishda (`PurchaseTracker`).
 */
export function OrderThanks({ locale, thanks, page }: OrderThanksProps) {
  const t = getT(locale);
  const contacts = page?.contacts ?? NO_CONTACTS;
  const product = page && page.status !== 'UNAVAILABLE' ? page.product : null;
  const telegram = telegramUrl(contacts.telegram);
  const phone = telHref(contacts.phone);
  const ask = telegram
    ? telegramMessageHref(telegram, t('orderPage.success.telegramMessage', { number: thanks.number }))
    : null;
  const steps = [
    [t('orderPage.success.step1Title'), contacts.workingHours ?? t('orderPage.success.step1Text')],
    [t('orderPage.success.step2Title'), t('orderPage.success.step2Text')],
    [t('orderPage.success.step3Title'), t('orderPage.success.step3Text')],
  ] as const;

  return (
    <>
      <OrderHeader locale={locale} contacts={contacts} />
      <main className="mx-auto flex w-full max-w-[560px] flex-1 flex-col gap-[18px] px-4 pt-8 pb-6 md:pt-14 md:pb-16">
        <div className="flex flex-col items-center gap-2 text-center">
          <span className="flex size-[76px] items-center justify-center rounded-full bg-ok-soft text-ok">
            <CheckIcon size={36} strokeWidth={2} />
          </span>
          <h1 className="mt-2.5 font-display text-2xl leading-[30px] font-extrabold md:text-[30px] md:leading-[38px]">
            {t('orderPage.success.title')}
          </h1>
          <p className="text-[15px] font-semibold">{t('orderPage.success.number', { number: thanks.number })}</p>
        </div>

        <ul className="flex flex-col gap-2">
          {thanks.items.map((item, index) => {
            const own = product && item.productId === product.id ? product : null;
            const image = own?.images[0];
            return (
              <li
                key={`${item.productId ?? 'x'}-${index}`}
                className="flex items-center gap-3 rounded-[14px] bg-surface p-3"
              >
                <span className="flex h-16 w-[52px] shrink-0 items-center justify-center overflow-hidden rounded-[10px] bg-placeholder text-placeholder-ink">
                  {image ? (
                    <ProductPicture image={image} alt="" sizes="52px" className="size-full object-cover" />
                  ) : (
                    <ImageIcon size={22} />
                  )}
                </span>
                <span className="min-w-0 flex-1 text-sm leading-5 font-medium break-words">
                  {t('orderPage.success.item', { name: own?.name ?? item.name, count: item.quantity })}
                </span>
                <span className="font-display text-[15px] font-extrabold whitespace-nowrap">
                  {formatPrice(item.lineTotal, locale)}
                </span>
              </li>
            );
          })}
        </ul>

        <section aria-labelledby="order-steps">
          <h2 id="order-steps" className="sr-only">
            {t('orderPage.success.steps')}
          </h2>
          <ol className="mt-1 flex flex-col gap-3.5">
            {steps.map(([title, text], index) => (
              <li key={title} className="flex gap-3">
                <span
                  aria-hidden="true"
                  className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand text-[13px] font-bold text-white"
                >
                  {index + 1}
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="text-[15px] leading-[22px] font-semibold">{title}</span>
                  <span className="text-caption leading-[19px] text-muted">{text}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>

        <div className="mt-auto flex flex-col gap-2.5 pt-2">
          {ask ? (
            <ContactLink href={ask} className={buttonClass({ block: true })}>
              <TelegramIcon size={20} className="shrink-0" />
              {t('contact.writeTelegram')}
            </ContactLink>
          ) : (
            phone && (
              <ContactLink href={phone} className={buttonClass({ block: true })}>
                <PhoneIcon size={20} className="shrink-0" />
                {t('product.call')}
              </ContactLink>
            )
          )}
          <ButtonLink href={localePath(locale)} variant="outline" block>
            {t('orderPage.success.toShop')}
          </ButtonLink>
        </div>
      </main>
      <OrderFooter locale={locale} contacts={contacts} legalPages={page?.legalPages ?? NO_PAGES} />
      <PurchaseTracker purchase={thanks.purchase} orderNumber={thanks.number} />
    </>
  );
}
