import Link from 'next/link';
import { CatalogProvider } from '@/components/catalog/CatalogContext';
import { CatalogResults } from '@/components/catalog/CatalogResults';
import { SearchIcon } from '@/components/icons';
import { ButtonLink } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { getT } from '@/i18n';
import { localePath, type Locale } from '@/i18n/config';
import type { Translate } from '@/i18n/translator';
import { getMenuCategories, getPromotions } from '@/lib/api/catalog';
import { ApiError } from '@/lib/api/client';
import { getSiteConfig } from '@/lib/api/site';
import type { MenuCategory, PromotionsList } from '@/lib/api/types';
import { productCountLabel } from '@/lib/catalog/format';
import { DEFAULT_SORT } from '@/lib/catalog/params';
import { cn } from '@/lib/cn';
import { pluralForm } from '@/lib/format';
import { getPopularQueries, loadSearchRange, searchFetcher, type SearchResults } from '@/lib/search/api';
import { SEARCH_PAGE_SIZE, searchApiQuery, searchHref, searchPath, type SearchState } from '@/lib/search/params';
import { SearchGrid } from './SearchGrid';
import { SearchHelp } from './SearchHelp';
import { SearchSort } from './SearchSort';
import { SearchTabs, type SearchTab } from './SearchTabs';
import { SearchTracker } from './SearchTracker';
import { SLOT, withSlot } from './slot';

/** Tablarda ko'pi bilan shuncha kategoriya (natijalar ko'p kategoriyada bo'lsa — eng ko'plari) */
const MAX_CATEGORY_TABS = 8;
/** «Ommabop kategoriyalar» chiplari */
const POPULAR_CATEGORIES = 5;

interface ChipItem {
  label: string;
  href: string;
  sale?: boolean;
}

/** Bo'sh holatdagi havola chiplari (SiteStates «Hech narsa topilmadi») */
function ChipLinks({ title, items }: { title: string; items: ChipItem[] }) {
  if (!items.length) return null;
  return (
    <div className="mt-2.5 flex flex-col gap-2.5">
      <h2 className="text-sm font-bold">{title}</h2>
      <ul className="flex flex-wrap gap-2">
        {items.map((item) => (
          <li key={item.href} className="flex min-w-0">
            <Link
              href={item.href}
              className={cn(
                // 36 px chip: 1 px chegarasi `--hit-border` da — bosish maydoni 44 px
                'hit-area flex h-9 min-w-0 items-center rounded-full border [--hit-border:1px] px-3.5 text-sm no-underline',
                item.sale
                  ? 'border-sale-soft bg-sale-soft font-semibold text-sale-ink hover:text-sale-ink'
                  : 'border-field text-ink hover:border-ink hover:text-ink',
              )}
            >
              <span className="truncate">{item.label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** «Ommabop kategoriyalar»: asosiy kategoriyalar mahsulot soni bo'yicha, faol aksiya bo'lsa — «Aksiyalar» */
async function popularCategoryChips(locale: Locale, t: Translate): Promise<ChipItem[]> {
  const [menu, promotions] = await Promise.all([
    getMenuCategories(locale).catch((error: unknown): MenuCategory[] => {
      console.error('[search] Kategoriyalar olinmadi:', error);
      return [];
    }),
    getPromotions(locale).catch((): PromotionsList | null => null),
  ]);
  const chips: ChipItem[] = [...menu]
    .filter((category) => category.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, POPULAR_CATEGORIES)
    .map((category) => ({ label: category.name, href: localePath(locale, `/catalog/${category.slug}`) }));
  if (promotions?.active.length) {
    chips.push({ label: t('common.promotions'), href: localePath(locale, '/promotions'), sale: true });
  }
  return chips;
}

const queryChips = (locale: Locale, queries: readonly string[] | null | undefined): ChipItem[] =>
  (queries ?? []).map((query) => ({ label: query, href: searchHref(locale, { q: query }) }));

/** Qidiruv sahifasi sarlavhasi (Mobile — 26 px, Desktop — 34 px) */
const titleClass = 'font-display text-[22px] leading-7 font-extrabold break-words md:text-[34px] md:leading-[42px]';

/**
 * Bo'sh qidiruv (`/search`, sarlavhadagi ikonka): «Nima qidiryapsiz?», ko'p qidiriladigan so'rovlar, ommabop
 * kategoriyalar. API ga qidiruv yuborilmaydi (C).
 */
export async function SearchStart({ locale }: { locale: Locale }) {
  const t = getT(locale);
  const [queries, categories, config] = await Promise.all([
    getPopularQueries(locale),
    popularCategoryChips(locale, t),
    getSiteConfig(locale),
  ]);
  return (
    <>
      <section className="flex flex-col gap-1 px-4 md:px-0">
        <h1 className={titleClass}>{t('search.startTitle')}</h1>
        <p className="text-sm leading-[21px] text-muted md:text-body">{t('search.skuHint')}</p>
        <ChipLinks title={t('search.popularQueries')} items={queryChips(locale, queries)} />
        <ChipLinks title={t('search.popularCategories')} items={categories} />
      </section>
      <SearchHelp t={t} shop={config.shop} className="mx-4 mt-8 md:mx-0" />
    </>
  );
}

/** Hech narsa topilmadi (TC5): maslahatlar, ommabop kategoriyalar, mashhur so'rovlar, Telegram */
async function NothingFound({ locale, query, popular }: { locale: Locale; query: string; popular: string[] | null }) {
  const t = getT(locale);
  const [categories, config] = await Promise.all([popularCategoryChips(locale, t), getSiteConfig(locale)]);
  return (
    <>
      <section className="flex flex-col gap-2.5 px-4 md:max-w-[760px] md:px-0">
        <h1 className="font-display text-xl leading-[26px] font-extrabold break-words md:text-[28px] md:leading-9">
          {withSlot(t('search.emptyTitle', { query: SLOT }), query)}
        </h1>
        <ul className="flex list-disc flex-col gap-1 pl-[18px] text-sm leading-[21px] text-ink-2 md:text-[15px] md:leading-[22px]">
          <li>{t('search.emptyTips.spelling')}</li>
          <li>{t('search.emptyTips.sku')}</li>
          <li>{t('search.emptyTips.language')}</li>
        </ul>
        <ChipLinks title={t('search.popularCategories')} items={categories} />
        <ChipLinks title={t('search.popularQueries')} items={queryChips(locale, popular)} />
      </section>
      <SearchHelp t={t} shop={config.shop} className="mx-4 mt-8 md:mx-0" />
    </>
  );
}

function buildTabs(locale: Locale, t: Translate, state: SearchState, facets: SearchResults['facets']): SearchTab[] {
  const base = { q: state.q, sort: state.sort };
  const all = facets.categories.reduce((sum, category) => sum + category.count, 0);
  const tabs: SearchTab[] = [
    {
      key: 'all',
      label: t('search.all'),
      count: all,
      href: searchHref(locale, base),
      current: !state.category && !state.onSale,
    },
  ];
  const categories = facets.categories.slice(0, MAX_CATEGORY_TABS);
  // Tanlangan kategoriya ro'yxatning oxirida bo'lsa ham ko'rinadi
  const selected = facets.categories.find((category) => category.slug === state.category);
  if (selected && !categories.includes(selected)) categories.push(selected);
  for (const category of categories) {
    tabs.push({
      key: `category:${category.slug}`,
      label: category.name,
      count: category.count,
      href: searchHref(locale, { ...base, category: category.slug }),
      current: state.category === category.slug,
    });
  }
  if (facets.onSale > 0) {
    tabs.push({
      key: 'onSale',
      label: t('search.onSale'),
      count: facets.onSale,
      href: searchHref(locale, { ...base, onSale: true }),
      current: !state.category && Boolean(state.onSale),
      sale: true,
    });
  }
  return tabs;
}

/**
 * Birinchi `page` × 12 natija. Kategoriya o'chirilgan yoki yashirilgan bo'lsa (eski havola, API 404) — shu so'rov
 * kategoriyasiz: sahifa ochiladi, «Hammasi» tanlangan («Yana yuklash» URL'ni ham to'g'rilaydi).
 */
async function loadResults(locale: Locale, state: SearchState, page: number) {
  const load = (current: SearchState) =>
    loadSearchRange(searchFetcher(locale, searchApiQuery(current)), 0, page * SEARCH_PAGE_SIZE);
  try {
    return { state, range: await load(state) };
  } catch (error) {
    if (!(error instanceof ApiError && error.isNotFound && state.category)) throw error;
    const { category: _missing, ...rest } = state;
    return { state: rest, range: await load(rest) };
  }
}

/**
 * Natijalar (TC3): «futbolka bo'yicha N ta natija», tablar (kategoriyalar, aksiyadagilar), saralash, kartochkalar va
 * «Yana yuklash», oxirida Telegram kartasi. Hammasi URL'da (TC7). Birinchi `page` × 12 natija serverda chiziladi.
 * Hech narsa topilmasa — maslahatlar va yordam yo'li (TC5). Brauzerda ochilganda so'rov sanaladi (`/track/search`).
 */
export async function SearchResultsView({
  locale,
  state: requested,
  page,
}: {
  locale: Locale;
  state: SearchState;
  page: number;
}) {
  const t = getT(locale);
  const { state, range } = await loadResults(locale, requested, page);
  const { first, items } = range;
  const total = first.total;
  const facets = first.facets;
  const unfiltered = facets.categories.reduce((sum, category) => sum + category.count, 0);

  if (unfiltered === 0 && total === 0) {
    return (
      <>
        <SearchTracker query={state.q} />
        <NothingFound locale={locale} query={state.q} popular={first.popularQueries} />
      </>
    );
  }

  const config = await getSiteConfig(locale);
  const renderedAt = Date.now();
  const initialPages = Math.max(1, Math.min(page, Math.ceil(total / SEARCH_PAGE_SIZE)));
  const boldQuery = <span className="font-bold text-ink">{state.q}</span>;

  return (
    <CatalogProvider path={searchPath(locale)} filters={{ sort: DEFAULT_SORT }}>
      <SearchTracker query={state.q} />
      {/* Mobilda kamida 54 px (2 qatorli sarlavha): qisqa so'rovda ham skeleton bilan bir xil — ro'yxat sakramaydi */}
      <div className="flex min-h-[54px] items-start justify-between gap-3 px-4 md:mt-1.5 md:min-h-0 md:items-baseline md:justify-start md:gap-3.5 md:px-0">
        <h1 className="min-w-0 pt-2.5 text-[15px] leading-[22px] font-medium break-words text-muted md:pt-0 md:font-display md:text-[34px] md:leading-[42px] md:font-extrabold md:text-ink">
          <span className="md:hidden">
            {withSlot(t(`search.resultsCount.${pluralForm(locale, total)}`, { query: SLOT, count: total }), boldQuery)}
          </span>
          <span className="hidden md:inline">{withSlot(t('search.resultsTitle', { query: SLOT }), state.q)}</span>
        </h1>
        {/* Telefonda ko'rinmaydi, lekin ekran o'quvchida qoladi: tab/saralashdan keyingi yangi son aytiladi */}
        <span role="status" className="sr-only shrink-0 text-body text-muted md:not-sr-only md:inline">
          {productCountLabel(total, locale, t)}
        </span>
        <SearchSort state={state} variant="compact" className="md:hidden" />
      </div>
      {first.fuzzy && <p className="mt-1.5 px-4 text-sm leading-5 text-muted md:mt-2 md:px-0">{t('search.fuzzy')}</p>}

      <div className="mt-3 md:mt-6 md:flex md:items-center md:justify-between md:gap-3">
        <SearchTabs tabs={buildTabs(locale, t, state, facets)} className="md:min-w-0 md:flex-1" />
        <SearchSort state={state} variant="inline" className="hidden shrink-0 md:ml-auto md:flex" />
      </div>

      <CatalogResults className="mt-4 px-4 md:mt-6 md:px-0">
        {total > 0 && items.length > 0 ? (
          <SearchGrid
            key={`${searchHref(locale, state)}@${renderedAt}`}
            state={state}
            initialItems={items}
            total={total}
            initialPages={initialPages}
            renderedAt={renderedAt}
          />
        ) : (
          <EmptyState
            icon={<SearchIcon size={44} strokeWidth={1.5} />}
            title={t('search.emptyFilteredTitle')}
            text={t('search.emptyFilteredText')}
            className="py-10 md:py-16"
            actions={
              <ButtonLink href={searchHref(locale, { q: state.q, sort: state.sort })} size="lg">
                {t('search.showAll')}
              </ButtonLink>
            }
          />
        )}
      </CatalogResults>
      <SearchHelp t={t} shop={config.shop} className="mx-4 mt-8 md:mx-0 md:mt-10" />
    </CatalogProvider>
  );
}
