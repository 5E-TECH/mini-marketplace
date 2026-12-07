'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import type { MouseEvent } from 'react';
import {
  LOCALE_COOKIE,
  LOCALE_COOKIE_MAX_AGE,
  LOCALE_LABELS,
  LOCALES,
  switchLocalePath,
  type Locale,
} from '@/i18n/config';
import { useLocale, useT } from '@/i18n/provider';
import { cn } from '@/lib/cn';

function remember(locale: Locale) {
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=${LOCALE_COOKIE_MAX_AGE}; samesite=lax`;
}

/**
 * Til almashtirish: shu sahifaning boshqa tildagi nusxasi ochiladi (bosh sahifaga otmaydi),
 * tanlov cookie'da eslab qolinadi.
 *
 * So'rov parametrlari (filtrlar) bosilgan paytda qo'shiladi: `useSearchParams` ishlatilmaydi,
 * shuning uchun sahifa Suspense'ga bo'linmaydi va JS o'chiq bo'lsa ham havola ishlaydi.
 */
export function LanguageSwitcher({ className }: { className?: string }) {
  const locale = useLocale();
  const t = useT();
  const pathname = usePathname();
  const router = useRouter();

  const onClick = (event: MouseEvent<HTMLAnchorElement>, target: Locale, href: string) => {
    remember(target);
    const search = window.location.search;
    if (!search || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    router.push(`${href}${search}`);
  };

  return (
    <nav aria-label={t('common.language')} className={cn('inline-flex rounded-btn-sm bg-surface p-0.5', className)}>
      {LOCALES.map((item) => {
        const active = item === locale;
        const href = switchLocalePath(pathname, item);
        return (
          <Link
            key={item}
            href={href}
            hrefLang={item}
            lang={item}
            aria-current={active ? 'true' : undefined}
            onClick={(event) => onClick(event, item, href)}
            className={cn(
              'flex h-11 min-w-11 items-center justify-center rounded-[10px] px-3 text-sm font-semibold no-underline',
              active ? 'bg-white text-ink shadow-sm hover:text-ink' : 'text-muted hover:text-ink',
            )}
          >
            {LOCALE_LABELS[item]}
          </Link>
        );
      })}
    </nav>
  );
}
