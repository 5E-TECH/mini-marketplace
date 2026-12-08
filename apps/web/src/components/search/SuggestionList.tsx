'use client';

import Link from 'next/link';
import type { CSSProperties, ReactNode } from 'react';
import { CategoryIcon, ChevronRightIcon, ImageIcon, SearchIcon } from '@/components/icons';
import { Price } from '@/components/ui/Price';
import { localePath, type Locale } from '@/i18n/config';
import type { Translate } from '@/i18n/translator';
import { cn } from '@/lib/cn';
import { productCountLabel } from '@/lib/catalog/format';
import { formatNumber } from '@/lib/format';
import { isSaleActive } from '@/lib/sale';
import type { SearchSuggestions } from '@/lib/search/api';
import { searchHref } from '@/lib/search/params';
import { Highlight } from './Highlight';
import { SLOT, withSlot } from './slot';

export type SuggestOption =
  | { kind: 'query'; id: string; href: string; query: string }
  | { kind: 'category'; id: string; href: string }
  | { kind: 'product'; id: string; href: string }
  | { kind: 'all'; id: string; href: string; query: string };

/** Klaviatura bilan yuriladigan tartib: so'rovlar, kategoriyalar, mahsulotlar, «Barcha natijalar» */
export function suggestOptions(
  data: SearchSuggestions,
  locale: Locale,
  listId: string,
  typed: string,
): SuggestOption[] {
  const options: SuggestOption[] = [];
  data.queries.forEach((query, index) =>
    options.push({ kind: 'query', id: `${listId}-q${index}`, href: searchHref(locale, { q: query }), query }),
  );
  data.categories.forEach((category, index) =>
    options.push({
      kind: 'category',
      id: `${listId}-c${index}`,
      href: localePath(locale, `/catalog/${category.slug}`),
    }),
  );
  data.products.forEach((product, index) =>
    options.push({ kind: 'product', id: `${listId}-p${index}`, href: localePath(locale, `/product/${product.slug}`) }),
  );
  if (data.total > 0 && typed) {
    options.push({ kind: 'all', id: `${listId}-all`, href: searchHref(locale, { q: typed }), query: typed });
  }
  return options;
}

interface Props {
  listId: string;
  data: SearchSuggestions;
  options: SuggestOption[];
  /** Klaviatura bilan tanlangan (aria-activedescendant) */
  activeId: string | null;
  /** Oldingi matnning javobi (yangisi kutilmoqda): ro'yxat xira, «Barcha natijalar» sonsiz */
  stale?: boolean;
  locale: Locale;
  t: Translate;
  onPick: (option: SuggestOption) => void;
  style?: CSSProperties;
}

const groupLabel = 'px-4 pt-1.5 pb-1 text-xs font-semibold tracking-[0.06em] text-muted uppercase';
const optionBase =
  'flex w-full items-center gap-3 px-4 text-left text-[15px] text-ink no-underline hover:bg-surface hover:text-ink aria-selected:bg-surface';
const divider = (key: string) => <div key={key} aria-hidden="true" className="mx-4 my-2 h-px bg-line-soft" />;

/**
 * Takliflar oynasi (DesktopSearch): so'rovlar, kategoriyalar («Kiyim › Futbolkalar», soni), mahsulotlar (rasm, nom,
 * artikul, narx), «Barcha natijalar (N)» va artikul haqida eslatma. Mos qism qalin.
 *
 * ARIA combobox: maydonda fokus qoladi, variantlar `role="option"` (havola — o'rta tugma/yangi oyna ham ishlaydi),
 * tanlangani `aria-activedescendant`. Bosilganda maydon fokusni yo'qotmaydi (`mousedown` to'xtatiladi).
 */
export function SuggestionList({ listId, data, options, activeId, stale = false, locale, t, onPick, style }: Props) {
  const query = data.query;
  const byKind = (kind: SuggestOption['kind']) => options.filter((option) => option.kind === kind);
  const queries = byKind('query');
  const categories = byKind('category');
  const products = byKind('product');
  const all = byKind('all')[0];

  const option = (item: SuggestOption, className: string, children: ReactNode) => (
    <Link
      key={item.id}
      id={item.id}
      href={item.href}
      role="option"
      aria-selected={item.id === activeId}
      tabIndex={-1}
      prefetch={false}
      onClick={() => onPick(item)}
      className={cn(optionBase, className)}
    >
      {children}
    </Link>
  );

  const sections: ReactNode[] = [];
  if (queries.length) {
    sections.push(
      <div key="queries" role="group" aria-labelledby={`${listId}-gq`}>
        <div id={`${listId}-gq`} role="presentation" className={groupLabel}>
          {t('search.groups.queries')}
        </div>
        {queries.map((item) =>
          option(
            item,
            'min-h-11 md:min-h-10',
            <>
              <SearchIcon size={18} className="shrink-0 text-muted" />
              <span className="min-w-0 break-words">
                <Highlight text={item.kind === 'query' ? item.query : ''} query={query} />
              </span>
            </>,
          ),
        )}
      </div>,
    );
  }
  if (categories.length) {
    sections.push(
      <div key="categories" role="group" aria-labelledby={`${listId}-gc`}>
        <div id={`${listId}-gc`} role="presentation" className={groupLabel}>
          {t('search.groups.categories')}
        </div>
        {categories.map((item, index) => {
          const category = data.categories[index]!;
          return option(
            item,
            'min-h-11',
            <>
              <span className="flex size-[30px] shrink-0 items-center justify-center rounded-lg bg-surface text-brand">
                <CategoryIcon size={16} />
              </span>
              <span className="min-w-0 flex-1 break-words">
                {category.parent && <span className="text-muted">{category.parent} › </span>}
                <Highlight text={category.name} query={query} />
              </span>
              <span className="shrink-0 text-[13px] text-muted">
                {productCountLabel(category.productCount, locale, t)}
              </span>
            </>,
          );
        })}
      </div>,
    );
  }
  if (products.length) {
    sections.push(
      <div key="products" role="group" aria-labelledby={`${listId}-gp`}>
        <div id={`${listId}-gp`} role="presentation" className={groupLabel}>
          {data.fuzzy ? t('search.groups.similar') : t('search.groups.products')}
        </div>
        {products.map((item, index) => {
          const product = data.products[index]!;
          return option(
            item,
            'py-2',
            <>
              <span className="flex h-[54px] w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-surface text-muted">
                {product.thumbnailUrl ? (
                  // Kichik ko'rinish (w400) — optimizatorsiz; nom yonida yozilgan, rasm bezak
                  // oxlint-disable-next-line nextjs/no-img-element
                  <img
                    src={product.thumbnailUrl}
                    alt=""
                    width={44}
                    height={54}
                    loading="lazy"
                    decoding="async"
                    className="size-full object-cover"
                  />
                ) : (
                  <ImageIcon size={18} />
                )}
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="line-clamp-2 text-[15px] leading-5 font-medium break-words">
                  <Highlight text={product.name} query={query} />
                </span>
                <span className="text-xs text-muted">
                  {withSlot(t('search.sku', { sku: SLOT }), <Highlight text={product.sku} query={query} />)}
                </span>
                {/* Telefonda narx nom ostida (tor ekranda nom siqilmasin), desktopda — o'ngda */}
                <Price
                  locale={locale}
                  price={product.price}
                  salePrice={isSaleActive(product) ? product.salePrice : null}
                  className="mt-0.5 md:hidden"
                />
              </span>
              <Price
                locale={locale}
                price={product.price}
                salePrice={isSaleActive(product) ? product.salePrice : null}
                className="hidden shrink-0 flex-col items-end gap-0.5 text-[15px] md:flex"
              />
            </>,
          );
        })}
      </div>,
    );
  }

  return (
    // `mousedown` maydonni fokusdan chiqarmaydi: aks holda (Safari havolani fokuslamaydi) ro'yxat bosish ulgurmasdan
    // yopilardi. Klaviatura bilan bu oynaga fokus kelmaydi — tanlov maydonda (aria-activedescendant)
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      style={style}
      onMouseDown={(event) => event.preventDefault()}
      // `text-left`: 404 dagi markazlangan blok ichida ham sarlavhadagidek
      className="absolute top-[calc(100%+8px)] z-20 flex flex-col overflow-x-hidden overflow-y-auto overscroll-contain rounded-[16px] border border-line bg-white py-2 text-left text-ink shadow-[0_18px_48px_rgb(22_24_29/0.18)]"
    >
      {options.length > 0 ? (
        <div
          id={listId}
          role="listbox"
          aria-label={t('search.suggestions')}
          aria-busy={stale || undefined}
          className={cn('transition-opacity duration-150', stale && 'opacity-55')}
        >
          {sections.flatMap((section, index) => (index > 0 ? [divider(`d${index}`), section] : [section]))}
          {all && (
            <>
              <div aria-hidden="true" className="mt-2 h-px bg-line-soft" />
              {option(
                all,
                'min-h-12 justify-between font-semibold text-brand hover:text-brand',
                <>
                  {/* Eski javobning soni yangi matnga tegishli emas — kelguncha sonsiz */}
                  {stale ? t('search.allResultsPending') : t('search.allResults', { count: formatNumber(data.total) })}
                  <ChevronRightIcon size={18} className="shrink-0" />
                </>,
              )}
            </>
          )}
        </div>
      ) : (
        <p
          aria-busy={stale || undefined}
          className={cn(
            'px-4 py-2 text-[15px] break-words text-ink-2 transition-opacity duration-150',
            stale && 'opacity-55',
          )}
        >
          {t('search.noSuggestions', { query })}
        </p>
      )}
      <p className="px-4 pt-1 pb-1 text-xs leading-[18px] text-muted">{t('search.skuHint')}</p>
    </div>
  );
}
