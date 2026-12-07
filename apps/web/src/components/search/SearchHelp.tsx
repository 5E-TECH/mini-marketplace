import { PhoneIcon, TelegramIcon } from '@/components/icons';
import { ContactLink } from '@/components/layout/ContactLink';
import { buttonClass } from '@/components/ui/Button';
import type { Translate } from '@/i18n/translator';
import type { ShopInfo } from '@/lib/api/types';
import { cn } from '@/lib/cn';
import { telegramUrl, telHref } from '@/lib/contacts';

/**
 * «Kerakli narsani topmadingizmi?» — Telegramda yozish (TC5). Telegram kiritilmagan bo'lsa — qo'ng'iroq, ikkalasi ham
 * yo'q bo'lsa chiqmaydi. Bosilganda Meta `Contact` (ContactLink). Mobil — ustma-ust, desktop — bir qatorda ikonka bilan.
 */
export function SearchHelp({ t, shop, className }: { t: Translate; shop: ShopInfo; className?: string }) {
  const telegram = telegramUrl(shop.telegram);
  const href = telegram ?? telHref(shop.phone);
  if (!href) return null;
  const Icon = telegram ? TelegramIcon : PhoneIcon;

  return (
    <section
      aria-labelledby="search-help"
      className={cn(
        'flex flex-col gap-3 rounded-[16px] bg-surface p-[18px]',
        'md:flex-row md:flex-wrap md:items-center md:gap-x-6 md:gap-y-4 md:rounded-[20px] md:px-7 md:py-6',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="hidden size-[52px] shrink-0 items-center justify-center rounded-[16px] bg-white text-brand md:flex"
      >
        <Icon size={24} strokeWidth={1.8} />
      </span>
      <div className="flex flex-col gap-1 md:flex-[1_1_320px] md:gap-0.5">
        <h2
          id="search-help"
          className="font-display text-[17px] leading-6 font-extrabold md:text-lg md:leading-[26px] md:font-bold"
        >
          {t('search.helpTitle')}
        </h2>
        <p className="text-sm leading-[21px] text-ink-2 md:text-[15px] md:leading-[22px] md:text-muted">
          {t('search.helpText')}
          <span className="hidden md:inline"> {t('search.helpTextMore')}</span>
        </p>
      </div>
      <ContactLink href={href} className={buttonClass({ size: 'lg' }, 'h-12 md:w-auto md:px-5')}>
        <Icon size={18} strokeWidth={1.8} />
        {telegram ? t('contact.writeTelegram') : t('contact.call')}
      </ContactLink>
    </section>
  );
}
