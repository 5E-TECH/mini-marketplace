'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { MouseEvent } from 'react';
import { ChevronLeftIcon } from '@/components/icons';
import { localePath } from '@/i18n/config';
import { useLocale, useT } from '@/i18n/provider';
import { SearchBox } from './SearchBox';

/**
 * Mobil qidiruv qatori (MobileSearch): «Orqaga» va qidiruv maydoni (joriy so'rov bilan, × — tozalash).
 * Desktopda — sarlavhadagi maydon. «Orqaga» — tarixdagi oldingi sahifa (oldingi so'rov ham); tarix bo'lmasa yoki
 * JavaScript o'chiq — bosh sahifa.
 */
export function SearchPageBar({ query, label }: { query: string; label: string }) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const home = localePath(locale);

  const back = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (window.history.length <= 1) return;
    event.preventDefault();
    router.back();
  };

  return (
    <div className="border-b border-line-soft py-2.5 pr-3 pl-1 md:hidden">
      <SearchBox
        label={label}
        defaultValue={query}
        // Bo'sh qidiruv sahifasi (sarlavhadagi ikonka) — kirgan zahoti yozish uchun
        // oxlint-disable-next-line jsx-a11y/no-autofocus
        autoFocus={!query}
        className="gap-1.5"
        fieldClassName="border-2 border-brand bg-white pl-3 focus-within:ring-0"
        before={
          <Link
            href={home}
            onClick={back}
            aria-label={t('common.back')}
            className="flex size-11 shrink-0 items-center justify-center rounded-field text-ink hover:bg-surface hover:text-ink"
          >
            <ChevronLeftIcon size={24} strokeWidth={1.8} />
          </Link>
        }
      />
    </div>
  );
}
