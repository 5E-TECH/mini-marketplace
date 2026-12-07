import { Suspense } from 'react';
import { getT } from '@/i18n';
import type { Locale } from '@/i18n/config';
import { getSiteHome } from '@/lib/api/site';
import type { HomeBlock, HomeBlockType, SiteHome } from '@/lib/api/types';
import { Advantages } from './Advantages';
import { BannerSlider } from './BannerSlider';
import { CategoriesBlock } from './CategoriesBlock';
import { CategoriesSkeleton, ProductsSkeleton } from './HomeSkeleton';
import { ProductsBlock } from './ProductsBlock';
import { PromotionsBlock } from './PromotionsBlock';

/** `/site/home` olinmasa — standart tartib (seed va admin panelidagi boshlang'ich tartib) */
export const DEFAULT_HOME_BLOCKS: readonly HomeBlockType[] = [
  'BANNERS',
  'PROMOTIONS',
  'CATEGORIES',
  'NEW_PRODUCTS',
  'HIT_PRODUCTS',
];

/** Mahsulot kartochkalari bor bloklar */
const PRODUCT_BLOCKS: ReadonlySet<HomeBlockType> = new Set(['PROMOTIONS', 'NEW_PRODUCTS', 'HIT_PRODUCTS']);

/** Har bir blok bir marta (API ham takrorlamaydi — bu faqat ehtiyot uchun) */
function uniqueBlocks(blocks: readonly HomeBlock[]): HomeBlock[] {
  const seen = new Set<string>();
  return blocks.filter((block) => !seen.has(block.type) && Boolean(seen.add(block.type)));
}

/**
 * Bosh sahifa bloklari admin tartibida (`/site/home`), oxirida afzalliklar.
 * Har bir ma'lumot oladigan blok o'z `Suspense`ida: sekin blok boshqalarini kutdirmaydi, o'rnida skeleton turadi.
 * Blok olinmasa yoki bo'sh bo'lsa — o'zi chiqmaydi; noma'lum blok turi o'tkazib yuboriladi.
 * `/site/home` olinmasa — standart tartib, bannerlarsiz (sahifa baribir ochiladi).
 */
export async function HomeContent({ locale }: { locale: Locale }) {
  const t = getT(locale);
  const home = await getSiteHome(locale).catch((error: unknown): SiteHome | null => {
    console.error('[home] /site/home olinmadi — standart tartib:', error);
    return null;
  });
  const blocks = uniqueBlocks(home?.blocks ?? DEFAULT_HOME_BLOCKS.map((type) => ({ type, title: null })));
  const banners = home?.banners ?? [];
  // Birinchi mahsulotlar bloki (admin tartibida): uning birinchi qator rasmlari mobilda banner rasmidan katta — LCP
  const eagerType = blocks.find((block) => PRODUCT_BLOCKS.has(block.type))?.type;

  return (
    <>
      {blocks.map(({ type, title }) => {
        switch (type) {
          case 'BANNERS':
            return banners.length ? <BannerSlider key={type} banners={banners} /> : null;
          case 'PROMOTIONS':
            return (
              <Suspense key={type} fallback={<ProductsSkeleton variant="grid" />}>
                <PromotionsBlock locale={locale} title={title || t('home.promotions')} eager={type === eagerType} />
              </Suspense>
            );
          case 'CATEGORIES':
            return (
              <Suspense key={type} fallback={<CategoriesSkeleton />}>
                <CategoriesBlock locale={locale} title={title || t('home.categories')} />
              </Suspense>
            );
          case 'NEW_PRODUCTS':
            return (
              <Suspense key={type} fallback={<ProductsSkeleton variant="rail" />}>
                <ProductsBlock
                  locale={locale}
                  type={type}
                  title={title || t('home.newProducts')}
                  eager={type === eagerType}
                />
              </Suspense>
            );
          case 'HIT_PRODUCTS':
            return (
              <Suspense key={type} fallback={<ProductsSkeleton variant="rail" />}>
                <ProductsBlock
                  locale={locale}
                  type={type}
                  title={title || t('home.hitProducts')}
                  eager={type === eagerType}
                />
              </Suspense>
            );
          default:
            return null;
        }
      })}
      <Advantages t={t} />
    </>
  );
}
