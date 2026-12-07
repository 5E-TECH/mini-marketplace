'use client';

import { useId } from 'react';
import { ChevronDownIcon } from '@/components/icons';
import { useT } from '@/i18n/provider';
import type { CatalogSort } from '@/lib/api/types';
import { cn } from '@/lib/cn';
import { useCatalog } from './CatalogContext';

/** Katalogdagi saralashlar (maket); `discount` — aksiyalar sahifasi uchun, URL'da bo'lsa ro'yxatga qo'shiladi */
export const CATALOG_SORT_OPTIONS: readonly CatalogSort[] = ['popular', 'cheap', 'expensive', 'new'];

interface SortSelectProps {
  /** `button` — mobil asboblar qatoridagi tugma ko'rinishi; `inline` — desktop: «Saralash» yorlig'i bilan */
  variant: 'button' | 'inline';
  options?: readonly CatalogSort[];
  className?: string;
}

/**
 * Saralash: brauzerning o'z ro'yxati (`<select>`) — telefonda tizim oynasi ochiladi, klaviatura bilan ishlaydi.
 * Tanlansa URL'dagi `sort` o'zgaradi va ro'yxat birinchi sahifadan qayta yuklanadi.
 */
export function SortSelect({ variant, options = CATALOG_SORT_OPTIONS, className }: SortSelectProps) {
  const t = useT();
  const id = useId();
  const { filters, apply } = useCatalog();
  const list = options.includes(filters.sort) ? options : [...options, filters.sort];

  const select = (
    <span className={cn('relative flex', variant === 'button' && 'h-full w-full')}>
      <select
        id={id}
        value={filters.sort}
        aria-label={variant === 'button' ? t('catalog.sort') : undefined}
        onChange={(event) => apply({ ...filters, sort: event.target.value as CatalogSort })}
        className={cn(
          'w-full cursor-pointer appearance-none border border-field bg-white font-semibold text-ink',
          variant === 'button'
            ? 'h-11 rounded-btn-sm pr-9 pl-4 text-center text-sm [text-align-last:center]'
            : 'h-10 rounded-[10px] pr-8 pl-2.5 text-sm',
        )}
      >
        {list.map((sort) => (
          <option key={sort} value={sort}>
            {t(`catalog.sorts.${sort}`)}
          </option>
        ))}
      </select>
      <ChevronDownIcon
        size={16}
        className={cn(
          'pointer-events-none absolute top-1/2 -translate-y-1/2',
          variant === 'button' ? 'right-3.5' : 'right-2.5',
        )}
      />
    </span>
  );

  if (variant === 'button') return <div className={className}>{select}</div>;
  return (
    <div className={cn('flex items-center gap-2', className)}>
      <label htmlFor={id} className="text-sm text-muted">
        {t('catalog.sort')}
      </label>
      {select}
    </div>
  );
}
