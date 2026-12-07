import Link from 'next/link';
import { localePath, type Locale } from '@/i18n/config';
import type { SiteConfig } from '@/lib/api/types';
import { resolveSiteLink } from '@/lib/site-link';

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
  const { text } = announcement;
  const link = resolveSiteLink(announcement.path);

  if (link?.external) {
    return (
      <a href={link.href} target="_blank" rel="noopener noreferrer" className={linkClass}>
        {text}
      </a>
    );
  }
  if (link) {
    return (
      <Link href={localePath(locale, link.path)} className={linkClass}>
        {text}
      </Link>
    );
  }
  return <div className={barClass}>{text}</div>;
}
