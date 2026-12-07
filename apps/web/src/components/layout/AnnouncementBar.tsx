import Link from 'next/link';
import { localePath, type Locale } from '@/i18n/config';
import type { SiteConfig } from '@/lib/api/types';

const barClass =
  'flex min-h-9 items-center justify-center bg-brand px-4 py-1.5 text-center text-xs font-medium tracking-[0.01em] text-white md:text-[13px]';
// Havola: telefonda bosish maydoni 44 px; fokus chizig'i satr ichida, oq (yashil fonda brend rangi ko'rinmaydi)
const linkClass = `${barClass} min-h-11 md:min-h-9 no-underline underline-offset-2 hover:text-white hover:underline focus-visible:underline focus-visible:outline-white focus-visible:-outline-offset-4`;

/**
 * Sarlavha ustidagi e'lon satri (admin sozlamasidan). O'chirilgan bo'lsa — chiqmaydi.
 * Havola berilgan bo'lsa butun satr bosiladi: sayt yo'li (`/promotions`) til bilan, tashqi — yangi oynada.
 */
export function AnnouncementBar({
  announcement,
  locale,
}: {
  announcement: SiteConfig['announcement'];
  locale: Locale;
}) {
  if (!announcement?.text) return null;
  const { text, path } = announcement;

  if (path && /^https:\/\//i.test(path)) {
    return (
      <a href={path} target="_blank" rel="noopener noreferrer" className={linkClass}>
        {text}
      </a>
    );
  }
  if (path?.startsWith('/') && !path.startsWith('//')) {
    return (
      <Link href={localePath(locale, path)} className={linkClass}>
        {text}
      </Link>
    );
  }
  return <div className={barClass}>{text}</div>;
}
