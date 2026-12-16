import type { Metadata } from 'next';
import { notFoundPage } from '@/components/pages/NotFoundView';
import { getT } from '@/i18n';
import { requestLocale } from '@/lib/request-locale';

/**
 * Sarlavha (buyurtma sahifasi va uning rahmat sahifasi: yo'q slug) — «Bu sahifa topilmadi — Tarvuz market», umumiy do'kon
 * sarlavhasi emas. Kanonik va hreflang bo'sh — ildiz layout'dagi (bosh sahifa) meros qolmaydi.
 * Sahifaning o'zi `notFound()` chaqirsa, bu faqat SSR HTML head'iga tushadi; gidratsiyadan keyingi head (RSC payload)
 * uchun sahifaning `generateMetadata` i ham `notFound()` chaqirishi kerak (`order/[slug]/page.tsx` dagidek).
 */
export async function generateMetadata(): Promise<Metadata> {
  const t = getT(await requestLocale());
  return { title: t('notFound.title'), robots: { index: false }, alternates: {} };
}

/**
 * Sayt guruhidan tashqaridagi sahifa `notFound()` chaqirsa (yo'q reklama buyurtma sahifasi). `(site)` ichidagilari —
 * `(site)/not-found.tsx`, mos yo'l yo'q manzil — `app/global-not-found.tsx`. Hujjat so'rovidagi yo'q buyurtma sahifasini
 * proxy global 404 ga yuboradi (server HTML i to'liq); bu yer sayt ichidagi o'tishda va proxy tekshira olmaganda
 * chiziladi — ko'rinishi o'sha global 404 niki (`notFoundPage`: sayt qobig'i bilan), manzil qanday ochilganiga bog'liq emas.
 */
export default async function NotFound() {
  const locale = await requestLocale();
  return notFoundPage(locale, getT(locale));
}
