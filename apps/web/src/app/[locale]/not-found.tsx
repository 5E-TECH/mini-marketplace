import { NotFoundView } from '@/components/pages/NotFoundView';
import { getT } from '@/i18n';
import { requestLocale } from '@/lib/request-locale';

/**
 * Sayt guruhidan tashqaridagi sahifa `notFound()` chaqirsa. `(site)` ichidagilari — `(site)/not-found.tsx`,
 * mos yo'l yo'q manzil — `app/global-not-found.tsx`.
 */
export default async function NotFound() {
  const locale = await requestLocale();
  return <NotFoundView locale={locale} t={getT(locale)} />;
}
