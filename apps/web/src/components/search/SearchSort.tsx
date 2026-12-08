'use client';

import { useId, type ChangeEvent } from 'react';
import { useCatalog } from '@/components/catalog/CatalogContext';
import { ChevronDownIcon } from '@/components/icons';
import { useLocale, useT } from '@/i18n/provider';
import { cn } from '@/lib/cn';
import { SEARCH_SORTS, searchHref, type SearchSort as Sort, type SearchState } from '@/lib/search/params';

/**
 * Saralash (DesktopSearch): «Mosligi boʻyicha» (standart), arzonlari, qimmatlari, yangilari. Brauzerning o'z
 * ro'yxati — telefonda tizim oynasi, klaviatura bilan ishlaydi. Tanlansa URL'dagi `sort` o'zgaradi, ro'yxat
 * boshidan yuklanadi; tanlov javob kelguncha ham ko'rinib turadi (`defaultValue`, `key`).
 *
 * `inline` — «Saralash» yorlig'i bilan (desktop); `compact` — mobil sarlavha qatorida, faqat tanlangan nom.
 */
export function SearchSort({
  state,
  variant,
  className,
}: {
  state: SearchState;
  variant: 'inline' | 'compact';
  className?: string;
}) {
  const t = useT();
  const locale = useLocale();
  const id = useId();
  const { navigate } = useCatalog();
  const onChange = (event: ChangeEvent<HTMLSelectElement>) =>
    navigate(searchHref(locale, { ...state, sort: event.target.value as Sort }));
  const options = SEARCH_SORTS.map((sort) => (
    <option key={sort} value={sort}>
      {t(`search.sorts.${sort}`)}
    </option>
  ));

  if (variant === 'compact') {
    // Ko'rinadigan yozuv alohida, ustida shaffof `<select>` (16 px — iOS fokusda sahifani kattalashtirmaydi)
    return (
      <span
        className={cn(
          'relative flex h-11 shrink-0 items-center gap-1 text-sm font-semibold text-brand has-[select:focus-visible]:outline-2 has-[select:focus-visible]:outline-brand',
          className,
        )}
      >
        <span aria-hidden="true">{t(`search.sorts.${state.sort}`)}</span>
        <ChevronDownIcon size={16} className="shrink-0" />
        <select
          key={state.sort}
          defaultValue={state.sort}
          aria-label={t('catalog.sort')}
          onChange={onChange}
          className="absolute inset-0 cursor-pointer appearance-none text-base opacity-0"
        >
          {options}
        </select>
      </span>
    );
  }
  return (
    <div className={cn('flex items-center gap-2', className)}>
      <label htmlFor={id} className="text-sm text-muted">
        {t('catalog.sort')}
      </label>
      <span className="relative flex">
        <select
          id={id}
          key={state.sort}
          defaultValue={state.sort}
          onChange={onChange}
          className="h-10 w-full cursor-pointer appearance-none rounded-[10px] border border-field bg-white pr-8 pl-2.5 text-sm font-semibold text-ink"
        >
          {options}
        </select>
        <ChevronDownIcon size={16} className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2" />
      </span>
    </div>
  );
}
