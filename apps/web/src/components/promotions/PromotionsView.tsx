import { CatalogProvider } from '@/components/catalog/CatalogContext';
import { Breadcrumbs } from '@/components/catalog/CatalogHeader';
import { CatalogEmpty, CatalogResults } from '@/components/catalog/CatalogResults';
import { ProductGrid } from '@/components/catalog/ProductGrid';
import { SortSelect } from '@/components/catalog/SortSelect';
import { RefreshOnExpiry } from '@/components/home/RefreshOnExpiry';
import { InfoIcon, PercentIcon } from '@/components/icons';
import { ButtonLink } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { getT } from '@/i18n';
import { localePath, type Locale } from '@/i18n/config';
import { getProducts, getPromotions } from '@/lib/api/catalog';
import { getSiteConfig } from '@/lib/api/site';
import { productCountLabel } from '@/lib/catalog/format';
import { loadCatalogSlice, type FetchProductList } from '@/lib/catalog/load';
import { CATALOG_PAGE_SIZE, catalogSearch, pickCatalogQuery, type SearchParamsInput } from '@/lib/catalog/params';
import { telegramUrl } from '@/lib/contacts';
import { promotionScheduled, promotionsSummary } from '@/lib/promotions/format';
import { livePromotions, parsePromotionsParams, PROMOTION_SORTS, promotionsApiQuery } from '@/lib/promotions/view';
import { nextExpiry } from '@/lib/sale';
import { PRODUCTS_ANCHOR, PromotionCards } from './PromotionCards';
import { PromotionChips } from './PromotionChips';
import { UpcomingPromotions } from './UpcomingPromotions';

/** Do'kon Telegram kanali («Tez orada» obunasi); sozlamalar olinmasa — obuna qatori chiqmaydi */
async function shopTelegram(locale: Locale): Promise<string | null> {
  try {
    return telegramUrl((await getSiteConfig(locale)).shop.telegram);
  } catch {
    return null;
  }
}

/**
 * Aksiyalar sahifasi (FE-06): faol aksiya kartalari (taymer bilan), aksiya bo'yicha filtr chiplari, saralash,
 * aksiyadagi mahsulotlar («Yana yuklash» — katalogdagi bilan bir xil) va «Tez orada».
 *
 * - Mahsulotlar — `onSale` (chegirma narxini faqat aksiya qo'yadi), aksiya tanlansa `promotion=<id>`. API har
 *   mahsulotni bitta — eng katta chegirmali — aksiyaga yozadi: ikki aksiyadagi mahsulot bir marta chiqadi (C).
 * - Son (TC1): sarlavhadagi, «Hammasi» chipidagi va ro'yxatdagi — faol aksiyalar yig'indisi.
 * - Aksiya tugasa yoki rejalashtirilgani boshlansa — sahifa serverdan yangilanadi (`RefreshOnExpiry`): tugagani
 *   yo'qoladi, narxlar oddiyga qaytadi (C); kartochkadagi chegirma o'z muddati bilan ham yangilanadi (ProductGrid).
 * - Havoladagi aksiya tugagan (`?promotion=<eski id>`) yoki hali boshlanmagan — xabar va hamma aksiyalar.
 */
export async function PromotionsView({ locale, searchParams }: { locale: Locale; searchParams: SearchParamsInput }) {
  const t = getT(locale);
  const path = localePath(locale, '/promotions');
  const [list, telegram] = await Promise.all([getPromotions(locale), shopTelegram(locale)]);
  const now = Date.now();
  const { active, upcoming, products } = livePromotions(list, now);
  const { filters, page, ended, scheduled } = parsePromotionsParams(searchParams, active, upcoming);
  const query = promotionsApiQuery(filters);
  const fetchList: FetchProductList = (q) => getProducts(locale, pickCatalogQuery(q));
  const slice = active.length ? await loadCatalogSlice(fetchList, query, 0, page * CATALOG_PAGE_SIZE) : null;
  const renderedAt = Date.now();
  const initialPages = slice ? Math.max(1, Math.min(page, Math.ceil(slice.total / CATALOG_PAGE_SIZE))) : 1;
  // Eng yaqin o'zgarish: faol aksiya tugashi yoki rejalashtirilgani boshlanishi. API ro'yxatidan (filtrlangan
  // emas): tugagan, lekin API hali «faol» qaytargan aksiya ham kiradi — +35 s dagi yangilanish (API qayta
  // hisoblagach mahsulotlari ro'yxatdan chiqadi, son yana yig'indiga teng) bekor bo'lmaydi
  const refreshAt = nextExpiry(
    [...list.active.map((item) => item.endsAt), ...list.upcoming.map((item) => item.startsAt)],
    now,
  );
  // Havoladagi aksiya faol emas — xabar (faol aksiya umuman yo'q bo'lsa — bo'sh holatning o'zi yetarli)
  const notice =
    active.length === 0
      ? null
      : scheduled
        ? promotionScheduled(scheduled.name, scheduled.startsAt, t, now)
        : ended
          ? t('promotions.ended')
          : null;

  return (
    <CatalogProvider path={path} filters={filters}>
      <main className="mx-auto flex w-full max-w-[1280px] flex-1 flex-col pt-3.5 pb-12 md:px-8 md:pt-5 md:pb-16">
        <div className="px-4 md:px-0">
          <Breadcrumbs
            items={[{ name: t('common.home'), href: localePath(locale) }, { name: t('promotions.title') }]}
            label={t('promotions.breadcrumbs')}
          />
          <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-3.5 gap-y-0.5 md:mt-1.5 md:justify-start">
            <h1 className="font-display text-[26px] leading-8 font-extrabold md:text-[34px] md:leading-[42px]">
              {t('promotions.title')}
            </h1>
            {active.length > 0 && (
              <span className="text-caption text-muted md:text-[15px]">
                {promotionsSummary(active.length, products, locale, t)}
              </span>
            )}
          </div>
          {notice && (
            <p className="mt-3 flex gap-2.5 rounded-field bg-surface px-3.5 py-3 text-sm leading-5 text-ink-2 md:max-w-xl">
              <InfoIcon size={20} className="shrink-0 text-info" />
              {notice}
            </p>
          )}
        </div>

        {active.length > 0 && slice ? (
          <>
            <PromotionCards promotions={active} locale={locale} path={path} filters={filters} now={renderedAt} />

            <section
              id={PRODUCTS_ANCHOR}
              aria-labelledby="promo-products-title"
              className="mt-6 flex scroll-mt-[72px] flex-col gap-4 md:mt-10 md:scroll-mt-24 md:gap-5"
            >
              <h2 id="promo-products-title" className="sr-only">
                {t('promotions.products')}
              </h2>
              <div className="flex flex-col gap-3.5 md:flex-row md:items-center md:justify-between md:gap-3">
                <PromotionChips
                  promotions={active}
                  total={products}
                  path={path}
                  filters={filters}
                  t={t}
                  className="min-w-0 md:flex-1"
                />
                <div className="flex items-center justify-between gap-3 px-4 md:px-0">
                  {/* Filtr yoki saralash o'zgarganda yangi son ekran o'quvchiga aytiladi */}
                  <span role="status" className="text-caption text-muted md:sr-only">
                    {productCountLabel(slice.total, locale, t)}
                  </span>
                  {/* Yonida filtr tugmasi yo'q — nom bir qatorda sig'adi (katalogdagi yarim kenglik emas) */}
                  <SortSelect variant="button" options={PROMOTION_SORTS} className="min-w-[148px] shrink-0 md:hidden" />
                  <SortSelect variant="inline" options={PROMOTION_SORTS} className="hidden md:flex" />
                </div>
              </div>
              <CatalogResults className="px-4 md:px-0">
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
                  <CatalogEmpty fallback={{ href: localePath(locale, '/catalog'), label: t('catalog.toCatalog') }} />
                )}
              </CatalogResults>
              <p className="px-4 text-center text-[13px] leading-5 text-muted md:px-0">{t('promotions.note')}</p>
            </section>
          </>
        ) : (
          // C: faol aksiya yo'q — bo'sh holat va katalogga havola
          <EmptyState
            icon={<PercentIcon size={44} strokeWidth={1.5} />}
            title={t('promotions.emptyTitle')}
            text={t('promotions.emptyText')}
            className="py-10 md:py-16"
            actions={
              <ButtonLink href={localePath(locale, '/catalog')} size="lg">
                {t('catalog.toCatalog')}
              </ButtonLink>
            }
          />
        )}

        <UpcomingPromotions promotions={upcoming} telegram={telegram} t={t} now={renderedAt} />
        <RefreshOnExpiry at={refreshAt} renderedAt={renderedAt} />
      </main>
    </CatalogProvider>
  );
}
