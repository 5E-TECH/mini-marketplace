'use client';

import { useId, type ChangeEvent } from 'react';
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
  const choices = list.map((sort) => (
    <option key={sort} value={sort}>
      {t(`catalog.sorts.${sort}`)}
    </option>
  ));
  const onChange = (event: ChangeEvent<HTMLSelectElement>) =>
    apply({ ...filters, sort: event.target.value as CatalogSort });

  if (variant === 'button') {
    // Yarim kenglikdagi tugma: tanlangan nom alohida yozuvda (360 px da ham kesilmaydi — sig'masa 2 qatorga
    // o'tadi), ustida shaffof `<select>` — bosilsa tizim ro'yxati. 16 px — iOS fokusda sahifani kattalashtirmaydi
    return (
      <div className={className}>
        <span className="relative flex h-11 w-full items-center justify-center gap-1.5 rounded-btn-sm border border-field bg-white px-2.5 text-ink has-[select:focus-visible]:outline-2 has-[select:focus-visible]:outline-offset-2 has-[select:focus-visible]:outline-brand">
          <span aria-hidden="true" className="min-w-0 text-center text-sm leading-4 font-semibold">
            {t(`catalog.sorts.${filters.sort}`)}
          </span>
          <ChevronDownIcon size={16} className="shrink-0" />
          <select
            id={id}
            value={filters.sort}
            aria-label={t('catalog.sort')}
            onChange={onChange}
            className="absolute inset-0 cursor-pointer appearance-none rounded-btn-sm text-base opacity-0"
          >
            {choices}
          </select>
        </span>
      </div>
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
          value={filters.sort}
          onChange={onChange}
          className="h-10 w-full cursor-pointer appearance-none rounded-[10px] border border-field bg-white pr-8 pl-2.5 text-sm font-semibold text-ink"
        >
          {choices}
        </select>
        <ChevronDownIcon size={16} className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2" />
      </span>
    </div>
  );
}
