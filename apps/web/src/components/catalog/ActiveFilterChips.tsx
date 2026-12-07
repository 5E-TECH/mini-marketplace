'use client';

import { CloseIcon } from '@/components/icons';
import { useT } from '@/i18n/provider';
import { cn } from '@/lib/cn';
import { filterChips } from '@/lib/catalog/format';
import { clearFilters, removeFilter } from '@/lib/catalog/params';
import { useCatalog } from './CatalogContext';

/** 32 px chip — bosish maydoni yuqori va pastga 6 px kengaytiriladi (44 px) */
const chipHit = "relative after:absolute after:-inset-y-1.5 after:inset-x-0 after:content-['']";

/**
 * Tanlangan filtrlar chiplari: × — shu filtr olib tashlanadi, natija va URL yangilanadi (TC3).
 * `withClear` — oxirida «Tozalash» (mobil; desktopda filtr panelida «Filtrlarni tozalash» bor).
 */
export function ActiveFilterChips({ withClear, className }: { withClear?: boolean; className?: string }) {
  const t = useT();
  const { filters, apply } = useCatalog();
  const chips = filterChips(filters, t);
  if (!chips.length) return null;

  return (
    <ul
      aria-label={t('catalog.activeFilters')}
      className={cn('flex flex-wrap items-center gap-x-2 gap-y-3', className)}
    >
      {chips.map((chip) => (
        <li key={chip.key}>
          <button
            type="button"
            onClick={() => apply(removeFilter(filters, chip.key))}
            aria-label={t('catalog.chip.remove', { name: chip.label })}
            className={cn(
              'flex h-8 items-center gap-1.5 rounded-full bg-surface pr-2 pl-3 text-caption font-medium text-ink hover:bg-line-soft md:h-[34px]',
              chipHit,
            )}
          >
            {chip.label}
            <CloseIcon size={14} />
          </button>
        </li>
      ))}
      {withClear && (
        <li>
          <button
            type="button"
            onClick={() => apply(clearFilters(filters))}
            className={cn(
              'h-8 px-2 text-caption font-semibold text-brand underline underline-offset-2 hover:text-ink',
              chipHit,
            )}
          >
            {t('catalog.clear')}
          </button>
        </li>
      )}
    </ul>
  );
}
