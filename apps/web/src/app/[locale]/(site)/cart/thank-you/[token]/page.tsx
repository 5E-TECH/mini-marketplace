import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { ThankYouView } from '@/components/cart/ThankYouView';
import { getT, isLocale } from '@/i18n';
import { ApiError } from '@/lib/api/client';
import { getThankYouFor, isThankYouToken, type ThankYou } from '@/lib/api/orders';
import { getSiteConfig } from '@/lib/api/site';
import { clientIpHeaders } from '@/lib/api/client-ip';
import { privateMetadata } from '@/lib/seo/metadata';

type Params = Promise<{ locale: string; token: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * Buyurtma; noto'g'ri yoki topilmagan token — null (sahifa 404). Bitta so'rov ichida bir marta (`cache`):
 * metadata va sahifa bitta javobni ishlatadi — API birinchi ochilishda `purchase.alreadySent: false` beradi,
 * ikkinchi so'rov uni `true` qilib Purchase ni yo'qotardi.
 */
const loadThankYou = cache(async (token: string): Promise<ThankYou | null> => {
  if (!isThankYouToken(token)) return null;
  try {
    // Mijoz IP'si bilan: API rahmat sahifasini IP bo'yicha cheklaydi (60/daq)
    return await getThankYouFor(token, await clientIpHeaders());
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) return null;
    throw error;
  }
});

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, token } = await params;
  if (!isLocale(locale)) return {};
  const t = getT(locale);
  // API xatosi — sahifa xato ko'rsatadi; sarlavha saytning umumiysi
  const order = await loadThankYou(token).catch(() => undefined);
  // Token topilmasa sahifa 404: sarlavha «qabul qilindi» demasin. Kanonik/hreflang yo'q — shaxsiy sahifa
  return privateMetadata(order ? t('thankYou.title') : order === null ? t('notFound.title') : undefined);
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

  const [order, config] = await Promise.all([loadThankYou(token), getSiteConfig(locale)]);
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
