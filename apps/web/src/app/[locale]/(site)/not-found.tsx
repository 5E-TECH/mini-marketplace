import { NotFoundContent } from '@/components/pages/NotFoundView';
import { getT } from '@/i18n';
import { requestLocale } from '@/lib/request-locale';

/**
 * Sayt sahifasi `notFound()` chaqirsa (yashirilgan mahsulot, qoralama statik sahifa, …): 404 kodi, sayt sarlavhasi
 * va footeri bilan (Desktop404) — mijoz menyu, qidiruv va savatga shu yerdan o'tadi.
 */
export default async function SiteNotFound() {
  const locale = await requestLocale();
  return <NotFoundContent locale={locale} t={getT(locale)} />;
}
