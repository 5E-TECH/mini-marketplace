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
    slugs: category.children.map((child) => child.slug),
  }));
  if (categories.length > links.length) {
    links.push({
      href: localePath(locale, '/catalog'),
      label: t('header.allCategories'),
      // Menyuga kirmagan kategoriyalar — «Barcha kategoriyalar» bo'limida
      slugs: categories
        .slice(HEADER_CATEGORY_LIMIT)
        .flatMap((category) => [category.slug, ...category.children.map((child) => child.slug)]),
    });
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
        Bitta qator har qanday enda (maket): sig'magan kategoriyalar «Yana» ga o'tadi (`HeaderNav`), qidiruv 200 px
        gacha qisqaradi. Oraliq (20 px — logotip atrofidagi bo'sh joy talabi 12 px dan katta) va qidiruvning eng kichik
        eni har qanday enda bir xil: 192 px li logotip bilan 1280 px da (konteyner shu enda to'xtaydi) seed'dagi 5
        kategoriya va «Aksiyalar» qatorga sig'adi — klassik aylantirish chizig'i (Windows, ~17 px) va savat soni
        nishoni bilan ham: 1263 px da ru zaxirasi 36 px, «2» (28 px) va «12» (32 px) sig'adi, «99+» (40 px) bilan
        bittasi «Ещё» ga o'tadi (QA a3-rv-R3: 32 px va 240 px da 3 tasi sig'ardi). Bo'sh joy qidiruvga qoladi
        (5 kategoriyada ~205–260 px), shuning uchun unda qisqa matn (`searchPlaceholderShort`). Qidiruvning
        boshlang'ich eni = eng kichik eni: kattaroq bo'lsa, qator to'lganda kategoriyalar ham qisqarib, «Yana»
        hisobidagidan kam sig'ardi.
      */}
      <div className="mx-auto hidden max-w-[1280px] items-center gap-x-5 px-8 py-3.5 md:flex">
        <Logo locale={locale} className="shrink-0" logoClassName="h-6" />
        {(links.length > 0 || promo) && (
          <HeaderNav
            label={t('header.categories')}
            links={links}
            promo={promo ? { href: localePath(locale, '/promotions'), label: t('common.promotions') } : null}
            more={{ href: localePath(locale, '/catalog'), label: t('header.more') }}
          />
        )}
        <SearchForm
          locale={locale}
          label={t('header.searchPlaceholderShort')}
          className="min-w-[200px] flex-[1_1_200px]"
        />
        <div className="flex shrink-0 items-center gap-2">
          <LanguageSwitcher variant="compact" />
          <CartLink variant="button" />
        </div>
      </div>
    </header>
  );
}
