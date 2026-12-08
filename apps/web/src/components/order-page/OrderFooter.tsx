import Link from 'next/link';
import { ContactLink } from '@/components/layout/ContactLink';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { getT } from '@/i18n';
import { localePath, type Locale } from '@/i18n/config';
import type { OrderPageData } from '@/lib/api/types';
import { cn } from '@/lib/cn';
import { formatPhone, telHref } from '@/lib/contacts';

interface OrderFooterProps {
  locale: Locale;
  contacts: OrderPageData['contacts'];
  legalPages: OrderPageData['legalPages'];
}

/**
 * Buyurtma sahifasi pasti (TZ 4.1): aloqa, ommaviy oferta, maxfiylik siyosati va yetkazib berish shartlari
 * (nashr etilmagan sahifa havolasi chiqmaydi), til tanlash. Do'kon menyusi yo'q.
 */
export function OrderFooter({ locale, contacts, legalPages }: OrderFooterProps) {
  const t = getT(locale);
  const phone = telHref(contacts.phone);
  const links = (
    [
      ['offer', legalPages.offer],
      ['privacy', legalPages.privacy],
      ['delivery', legalPages.delivery],
    ] as const
  ).filter((item): item is [(typeof item)[0], string] => Boolean(item[1]));
  const link =
    'inline-flex min-h-11 items-center text-white underline-offset-2 hover:text-white hover:underline md:min-h-0';

  return (
    <footer className="bg-ink text-white [&_:focus-visible]:outline-white">
      <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-x-7 gap-y-3 px-4 py-6 text-[13px] leading-5 md:px-6 md:py-7">
        <Link
          href={localePath(locale)}
          aria-label="Nafis"
          className="inline-flex min-h-11 items-center font-display text-xl font-extrabold text-white no-underline hover:text-white"
        >
          nafis<span className="text-on-dark-accent">.</span>
        </Link>
        {(phone || contacts.address) && (
          <p className="flex flex-col text-on-dark-muted md:flex-row md:flex-wrap md:items-center md:gap-x-1.5">
            {phone && (
              <ContactLink href={phone} className={cn(link, 'text-on-dark-muted')}>
                {formatPhone(contacts.phone)}
              </ContactLink>
            )}
            {/* Telefonda manzil alohida qatorda — ajratuvchi qator oxirida osilib qolmasin */}
            {phone && contacts.address && (
              <span aria-hidden="true" className="hidden md:inline">
                ·
              </span>
            )}
            {contacts.address && <span>{contacts.address}</span>}
          </p>
        )}
        {links.length > 0 && (
          <nav aria-label={t('orderPage.footer.links')}>
            <ul className="flex flex-wrap gap-x-[18px]">
              {links.map(([kind, slug]) => (
                <li key={kind}>
                  <Link href={localePath(locale, `/page/${slug}`)} className={link}>
                    {t(`orderPage.footer.${kind}`)}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
        <div className="flex w-full flex-wrap items-center justify-between gap-3 border-t border-on-dark-line pt-3 md:w-auto md:border-0 md:pt-0">
          <span className="text-on-dark-muted">© {currentYear()} Nafis</span>
          <LanguageSwitcher variant="inline" />
        </div>
      </div>
    </footer>
  );
}

/** Sahifa har so'rovda serverda chiziladi — yil har doim joriy */
function currentYear() {
  return new Date().getFullYear();
}
