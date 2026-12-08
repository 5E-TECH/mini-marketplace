'use client';

import Link from 'next/link';
import type { MouseEvent } from 'react';
import { useCatalog } from '@/components/catalog/CatalogContext';
import { useT } from '@/i18n/provider';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';

export interface SearchTab {
  key: string;
  label: string;
  /** Filtrsiz natijalardagi soni (API `facets`) */
  count: number;
  href: string;
  current: boolean;
  /** «Aksiyadagilar» — qizil yozuv (DesktopSearch) */
  sale?: boolean;
}

const isPlainClick = (event: MouseEvent) =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

/**
 * Natijalarni ajratish (DesktopSearch): «Hammasi», natijalar uchragan kategoriyalar va «Aksiyadagilar», sonlari bilan.
 * Bittasi tanlanadi, URL'da saqlanadi (`category`, `onSale`). Mobilda barmoq bilan suriladigan qator, desktopda —
 * qatorlarga o'raladi. Bosilganda eski natijalar yangisi kelguncha xira turadi (katalogdagidek).
 */
export function SearchTabs({ tabs, className }: { tabs: SearchTab[]; className?: string }) {
  const t = useT();
  const { navigate } = useCatalog();
  if (tabs.length < 2) return null;

  const onClick = (event: MouseEvent<HTMLAnchorElement>, href: string) => {
    if (!isPlainClick(event)) return;
    event.preventDefault();
    navigate(href);
  };

  return (
    <nav aria-label={t('search.tabs')} className={className}>
      {/* py-1.5: 44 px bosish maydoni qirqilmaydi; oxiridagi ::after — so'nggi chipdan keyin 16 px (mobil) */}
      <ul className="relative -my-1.5 flex snap-x scroll-pl-4 gap-2 overflow-x-auto py-1.5 pl-4 scrollbar-none after:w-2 after:shrink-0 after:content-[''] md:flex-wrap md:overflow-visible md:pl-0 md:after:hidden">
        {tabs.map((tab) => (
          <li key={tab.key} className="flex">
            <Link
              href={tab.href}
              aria-current={tab.current ? 'page' : undefined}
              onClick={(event) => onClick(event, tab.href)}
              className={cn(
                // 34 px chip (1 px chegara), bosish maydoni 44 px: ::after padding qutisidan yuqori-pastga 6 px
                "relative flex h-[34px] shrink-0 snap-start after:absolute after:-inset-x-1 after:-inset-y-1.5 after:content-[''] items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-semibold whitespace-nowrap no-underline md:h-[38px] md:text-sm",
                tab.current
                  ? 'border-ink bg-ink text-white hover:text-white'
                  : cn(
                      'border-field bg-white hover:border-ink',
                      tab.sale ? 'text-sale hover:text-sale' : 'text-ink hover:text-ink',
                    ),
              )}
            >
              {tab.label}
              <span className={cn('text-xs font-medium', tab.current ? 'text-white/75' : 'text-muted')}>
                {formatNumber(tab.count)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
