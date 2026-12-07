import Link from 'next/link';
import type { ReactNode } from 'react';
import { FacebookIcon, InstagramIcon, TelegramIcon, TiktokIcon, YoutubeIcon } from '@/components/icons';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { localePath, type Locale } from '@/i18n/config';
import type { Translate } from '@/i18n/translator';
import type { MenuCategory, ShopInfo } from '@/lib/api/types';
import { cn } from '@/lib/cn';
import { formatPhone, socialLinks, telHref, type SocialKind } from '@/lib/contacts';
import { ContactLink } from './ContactLink';

/** Footerdagi «Katalog» ustunidagi kategoriyalar soni */
export const FOOTER_CATEGORY_LIMIT = 5;

const SOCIAL: Record<SocialKind, { label: string; icon: ReactNode }> = {
  telegram: { label: 'Telegram', icon: <TelegramIcon size={20} strokeWidth={1.7} /> },
  instagram: { label: 'Instagram', icon: <InstagramIcon size={20} strokeWidth={1.7} /> },
  facebook: { label: 'Facebook', icon: <FacebookIcon size={20} strokeWidth={1.7} /> },
  youtube: { label: 'YouTube', icon: <YoutubeIcon size={20} strokeWidth={1.7} /> },
  tiktok: { label: 'TikTok', icon: <TiktokIcon size={20} strokeWidth={1.7} /> },
};

/** Sahifa har so'rovda serverda chiziladi — yil har doim joriy */
function currentYear() {
  return new Date().getFullYear();
}

interface Props {
  locale: Locale;
  t: Translate;
  shop: ShopInfo;
  categories: MenuCategory[];
  pages: { slug: string; title: string }[];
  showPromotions: boolean;
}

/**
 * Footer: kontaktlar va havolalar admin sozlamalaridan (`/site/config`), kategoriyalar menyudan.
 * Kiritilmagan ijtimoiy tarmoq ikonkasi chiqmaydi. Mobilda pastdan joy qoldiriladi — suzuvchi tugma matnni yopmaydi.
 */
export function SiteFooter({ locale, t, shop, categories, pages, showPromotions }: Props) {
  const phone = telHref(shop.phone);
  const socials = socialLinks(shop);
  const year = currentYear();
  const heading = 'text-xs font-semibold tracking-[0.08em] text-on-dark-subtle uppercase';
  // Mobilda bosish maydoni 44 px, desktopda sichqoncha uchun matn balandligi
  const link =
    'inline-flex min-h-11 min-w-11 items-center text-white no-underline hover:text-white hover:underline md:min-h-0';

  const phoneLink = phone && (
    <ContactLink href={phone} className={cn(link, 'self-start')}>
      {formatPhone(shop.phone)}
    </ContactLink>
  );
  const socialButtons = socials.length > 0 && (
    <ul className="flex flex-wrap gap-2">
      {socials.map(({ kind, href }) => {
        const className =
          'flex size-11 items-center justify-center rounded-btn-sm border border-on-dark-border text-white no-underline hover:bg-ink-2 hover:text-white';
        return (
          <li key={kind}>
            {kind === 'telegram' ? (
              <ContactLink href={href} aria-label={SOCIAL[kind].label} className={className}>
                {SOCIAL[kind].icon}
              </ContactLink>
            ) : (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={SOCIAL[kind].label}
                className={className}
              >
                {SOCIAL[kind].icon}
              </a>
            )}
          </li>
        );
      })}
    </ul>
  );

  return (
    // To'q fonda brend rangidagi fokus chizig'i ko'rinmaydi — oq (Notice dagidek)
    <footer className="mt-8 bg-ink text-white md:mt-16 [&_:focus-visible]:outline-white">
      <div className="mx-auto flex max-w-[1280px] flex-col gap-5 px-4 pt-7 pb-[calc(104px+env(safe-area-inset-bottom))] md:gap-8 md:px-8 md:pt-12 md:pb-8">
        <div className="grid gap-5 md:grid-cols-[repeat(auto-fit,minmax(200px,1fr))] md:gap-8">
          <div>
            <Link
              href={localePath(locale)}
              aria-label={shop.name}
              className="inline-flex min-h-11 items-center font-display text-2xl font-extrabold tracking-[-0.02em] text-white no-underline hover:text-white md:text-[28px]"
            >
              nafis<span className="text-on-dark-accent">.</span>
            </Link>
            <p className="mt-1 text-sm leading-5 text-on-dark-muted md:mt-1.5 md:max-w-[260px] md:leading-[21px]">
              {t('footer.tagline')}
            </p>
          </div>

          {/* Mobil: telefon va manzil logotipdan keyin */}
          {(phoneLink || shop.address) && (
            <div className="flex flex-col text-sm leading-5 md:hidden">
              {phoneLink}
              {shop.address && <span className="text-on-dark-muted">{shop.address}</span>}
            </div>
          )}

          {(categories.length > 0 || showPromotions) && (
            <nav aria-labelledby="footer-catalog" className="hidden flex-col gap-2.5 text-sm md:flex">
              <h2 id="footer-catalog" className={heading}>
                {t('common.catalog')}
              </h2>
              <ul className="flex flex-col gap-2.5">
                {categories.slice(0, FOOTER_CATEGORY_LIMIT).map((category) => (
                  <li key={category.slug}>
                    <Link href={localePath(locale, `/catalog/${category.slug}`)} className={link}>
                      {category.name}
                    </Link>
                  </li>
                ))}
                {showPromotions && (
                  <li>
                    <Link href={localePath(locale, '/promotions')} className={link}>
                      {t('common.promotions')}
                    </Link>
                  </li>
                )}
              </ul>
            </nav>
          )}

          {pages.length > 0 && (
            <nav aria-labelledby="footer-pages" className="flex flex-col gap-2.5 text-sm leading-5">
              <h2 id="footer-pages" className={cn(heading, 'sr-only md:not-sr-only')}>
                {t('menu.forBuyers')}
              </h2>
              <ul className="grid grid-cols-2 gap-x-4 md:flex md:flex-col md:gap-2.5">
                {pages.map((page) => (
                  <li key={page.slug}>
                    <Link href={localePath(locale, `/page/${page.slug}`)} className={link}>
                      {page.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          )}

          {/* Desktop: «Aloqa» ustuni */}
          {(phoneLink || shop.address || shop.workingHours || socialButtons) && (
            <div className="hidden flex-col gap-2.5 text-sm md:flex">
              <h2 className={heading}>{t('footer.contacts')}</h2>
              {phoneLink}
              {shop.address && <span className="text-on-dark-muted">{shop.address}</span>}
              {shop.workingHours && <span className="text-on-dark-muted">{shop.workingHours}</span>}
              {socialButtons && <div className="mt-1">{socialButtons}</div>}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-on-dark-line pt-4 md:pt-5">
          <div className="md:hidden">{socialButtons}</div>
          <span className="hidden text-[13px] text-on-dark-subtle md:inline">
            © {year} {shop.name}
          </span>
          <LanguageSwitcher variant="inline" />
        </div>
        <span className="text-xs text-on-dark-subtle md:hidden">
          © {year} {shop.name}
        </span>
      </div>
    </footer>
  );
}
