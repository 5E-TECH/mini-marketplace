import { getT } from '@/i18n';
import { localePath, type Locale } from '@/i18n/config';
import { getMenuCategories, getProducts } from '@/lib/api/catalog';
import type { CategoryPage, MenuCategory } from '@/lib/api/types';
import { productCountLabel } from '@/lib/catalog/format';
import { loadCatalogSlice, type FetchProductList } from '@/lib/catalog/load';
import {
  CATALOG_PAGE_SIZE,
  catalogApiQuery,
  catalogSearch,
  parseCatalogParams,
  pickCatalogQuery,
  type CatalogFilters,
  type SearchParamsInput,
} from '@/lib/catalog/params';
import { ActiveFilterChips } from './ActiveFilterChips';
import { CatalogProvider } from './CatalogContext';
import { Breadcrumbs, TypeChipsRow, type Crumb } from './CatalogHeader';
import { CatalogEmpty, CatalogResults } from './CatalogResults';
import { FilterAside } from './FilterAside';
import { FilterSheet } from './FilterSheet';
import { ProductGrid } from './ProductGrid';
import { SortSelect } from './SortSelect';
import { typeOptionsForPrice, type CatalogTypeOption, type CatalogTypes } from './types';

const categoryPath = (locale: Locale, slug: string) => localePath(locale, `/catalog/${slug}`);

/** Bola kategoriyalar soni joriy filtrlar bo'yicha (API `facets`); olinmasa — null */
async function childFacets(locale: Locale, filters: CatalogFilters, parent: string) {
  try {
    const list = await getProducts(locale, { ...catalogApiQuery(filters, parent), page: 1, pageSize: 1 });
    return list.facets?.categories ?? null;
  } catch (error) {
    console.error('[catalog] Turlar soni olinmadi:', error);
    return null;
  }
}

type TypeItem = { slug: string; name: string; count?: number | null };

/**
 * Menyudagi ko'rinish qoidasi (BE-07 C): nashr etilgan mahsuloti yo'q bola kategoriya menyuda chiqmaydi — «Turi»
 * da ham chiqmaydi (bo'sh sahifaga olib bormaydi). Tanlangani (to'g'ridan-to'g'ri havola) baribir ko'rinadi.
 * Qolganlarining soni — joriy filtrlar bo'yicha (filtr bilan 0 bo'lsa ham chiqadi). `published` — mahsuloti bor
 * bolalar; null — noma'lum (menyu olinmadi): hammasi ko'rsatiladi.
 */
function menuVisible<T extends TypeItem>(items: T[], published: ReadonlySet<string> | null, selected: string | null) {
  return published === null ? items : items.filter((item) => published.has(item.slug) || item.slug === selected);
}

/**
 * «Turi» tanlovlari:
 * - butun katalog — asosiy kategoriyalar (menyudan, sonsiz);
 * - bolalari bor kategoriya — bolalari, son joriy filtrlar bo'yicha;
 * - bola kategoriya — qardoshlari (ota bo'yicha so'rov), o'zi tanlangan, «Hammasi» — ota;
 * - bolasiz asosiy kategoriya — tanlov yo'q.
 * Bo'sh (mahsuloti yo'q) bola kategoriyalar — menyudagidek ko'rsatilmaydi (`menuVisible`).
 */
function buildTypes(
  locale: Locale,
  category: CategoryPage | null,
  facets: { slug: string; name: string; count: number }[] | null | undefined,
  menu: MenuCategory[] | null,
): CatalogTypes {
  const option = (item: TypeItem): CatalogTypeOption => ({
    slug: item.slug,
    name: item.name,
    count: item.count ?? null,
    path: categoryPath(locale, item.slug),
  });
  if (!category) {
    return {
      all: { path: localePath(locale, '/catalog'), category: null },
      options: (menu ?? []).map((item) => option({ slug: item.slug, name: item.name })),
      selected: null,
    };
  }
  if (category.children.length) {
    // Bolalar soni (nashr etilganlar, filtrsiz) — kategoriya javobida, menyudagi son bilan bir xil
    const published = new Set(category.children.filter((child) => child.count > 0).map((child) => child.slug));
    return {
      all: { path: categoryPath(locale, category.slug), category: category.slug },
      options: menuVisible(facets ?? category.children, published, null).map(option),
      selected: null,
    };
  }
  if (category.parent) {
    // Menyudagi ota bo'limning bolalari — mahsuloti borlari (ota menyuda yo'q — hammasi bo'sh)
    const parent = category.parent.slug;
    const published =
      menu === null ? null : new Set(menu.find((item) => item.slug === parent)?.children.map((child) => child.slug));
    return {
      all: { path: categoryPath(locale, parent), category: parent },
      options: menuVisible(facets ?? [], published, category.slug).map(option),
      // Turlar olinmasa ham — shu kategoriya (filtr oynasi «Koʻrsatish» da ota bo'limga o'tib ketmaydi)
      selected: category.slug,
    };
  }
  return { all: { path: categoryPath(locale, category.slug), category: category.slug }, options: [], selected: null };
}

interface CatalogViewProps {
  locale: Locale;
  /** null — butun katalog (`/catalog`) */
  category: CategoryPage | null;
  searchParams: SearchParamsInput;
}

/**
 * Katalog sahifasi (FE-04): non ushoqlari, sarlavha va son, «Turi», filtrlar (mobil — oyna, desktop — chap
 * ustun), tanlangan filtr chiplari, saralash, mahsulotlar va «Yana yuklash». Filtrlar URL'dan o'qiladi.
 * Birinchi `page` × 12 mahsulot serverda chiziladi (tugaganlar — oxirida).
 */
export async function CatalogView({ locale, category, searchParams }: CatalogViewProps) {
  const t = getT(locale);
  const { filters, page } = parseCatalogParams(searchParams);
  const path = category ? categoryPath(locale, category.slug) : localePath(locale, '/catalog');
  const query = catalogApiQuery(filters, category?.slug);
  const fetchList: FetchProductList = (q) => getProducts(locale, pickCatalogQuery(q));

  // Bola kategoriya sahifasida turlar — qardoshlar: ota bo'yicha alohida so'rov (soni joriy filtrlar bilan)
  const isChild = Boolean(category?.parent && !category.children.length);
  const [slice, siblings, menu] = await Promise.all([
    loadCatalogSlice(fetchList, query, 0, page * CATALOG_PAGE_SIZE),
    isChild && category?.parent ? childFacets(locale, filters, category.parent.slug) : null,
    // Butun katalog — turlar menyudan; bola kategoriya — qardoshlarning ko'rinishi menyudagidek (sahifa
    // shablonidagi menyu bilan bitta so'rov: `cache`)
    category && !isChild
      ? null
      : getMenuCategories(locale).catch((error: unknown): null => {
          console.error('[catalog] Kategoriyalar olinmadi:', error);
          return null;
        }),
  ]);

  const built = buildTypes(locale, category, isChild ? siblings : slice.facets?.categories, menu);
  const types: CatalogTypes = { ...built, options: typeOptionsForPrice(built.options, filters) };
  const price = slice.facets?.price;
  const priceBounds = price && price.max > 0 ? { min: price.min, max: price.max } : null;
  const renderedAt = Date.now();
  const initialPages = Math.max(1, Math.min(page, Math.ceil(slice.total / CATALOG_PAGE_SIZE)));

  const crumbs: Crumb[] = [{ name: t('common.home'), href: localePath(locale) }];
  if (category) {
    category.breadcrumbs.forEach((item, index) =>
      crumbs.push(
        index === category.breadcrumbs.length - 1
          ? { name: item.name }
          : { name: item.name, href: categoryPath(locale, item.slug) },
      ),
    );
  } else {
    crumbs.push({ name: t('catalog.title') });
  }
  const title = category?.name ?? t('catalog.title');

  return (
    <CatalogProvider path={path} filters={filters}>
      <main className="mx-auto flex w-full max-w-[1280px] flex-1 flex-col pt-3.5 pb-12 md:px-8 md:pt-5 md:pb-16">
        <div className="px-4 md:px-0">
          <Breadcrumbs items={crumbs} label={t('catalog.breadcrumbs')} />
          <div className="mt-1 flex items-baseline justify-between gap-3.5 md:mt-1.5 md:justify-start">
            <h1 className="font-display text-[26px] leading-8 font-extrabold md:text-[34px] md:leading-[42px]">
              {title}
            </h1>
            {/* Filtr o'zgarganda yangi son ekran o'quvchiga aytiladi (ro'yxat qayta yaratiladi, bu joy qoladi) */}
            <span role="status" className="shrink-0 text-caption text-muted md:text-body">
              {productCountLabel(slice.total, locale, t)}
            </span>
          </div>
        </div>

        {/* Mobil: turlar qatori, «Filtr» va saralash, tanlangan filtrlar */}
        <div className="md:hidden">
          <TypeChipsRow types={types} filters={filters} t={t} className="mt-3.5" />
          <div className="mt-3.5 grid grid-cols-2 gap-3 px-4">
            <FilterSheet types={types} priceBounds={priceBounds} total={slice.total} />
            <SortSelect variant="button" />
          </div>
          <ActiveFilterChips withClear className="mt-3 px-4" />
        </div>

        <div className="mt-4 flex items-start gap-8 px-4 md:mt-6 md:px-0">
          <FilterAside types={types} priceBounds={priceBounds} className="hidden w-60 shrink-0 md:block" />

          <section aria-label={title} className="flex min-w-0 flex-1 flex-col gap-5">
            <div className="hidden flex-wrap items-center justify-between gap-3 md:flex">
              <ActiveFilterChips />
              <SortSelect variant="inline" className="ml-auto" />
            </div>
            <CatalogResults>
              {slice.total > 0 && slice.items.length > 0 ? (
                <ProductGrid
                  key={`${path}${catalogSearch(filters)}@${renderedAt}`}
                  query={query}
                  path={path}
                  filters={filters}
                  initialItems={slice.items}
                  total={slice.total}
                  initialPages={initialPages}
                  renderedAt={renderedAt}
                />
              ) : (
                <CatalogEmpty
                  fallback={
                    category
                      ? { href: localePath(locale, '/catalog'), label: t('catalog.toCatalog') }
                      : { href: localePath(locale), label: t('notFound.toHome') }
                  }
                />
              )}
            </CatalogResults>
          </section>
        </div>
      </main>
    </CatalogProvider>
  );
}
