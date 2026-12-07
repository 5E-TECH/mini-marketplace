import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ThankYouView } from '@/components/cart/ThankYouView';
import { getT, isLocale } from '@/i18n';
import { ApiError } from '@/lib/api/client';
import { getThankYouFor, isThankYouToken } from '@/lib/api/orders';
import { getSiteConfig } from '@/lib/api/site';
import { clientIpHeaders } from '@/lib/cart/client-ip';

type Params = Promise<{ locale: string; token: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  // Buyurtma so'ralmaydi: birinchi so'rov `purchase.alreadySent` ni o'zgartiradi — u faqat sahifaning o'zida
  return {
    title: getT(locale)('thankYou.title'),
    robots: { index: false, follow: false },
  };
}

/**
 * Buyurtma qabul qilindi (FE-10): `/uz/cart/thank-you/<token>?delivery=courier`. Token — buyurtmaning ochiq
 * kaliti (UUID): raqam bilan begona buyurtmani ochib bo'lmaydi. Har ochilishda serverdan (`no-store`);
 * birinchi ochilishda Pixel Purchase (`PurchaseTracker`). Noto'g'ri yoki yo'q token — 404.
 */
export default async function ThankYouPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const { locale, token } = await params;
  if (!isLocale(locale) || !isThankYouToken(token)) notFound();
  const t = getT(locale);

  const [order, config] = await Promise.all([
    // Mijoz IP'si bilan: API rahmat sahifasini IP bo'yicha cheklaydi (60/daq)
    getThankYouFor(token, await clientIpHeaders()).catch((error: unknown) => {
      if (error instanceof ApiError && (error.status === 404 || error.status === 400)) return null;
      throw error;
    }),
    getSiteConfig(locale),
  ]);
  if (!order) notFound();

  const { delivery } = await searchParams;
  return (
    <main className="w-full flex-1 pb-12 md:px-8 md:pb-16">
      <ThankYouView
        order={order}
        delivery={delivery === 'courier' || delivery === 'pickup' ? delivery : null}
        telegram={config.shop.telegram}
        locale={locale}
        t={t}
      />
    </main>
  );
}
