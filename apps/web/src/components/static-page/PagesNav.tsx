import Link from 'next/link';
import { localePath, type Locale } from '@/i18n/config';
import type { Translate } from '@/i18n/translator';
import { cn } from '@/lib/cn';

interface Props {
  locale: Locale;
  t: Translate;
  /** Footerdagi sahifalar (`/site/config` → `footerPages`, admin tartibida) */
  pages: { slug: string; title: string }[];
  /** Ochiq sahifa — `aria-current="page"` va chap chiziq bilan belgilanadi */
  current: string;
}

/** Desktop: chapdagi «Xaridorlarga» menyusi (DesktopContact). Mobilda yo'q — sahifalar menyu va footerda. */
export function PagesNav({ locale, t, pages, current }: Props) {
  if (!pages.length) return null;
  return (
    // Nomi footerdagi «Xaridorlarga» menyusidan farqli: ekran o'quvchida ikki menyu adashmaydi
    <nav aria-label={t('staticPage.pagesNav')} className="flex flex-col gap-0.5">
      <h2 className="px-3 pb-2 text-xs leading-4 font-semibold tracking-[0.08em] text-muted uppercase">
        {t('menu.forBuyers')}
      </h2>
      <ul className="flex flex-col gap-0.5">
        {pages.map((page) => {
          const active = page.slug === current;
          return (
            <li key={page.slug}>
              <Link
                href={localePath(locale, `/page/${page.slug}`)}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex min-h-11 items-center rounded-[10px] px-3 py-2 text-[15px] leading-5 text-ink no-underline hover:bg-surface hover:text-ink',
                  active && 'bg-surface font-semibold shadow-[inset_3px_0_0_var(--color-brand)]',
                )}
              >
                {page.title}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
