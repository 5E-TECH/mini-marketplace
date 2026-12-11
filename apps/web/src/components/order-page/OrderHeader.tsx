import { PhoneIcon, TelegramIcon } from '@/components/icons';
import { ContactLink } from '@/components/layout/ContactLink';
import { buttonClass } from '@/components/ui/Button';
import { Logo } from '@/components/ui/Logo';
import { getT } from '@/i18n';
import type { Locale } from '@/i18n/config';
import type { OrderPageContacts } from '@/lib/api/types';
import { formatPhone, telegramUrl, telHref } from '@/lib/contacts';

/**
 * Buyurtma sahifasi sarlavhasi (TZ 4.1): faqat logotip va aloqa — do'kon menyusi, qidiruv va savat yo'q.
 * Mobil: «Qo'ng'iroq» (maket). Desktop: telefon raqami va «Telegramda yozish». Bosilganda Meta `Contact`.
 */
export function OrderHeader({ locale, contacts }: { locale: Locale; contacts: OrderPageContacts }) {
  const t = getT(locale);
  const phone = telHref(contacts.phone);
  const telegram = telegramUrl(contacts.telegram);

  return (
    <header className="border-b border-line-soft bg-white pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex min-h-14 max-w-[1200px] items-center justify-between gap-4 pr-2 pl-4 md:min-h-[72px] md:px-6">
        <Logo locale={locale} logoClassName="md:h-6" />
        <div className="flex items-center gap-5">
          {phone && (
            <ContactLink
              href={phone}
              aria-label={`${t('product.call')}: ${formatPhone(contacts.phone)}`}
              className="flex min-h-11 items-center gap-2 px-2.5 text-sm font-semibold text-brand no-underline hover:text-ink md:px-0 md:text-[15px]"
            >
              <PhoneIcon size={20} strokeWidth={1.8} className="shrink-0" />
              <span className="md:hidden">{t('orderPage.call')}</span>
              <span className="hidden whitespace-nowrap md:inline">{formatPhone(contacts.phone)}</span>
            </ContactLink>
          )}
          {telegram && (
            <ContactLink
              href={telegram}
              className={buttonClass(
                { variant: 'secondary', size: 'md' },
                'hidden border border-field bg-white hover:bg-surface md:inline-flex',
              )}
            >
              <TelegramIcon size={18} className="shrink-0" />
              {t('contact.writeTelegram')}
            </ContactLink>
          )}
        </div>
      </div>
    </header>
  );
}
