import { PhoneIcon, TelegramIcon } from '@/components/icons';
import { ContactLink } from '@/components/layout/ContactLink';
import { buttonClass } from '@/components/ui/Button';
import type { Translate } from '@/i18n/translator';
import type { ShopInfo } from '@/lib/api/types';
import { cn } from '@/lib/cn';
import { telegramUrl, telHref } from '@/lib/contacts';

interface Props {
  t: Translate;
  shop: ShopInfo;
  /**
   * `aside` — desktopdagi chap ustun: chegarali karta, bitta «Telegramda yozish» tugmasi (DesktopContact).
   * `inline` — mobil sahifa oxiri: kulrang blok, Telegram va qo'ng'iroq yonma-yon (MobileInfo).
   */
  variant: 'aside' | 'inline';
  className?: string;
}

/** «Savolingiz qoldimi?» — Telegram va telefon (bosilganda Meta Contact). Ikkalasi ham kiritilmagan bo'lsa chiqmaydi. */
export function HelpCard({ t, shop, variant, className }: Props) {
  const telegram = telegramUrl(shop.telegram);
  const phone = telHref(shop.phone);
  if (!telegram && !phone) return null;

  const text = (
    <p className="text-sm leading-5 text-muted md:leading-5">
      {t('staticPage.helpText')}
      {shop.workingHours && <> {t('staticPage.helpHours', { hours: shop.workingHours })}</>}
    </p>
  );

  if (variant === 'aside') {
    const href = telegram ?? phone;
    return (
      <section
        aria-labelledby="help-aside"
        className={cn('flex flex-col gap-1.5 rounded-panel border border-line p-[18px]', className)}
      >
        <h2 id="help-aside" className="text-[15px] leading-[22px] font-semibold">
          {t('staticPage.helpTitle')}
        </h2>
        {text}
        {href && (
          <ContactLink href={href} className={buttonClass({ size: 'md', block: true }, 'mt-2')}>
            {telegram ? <TelegramIcon size={18} strokeWidth={1.8} /> : <PhoneIcon size={18} strokeWidth={1.8} />}
            {telegram ? t('contact.writeTelegram') : t('contact.call')}
          </ContactLink>
        )}
      </section>
    );
  }

  return (
    <section
      aria-labelledby="help-inline"
      className={cn('flex flex-col gap-3 rounded-[16px] bg-surface p-[18px]', className)}
    >
      <div className="flex flex-col gap-1">
        <h2 id="help-inline" className="font-display text-h3 font-extrabold">
          {t('staticPage.helpTitle')}
        </h2>
        {text}
      </div>
      <div className={cn('grid gap-2.5', telegram && phone ? 'grid-cols-2' : 'grid-cols-1')}>
        {telegram && (
          <ContactLink href={telegram} className={buttonClass({ size: 'md', block: true }, 'h-12 min-w-0')}>
            <TelegramIcon size={18} strokeWidth={1.8} />
            {t('staticPage.telegram')}
          </ContactLink>
        )}
        {phone && (
          <ContactLink
            href={phone}
            className={buttonClass(
              { variant: 'outline', size: 'md', block: true },
              'h-12 min-w-0 border border-field bg-white text-ink hover:text-ink',
            )}
          >
            <PhoneIcon size={18} strokeWidth={1.8} />
            {t('contact.call')}
          </ContactLink>
        )}
      </div>
    </section>
  );
}
