import { inlineWhenReady } from '@/components/ui/InlineWhenReady';
import { getT } from '@/i18n';
import type { Locale } from '@/i18n/config';
import { getSiteHome } from '@/lib/api/site';
import type { HomeBlock, HomeBlockType, SiteHome } from '@/lib/api/types';
import { Advantages } from './Advantages';
import { AllProductsBlock } from './AllProductsBlock';
import { BannerSlider } from './BannerSlider';
import { CategoriesBlock } from './CategoriesBlock';
import { eagerChain } from './eager';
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

/** Har bir blok bir marta (API ham takrorlamaydi — bu faqat ehtiyot uchun) */
function uniqueBlocks(blocks: readonly HomeBlock[]): HomeBlock[] {
  const seen = new Set<string>();
  return blocks.filter((block) => !seen.has(block.type) && Boolean(seen.add(block.type)));
}

/**
 * Bosh sahifa bloklari admin tartibida (`/site/home`), keyin «Barcha mahsulotlar» (butun katalog, pastga surilganda
 * davomi o'zi keladi), oxirida afzalliklar.
 * Har bir ma'lumot oladigan blok o'z chegarasida (`inlineWhenReady`, muddat so'rov uchun bitta): birinchi ochilishda
 * tayyor bloklar HTML ning o'zida (JavaScript'siz ham — FE-01 TC2), sekin blok o'rnida skeleton — boshqalarini
 * kutdirmaydi (FE-03 C); sayt ichidan o'tilganda ham shunday.
 * Blok olinmasa yoki bo'sh bo'lsa — o'zi chiqmaydi; noma'lum blok turi o'tkazib yuboriladi.
 * `/site/home` olinmasa — standart tartib, bannerlarsiz (sahifa baribir ochiladi).
 * `page` — «Barcha mahsulotlar» da URL'dagi `?page=` (yangilanganda ro'yxat o'sha uzunlikda).
 */
export async function HomeContent({ locale, page = 1 }: { locale: Locale; page?: number }) {
  const t = getT(locale);
  const home = await getSiteHome(locale).catch((error: unknown): SiteHome | null => {
    console.error('[home] /site/home olinmadi — standart tartib:', error);
    return null;
  });
  const blocks = uniqueBlocks(home?.blocks ?? DEFAULT_HOME_BLOCKS.map((type) => ({ type, title: null })));
  const banners = home?.banners ?? [];
  // Kartochkasi chiqqan birinchi mahsulotlar bloki (oxirida «Barcha mahsulotlar»): uning birinchi qator rasmlari
  // mobilda banner rasmidan katta — LCP, darhol yuklanadi
  const productBlock = eagerChain();

  // Bloklar bir vaqtda boshlanadi (komponentni chaqirish — so'rovlari shu zahoti ketadi)
  const sectionsReady = Promise.all(
    blocks.map(async ({ type, title }) => {
      switch (type) {
        case 'BANNERS':
          return banners.length ? <BannerSlider key={type} banners={banners} /> : null;
        case 'PROMOTIONS':
          return inlineWhenReady({
            key: type,
            content: productBlock((eager) => PromotionsBlock({ locale, title: title || t('home.promotions'), eager })),
            fallback: <ProductsSkeleton variant="grid" />,
          });
        case 'CATEGORIES':
          return inlineWhenReady({
            key: type,
            content: CategoriesBlock({ locale, title: title || t('home.categories') }),
            fallback: <CategoriesSkeleton />,
          });
        case 'NEW_PRODUCTS':
        case 'HIT_PRODUCTS':
          return inlineWhenReady({
            key: type,
            content: productBlock((eager) =>
              ProductsBlock({
                locale,
                type,
                title: title || t(type === 'NEW_PRODUCTS' ? 'home.newProducts' : 'home.hitProducts'),
                eager,
              }),
            ),
            fallback: <ProductsSkeleton variant="rail" />,
          });
        default:
          return null;
      }
    }),
  );
  const [sections, all] = await Promise.all([
    sectionsReady,
    inlineWhenReady({
      key: 'ALL_PRODUCTS',
      content: productBlock((eager) => AllProductsBlock({ locale, title: t('home.allProducts'), page, eager })),
      fallback: <ProductsSkeleton variant="grid" />,
    }),
  ]);

  return (
    <>
      {sections}
      {all}
      <Advantages t={t} />
    </>
  );
}
