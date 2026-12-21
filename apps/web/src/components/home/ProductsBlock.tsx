import { ProductCard } from '@/components/ui/ProductCard';
import { getT } from '@/i18n';
import { localePath, type Locale } from '@/i18n/config';
import { getProducts } from '@/lib/api/catalog';
import type { CatalogQuery } from '@/lib/api/types';
import { loadShowcase } from '@/lib/catalog/load';
import { catalogHref, type CatalogFilters } from '@/lib/catalog/params';
import { cn } from '@/lib/cn';
import { nextExpiry } from '@/lib/sale';
import { RefreshOnExpiry } from './RefreshOnExpiry';
import { SectionHeader } from './SectionHeader';
import { resolveEager, type EagerFlag } from './eager';

export type ProductsBlockType = 'NEW_PRODUCTS' | 'HIT_PRODUCTS';

/** Blokda shuncha kartochka */
const PRODUCT_LIMIT = 8;

/**
 * Blok so'rovi va «Barchasi» manzili: katalogda (FE-04) xuddi shu mahsulotlar — `/catalog?isNew=1&sort=new`,
 * `/catalog?isHit=1` (filtr chip bilan ko'rinadi, olib tashlansa — butun katalog).
 */
const BLOCKS = {
  NEW_PRODUCTS: {
    id: 'home-new',
    query: { isNew: true, sort: 'new' },
    all: { isNew: true, sort: 'new' },
  },
  HIT_PRODUCTS: {
    id: 'home-hit',
    query: { isHit: true, sort: 'popular' },
    all: { isHit: true, sort: 'popular' },
  },
} as const satisfies Record<
  ProductsBlockType,
  { id: string; query: CatalogQuery & { sort: string }; all: CatalogFilters }
>;

/** Mobil — 156 px kartochkalar qatori, desktop — 3–4 ustun (≤ 290 px) */
const SIZES = '(min-width: 1200px) 290px, (min-width: 900px) 33vw, 156px';
/** Mobil ekranda birinchi ko'rinadigan 2 ta. Ko'prog'i birinchi chizishni kechiktiradi (tarmoq bo'linadi) */
const EAGER_CARDS = 2;

/**
 * «Yangi mahsulotlar» / «Xit mahsulotlar» bloki: 8 ta kartochka — katalogdagi «Barchasi» ro'yxatining boshidagidek,
 * tugaganlar oxirida (mavjudlar yetarli bo'lsa — umuman chiqmaydi). Mobil — barmoq bilan suriladigan qator,
 * desktop — bitta qator (md — 3, lg — 4). Mahsulot yo'q yoki olinmasa — blok chiqmaydi.
 * `eager` — sahifadagi birinchi mahsulotlar bloki: birinchi kartochkalar rasmi mobilda LCP, darhol yuklanadi (funksiya —
 * yuqoridagi bloklar bo'sh-bo'shmasligi aniqlangach, `eagerChain`; so'rov baribir darhol ketadi).
 */
export async function ProductsBlock({
  locale,
  type,
  title,
  eager,
}: {
  locale: Locale;
  type: ProductsBlockType;
  title: string;
  eager?: EagerFlag;
}) {
  const { id, query, all } = BLOCKS[type];
  const items = await loadShowcase((q) => getProducts(locale, q), query, PRODUCT_LIMIT).catch((error: unknown) => {
    console.error(`[home] ${type}:`, error);
    return null;
  });
  if (!items?.length) return null;
  const first = await resolveEager(eager);
  const t = getT(locale);
  const now = Date.now();

  return (
    <section aria-labelledby={id}>
      <SectionHeader
        id={id}
        title={title}
        href={catalogHref(localePath(locale, '/catalog'), all)}
        mobileLabel={t('home.all')}
        desktopLabel={t('menu.all')}
        className="px-4 md:px-0"
      />
      {/* Oxiridagi ::after — so'nggi kartochkadan keyin 16 px (barcha brauzerlarda; padding-right surilishda yo'qolardi) */}
      <ul className="relative -my-1 flex snap-x snap-mandatory scroll-pl-4 gap-3 overflow-x-auto py-1 pl-4 scrollbar-none after:w-1 after:shrink-0 after:content-[''] md:my-0 md:grid md:grid-cols-3 md:gap-x-5 md:gap-y-7 md:overflow-visible md:p-0 md:after:content-none lg:grid-cols-4">
        {items.map((product, index) => (
          <li
            key={product.id}
            className={cn(
              'w-[156px] shrink-0 snap-start md:w-auto',
              // Desktopda bitta qator: md — 3 ta, lg — 4 ta
              index === 3 && 'md:max-lg:hidden',
              index >= 4 && 'md:hidden',
            )}
          >
            <ProductCard product={product} locale={locale} sizes={SIZES} priority={first && index < EAGER_CARDS} />
          </li>
        ))}
      </ul>
      <RefreshOnExpiry
        at={nextExpiry(
          items.map((product) => product.saleEndsAt),
          now,
        )}
        renderedAt={now}
      />
    </section>
  );
}
