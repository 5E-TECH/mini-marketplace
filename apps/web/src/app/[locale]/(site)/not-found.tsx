import type { Metadata } from 'next';
import { NotFoundContent } from '@/components/pages/NotFoundView';
import { getT } from '@/i18n';
import { requestLocale } from '@/lib/request-locale';

/**
 * Sarlavha «Bu sahifa topilmadi — Tarvuz market» (bosh sahifaniki emas). `noindex` ni Next 404 javobiga o'zi qo'shadi,
 * kanonik/hreflang ildiz layout'da yo'q — bu yerda faqat sarlavha (FE-14).
 */
export async function generateMetadata(): Promise<Metadata> {
  return { title: getT(await requestLocale())('notFound.title') };
}

/**
 * Sayt sahifasi `notFound()` chaqirsa (yashirilgan mahsulot, qoralama statik sahifa, …): 404 kodi, sayt sarlavhasi
 * va footeri bilan (Desktop404) — mijoz menyu, qidiruv va savatga shu yerdan o'tadi.
 */
export default async function SiteNotFound() {
  const locale = await requestLocale();
  return <NotFoundContent locale={locale} t={getT(locale)} />;
}
