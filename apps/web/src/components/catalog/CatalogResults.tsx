'use client';

import type { ReactNode } from 'react';
import { SearchIcon } from '@/components/icons';
import { Button, ButtonLink } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { useT } from '@/i18n/provider';
import { cn } from '@/lib/cn';
import { activeFilterCount, clearFilters } from '@/lib/catalog/params';
import { useCatalog } from './CatalogContext';

/** Natija joyi: filtr qo'llanayotganda eski ro'yxat xiralashadi (`aria-busy`), bosish to'xtatilmaydi */
export function CatalogResults({ children, className }: { children: ReactNode; className?: string }) {
  const { isPending } = useCatalog();
  return (
    <div
      aria-busy={isPending || undefined}
      className={cn('transition-opacity duration-150', isPending && 'opacity-60', className)}
    >
      {children}
    </div>
  );
}

/**
 * Natija yo'q (C): filtr tanlangan bo'lsa — «Filtrni tozalash» (saralash qoladi); bo'limda umuman mahsulot
 * bo'lmasa — katalogga (butun katalog bo'sh bo'lsa — bosh sahifaga) havola.
 */
export function CatalogEmpty({ fallback }: { fallback: { href: string; label: string } }) {
  const t = useT();
  const { filters, apply } = useCatalog();
  const filtered = activeFilterCount(filters) > 0;

  return (
    <EmptyState
      icon={<SearchIcon size={44} strokeWidth={1.5} />}
      title={filtered ? t('catalog.emptyTitle') : t('catalog.emptyCategoryTitle')}
      text={filtered ? t('catalog.emptyText') : t('catalog.emptyCategoryText')}
      className="py-10 md:py-16"
      actions={
        filtered ? (
          <Button size="lg" onClick={() => apply(clearFilters(filters))}>
            {t('catalog.resetFilters')}
          </Button>
        ) : (
          <ButtonLink href={fallback.href} size="lg">
            {fallback.label}
          </ButtonLink>
        )
      }
    />
  );
}
