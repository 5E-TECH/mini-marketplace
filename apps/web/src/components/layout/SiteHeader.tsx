import Link from 'next/link';
import { SearchIcon } from '@/components/icons';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { Logo } from '@/components/ui/Logo';
import { localePath, type Locale } from '@/i18n/config';
import type { Translate } from '@/i18n/translator';
import type { MenuCategory, ShopInfo } from '@/lib/api/types';
import { CartLink } from './CartLink';
import { HeaderNav, type HeaderNavLink } from './HeaderNav';
import { MobileMenu, type MenuPromo } from './MobileMenu';
import { SearchForm } from './SearchForm';

/**
 * Desktop sarlavhadagi kategoriyalar soni ko'pi bilan; qolgani «Barcha kategoriyalar» orqali. Ekranga sig'maganlari
 * «Yana» ichida (`HeaderNav`).
 */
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
 * Desktop: logotip (24 px), kategoriyalar (sig'maganlari «Yana» da), qidiruv maydoni, til va «Savat» tugmasi —
 * bitta qatorda (sarlavha 72 px, sakramaydi). Logotip telefonda 28 px.
 * Sahifa surilganda tepada qotib turadi.
 */
export function SiteHeader({ locale, t, categories, promo, pages, shop }: Props) {
  const links: HeaderNavLink[] = categories.slice(0, HEADER_CATEGORY_LIMIT).map((category) => ({
    href: localePath(locale, `/catalog/${category.slug}`),
    label: category.name,
  }));
  if (categories.length > links.length) {
    links.push({ href: localePath(locale, '/catalog'), label: t('header.allCategories') });
  }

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

      {/*
        Bitta qator har qanday enda (maket): sig'magan kategoriyalar «Yana» ga o'tadi (`HeaderNav`), qidiruv
        900–1199 px da 200 px gacha, kattaroq ekranda 240 px gacha qisqaradi.
      */}
      <div className="mx-auto hidden max-w-[1280px] items-center gap-x-6 px-8 py-3.5 md:flex lg:gap-x-8">
        <Logo locale={locale} className="shrink-0" logoClassName="h-6" />
        {(links.length > 0 || promo) && (
          <HeaderNav
            label={t('header.categories')}
            links={links}
            promo={promo ? { href: localePath(locale, '/promotions'), label: t('common.promotions') } : null}
            moreLabel={t('header.more')}
          />
        )}
        <SearchForm
          locale={locale}
          label={t('header.searchPlaceholder')}
          className="min-w-[200px] flex-[1_1_200px] lg:min-w-[240px] lg:flex-[1_1_240px]"
        />
        <div className="flex shrink-0 items-center gap-2">
          <LanguageSwitcher variant="compact" />
          <CartLink variant="button" />
        </div>
      </div>
    </header>
  );
}
