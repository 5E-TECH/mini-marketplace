'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Fragment, type MouseEvent } from 'react';
import {
  LOCALE_COOKIE,
  LOCALE_COOKIE_MAX_AGE,
  LOCALE_LABELS,
  LOCALE_SHORT,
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
 * - `segmented` — ikki band («Oʻzbekcha | Русский»), ~190 px;
 * - `compact` — desktop sarlavha va oddiy sarlavhadagi (404) «UZ · RU» (44 px chegarali, ~85 px);
 * - `grid` — mobil menyudagi ikki ustun;
 * - `inline` — footerdagi «Oʻzbekcha · Русский» (to'q fonda).
 */
export type LanguageSwitcherVariant = 'segmented' | 'compact' | 'grid' | 'inline';

interface Props {
  variant?: LanguageSwitcherVariant;
  className?: string;
  /** Ko'rinadigan sarlavha bo'lsa — uning id si (aks holda «Til» nomi beriladi) */
  labelledBy?: string;
  /** Til tanlanganda (masalan, menyuni yopish uchun) */
  onNavigate?: () => void;
}

/**
 * Til almashtirish: shu sahifaning boshqa tildagi nusxasi ochiladi (bosh sahifaga otmaydi),
 * tanlov cookie'da eslab qolinadi.
 *
 * So'rov parametrlari (filtrlar) bosilgan paytda qo'shiladi: `useSearchParams` ishlatilmaydi,
 * shuning uchun sahifa Suspense'ga bo'linmaydi va JS o'chiq bo'lsa ham havola ishlaydi.
 */
export function LanguageSwitcher({ variant = 'segmented', className, labelledBy, onNavigate }: Props) {
  const locale = useLocale();
  const t = useT();
  const pathname = usePathname();
  const router = useRouter();

  const onClick = (event: MouseEvent<HTMLAnchorElement>, target: Locale, href: string) => {
    remember(target);
    onNavigate?.();
    const search = window.location.search;
    if (!search || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    router.push(`${href}${search}`);
  };

  const link = (item: Locale, className: string, label: string = LOCALE_LABELS[item]) => {
    const href = switchLocalePath(pathname, item);
    const active = item === locale;
    return (
      <Link
        key={item}
        href={href}
        hrefLang={item}
        lang={item}
        aria-current={active ? 'true' : undefined}
        onClick={(event) => onClick(event, item, href)}
        className={className}
      >
        {label}
        {/* «UZ»/«RU» ko'rinadi, ekran o'quvchi to'liq nomini ham aytadi: «RU (Русский)» */}
        {label !== LOCALE_LABELS[item] && (
          <>
            {/* bo'shliq span'dan tashqarida: sr-only (absolute) blok ichidagi boshlang'ich bo'shliq yutiladi */}{' '}
            <span className="sr-only">({LOCALE_LABELS[item]})</span>
          </>
        )}
      </Link>
    );
  };

  const navProps = labelledBy ? { 'aria-labelledby': labelledBy } : { 'aria-label': t('common.language') };

  if (variant === 'compact') {
    return (
      <nav
        {...navProps}
        className={cn('flex h-11 items-center rounded-btn-sm border border-field bg-white px-1 text-sm', className)}
      >
        {LOCALES.map((item, index) => (
          <Fragment key={item}>
            {index > 0 && (
              <span aria-hidden="true" className="text-muted">
                ·
              </span>
            )}
            {link(
              item,
              cn(
                'flex h-full min-w-9 items-center justify-center px-1.5 font-semibold no-underline',
                item === locale ? 'text-ink hover:text-ink' : 'text-muted hover:text-ink',
              ),
              LOCALE_SHORT[item],
            )}
          </Fragment>
        ))}
      </nav>
    );
  }

  if (variant === 'grid') {
    return (
      <nav {...navProps} className={cn('grid grid-cols-2 gap-1 rounded-btn-sm bg-surface p-1', className)}>
        {LOCALES.map((item) =>
          link(
            item,
            cn(
              'hit-area flex h-10 items-center justify-center rounded-[9px] text-sm text-ink no-underline hover:text-ink',
              item === locale ? 'bg-white font-semibold shadow-segment' : 'font-medium',
            ),
          ),
        )}
      </nav>
    );
  }

  if (variant === 'inline') {
    return (
      <nav {...navProps} className={cn('flex items-center gap-1.5 text-[13px] text-on-dark-muted', className)}>
        {LOCALES.map((item, index) => (
          <Fragment key={item}>
            {index > 0 && <span aria-hidden="true">·</span>}
            {item === locale ? (
              <span lang={item}>{LOCALE_LABELS[item]}</span>
            ) : (
              link(item, 'inline-flex min-h-11 items-center text-white underline hover:text-white')
            )}
          </Fragment>
        ))}
      </nav>
    );
  }

  return (
    <nav {...navProps} className={cn('inline-flex rounded-btn-sm bg-surface p-0.5', className)}>
      {LOCALES.map((item) =>
        link(
          item,
          cn(
            'flex h-11 min-w-11 items-center justify-center rounded-[10px] px-3 text-sm font-semibold no-underline',
            item === locale ? 'bg-white text-ink shadow-segment hover:text-ink' : 'text-muted hover:text-ink',
          ),
        ),
      )}
    </nav>
  );
}
