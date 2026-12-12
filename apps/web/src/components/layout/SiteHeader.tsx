import Link from 'next/link';
import { SearchIcon } from '@/components/icons';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { Logo } from '@/components/ui/Logo';
import { localePath, type Locale } from '@/i18n/config';
import type { Translate } from '@/i18n/translator';
import type { MenuCategory, ShopInfo } from '@/lib/api/types';
import { CartLink } from './CartLink';
import { MobileMenu, type MenuPromo } from './MobileMenu';
import { SearchForm } from './SearchForm';

/** Desktop sarlavhada ko'rinadigan kategoriyalar soni; qolgani «Barcha kategoriyalar» orqali */
export const HEADER_CATEGORY_LIMIT = 6;

interface Props {
  locale: Locale;
  t: Translate;
  categories: MenuCategory[];
  promo: MenuPromo | null;
  pages: { slug: string; title: string }[];
  shop: ShopInfo;
}

/**
 * Sayt sarlavhasi. Mobil (< 900 px): menyu, logotip, qidiruv va savat ikonkalari.
 * Desktop: logotip, kategoriyalar, qidiruv maydoni, til va «Savat» tugmasi. Logotip telefonda 28 px, desktopda 24 px:
 * 1280–1440 px da 5 ta kategoriya va aksiyalar bilan qator bitta qolishi uchun (sarlavha 72 px, sakramaydi).
 * 1280 px dan tor oynada qidiruv maydonining boshlang'ich eni 140 px (keyin bo'sh joyga cho'ziladi): ~1185 px gacha
 * qator bitta qoladi — 200 px bilan 1185–1240 px oralig'ida sarlavha ikki qatorga (133 px) o'tardi.
 * Sahifa surilganda tepada qotib turadi.
 */
export function SiteHeader({ locale, t, categories, promo, pages, shop }: Props) {
  const top = categories.slice(0, HEADER_CATEGORY_LIMIT);
  const navLink = 'inline-flex min-h-11 items-center text-ink no-underline hover:text-brand';

  return (
    <header className="sticky top-0 z-30 border-b border-line-soft bg-white pt-[env(safe-area-inset-top)]">
      <div className="flex h-14 items-center gap-1 px-2 md:hidden">
        <MobileMenu categories={categories} promo={promo} pages={pages} shop={shop} />
        <Logo locale={locale} className="min-w-0 flex-1 px-1" />
        <Link
          href={localePath(locale, '/search')}
          aria-label={t('common.search')}
          className="flex size-11 shrink-0 items-center justify-center rounded-btn-sm text-ink hover:bg-surface hover:text-ink"
        >
          <SearchIcon size={22} strokeWidth={1.8} />
        </Link>
        <CartLink variant="icon" />
      </div>

      <div className="mx-auto hidden max-w-[1280px] flex-wrap items-center gap-x-6 gap-y-4 px-8 py-3.5 md:flex">
        <Logo locale={locale} logoClassName="h-6" />
        {(top.length > 0 || promo) && (
          <nav aria-label={t('header.categories')} className="flex flex-wrap gap-x-[22px] text-[15px] font-medium">
            {top.map((category) => (
              <Link key={category.slug} href={localePath(locale, `/catalog/${category.slug}`)} className={navLink}>
                {category.name}
              </Link>
            ))}
            {categories.length > top.length && (
              <Link href={localePath(locale, '/catalog')} className={navLink}>
                {t('header.allCategories')}
              </Link>
            )}
            {promo && (
              <Link
                href={localePath(locale, '/promotions')}
                className="inline-flex min-h-11 items-center font-semibold text-sale no-underline hover:text-sale-ink"
              >
                {t('common.promotions')}
              </Link>
            )}
          </nav>
        )}
        <SearchForm
          locale={locale}
          label={t('header.searchPlaceholder')}
          className="flex-[1_1_140px] xl:flex-[1_1_200px]"
        />
        <div className="flex items-center gap-2">
          <LanguageSwitcher variant="compact" />
          <CartLink variant="button" />
        </div>
      </div>
    </header>
  );
}
