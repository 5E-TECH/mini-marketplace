import Link from 'next/link';
import type { Translate } from '@/i18n/translator';
import type { PromotionCard } from '@/lib/api/types';
import type { CatalogFilters } from '@/lib/catalog/params';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';
import { promotionsHref } from '@/lib/promotions/view';

interface PromotionChipsProps {
  promotions: PromotionCard[];
  /** «Hammasi» soni — faol aksiyalar yig'indisi */
  total: number;
  path: string;
  filters: CatalogFilters;
  t: Translate;
  className?: string;
}

/**
 * Aksiya bo'yicha filtr: «Hammasi 27», «Kuzgi aksiya 21»… Har biri havola (`?promotion=<id>`, saralash saqlanadi),
 * tanlangani to'q fonda. Bosish maydoni 44 px: 36 px chip + `hit-area` (1 px chegarasi `--hit-border` da).
 * Mobilda — barmoq bilan suriladigan qator, desktopda — o'raladi.
 */
export function PromotionChips({ promotions, total, path, filters, t, className }: PromotionChipsProps) {
  const chip = (current: boolean) =>
    cn(
      'hit-area flex h-9 max-w-[85vw] [--hit-border:1px] shrink-0 snap-start items-center gap-1.5 rounded-full border px-3.5 text-sm whitespace-nowrap no-underline md:h-10 md:max-w-full md:gap-2 md:px-4 md:font-semibold',
      current
        ? 'border-ink bg-ink font-semibold text-white hover:text-white'
        : 'border-field bg-white font-medium text-ink hover:border-ink hover:text-ink',
    );
  const count = (value: number) => (
    <span className="shrink-0 text-xs font-semibold opacity-75">{formatNumber(value)}</span>
  );

  return (
    <nav aria-label={t('promotions.filter')} className={className}>
      {/* py-1: chiplarning 44 px bosish maydoni qirqilmaydi; oxiridagi ::after — so'nggi chipdan keyin 16 px */}
      <ul className="relative -my-1 flex snap-x scroll-pl-4 gap-2 overflow-x-auto py-1 pl-4 scrollbar-none after:w-2 after:shrink-0 after:content-[''] md:my-0 md:flex-wrap md:overflow-visible md:p-0 md:after:content-none">
        <li className="flex">
          <Link
            href={promotionsHref(path, { sort: filters.sort })}
            scroll={false}
            aria-current={filters.promotion === undefined ? 'page' : undefined}
            className={chip(filters.promotion === undefined)}
          >
            {t('promotions.all')}
            {count(total)}
          </Link>
        </li>
        {promotions.map((promotion) => (
          <li key={promotion.id} className="flex">
            <Link
              href={promotionsHref(path, { sort: filters.sort, promotion: promotion.id })}
              scroll={false}
              aria-current={filters.promotion === promotion.id ? 'page' : undefined}
              title={promotion.name}
              className={chip(filters.promotion === promotion.id)}
            >
              {/* Nom 120 belgigacha bo'lishi mumkin — sig'masa qisqartiriladi, to'liqi `title` da */}
              <span className="min-w-0 truncate">{promotion.name}</span>
              {count(promotion.productCount)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
