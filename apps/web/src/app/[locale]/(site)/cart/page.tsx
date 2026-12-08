import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CartView } from '@/components/cart/CartView';
import { getT, isLocale } from '@/i18n';
import { getSiteConfig } from '@/lib/api/site';
import { siteLanguages } from '@/lib/seo/languages';
import { pageMetadata } from '@/lib/seo/metadata';

type Params = Promise<{ locale: string }>;

/** Ommaviy oferta — API dagi doimiy sahifa (`pages.service` SYSTEM_PAGES.offer) */
const OFFER_PATH = '/page/ommaviy-oferta';

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = getT(locale);
  return pageMetadata({
    locale,
    path: '/cart',
    title: t('cart.title'),
    description: t('cart.description'),
    languages: await siteLanguages(locale),
    // Har mijozning o'z savati — qidiruvda ko'rinishi kerak emas
    robots: 'noindex',
  });
}

/**
 * Savat va buyurtma berish (FE-10, TZ 6): ro'yxatdan o'tmasdan. Savat brauzerda (`lib/cart/store`), narxlar
 * serverdan (`POST /cart/quote`), buyurtma — `POST /orders`. Server faqat sozlamalarni beradi (yetkazish narxlari,
 * do'kon manzili va ish vaqti, Telegram); qolgani — `CartView` (mijoz komponenti).
 */
export default async function CartPage({ params }: { params: Params }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getT(locale);
  const config = await getSiteConfig(locale);

  return (
    <main className="mx-auto w-full max-w-[1280px] flex-1 pb-10 md:px-8 md:pt-5 md:pb-16">
      <CartView
        delivery={config.delivery}
        shop={{
          address: config.shop.address,
          workingHours: config.shop.workingHours,
          telegram: config.shop.telegram,
        }}
        offerPath={OFFER_PATH}
      />
      <noscript>
        <p className="mx-4 mt-6 rounded-field bg-warn-soft px-3.5 py-3 text-sm leading-5 text-warn-ink md:mx-0">
          {t('cart.noscript')}
        </p>
      </noscript>
    </main>
  );
}
