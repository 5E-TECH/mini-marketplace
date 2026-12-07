import Link from 'next/link';
import { getT } from '@/i18n';
import { localePath, type Locale } from '@/i18n/config';
import type { BreadcrumbItem } from '@/lib/api/types';
import { cn } from '@/lib/cn';

// Matnli havola 18 px balandlikda: bosish maydoni yuqori-pastga 44 px gacha kengayadi (joy egallamaydi)
const linkClass =
  "relative text-muted no-underline after:absolute after:inset-x-0 after:-inset-y-[13px] after:content-[''] hover:text-ink hover:underline";

/**
 * Non ushoqlari: Bosh sahifa › ota kategoriya › kategoriya (har biri katalogga havola).
 * Mobilda «Bosh sahifa» yo'q (maket: «Kiyim › Futbolkalar»). Kategoriya yashirilgan bo'lsa API bo'sh beradi —
 * mobilda hech narsa chiqmaydi, desktopda faqat «Bosh sahifa».
 */
export function Breadcrumbs({
  items,
  locale,
  className,
}: {
  items: BreadcrumbItem[];
  locale: Locale;
  className?: string;
}) {
  const t = getT(locale);
  return (
    <nav aria-label={t('product.breadcrumbs')} className={cn(!items.length && 'max-md:hidden', className)}>
      <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-caption text-muted">
        <li className="max-md:hidden">
          <Link href={localePath(locale)} className={linkClass}>
            {t('common.home')}
          </Link>
        </li>
        {items.map((item, index) => (
          <li key={item.slug} className="flex min-w-0 items-center gap-1.5">
            <span aria-hidden="true" className={cn(index === 0 && 'max-md:hidden')}>
              ›
            </span>
            <Link href={localePath(locale, `/catalog/${item.slug}`)} className={cn(linkClass, 'break-words')}>
              {item.name}
            </Link>
          </li>
        ))}
      </ol>
    </nav>
  );
}
