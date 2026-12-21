import { CatalogProvider } from '@/components/catalog/CatalogContext';
import { ProductGrid } from '@/components/catalog/ProductGrid';
import { getT } from '@/i18n';
import { localePath, type Locale } from '@/i18n/config';
import { getProducts } from '@/lib/api/catalog';
import { loadCatalogSlice, type FetchProductList } from '@/lib/catalog/load';
import {
  CATALOG_PAGE_SIZE,
  DEFAULT_SORT,
  catalogApiQuery,
  pickCatalogQuery,
  type CatalogFilters,
} from '@/lib/catalog/params';
import { SectionHeader } from './SectionHeader';

const ID = 'home-all';
/** Katalogdagi standart tartib (ommabop, tugaganlar oxirida) — «Hammasini koʻrish» o'sha ro'yxatni ochadi */
const FILTERS: CatalogFilters = { sort: DEFAULT_SORT };

/**
 * «Barcha mahsulotlar» — bosh sahifa oxirida (admin bloklaridan keyin, afzalliklardan oldin) butun katalog,
 * cheksiz ro'yxat: birinchi 12 tasi serverda (JavaScript'siz ham ko'rinadi), qolganlari pastga surilganda o'zi
 * keladi (`ProductGrid`, katalogdagi bilan bir xil: «N tadan M tasi», `?page=` va «Orqaga» qaytganda o'sha joy).
 * Mahsulot yo'q yoki olinmasa — blok chiqmaydi.
 * `eager` — yuqorida boshqa mahsulotlar bloki yo'q: birinchi kartochkalar rasmi mobilda LCP, darhol yuklanadi.
 */
export async function AllProductsBlock({ locale, title, eager }: { locale: Locale; title: string; eager?: boolean }) {
  const query = catalogApiQuery(FILTERS);
  const fetchList: FetchProductList = (q) => getProducts(locale, pickCatalogQuery(q));
  const slice = await loadCatalogSlice(fetchList, query, 0, CATALOG_PAGE_SIZE).catch((error: unknown) => {
    console.error('[home] ALL_PRODUCTS:', error);
    return null;
  });
  if (!slice?.items.length) return null;
  const t = getT(locale);
  const path = localePath(locale);
  const renderedAt = Date.now();

  return (
    <section aria-labelledby={ID}>
      <SectionHeader
        id={ID}
        title={title}
        href={localePath(locale, '/catalog')}
        mobileLabel={t('home.all')}
        desktopLabel={t('menu.all')}
        className="px-4 md:px-0"
      />
      <div className="px-4 md:px-0">
        <CatalogProvider path={path} filters={FILTERS}>
          <ProductGrid
            key={`${path}@${renderedAt}`}
            query={query}
            path={path}
            filters={FILTERS}
            initialItems={slice.items}
            total={slice.total}
            initialPages={1}
            renderedAt={renderedAt}
            eager={Boolean(eager)}
          />
        </CatalogProvider>
      </div>
    </section>
  );
}
