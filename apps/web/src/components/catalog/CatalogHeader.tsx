import Link from 'next/link';
import { Fragment } from 'react';
import type { Translate } from '@/i18n/translator';
import { cn } from '@/lib/cn';
import { catalogHref, type CatalogFilters } from '@/lib/catalog/params';
import type { CatalogTypes } from './types';

export interface Crumb {
  name: string;
  /** Oxirgisi (joriy sahifa) — havolasiz */
  href?: string;
}

/** Non ushoqlari: «Bosh sahifa › Kiyim › Futbolkalar». Matnli havola — bosish maydoni 44 px (chetlar manfiy) */
export function Breadcrumbs({ items, label }: { items: Crumb[]; label: string }) {
  return (
    <nav aria-label={label} className="text-caption text-muted">
      <ol className="flex flex-wrap items-center gap-x-1">
        {items.map((item, index) => (
          <Fragment key={`${index}-${item.name}`}>
            {index > 0 && (
              <li aria-hidden="true" className="select-none">
                ›
              </li>
            )}
            <li className="min-w-0">
              {item.href ? (
                <Link
                  href={item.href}
                  className="-my-[13px] inline-flex h-11 items-center text-muted no-underline hover:text-ink"
                >
                  {item.name}
                </Link>
              ) : (
                <span aria-current="page">{item.name}</span>
              )}
            </li>
          </Fragment>
        ))}
      </ol>
    </nav>
  );
}

/**
 * Mobil «Turi» qatori: «Hammasi» va bola kategoriyalar — barmoq bilan suriladi. Har biri o'z sahifasiga
 * havola, tanlangan filtrlar saqlanadi. Tanlangani to'q fonda.
 */
export function TypeChipsRow({
  types,
  filters,
  t,
  className,
}: {
  types: CatalogTypes;
  filters: CatalogFilters;
  t: Translate;
  className?: string;
}) {
  if (!types.options.length) return null;
  const chip = (current: boolean) =>
    cn(
      'hit-area flex h-9 shrink-0 snap-start items-center rounded-full border px-4 text-sm whitespace-nowrap no-underline [--hit-border:1px]',
      current
        ? 'border-ink bg-ink font-semibold text-white hover:text-white'
        : 'border-field bg-white font-medium text-ink hover:border-ink hover:text-ink',
    );

  return (
    <nav aria-label={t('catalog.types')} className={className}>
      {/* py-1: chiplarning 44 px bosish maydoni qirqilmaydi; oxiridagi ::after — so'nggi chipdan keyin 16 px */}
      <ul className="relative -my-1 flex snap-x scroll-pl-4 gap-2 overflow-x-auto py-1 pl-4 scrollbar-none after:w-2 after:shrink-0 after:content-['']">
        <li className="flex">
          <Link
            href={catalogHref(types.all.path, filters)}
            aria-current={types.selected === null ? 'page' : undefined}
            className={chip(types.selected === null)}
          >
            {t('catalog.all')}
          </Link>
        </li>
        {types.options.map((option) => (
          <li key={option.slug} className="flex">
            <Link
              href={catalogHref(option.path, filters)}
              aria-current={types.selected === option.slug ? 'page' : undefined}
              className={chip(types.selected === option.slug)}
            >
              {option.name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
